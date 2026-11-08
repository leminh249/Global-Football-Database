import {
  MIDSEASON_WINDOW_WEEKS,
  POSITION_GROUP,
  SQUAD_POSITION_QUOTA,
  SQUAD_SIZE,
} from '../../domain/constants';
import { getAge } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { currentSeason } from '../../domain/selectors';
import type {
  ClubId,
  GameState,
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
import { sortStandings } from '../season/standings';

type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';
type StaffRole = 'head_coach' | 'assistant';

const POSITION_GROUPS: readonly PositionGroup[] = ['GK', 'DEF', 'MID', 'FWD'];
const MAX_SQUAD = SQUAD_SIZE;
const MIN_SQUAD = 22;
const MAX_TRANSFER_AGE = 31;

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
}

interface TransferInput {
  type: TransferType;
  window: TransferWindow;
  week: number;
  playerId?: PlayerId;
  staffId?: StaffId;
  fromClubId: ClubId | null;
  toClubId: ClubId | null;
  fee: number;
  salary: number;
}

function ageDate(season: Season): string {
  return `${season.year}-08-09`;
}

function windowWeek(season: Season, window: TransferWindow): number {
  return window === 'offseason' ? season.offseasonWeek : season.currentWeek;
}

function nextTransferId(
  season: Season,
  week: number,
  subjectId: string,
  toClubId: ClubId | null,
  rng?: Rng,
): string {
  const base = `transfer:${season.id}:${week}:${subjectId}:${toClubId ?? 'free'}`;
  if (!season.transfers.some((transfer) => transfer.id === base)) return base;

  let suffix = rng ? rng.int(1, 1_000_000) : 1;
  let candidate = `${base}:${suffix}`;
  while (season.transfers.some((transfer) => transfer.id === candidate)) {
    suffix += 1;
    candidate = `${base}:${suffix}`;
  }
  return candidate;
}

function pushTransfer(season: Season, input: TransferInput, rng?: Rng): Transfer {
  const subjectId = input.playerId ?? input.staffId ?? 'unknown';
  const transfer: Transfer = {
    id: nextTransferId(season, input.week, subjectId, input.toClubId, rng),
    seasonId: season.id,
    ...input,
  };
  season.transfers.push(transfer);
  return transfer;
}

function releaseToFreeAgency(
  state: GameState,
  season: Season,
  playerId: PlayerId,
  window: TransferWindow,
  week: number,
  rng?: Rng,
): Transfer | null {
  const player = state.players[playerId];
  if (!player || player.clubId === null) return null;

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
  }, rng);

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

function candidateScore(candidate: Candidate, counts: Record<PositionGroup, number>): number {
  const group = POSITION_GROUP[candidate.player.position];
  const deficit = Math.max(0, SQUAD_POSITION_QUOTA[group] - counts[group]);
  return candidate.rating * 0.65
    + candidate.player.attributes.potential * 0.15
    - candidate.age * 0.6
    + deficit * 5;
}

function removeId(ids: string[], id: string): void {
  const index = ids.indexOf(id);
  if (index >= 0) ids.splice(index, 1);
}

function goalkeeperCount(squad: readonly Player[]): number {
  let count = 0;
  for (const player of squad) {
    if (player.position === 'GK') count += 1;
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

export function runTransferWeek(input: TransferWeekInput): Transfer[] {
  const { state, window, week, rng } = input;
  const season = currentSeason(state);
  if (window === 'midseason' && !MIDSEASON_WINDOW_WEEKS.some((windowWeek) => windowWeek === week)) {
    return [];
  }

  const transfers: Transfer[] = [];
  const anchor = ageDate(season);
  const squadByClub = new Map<ClubId, Player[]>();
  const clubCandidates: Candidate[] = [];
  const freeAgentIds = new Set(season.freeAgentPlayerIds);
  const freeAgents: Player[] = [];

  for (const player of Object.values(state.players)) {
    if (player.retired) continue;
    if (player.clubId === null) {
      if (freeAgentIds.has(player.id)) freeAgents.push(player);
      continue;
    }
    const squad = squadByClub.get(player.clubId);
    if (squad) squad.push(player);
    else squadByClub.set(player.clubId, [player]);
    clubCandidates.push({
      player,
      fromClubId: player.clubId,
      age: getAge(player.birthDate, anchor),
      rating: getOverallRating(player),
    });
  }

  const clubIds = rng.shuffle(Object.keys(state.clubs));
  const releasedClubs = new Set<ClubId>();

  // Overfull clubs release before the market opens so an earlier club cannot
  // buy from them and hide the surplus that the plan says to trim.
  for (const clubId of clubIds) {
    const squad = squadByClub.get(clubId) ?? [];
    if (squad.length <= MAX_SQUAD) continue;
    const releasedPlayer = [...squad]
      .filter((player) => !isOnlyGoalkeeper(squad, player))
      .sort((a, b) => getOverallRating(a) - getOverallRating(b) || a.id.localeCompare(b.id))[0];
    if (!releasedPlayer) {
      releasedClubs.add(clubId);
      continue;
    }
    const transfer = releaseToFreeAgency(state, season, releasedPlayer.id, window, week, rng);
    if (transfer) {
      transfers.push(transfer);
      squadByClub.set(clubId, squad.filter((player) => player.id !== releasedPlayer.id));
      freeAgentIds.add(releasedPlayer.id);
      freeAgents.push(releasedPlayer);
    }
    releasedClubs.add(clubId);
  }

  for (const clubId of clubIds) {
    if (releasedClubs.has(clubId)) continue;
    const club = state.clubs[clubId];
    if (!club) continue;

    const squad = squadByClub.get(clubId) ?? [];
    const actions = squad.length < MIN_SQUAD ? 1 : rng.chance(0.35) ? 1 : 0;
    if (actions === 0) continue;

    const counts = groupCounts(squad);
    const targetGroup = largestDeficit(counts);
    const payroll = squadPayroll(squad);
    const wageRoom = club.wageBudget - payroll;
    const smallSquad = squad.length < MIN_SQUAD;
    const eligible: Array<{ candidate: Candidate; score: number }> = [];

    for (const player of freeAgents) {
      if (player.retired || player.clubId !== null || !freeAgentIds.has(player.id)) continue;
      if (!smallSquad && POSITION_GROUP[player.position] !== targetGroup) continue;
      if (getAge(player.birthDate, anchor) > MAX_TRANSFER_AGE) continue;
      if (Math.round(player.salary * 1.05) > wageRoom) continue;

      const candidate: Candidate = {
        player,
        fromClubId: null,
        age: getAge(player.birthDate, anchor),
        rating: getOverallRating(player),
      };
      eligible.push({ candidate, score: candidateScore(candidate, counts) });
    }

    for (const candidate of clubCandidates) {
      const player = candidate.player;
      if (player.clubId !== candidate.fromClubId || player.clubId === clubId) continue;
      if (!candidate.fromClubId) continue;

      const sellerSquad = squadByClub.get(candidate.fromClubId);
      if (!sellerSquad || sellerSquad.length <= MIN_SQUAD) continue;
      if (isOnlyGoalkeeper(sellerSquad, player)) continue;
      if (!smallSquad && POSITION_GROUP[player.position] !== targetGroup) continue;
      if (candidate.age > MAX_TRANSFER_AGE) continue;
      if (Math.round(player.value * 0.9) > club.transferBudget) continue;
      if (Math.round(player.salary * 1.05) > wageRoom) continue;

      const seller = state.clubs[candidate.fromClubId];
      const expiring = player.contractUntilSeason <= season.year + 1;
      if (seller && !expiring && club.reputation < seller.reputation - 8) continue;

      eligible.push({ candidate, score: candidateScore(candidate, counts) });
    }

    if (eligible.length === 0) continue;
    eligible.sort((a, b) => b.score - a.score || a.candidate.player.id.localeCompare(b.candidate.player.id));

    for (const { candidate } of eligible) {
      const player = candidate.player;
      if (player.clubId !== candidate.fromClubId) continue;

      const fromClubId = candidate.fromClubId;
      if (fromClubId === null) {
        if (player.clubId !== null || !freeAgentIds.has(player.id)) continue;
      } else {
        const sellerSquad = squadByClub.get(fromClubId);
        if (!sellerSquad || sellerSquad.length <= MIN_SQUAD) continue;
        if (isOnlyGoalkeeper(sellerSquad, player)) continue;
      }

      const newSalary = Math.round(player.salary * (1.05 + rng.next() * 0.2));
      if (newSalary < player.salary) continue;
      if (payroll + newSalary > club.wageBudget) continue;

      const fee = fromClubId === null ? 0 : Math.round(player.value * (0.9 + rng.next() * 0.35));
      if (fee > club.transferBudget) continue;
      if (fromClubId !== null && fee < player.value * 0.85) continue;

      const seller = fromClubId === null ? null : state.clubs[fromClubId];
      if (seller) {
        const expiring = player.contractUntilSeason <= season.year + 1;
        if (!expiring && club.reputation < seller.reputation - 8) continue;
      }

      club.transferBudget = Math.max(0, club.transferBudget - fee);
      if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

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
      }, rng);

      player.transferHistory.push({
        transferId: transfer.id,
        seasonId: season.id,
        fromClubId,
        toClubId: clubId,
        fee,
      });

      if (fromClubId === null) {
        freeAgentIds.delete(player.id);
        const index = freeAgents.findIndex((candidatePlayer) => candidatePlayer.id === player.id);
        if (index >= 0) freeAgents.splice(index, 1);
        removeId(season.freeAgentPlayerIds, player.id);
      } else {
        const sellerSquad = squadByClub.get(fromClubId) ?? [];
        squadByClub.set(fromClubId, sellerSquad.filter((candidatePlayer) => candidatePlayer.id !== player.id));
      }

      const buyerSquad = squadByClub.get(clubId) ?? [];
      buyerSquad.push(player);
      squadByClub.set(clubId, buyerSquad);
      transfers.push(transfer);
      break;
    }
  }

  return transfers;
}

function staffScore(staff: Staff): number {
  return staff.attributes.tactics * 0.4
    + staff.attributes.motivation * 0.25
    + staff.attributes.youth * 0.2
    + staff.attributes.negotiation * 0.15;
}

function findFreeStaff(state: GameState, season: Season, role: StaffRole): Staff | null {
  const candidates = season.freeAgentStaffIds
    .map((staffId) => state.staff[staffId])
    .filter((staff): staff is Staff => (
      Boolean(staff) && !staff.retired && staff.clubId === null && staff.role === role
    ))
    .sort((a, b) => staffScore(b) - staffScore(a) || a.id.localeCompare(b.id));
  return candidates[0] ?? null;
}

function recordStaffTransfer(
  season: Season,
  staff: Staff,
  fromClubId: ClubId | null,
  toClubId: ClubId | null,
  window: TransferWindow,
  week: number,
  rng: Rng,
): Transfer {
  return pushTransfer(season, {
    type: 'staff',
    window,
    week,
    staffId: staff.id,
    fromClubId,
    toClubId,
    fee: 0,
    salary: staff.salary,
  }, rng);
}

function isBottomThree(state: GameState, season: Season, clubId: ClubId): boolean {
  const club = state.clubs[clubId];
  if (!club) return false;
  const table = season.standings[club.competitionId] ?? [];
  if (table.length < 3) return false;
  const sorted = sortStandings(table);
  const index = sorted.findIndex((row) => row.clubId === clubId);
  return index >= 0 && index >= sorted.length - 3;
}

export function runStaffMarket(state: GameState, rng: Rng, window: TransferWindow): Transfer[] {
  const season = currentSeason(state);
  const week = windowWeek(season, window);
  const transfers: Transfer[] = [];
  const staffByClub = new Map<ClubId, Staff[]>();
  for (const member of Object.values(state.staff)) {
    if (!member.clubId || member.retired) continue;
    const list = staffByClub.get(member.clubId);
    if (list) list.push(member);
    else staffByClub.set(member.clubId, [member]);
  }

  for (const clubId of Object.keys(state.clubs).sort()) {
    if (!state.clubs[clubId]) continue;
    const staff = staffByClub.get(clubId) ?? [];
    let filledHeadCoach = false;

    for (const role of ['head_coach', 'assistant'] as const) {
      if (staff.some((member) => member.role === role)) continue;
      const candidate = findFreeStaff(state, season, role);
      if (!candidate) continue;

      candidate.clubId = clubId;
      candidate.clubHistory.push({ seasonId: season.id, clubId, role });
      removeId(season.freeAgentStaffIds, candidate.id);
      staff.push(candidate);
      transfers.push(recordStaffTransfer(season, candidate, null, clubId, window, week, rng));
      if (role === 'head_coach') filledHeadCoach = true;
    }

    if (filledHeadCoach) continue;
    const headCoach = staff.find((member) => member.role === 'head_coach');
    if (!headCoach) continue;

    const replace = window === 'offseason'
      ? rng.chance(0.08)
      : isBottomThree(state, season, clubId) && rng.chance(0.02);
    if (!replace) continue;

    const replacement = findFreeStaff(state, season, 'head_coach');
    if (!replacement || replacement.id === headCoach.id) continue;

    headCoach.clubId = null;
    if (!season.freeAgentStaffIds.includes(headCoach.id)) {
      season.freeAgentStaffIds.push(headCoach.id);
    }
    transfers.push(recordStaffTransfer(season, headCoach, clubId, null, window, week, rng));

    replacement.clubId = clubId;
    replacement.clubHistory.push({ seasonId: season.id, clubId, role: 'head_coach' });
    removeId(season.freeAgentStaffIds, replacement.id);
    transfers.push(recordStaffTransfer(season, replacement, null, clubId, window, week, rng));
  }

  return transfers;
}
