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
import { ensureClubStaff } from '../season/lifecycle';
import { sortStandings } from '../season/standings';

type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';
type StaffRole = 'head_coach' | 'assistant';

const POSITION_GROUPS: readonly PositionGroup[] = ['GK', 'DEF', 'MID', 'FWD'];
const MAX_SQUAD = SQUAD_SIZE;
const MIN_SQUAD = 22;
const MAX_TRANSFER_AGE = 31;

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
  return window === 'offseason' ? Math.max(1, season.offseasonWeek) : Math.max(1, season.currentWeek);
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
  const clubBonus = candidate.fromClubId !== null ? 2.5 : 0;
  return candidate.rating * 0.65
    + candidate.player.attributes.potential * 0.15
    - candidate.age * 0.6
    + deficit * 5
    + clubBonus;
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
  const countsByClub = new Map<ClubId, Record<PositionGroup, number>>();
  const candidatesByGroup: Record<PositionGroup, Candidate[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  const freeAgentIds = new Set(season.freeAgentPlayerIds);
  const freeAgents: Player[] = [];

  for (const player of Object.values(state.players)) {
    if (player.retired) continue;
    if (player.clubId === null) {
      if (freeAgentIds.has(player.id) && isSenior(player)) freeAgents.push(player);
      continue;
    }
    if (!isSenior(player)) continue;
    const squad = squadByClub.get(player.clubId);
    if (squad) squad.push(player);
    else squadByClub.set(player.clubId, [player]);
    candidatesByGroup[POSITION_GROUP[player.position]].push({
      player,
      fromClubId: player.clubId,
      age: getAge(player.birthDate, anchor),
      rating: getOverallRating(player),
    });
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
      countsFor(clubId)[POSITION_GROUP[releasedPlayer.position]] -= 1;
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

    const counts = countsFor(clubId);
    const targetGroup = largestDeficit(counts);
    const payroll = squadPayroll(squad);
    const wageRoom = club.wageBudget - payroll;
    const smallSquad = squad.length < MIN_SQUAD;
    const eligible: Array<{ candidate: Candidate; score: number }> = [];
    const candidateGroups = smallSquad ? POSITION_GROUPS : [targetGroup];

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

    for (const group of candidateGroups) {
      for (const candidate of candidatesByGroup[group]) {
        const player = candidate.player;
        if (player.clubId !== candidate.fromClubId || player.clubId === clubId) continue;
        if (!candidate.fromClubId) continue;

        const sellerSquad = squadByClub.get(candidate.fromClubId);
        if (!sellerSquad || sellerSquad.length < 20) continue;
        const sellerCounts = countsFor(candidate.fromClubId);
        const playerGroup = POSITION_GROUP[player.position];
        const hasSurplus = sellerCounts[playerGroup] > SQUAD_POSITION_QUOTA[playerGroup];
        if (sellerSquad.length <= MIN_SQUAD && !hasSurplus) continue;
        if (isOnlyGoalkeeper(sellerSquad, player)) continue;
        if (candidate.age > MAX_TRANSFER_AGE) continue;
        if (Math.round(player.value * 0.9) > club.transferBudget) continue;
        if (Math.round(player.salary * 1.05) > wageRoom) continue;

        const seller = state.clubs[candidate.fromClubId];
        const expiring = player.contractUntilSeason <= season.year + 1;
        if (seller && !expiring && club.reputation < seller.reputation - 8) continue;

        eligible.push({ candidate, score: candidateScore(candidate, counts) });
      }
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
      if (seller) {
        const expiring = player.contractUntilSeason <= season.year + 1;
        if (!expiring && club.reputation < seller.reputation - 8) continue;
      }

      club.transferBudget = Math.max(0, club.transferBudget - fee);
      if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

      if (fromClubId !== null) {
        if (player.seasonStats.appearances > 0) {
          const existingIndex = player.clubHistory.findIndex(
            (h) => h.seasonId === season.id && h.clubId === fromClubId,
          );
          const entry = {
            seasonId: season.id,
            clubId: fromClubId,
            appearances: player.seasonStats.appearances,
            goals: player.seasonStats.goals,
            assists: player.seasonStats.assists,
            ratingSum: Math.round(player.seasonStats.ratingSum * 10) / 10,
          };
          if (existingIndex >= 0) {
            player.clubHistory[existingIndex] = entry;
          } else {
            player.clubHistory.push(entry);
          }
        }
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
  fee = 0,
): Transfer {
  return pushTransfer(season, {
    type: 'staff',
    window,
    week,
    staffId: staff.id,
    fromClubId,
    toClubId,
    fee,
    salary: staff.salary,
  }, rng);
}

function findPoachableCoach(
  state: GameState,
  buyerClubId: ClubId,
  staffByClub: Map<ClubId, Staff[]>,
): { coach: Staff; fromClubId: ClubId; fee: number } | null {
  const buyer = state.clubs[buyerClubId];
  if (!buyer) return null;
  const candidates: Array<{ coach: Staff; fromClubId: ClubId; fee: number; score: number }> = [];

  for (const [sellerClubId, staffList] of staffByClub.entries()) {
    if (sellerClubId === buyerClubId) continue;
    const seller = state.clubs[sellerClubId];
    if (!seller || buyer.reputation < seller.reputation + 8) continue;
    const coach = staffList.find((s) => s.role === 'head_coach' && !s.retired);
    if (!coach) continue;
    const fee = Math.round(coach.salary * 1.5);
    if (buyer.transferBudget < fee) continue;
    candidates.push({ coach, fromClubId: sellerClubId, fee, score: staffScore(coach) });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.coach.id.localeCompare(b.coach.id));
  return candidates[0];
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
): void {
  const sellerStaff = staffByClub.get(vacatedClubId) ?? [];
  const assistant = sellerStaff.find((s) => s.role === 'assistant' && !s.retired);
  if (assistant) {
    assistant.role = 'head_coach';
    assistant.clubHistory.push({ seasonId: season.id, clubId: vacatedClubId, role: 'head_coach' });
    return;
  }
  const freeCoach = findFreeStaff(state, season, 'head_coach');
  if (freeCoach) {
    freeCoach.clubId = vacatedClubId;
    freeCoach.clubHistory.push({ seasonId: season.id, clubId: vacatedClubId, role: 'head_coach' });
    removeId(season.freeAgentStaffIds, freeCoach.id);
    sellerStaff.push(freeCoach);
    staffByClub.set(vacatedClubId, sellerStaff);
    transfers.push(recordStaffTransfer(season, freeCoach, null, vacatedClubId, window, week, rng));
    return;
  }
  // Ensure the club is never left without a head coach
  ensureClubStaff(state, rng);
  const updatedStaff = Object.values(state.staff).filter(
    (s) => s.clubId === vacatedClubId && !s.retired,
  );
  staffByClub.set(vacatedClubId, updatedStaff);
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

export function runStaffMarket(
  state: GameState,
  rng: Rng,
  window: TransferWindow,
  weekInput?: number,
): Transfer[] {
  const season = currentSeason(state);
  const week = weekInput ?? windowWeek(season, window);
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

      let candidate: Staff | null = null;
      let fromClubId: ClubId | null = null;
      let fee = 0;

      if (role === 'head_coach' && (state.clubs[clubId]?.reputation ?? 0) >= 65 && rng.chance(0.6)) {
        const poachable = findPoachableCoach(state, clubId, staffByClub);
        if (poachable) {
          candidate = poachable.coach;
          fromClubId = poachable.fromClubId;
          fee = poachable.fee;
        }
      }

      if (!candidate) {
        candidate = findFreeStaff(state, season, role);
      }

      if (!candidate) continue;

      if (fromClubId) {
        const buyer = state.clubs[clubId];
        const seller = state.clubs[fromClubId];
        if (buyer) buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
        if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

        const sellerList = staffByClub.get(fromClubId) ?? [];
        staffByClub.set(fromClubId, sellerList.filter((s) => s.id !== candidate!.id));

        candidate.clubId = clubId;
        candidate.clubHistory.push({ seasonId: season.id, clubId, role });
        staff.push(candidate);
        transfers.push(recordStaffTransfer(season, candidate, fromClubId, clubId, window, week, rng, fee));

        refillVacatedHeadCoach(state, season, fromClubId, staffByClub, transfers, window, week, rng);
      } else {
        candidate.clubId = clubId;
        candidate.clubHistory.push({ seasonId: season.id, clubId, role });
        removeId(season.freeAgentStaffIds, candidate.id);
        staff.push(candidate);
        transfers.push(recordStaffTransfer(season, candidate, null, clubId, window, week, rng));
      }

      if (role === 'head_coach') filledHeadCoach = true;
    }

    if (filledHeadCoach) continue;
    const headCoach = staff.find((member) => member.role === 'head_coach');
    if (!headCoach) continue;

    const replace = window === 'offseason'
      ? rng.chance(0.08)
      : isBottomThree(state, season, clubId) && rng.chance(0.02);
    if (!replace) continue;

    let replacement: Staff | null = null;
    let replacementFromClubId: ClubId | null = null;
    let fee = 0;

    if (window === 'offseason' && (state.clubs[clubId]?.reputation ?? 0) >= 70 && rng.chance(0.5)) {
      const poachable = findPoachableCoach(state, clubId, staffByClub);
      if (poachable && poachable.coach.id !== headCoach.id) {
        replacement = poachable.coach;
        replacementFromClubId = poachable.fromClubId;
        fee = poachable.fee;
      }
    }

    if (!replacement) {
      replacement = findFreeStaff(state, season, 'head_coach');
    }
    if (!replacement || replacement.id === headCoach.id) continue;

    headCoach.clubId = null;
    if (!season.freeAgentStaffIds.includes(headCoach.id)) {
      season.freeAgentStaffIds.push(headCoach.id);
    }
    transfers.push(recordStaffTransfer(season, headCoach, clubId, null, window, week, rng));
    if (replacementFromClubId) {
      const buyer = state.clubs[clubId];
      const seller = state.clubs[replacementFromClubId];
      if (buyer) buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
      if (seller) seller.transferBudget = Math.max(0, seller.transferBudget + fee);

      const sellerList = staffByClub.get(replacementFromClubId) ?? [];
      staffByClub.set(replacementFromClubId, sellerList.filter((s) => s.id !== replacement!.id));

      replacement.clubId = clubId;
      replacement.clubHistory.push({ seasonId: season.id, clubId, role: 'head_coach' });
      staff.push(replacement);
      transfers.push(recordStaffTransfer(season, replacement, replacementFromClubId, clubId, window, week, rng, fee));

      refillVacatedHeadCoach(state, season, replacementFromClubId, staffByClub, transfers, window, week, rng);
    } else {
      replacement.clubId = clubId;
      replacement.clubHistory.push({ seasonId: season.id, clubId, role: 'head_coach' });
      removeId(season.freeAgentStaffIds, replacement.id);
      staff.push(replacement);
      transfers.push(recordStaffTransfer(season, replacement, null, clubId, window, week, rng));
    }

    const updatedClubStaff = (staffByClub.get(clubId) ?? []).filter((s) => s.id !== headCoach.id);
    if (!updatedClubStaff.some((s) => s.id === replacement!.id)) {
      updatedClubStaff.push(replacement);
    }
    staffByClub.set(clubId, updatedClubStaff);
  }

  return transfers;
}
