import {
  MIDSEASON_WINDOW_WEEKS,
  POSITION_GROUP,
  SQUAD_POSITION_QUOTA,
  SQUAD_SIZE,
} from '../../domain/constants';
import { getAge } from '../../domain/format';
import { expectedReputationForOverall, getOverallRating } from '../../domain/ratings';
import { currentSeason, getClubHistorySeasonId } from '../../domain/selectors';
import type {
  Club,
  ClubId,
  GameState,
  NationalTeamId,
  Player,
  PlayerId,
  Season,
  Staff,
  StaffId,
  Transfer,
  TransferType,
  TransferWindow,
} from '../../domain/types';
import type { Rng } from '../rng';
import { getRecruitmentTier, originWeight } from '../generation/foreignOrigins';
import { clubCoachNationalityWeight } from '../generation/staff';
import { ensureNationalTeamStaff } from '../international/staff';
import { reviewNationalCoachesInWindow } from '../international/coachReview';
import { ensureClubStaff, recordStaffSeasonHistory, removeUpcomingStaffHistory } from '../season/lifecycle';
import { sortStandings } from '../season/standings';
import { getPlayerRecruitment } from './playerFit';

type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';
type StaffRole = 'head_coach' | 'assistant';

const POSITION_GROUPS: readonly PositionGroup[] = ['GK', 'DEF', 'MID', 'FWD'];
const MAX_SQUAD = SQUAD_SIZE;
const MIN_SQUAD = 22;
const MAX_TRANSFER_AGE = 31;
export const MAX_PLAYER_REPUTATION_GAP = 12;

function isSenior(player: Player): boolean {
  return (player.squad ?? 'senior') === 'senior';
}

export interface TransferWeekInput {
  state: GameState;
  window: TransferWindow;
  week: number;
  rng: Rng;
}

interface Candidate {
  player: Player;
  fromClubId: ClubId | null;
  age: number;
  rating: number;
  baseScore: number;
  minFee: number;
  minSalary: number;
  minReputation: number;
  maxReputation: number;
}

interface TransferInput {
  type: TransferType;
  window: TransferWindow;
  week: number;
  playerId?: PlayerId;
  staffId?: StaffId;
  fromClubId: ClubId | null;
  toClubId: ClubId | null;
  fromNationalTeamId?: NationalTeamId | null;
  toNationalTeamId?: NationalTeamId | null;
  fee: number;
  salary: number;
  loanUntilSeason?: number;
}

function ageDate(season: Season): string {
  return `${season.year}-08-09`;
}

function windowWeek(season: Season, window: TransferWindow): number {
  return window === 'offseason' ? Math.max(1, season.offseasonWeek) : Math.max(1, season.currentWeek);
}

function nextTransferId(
  season: Season,
  week: number,
  subjectId: string,
  toClubId: ClubId | null,
  rng?: Rng,
  existingIds?: Set<string>,
): string {
  const base = `transfer:${season.id}:${week}:${subjectId}:${toClubId ?? 'free'}`;
  const hasId = existingIds
    ? (id: string) => existingIds.has(id)
    : (id: string) => season.transfers.some((transfer) => transfer.id === id);
  if (!hasId(base)) return base;

  let suffix = rng ? rng.int(1, 1_000_000) : 1;
  let candidate = `${base}:${suffix}`;
  while (hasId(candidate)) {
    suffix += 1;
    candidate = `${base}:${suffix}`;
  }
  return candidate;
}

function pushTransfer(
  season: Season,
  input: TransferInput,
  rng?: Rng,
  existingIds?: Set<string>,
): Transfer {
  const subjectId = input.playerId ?? input.staffId ?? 'unknown';
  const id = nextTransferId(season, input.week, subjectId, input.toClubId, rng, existingIds);
  const transfer: Transfer = {
    id,
    seasonId: season.id,
    ...input,
  };
  season.transfers.push(transfer);
  existingIds?.add(id);
  return transfer;
}

function recordClubStint(season: Season, player: Player, clubId: ClubId): void {
  if (player.seasonStats.appearances === 0) return;
  const entry = {
    seasonId: season.id,
    clubId,
    ...(player.loan ? { isLoan: true } : {}),
    appearances: player.seasonStats.appearances,
    goals: player.seasonStats.goals,
    assists: player.seasonStats.assists,
    ratingSum: Math.round(player.seasonStats.ratingSum * 10) / 10,
  };
  const existingIndex = player.clubHistory.findIndex(
    (history) => history.seasonId === season.id && history.clubId === clubId,
  );
  if (existingIndex >= 0) player.clubHistory[existingIndex] = entry;
  else player.clubHistory.push(entry);
}

function resetSeasonStats(player: Player): void {
  player.seasonStats = {
    appearances: 0,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    minutes: 0,
    ratingSum: 0,
  };
}

function releaseToFreeAgency(
  state: GameState,
  season: Season,
  playerId: PlayerId,
  window: TransferWindow,
  week: number,
  rng?: Rng,
  existingIds?: Set<string>,
): Transfer | null {
  const player = state.players[playerId];
  if (!player || player.clubId === null || player.loan) return null;

  const fromClubId = player.clubId;
  player.clubId = null;
  if (!season.freeAgentPlayerIds.includes(playerId)) {
    season.freeAgentPlayerIds.push(playerId);
  }

  const transfer = pushTransfer(season, {
    type: 'player',
    window,
    week,
    playerId,
    fromClubId,
    toClubId: null,
    fee: 0,
    salary: 0,
  }, rng, existingIds);

  player.transferHistory.push({
    transferId: transfer.id,
    seasonId: season.id,
    fromClubId,
    toClubId: null,
    fee: 0,
  });

  return transfer;
}

export function releasePlayer(state: GameState, playerId: PlayerId): void {
  const season = currentSeason(state);
  const window: TransferWindow = season.phase === 'offseason' ? 'offseason' : 'midseason';
  releaseToFreeAgency(state, season, playerId, window, windowWeek(season, window));
}

function groupCounts(squad: readonly Player[]): Record<PositionGroup, number> {
  const counts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const player of squad) {
    counts[POSITION_GROUP[player.position]] += 1;
  }
  return counts;
}

function largestDeficit(counts: Record<PositionGroup, number>): PositionGroup {
  let target = POSITION_GROUPS[0];
  let deficit = SQUAD_POSITION_QUOTA[target] - counts[target];
  for (const group of POSITION_GROUPS.slice(1)) {
    const groupDeficit = SQUAD_POSITION_QUOTA[group] - counts[group];
    if (groupDeficit > deficit) {
      target = group;
      deficit = groupDeficit;
    }
  }
  return target;
}

function removeId(ids: string[], id: string): void {
  const index = ids.indexOf(id);
  if (index >= 0) ids.splice(index, 1);
}

function goalkeeperCount(squad: readonly Player[]): number {
  let count = 0;
  for (const player of squad) {
    // A borrowed keeper cannot replace the club's only owned keeper permanently.
    if (player.position === 'GK' && !player.loan) count += 1;
  }
  return count;
}

function isOnlyGoalkeeper(squad: readonly Player[], player: Player): boolean {
  return player.position === 'GK' && goalkeeperCount(squad) <= 1;
}

function squadPayroll(squad: readonly Player[]): number {
  let total = 0;
  for (const player of squad) {
    if ((player.squad ?? 'senior') === 'senior') total += player.salary;
  }
  return total;
}

function minimumDestinationReputation(
  player: Player,
  rating: number,
  age: number,
  seller: Club | undefined,
  recentSeasonIds: ReadonlySet<string>,
): number {
  const abilityFloor = expectedReputationForOverall(rating) - MAX_PLAYER_REPUTATION_GAP;
  if (!seller) return abilityFloor;
  let appearances = player.seasonStats.appearances;
  // Season rollover clears live stats; the latest club season still reflects the player's role.
  for (let i = player.clubHistory.length - 1; i >= 0; i -= 1) {
    const history = player.clubHistory[i];
    if (history.clubId === seller.id && recentSeasonIds.has(history.seasonId)) {
      appearances = Math.max(appearances, history.appearances);
      break;
    }
  }
  const regular = appearances >= 12 || player.seasonStats.minutes >= 900;
  const allowedDrop = (regular ? 10 : 22) + (age >= 30 ? 4 : 0);
  return Math.max(abilityFloor, seller.reputation - allowedDrop);
}

// Bounds the loan search on a 133k-player world while still sampling fringe
// players from several clubs instead of always taking the first name in a list.
const LOAN_SCAN_LIMIT = 128;

/**
 * How plausible it is for a club to borrow a player. Reuses the same
 * country/FIFA/development/physicality weights as player generation, so an
 * elite side never takes a player from a weak football nation, plus the
 * player's own fitness and OVR relative to the borrower's level.
 */
function loanFitWeight(
  player: Player,
  borrower: Club,
  lender: Club,
  countries: GameState['countries'],
): number {
  const domestic = player.nationalityId === borrower.countryId;
  let countryWeight: number;
  if (domestic) {
    countryWeight = 8; // domestic loans are always plausible
  } else {
    const country = countries[player.nationalityId];
    if (!country) return 0;
    countryWeight = originWeight(country, getRecruitmentTier(borrower.reputation));
    const borrowerCountry = countries[borrower.countryId];
    if (borrowerCountry && country.confederation === borrowerCountry.confederation) {
      countryWeight *= 1.5;
    }
  }
  if (countryWeight <= 0) return 0;

  const fitnessFactor = 0.3 + 0.7 * (Math.max(0, Math.min(100, player.fitness)) / 100);
  const ovrFactor = Math.max(0.2, 1 - Math.abs(expectedReputationForOverall(getOverallRating(player)) - borrower.reputation) / 45);
  const formFactor = 0.8 + 0.4 * (Math.max(0, Math.min(10, player.form)) / 10);
  // Favour fringe players, but keep in-form starters available too.
  const fringeFactor = 1 / (1 + player.seasonStats.appearances * 0.1);
  const inForm = player.form >= 7;
  const strongOrMidLender = getRecruitmentTier(lender.reputation) !== 'lower';
  const domesticBoost = domestic && inForm && strongOrMidLender ? 2 : 1;
  return countryWeight * fitnessFactor * ovrFactor * formFactor * fringeFactor * domesticBoost;
}

export function runTransferWeek(input: TransferWeekInput): Transfer[] {
  const { state, window, week, rng } = input;
  const isMidseason = window === 'midseason';
  const season = currentSeason(state);
  if (window === 'midseason' && !MIDSEASON_WINDOW_WEEKS.some((windowWeek) => windowWeek === week)) {
    return [];
  }

  const transfers: Transfer[] = [];
  const existingTransferIds = new Set(season.transfers.map((transfer) => transfer.id));
  const anchor = ageDate(season);
  const recentSeasonIds = new Set(state.seasons
    .filter((entry) => entry.year >= season.year - 1 && entry.year <= season.year)
    .map((entry) => entry.id));
  const squadByClub = new Map<ClubId, Player[]>();
  const countsByClub = new Map<ClubId, Record<PositionGroup, number>>();
  const candidatesByGroup: Record<PositionGroup, Candidate[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  const freeAgentIds = new Set(season.freeAgentPlayerIds);
  const freeAgentsByGroup: Record<PositionGroup, Candidate[]> = { GK: [], DEF: [], MID: [], FWD: [] };

  const pushFreeAgentCandidate = (player: Player): void => {
    const age = getAge(player.birthDate, anchor);
    if (!isMidseason && age > MAX_TRANSFER_AGE) return;
    const recruitment = getPlayerRecruitment(player, season);
    const { rating, formBonus, maxReputation } = recruitment;
    freeAgentsByGroup[POSITION_GROUP[player.position]].push({
      player,
      fromClubId: null,
      age,
      rating,
      baseScore: rating * 0.65 + player.attributes.potential * 0.15 - age * 0.6 + formBonus,
      minFee: 0,
      minSalary: Math.round(player.salary * 1.05),
      minReputation: minimumDestinationReputation(player, rating, age, undefined, recentSeasonIds),
      maxReputation,
    });
  };

  for (const player of Object.values(state.players)) {
    if (player.retired) continue;
    if (player.clubId === null) {
      if (freeAgentIds.has(player.id) && isSenior(player)) pushFreeAgentCandidate(player);
      continue;
    }
    if (!isSenior(player)) continue;
    const squad = squadByClub.get(player.clubId);
    if (squad) squad.push(player);
    else squadByClub.set(player.clubId, [player]);
    if (player.loan) continue;
    const age = getAge(player.birthDate, anchor);
    if (!isMidseason && age > MAX_TRANSFER_AGE) continue;
    const { rating, appearances, formBonus, maxReputation } = getPlayerRecruitment(player, season);
    const regular = appearances >= 12 || player.seasonStats.minutes >= 900;
    const expiring = player.contractUntilSeason <= season.year + 1;
    // Form attracts bids; role and contract decide whether the player considers leaving this week.
    if (!rng.chance((regular ? 0.15 : 0.35) + (expiring ? 0.2 : 0))) continue;
    candidatesByGroup[POSITION_GROUP[player.position]].push({
      player,
      fromClubId: player.clubId,
      age,
      rating,
      baseScore: rating * 0.65 + player.attributes.potential * 0.15 - age * 0.6 + formBonus,
      minFee: Math.round(player.value * 0.9),
      minSalary: Math.round(player.salary * 1.05),
      minReputation: minimumDestinationReputation(player, rating, age, state.clubs[player.clubId], recentSeasonIds),
      maxReputation,
    });
  }

  interface GroupIndex {
    list: Candidate[];
    minFee: number;
    minSalary: number;
    minReqRep: number;
    blockMinFee: Float64Array;
    blockMinSalary: Float64Array;
    blockMinReqRep: Float64Array;
  }

  const BLOCK_SHIFT = 6;
  const BLOCK_SIZE = 1 << BLOCK_SHIFT;
  const groupIndices = {} as Record<PositionGroup, GroupIndex>;

  for (const group of POSITION_GROUPS) {
    const list = candidatesByGroup[group];
    list.sort(
      (a, b) => b.baseScore - a.baseScore || a.player.id.localeCompare(b.player.id),
    );
    const blockCount = Math.ceil(list.length / BLOCK_SIZE);
    const blockMinFee = new Float64Array(blockCount);
    const blockMinSalary = new Float64Array(blockCount);
    const blockMinReqRep = new Float64Array(blockCount);
    let groupMinFee = Infinity;
    let groupMinSalary = Infinity;
    let groupMinReqRep = Infinity;

    for (let b = 0; b < blockCount; b += 1) {
      const start = b << BLOCK_SHIFT;
      const end = Math.min(list.length, start + BLOCK_SIZE);
      let bFee = Infinity;
      let bSalary = Infinity;
      let bRep = Infinity;
      for (let i = start; i < end; i += 1) {
        const c = list[i];
        if (c.minFee < bFee) bFee = c.minFee;
        if (c.minSalary < bSalary) bSalary = c.minSalary;
        const reqRep = c.minReputation;
        if (reqRep < bRep) bRep = reqRep;
      }
      blockMinFee[b] = bFee;
      blockMinSalary[b] = bSalary;
      blockMinReqRep[b] = bRep;
      if (bFee < groupMinFee) groupMinFee = bFee;
      if (bSalary < groupMinSalary) groupMinSalary = bSalary;
      if (bRep < groupMinReqRep) groupMinReqRep = bRep;
    }

    groupIndices[group] = {
      list,
      minFee: groupMinFee,
      minSalary: groupMinSalary,
      minReqRep: groupMinReqRep,
      blockMinFee,
      blockMinSalary,
      blockMinReqRep,
    };
  }

  function countsFor(clubId: ClubId): Record<PositionGroup, number> {
    let counts = countsByClub.get(clubId);
    if (!counts) {
      counts = groupCounts(squadByClub.get(clubId) ?? []);
      countsByClub.set(clubId, counts);
    }
    return counts;
  }
  for (const clubId of squadByClub.keys()) countsFor(clubId);

  const clubIds = rng.shuffle(Object.keys(state.clubs)).sort(
    (a, b) => state.clubs[b].reputation - state.clubs[a].reputation,
  );
  const releasedClubs = new Set<ClubId>();

  // Overfull clubs release before the market opens so an earlier club cannot
  // buy from them and hide the surplus that the plan says to trim.
  for (const clubId of clubIds) {
    const squad = squadByClub.get(clubId) ?? [];
    if (squad.length <= MAX_SQUAD) continue;
    const releasedPlayer = [...squad]
      // A club must keep one senior keeper or the match engine cannot field a XI.
      .filter((player) => !player.loan && !isOnlyGoalkeeper(squad, player))
      .sort((a, b) => getOverallRating(a) - getOverallRating(b) || a.id.localeCompare(b.id))[0];
    if (!releasedPlayer) {
      releasedClubs.add(clubId);
      continue;
    }
    const transfer = releaseToFreeAgency(
      state,
      season,
      releasedPlayer.id,
      window,
      week,
      rng,
      existingTransferIds,
    );
    if (transfer) {
      transfers.push(transfer);
      squadByClub.set(clubId, squad.filter((player) => player.id !== releasedPlayer.id));
      countsFor(clubId)[POSITION_GROUP[releasedPlayer.position]] -= 1;
      freeAgentIds.add(releasedPlayer.id);
      pushFreeAgentCandidate(releasedPlayer);
    }
    releasedClubs.add(clubId);
  }

  // Free agents never change their base score during a window, so keep each
  // position group sorted once instead of re-sorting the whole list per club.
  for (const group of POSITION_GROUPS) {
    freeAgentsByGroup[group].sort(
      (a, b) => b.baseScore - a.baseScore || a.player.id.localeCompare(b.player.id),
    );
  }

  let signedAnyFreeAgent = false;

  for (const clubId of clubIds) {
    if (releasedClubs.has(clubId)) continue;
    const club = state.clubs[clubId];
    if (!club) continue;

    const squad = squadByClub.get(clubId) ?? [];
    const actions = squad.length < MIN_SQUAD ? 1 : rng.chance(0.35) ? 1 : 0;
    if (actions === 0) continue;

    const counts = countsFor(clubId);
    const targetGroup = largestDeficit(counts);
    const payroll = squadPayroll(squad);
    const wageRoom = club.wageBudget - payroll;
    const smallSquad = squad.length < MIN_SQUAD;
    const candidateGroups = smallSquad ? POSITION_GROUPS : [targetGroup];

    // Free agents are pre-sorted by base score. Pull only the next eligible
    // candidate per club instead of scanning and sorting the whole (ever
    // growing) free-agent pool for each of thousands of clubs.
    const freeLists = candidateGroups.map((group) => freeAgentsByGroup[group]);
    const freeDeficits = candidateGroups.map(
      (group) => Math.max(0, SQUAD_POSITION_QUOTA[group] - counts[group]) * 5,
    );
    const freeIndices = freeLists.map(() => 0);
    const nextFreeEligible = (): { candidate: Candidate; score: number } | null => {
      let best: { candidate: Candidate; score: number; group: number } | null = null;
      for (let g = 0; g < freeLists.length; g += 1) {
        const list = freeLists[g];
        let i = freeIndices[g];
        while (i < list.length) {
          const candidate = list[i];
          const player = candidate.player;
          if (
            !player.retired
            && player.clubId === null
            && freeAgentIds.has(player.id)
            && candidate.minSalary <= wageRoom
            && club.reputation >= candidate.minReputation
            && club.reputation <= candidate.maxReputation
          ) break;
          i += 1;
        }
        freeIndices[g] = i;
        if (i >= list.length) continue;
        const candidate = list[i];
        const score = candidate.baseScore + freeDeficits[g];
        if (
          !best
          || score > best.score
          || (score === best.score && candidate.player.id.localeCompare(best.candidate.player.id) < 0)
        ) {
          best = { candidate, score, group: g };
        }
      }
      if (!best) return null;
      freeIndices[best.group] += 1;
      return { candidate: best.candidate, score: best.score };
    };
    let freeHead = nextFreeEligible();

    interface GroupCursor {
      groupIndex: GroupIndex;
      deficitBonus: number;
      index: number;
      head: Candidate | null;
      headScore: number;
    }

    const advanceCursor = (cursor: GroupCursor): void => {
      const gi = cursor.groupIndex;
      const list = gi.list;
      const len = list.length;
      const blockMinFee = gi.blockMinFee;
      const blockMinSalary = gi.blockMinSalary;
      const blockMinReqRep = gi.blockMinReqRep;
      const budget = club.transferBudget;
      const rep = club.reputation;

      while (cursor.index < len) {
        if ((cursor.index & (BLOCK_SIZE - 1)) === 0) {
          let block = cursor.index >>> BLOCK_SHIFT;
          const blockCount = blockMinFee.length;
          while (
            block < blockCount
            && (
              blockMinFee[block] > budget
              || blockMinSalary[block] > wageRoom
              || rep < blockMinReqRep[block]
            )
          ) {
            block += 1;
          }
          cursor.index = block << BLOCK_SHIFT;
          if (cursor.index >= len) break;
        }

        const candidate = list[cursor.index];
        cursor.index += 1;
        if (candidate.minFee > budget || candidate.minSalary > wageRoom) continue;
        const player = candidate.player;
        const fromClubId = candidate.fromClubId;
        if (!fromClubId || player.clubId !== fromClubId || player.clubId === clubId) continue;

        if (rep < candidate.minReputation || rep > candidate.maxReputation) continue;

        const sellerSquad = squadByClub.get(fromClubId);
        if (!sellerSquad || sellerSquad.length < 20) continue;
        const sellerCounts = countsFor(fromClubId);
        const playerGroup = POSITION_GROUP[player.position];
        const hasSurplus = sellerCounts[playerGroup] > SQUAD_POSITION_QUOTA[playerGroup];
        if (sellerSquad.length <= MIN_SQUAD && !hasSurplus) continue;
        if (isOnlyGoalkeeper(sellerSquad, player)) continue;

        cursor.head = candidate;
        cursor.headScore = (candidate.baseScore + cursor.deficitBonus) + 2.5;
        return;
      }
      cursor.head = null;
      cursor.headScore = -Infinity;
    };

    const cursors: GroupCursor[] = candidateGroups.map((group) => {
      const gi = groupIndices[group];
      const skipAll =
        gi.list.length === 0
        || gi.minFee > club.transferBudget
        || gi.minSalary > wageRoom
        || club.reputation < gi.minReqRep;
      const cursor: GroupCursor = {
        groupIndex: gi,
        deficitBonus: Math.max(0, SQUAD_POSITION_QUOTA[group] - counts[group]) * 5,
        index: skipAll ? gi.list.length : 0,
        head: null,
        headScore: -Infinity,
      };
      if (!skipAll) advanceCursor(cursor);
      return cursor;
    });

    while (true) {
      let bestCandidate: Candidate | null = null;
      let bestScore = -Infinity;
      let bestCursor: GroupCursor | null = null;
      let pickedFree = false;

      if (freeHead) {
        bestCandidate = freeHead.candidate;
        bestScore = freeHead.score;
        pickedFree = true;
      }

      for (let i = 0; i < cursors.length; i += 1) {
        const cursor = cursors[i];
        const head = cursor.head;
        if (!head) continue;
        if (
          !bestCandidate
          || cursor.headScore > bestScore
          || (cursor.headScore === bestScore && head.player.id.localeCompare(bestCandidate.player.id) < 0)
        ) {
          bestCandidate = head;
          bestScore = cursor.headScore;
          bestCursor = cursor;
          pickedFree = false;
        }
      }

      if (!bestCandidate) break;
      if (pickedFree) {
        freeHead = nextFreeEligible();
      } else if (bestCursor) {
        advanceCursor(bestCursor);
      }

      const candidate = bestCandidate;
      const player = candidate.player;
      if (player.clubId !== candidate.fromClubId) continue;

      const fromClubId = candidate.fromClubId;
      if (fromClubId === null) {
        if (player.clubId !== null || !freeAgentIds.has(player.id)) continue;
      } else {
        const sellerSquad = squadByClub.get(fromClubId);
        if (!sellerSquad || sellerSquad.length < 20) continue;
        const sellerCounts = countsFor(fromClubId);
        const playerGroup = POSITION_GROUP[player.position];
        const hasSurplus = sellerCounts[playerGroup] > SQUAD_POSITION_QUOTA[playerGroup];
        if (sellerSquad.length <= MIN_SQUAD && !hasSurplus) continue;
        if (isOnlyGoalkeeper(sellerSquad, player)) continue;
      }

      const newSalary = Math.round(player.salary * (1.05 + rng.next() * 0.2));
      if (newSalary < player.salary) continue;
      if (payroll + newSalary > club.wageBudget) continue;

      const fee = fromClubId === null ? 0 : Math.round(player.value * (0.9 + rng.next() * 0.35));
      if (fee > club.transferBudget) continue;
      if (fromClubId !== null && fee < player.value * 0.85) continue;

      const seller = fromClubId === null ? null : state.clubs[fromClubId];
      if (club.reputation < candidate.minReputation) continue;

      club.transferBudget = Math.max(0, club.transferBudget - fee);
      if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

      if (fromClubId !== null) {
        recordClubStint(season, player, fromClubId);
        resetSeasonStats(player);
      }

      player.clubId = clubId;
      player.salary = newSalary;
      player.contractUntilSeason = season.year + 2 + rng.int(0, 2);

      const transfer = pushTransfer(season, {
        type: 'player',
        window,
        week,
        playerId: player.id,
        fromClubId,
        toClubId: clubId,
        fee,
        salary: newSalary,
      }, rng, existingTransferIds);

      player.transferHistory.push({
        transferId: transfer.id,
        seasonId: season.id,
        fromClubId,
        toClubId: clubId,
        fee,
      });

      if (fromClubId === null) {
        freeAgentIds.delete(player.id);
        signedAnyFreeAgent = true;
      } else {
        const sellerSquad = squadByClub.get(fromClubId) ?? [];
        squadByClub.set(fromClubId, sellerSquad.filter((candidatePlayer) => candidatePlayer.id !== player.id));
        countsFor(fromClubId)[POSITION_GROUP[player.position]] -= 1;
      }

      const buyerSquad = squadByClub.get(clubId) ?? [];
      buyerSquad.push(player);
      squadByClub.set(clubId, buyerSquad);
      countsFor(clubId)[POSITION_GROUP[player.position]] += 1;
      transfers.push(transfer);
      break;
    }
  }

  if (signedAnyFreeAgent) {
    season.freeAgentPlayerIds = season.freeAgentPlayerIds.filter((id) => freeAgentIds.has(id));
  }

  // One loan per needy club keeps this pass bounded on a 160k-player world.
  const loanCandidates = { ...candidatesByGroup };
  const loanBlockMinSalary = {} as Record<PositionGroup, Float64Array>;
  const loanGroupMinSalary = {} as Record<PositionGroup, number>;
  for (const group of POSITION_GROUPS) {
    const sorted = [...candidatesByGroup[group]].sort((a, b) => (
      a.player.seasonStats.appearances - b.player.seasonStats.appearances
      || a.age - b.age
      || a.player.id.localeCompare(b.player.id)
    ));
    loanCandidates[group] = sorted;
    const blockCount = Math.ceil(sorted.length / BLOCK_SIZE);
    const blockMin = new Float64Array(blockCount);
    let groupMin = Infinity;
    for (let b = 0; b < blockCount; b += 1) {
      const start = b << BLOCK_SHIFT;
      const end = Math.min(sorted.length, start + BLOCK_SIZE);
      let bMin = Infinity;
      for (let i = start; i < end; i += 1) {
        const s = sorted[i].player.salary;
        if (s < bMin) bMin = s;
      }
      blockMin[b] = bMin;
      if (bMin < groupMin) groupMin = bMin;
    }
    loanBlockMinSalary[group] = blockMin;
    loanGroupMinSalary[group] = groupMin;
  }
  const borrowers = rng.shuffle(clubIds.filter((clubId) => {
    const counts = countsFor(clubId);
    return (squadByClub.get(clubId) ?? []).length < MIN_SQUAD
      || POSITION_GROUPS.some((group) => counts[group] < SQUAD_POSITION_QUOTA[group]);
  }));
  for (const borrowerId of borrowers) {
    if (!rng.chance(0.5)) continue;
    const group = largestDeficit(countsFor(borrowerId));
    const borrower = state.clubs[borrowerId];
    const wageRoom = borrower.wageBudget - squadPayroll(squadByClub.get(borrowerId) ?? []);
    if (wageRoom < loanGroupMinSalary[group]) continue;
    const list = loanCandidates[group];
    const blockMin = loanBlockMinSalary[group];
    const blockCount = blockMin.length;
    const len = list.length;
    const pool: Array<{ value: Candidate; weight: number }> = [];
    for (let idx = 0; idx < len; ) {
      if ((idx & (BLOCK_SIZE - 1)) === 0) {
        let block = idx >>> BLOCK_SHIFT;
        while (block < blockCount && blockMin[block] > wageRoom) block += 1;
        idx = block << BLOCK_SHIFT;
        if (idx >= len) break;
      }
      if (pool.length >= LOAN_SCAN_LIMIT) break;
      const candidate = list[idx];
      idx += 1;
      const lenderId = candidate.fromClubId;
      const player = candidate.player;
      if (!lenderId || lenderId === borrowerId) continue;
      if (player.loan || player.clubId !== lenderId) continue;
      if (player.salary > wageRoom) continue;
      if (borrower.reputation < candidate.minReputation || borrower.reputation > candidate.maxReputation) continue;
      const lenderSquad = squadByClub.get(lenderId) ?? [];
      if (lenderSquad.length <= MIN_SQUAD) continue;
      if (isOnlyGoalkeeper(lenderSquad, player)) continue;
      const weight = loanFitWeight(player, borrower, state.clubs[lenderId], state.countries);
      if (weight > 0) pool.push({ value: candidate, weight });
    }
    if (pool.length === 0) continue;
    const candidate = rng.weighted(pool);

    const player = candidate.player;
    const fromClubId = candidate.fromClubId!;
    const twoSeasons = !isMidseason && candidate.age <= 23 && rng.chance(0.2);
    const untilSeason = twoSeasons
      ? season.year + 2
      : isMidseason
        ? season.year
        : season.year + 1;

    recordClubStint(season, player, fromClubId);
    resetSeasonStats(player);

    const transfer = pushTransfer(season, {
      type: 'loan',
      window,
      week,
      playerId: player.id,
      fromClubId,
      toClubId: borrowerId,
      fee: 0,
      salary: player.salary,
      loanUntilSeason: untilSeason,
    }, rng, existingTransferIds);

    player.transferHistory.push({
      transferId: transfer.id,
      seasonId: season.id,
      fromClubId,
      toClubId: borrowerId,
      fee: 0,
    });
    player.loan = { fromClubId, untilSeason, transferId: transfer.id };
    player.clubId = borrowerId;

    squadByClub.set(
      fromClubId,
      (squadByClub.get(fromClubId) ?? []).filter((member) => member.id !== player.id),
    );
    countsFor(fromClubId)[POSITION_GROUP[player.position]] -= 1;
    const borrowerSquad = squadByClub.get(borrowerId) ?? [];
    borrowerSquad.push(player);
    squadByClub.set(borrowerId, borrowerSquad);
    countsFor(borrowerId)[POSITION_GROUP[player.position]] += 1;
    transfers.push(transfer);
  }

  return transfers;
}

const STAFF_MARKET_TOP_K = 16;

function staffScore(staff: Staff): number {
  return staff.attributes.tactics * 0.4
    + staff.attributes.motivation * 0.25
    + staff.attributes.youth * 0.2
    + staff.attributes.negotiation * 0.15;
}

/**
 * Plausibility & fit weight for a club hiring or poaching a staff member.
 * Enforces the same continental, FIFA-ranking, development, and physicality
 * gate as staff generation, plus a level-fit guard so foreign coaches are not
 * pulled into vastly weaker or mismatched leagues.
 */
function staffFitWeight(
  staff: Staff,
  club: Club,
  countries: GameState['countries'],
  originCountryId?: string,
  originReputation?: number,
): number {
  const natWeight = clubCoachNationalityWeight(staff.nationalityId, club, countries);
  if (natWeight <= 0) return 0;

  const score = staffScore(staff);
  const expectedScore = 42 + club.reputation * 0.32 + (staff.role === 'head_coach' ? 4 : 0);
  if (score - expectedScore > 16 || expectedScore - score > 18) {
    return 0;
  }
  if (originReputation !== undefined && club.reputation < originReputation - 20) return 0;

  const qualityFactor = Math.max(0.25, 1 + (score - expectedScore) * 0.03);
  let originAffinity = 1;
  if (originCountryId) {
    if (originCountryId === club.countryId) {
      originAffinity = 2.0;
    } else {
      const originConf = countries[originCountryId]?.confederation;
      const clubConf = countries[club.countryId]?.confederation;
      originAffinity = originConf && originConf === clubConf ? 1.3 : 0.5;
    }
  }
  const repProximity = originReputation === undefined
    ? 1
    : Math.max(0.25, 1 - Math.max(0, club.reputation - originReputation - 15) / 50);

  return natWeight * qualityFactor * originAffinity * repProximity;
}

function findFreeStaff(
  state: GameState,
  season: Season,
  role: StaffRole,
  club: Club,
  rng: Rng,
): Staff | null {
  const candidates: Array<{ value: Staff; weight: number; score: number }> = [];
  for (const staffId of season.freeAgentStaffIds) {
    const staff = state.staff[staffId];
    if (!staff || staff.retired || staff.clubId !== null || staff.nationalTeamId || staff.role !== role) continue;
    const lastClubId = staff.clubHistory.at(-1)?.clubId;
    const lastClub = lastClubId ? state.clubs[lastClubId] : undefined;
    const weight = staffFitWeight(staff, club, state.countries, lastClub?.countryId, lastClub?.reputation);
    if (weight <= 0) continue;
    candidates.push({ value: staff, weight, score: staffScore(staff) });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (
    b.weight - a.weight || b.score - a.score || a.value.id.localeCompare(b.value.id)
  ));
  return rng.weighted(candidates.slice(0, STAFF_MARKET_TOP_K));
}

function recordStaffTransfer(
  season: Season,
  staff: Staff,
  fromClubId: ClubId | null,
  toClubId: ClubId | null,
  window: TransferWindow,
  week: number,
  rng: Rng,
  fee = 0,
  existingIds?: Set<string>,
  fromNationalTeamId: NationalTeamId | null = null,
  toNationalTeamId: NationalTeamId | null = null,
): Transfer {
  return pushTransfer(season, {
    type: 'staff',
    window,
    week,
    staffId: staff.id,
    fromClubId,
    toClubId,
    fromNationalTeamId,
    toNationalTeamId,
    fee,
    salary: staff.salary,
  }, rng, existingIds);
}

type PoachCandidate = {
  coach: Staff;
  fromClubId?: ClubId;
  fromNationalTeamId?: NationalTeamId;
  fee: number;
};

function findPoachableCoach(
  state: GameState,
  buyerClubId: ClubId,
  staffByClub: Map<ClubId, Staff[]>,
  rng: Rng,
): PoachCandidate | null {
  const buyer = state.clubs[buyerClubId];
  if (!buyer) return null;
  const candidates: Array<{ value: PoachCandidate; weight: number; score: number }> = [];

  for (const [sellerClubId, staffList] of staffByClub.entries()) {
    if (sellerClubId === buyerClubId) continue;
    const seller = state.clubs[sellerClubId];
    if (!seller || buyer.reputation < seller.reputation + 8) continue;
    const coach = staffList.find((s) => s.role === 'head_coach' && !s.retired);
    if (!coach) continue;
    const fee = Math.round(coach.salary * 1.5);
    if (buyer.transferBudget < fee) continue;
    const weight = staffFitWeight(coach, buyer, state.countries, seller.countryId, seller.reputation);
    if (weight <= 0) continue;
    candidates.push({
      value: { coach, fromClubId: sellerClubId, fee },
      weight,
      score: staffScore(coach),
    });
  }

  for (const team of Object.values(state.nationalTeams ?? {})) {
    if (!team.active || !team.headCoachId) continue;
    const coach = state.staff[team.headCoachId];
    if (!coach || coach.retired || coach.nationalTeamId !== team.id) continue;
    const nationalRep = team.strengthTier === 'strong' ? 88 : team.strengthTier === 'average' ? 70 : 52;
    if (buyer.reputation < nationalRep + 8) continue;
    const weight = staffFitWeight(coach, buyer, state.countries, team.countryId, nationalRep);
    if (weight <= 0) continue;
    candidates.push({
      value: { coach, fromNationalTeamId: team.id, fee: 0 },
      weight,
      score: staffScore(coach),
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (
    b.weight - a.weight || b.score - a.score || a.value.coach.id.localeCompare(b.value.coach.id)
  ));
  return rng.weighted(candidates.slice(0, STAFF_MARKET_TOP_K));
}

function releaseNationalTeamCoach(state: GameState, nationalTeamId: NationalTeamId, coach: Staff): void {
  removeUpcomingStaffHistory(coach, currentSeason(state));
  const team = state.nationalTeams?.[nationalTeamId];
  if (team && team.headCoachId === coach.id) team.headCoachId = null;
  coach.nationalTeamId = null;
}

function refillVacatedHeadCoach(
  state: GameState,
  season: Season,
  vacatedClubId: ClubId,
  staffByClub: Map<ClubId, Staff[]>,
  transfers: Transfer[],
  window: TransferWindow,
  week: number,
  rng: Rng,
  existingIds?: Set<string>,
): void {
  const sellerStaff = staffByClub.get(vacatedClubId) ?? [];
  const assistant = sellerStaff.find((s) => s.role === 'assistant' && !s.retired);
  if (assistant) {
    assistant.role = 'head_coach';
    assistant.clubHistory.push({ seasonId: getClubHistorySeasonId(season), clubId: vacatedClubId, role: 'head_coach' });
    return;
  }
  const vacatedClub = state.clubs[vacatedClubId];
  const freeCoach = vacatedClub ? findFreeStaff(state, season, 'head_coach', vacatedClub, rng) : null;
  if (freeCoach) {
    freeCoach.clubId = vacatedClubId;
    freeCoach.clubHistory.push({ seasonId: getClubHistorySeasonId(season), clubId: vacatedClubId, role: 'head_coach' });
    removeId(season.freeAgentStaffIds, freeCoach.id);
    sellerStaff.push(freeCoach);
    staffByClub.set(vacatedClubId, sellerStaff);
    transfers.push(recordStaffTransfer(season, freeCoach, null, vacatedClubId, window, week, rng, 0, existingIds));
    return;
  }
  // Ensure only the vacated club is refilled instead of scanning all clubs.
  ensureClubStaff(state, rng, [vacatedClubId]);
  const updatedStaff = Object.values(state.staff).filter(
    (s) => s.clubId === vacatedClubId && !s.retired,
  );
  staffByClub.set(vacatedClubId, updatedStaff);
}

function buildBottomThreeSet(state: GameState, season: Season): Set<ClubId> {
  const bottom = new Set<ClubId>();
  const checked = new Set<string>();
  for (const club of Object.values(state.clubs)) {
    const compId = club.competitionId;
    if (checked.has(compId)) continue;
    checked.add(compId);
    const table = season.standings[compId] ?? [];
    if (table.length < 3) continue;
    const sorted = sortStandings(table);
    for (let i = sorted.length - 3; i < sorted.length; i += 1) {
      bottom.add(sorted[i].clubId);
    }
  }
  return bottom;
}

export function runStaffMarket(
  state: GameState,
  rng: Rng,
  window: TransferWindow,
  weekInput?: number,
): Transfer[] {
  const season = currentSeason(state);
  const week = weekInput ?? windowWeek(season, window);
  const transfers: Transfer[] = [];
  const poachedNationalCoachIds = new Set<StaffId>();
  const existingTransferIds = new Set(season.transfers.map((transfer) => transfer.id));
  const bottomThreeClubs = window === 'offseason' ? null : buildBottomThreeSet(state, season);
  const staffByClub = new Map<ClubId, Staff[]>();
  for (const member of Object.values(state.staff)) {
    recordStaffSeasonHistory(state, member);
    if (!member.clubId || member.retired) continue;
    const list = staffByClub.get(member.clubId);
    if (list) list.push(member);
    else staffByClub.set(member.clubId, [member]);
  }

  const orderedClubIds = Object.keys(state.clubs).sort((a, b) => (
    (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0)
    || a.localeCompare(b)
  ));

  for (const clubId of orderedClubIds) {
    const club = state.clubs[clubId];
    if (!club) continue;
    const staff = staffByClub.get(clubId) ?? [];
    let filledHeadCoach = false;

    for (const role of ['head_coach', 'assistant'] as const) {
      if (staff.some((member) => member.role === role)) continue;

      let candidate: Staff | null = null;
      let fromClubId: ClubId | null = null;
      let fromNationalTeamId: NationalTeamId | null = null;
      let fee = 0;

      if (role === 'head_coach' && club.reputation >= 65 && rng.chance(0.6)) {
        const poachable = findPoachableCoach(state, clubId, staffByClub, rng);
        if (poachable) {
          candidate = poachable.coach;
          fromClubId = poachable.fromClubId ?? null;
          fromNationalTeamId = poachable.fromNationalTeamId ?? null;
          fee = poachable.fee;
        }
      }

      if (!candidate) {
        candidate = findFreeStaff(state, season, role, club, rng);
      }

      if (!candidate) continue;

      if (fromNationalTeamId) {
        releaseNationalTeamCoach(state, fromNationalTeamId, candidate);
        poachedNationalCoachIds.add(candidate.id);
      }

      if (fromClubId) {
        const buyer = state.clubs[clubId];
        const seller = state.clubs[fromClubId];
        if (buyer) buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
        if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

        const sellerList = staffByClub.get(fromClubId) ?? [];
        staffByClub.set(fromClubId, sellerList.filter((s) => s.id !== candidate!.id));

        removeUpcomingStaffHistory(candidate, season);
        candidate.clubId = clubId;
        candidate.clubHistory.push({ seasonId: getClubHistorySeasonId(season), clubId, role });
        staff.push(candidate);
        transfers.push(
          recordStaffTransfer(season, candidate, fromClubId, clubId, window, week, rng, fee, existingTransferIds),
        );

        refillVacatedHeadCoach(
          state,
          season,
          fromClubId,
          staffByClub,
          transfers,
          window,
          week,
          rng,
          existingTransferIds,
        );
      } else {
        candidate.clubId = clubId;
        candidate.clubHistory.push({ seasonId: getClubHistorySeasonId(season), clubId, role });
        removeId(season.freeAgentStaffIds, candidate.id);
        staff.push(candidate);
        transfers.push(
          recordStaffTransfer(season, candidate, null, clubId, window, week, rng, 0, existingTransferIds, fromNationalTeamId),
        );
      }

      if (role === 'head_coach') filledHeadCoach = true;
    }

    if (filledHeadCoach) continue;
    const headCoach = staff.find((member) => member.role === 'head_coach');
    if (!headCoach) continue;

    const replace = window === 'offseason'
      ? rng.chance(0.08)
      : (bottomThreeClubs?.has(clubId) ?? false) && rng.chance(0.02);
    if (!replace) continue;

    let replacement: Staff | null = null;
    let replacementFromClubId: ClubId | null = null;
    let replacementFromNationalTeamId: NationalTeamId | null = null;
    let fee = 0;

    if (window === 'offseason' && club.reputation >= 70 && rng.chance(0.5)) {
      const poachable = findPoachableCoach(state, clubId, staffByClub, rng);
      if (poachable && poachable.coach.id !== headCoach.id) {
        replacement = poachable.coach;
        replacementFromClubId = poachable.fromClubId ?? null;
        replacementFromNationalTeamId = poachable.fromNationalTeamId ?? null;
        fee = poachable.fee;
      }
    }

    if (!replacement) {
      replacement = findFreeStaff(state, season, 'head_coach', club, rng);
    }
    if (!replacement || replacement.id === headCoach.id) continue;

    if (replacementFromNationalTeamId) {
      releaseNationalTeamCoach(state, replacementFromNationalTeamId, replacement);
      poachedNationalCoachIds.add(replacement.id);
    }

    removeUpcomingStaffHistory(headCoach, season);
    headCoach.clubId = null;
    if (!season.freeAgentStaffIds.includes(headCoach.id)) {
      season.freeAgentStaffIds.push(headCoach.id);
    }
    transfers.push(
      recordStaffTransfer(season, headCoach, clubId, null, window, week, rng, 0, existingTransferIds),
    );
    if (replacementFromClubId) {
      const buyer = state.clubs[clubId];
      const seller = state.clubs[replacementFromClubId];
      if (buyer) buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
      if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

      const sellerList = staffByClub.get(replacementFromClubId) ?? [];
      staffByClub.set(replacementFromClubId, sellerList.filter((s) => s.id !== replacement!.id));

      removeUpcomingStaffHistory(replacement, season);
      replacement.clubId = clubId;
      replacement.clubHistory.push({ seasonId: getClubHistorySeasonId(season), clubId, role: 'head_coach' });
      staff.push(replacement);
      transfers.push(
        recordStaffTransfer(
          season,
          replacement,
          replacementFromClubId,
          clubId,
          window,
          week,
          rng,
          fee,
          existingTransferIds,
        ),
      );

      refillVacatedHeadCoach(
        state,
        season,
        replacementFromClubId,
        staffByClub,
        transfers,
        window,
        week,
        rng,
        existingTransferIds,
      );
    } else {
      replacement.clubId = clubId;
      replacement.clubHistory.push({ seasonId: getClubHistorySeasonId(season), clubId, role: 'head_coach' });
      removeId(season.freeAgentStaffIds, replacement.id);
      staff.push(replacement);
      transfers.push(
        recordStaffTransfer(
          season, replacement, null, clubId, window, week, rng, 0, existingTransferIds,
          replacementFromNationalTeamId,
        ),
      );
    }

    const updatedClubStaff = (staffByClub.get(clubId) ?? []).filter((s) => s.id !== headCoach.id);
    if (!updatedClubStaff.some((s) => s.id === replacement!.id)) {
      updatedClubStaff.push(replacement);
    }
    staffByClub.set(clubId, updatedClubStaff);
  }

  for (const change of reviewNationalCoachesInWindow(state, rng, window, poachedNationalCoachIds)) {
    transfers.push(
      recordStaffTransfer(season, change.previous, null, null, window, week, rng, 0, existingTransferIds, change.teamId),
      recordStaffTransfer(season, change.replacement, change.fromClubId, null, window, week, rng, 0, existingTransferIds, null, change.teamId),
    );
    poachedNationalCoachIds.add(change.previous.id);
  }
  ensureNationalTeamStaff(state, rng, season.year, poachedNationalCoachIds);

  return transfers;
}
