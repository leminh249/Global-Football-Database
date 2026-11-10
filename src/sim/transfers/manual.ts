import { currentSeason } from '../../domain/selectors';
import type { ClubId, GameState, PlayerId, StaffId, Transfer, TransferWindow } from '../../domain/types';
import { createRng } from '../rng';
import { ensureClubStaff } from '../season/lifecycle';

export interface ExecutePlayerTransferInput {
  playerId: PlayerId;
  toClubId: ClubId;
  fee: number;
  salary: number;
  contractYears: number;
}

export interface ExecuteStaffTransferInput {
  staffId: StaffId;
  toClubId: ClubId;
  fee: number;
  salary: number;
  contractYears: number;
}

function removeId(ids: string[], id: string): void {
  const index = ids.indexOf(id);
  if (index >= 0) ids.splice(index, 1);
}

function nextTransferId(
  seasonId: string,
  week: number,
  subjectId: string,
  toClubId: ClubId | null,
  existingTransfers: Transfer[],
): string {
  const base = `transfer:${seasonId}:${week}:${subjectId}:${toClubId ?? 'free'}`;
  if (!existingTransfers.some((t) => t.id === base)) return base;
  let counter = 1;
  while (existingTransfers.some((t) => t.id === `${base}:${counter}`)) {
    counter += 1;
  }
  return `${base}:${counter}`;
}

export function executePlayerTransfer(
  state: GameState,
  input: ExecutePlayerTransferInput,
): Transfer {
  const { playerId, toClubId, fee, salary, contractYears } = input;
  const player = state.players[playerId];
  if (!player) throw new Error(`Player ${playerId} not found`);
  const buyer = state.clubs[toClubId];
  if (!buyer) throw new Error(`Target club ${toClubId} not found`);

  if (fee > buyer.transferBudget) {
    throw new Error(
      `Target club ${buyer.name} cannot afford transfer fee of ${fee} (budget: ${buyer.transferBudget})`,
    );
  }

  const season = currentSeason(state);
  const window: TransferWindow = season.phase === 'offseason' ? 'offseason' : 'midseason';
  const week = Math.max(1, season.phase === 'offseason' ? season.offseasonWeek : season.currentWeek);
  const fromClubId = player.clubId;

  // Adjust budgets
  buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
  if (fromClubId && state.clubs[fromClubId]) {
    state.clubs[fromClubId].transferBudget += fee;
  }

  // If midseason and player had appearances at former club, snapshot into clubHistory
  if (fromClubId && player.seasonStats.appearances > 0) {
    const existingIndex = player.clubHistory.findIndex((h) => h.seasonId === season.id && h.clubId === fromClubId);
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

  // Reset seasonStats for the new club
  player.seasonStats = {
    appearances: 0,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    minutes: 0,
    ratingSum: 0,
  };

  if (fromClubId === null) {
    removeId(season.freeAgentPlayerIds, player.id);
  }

  player.clubId = toClubId;
  player.salary = salary;
  player.contractUntilSeason = season.year + contractYears;

  const transfer: Transfer = {
    id: nextTransferId(season.id, week, player.id, toClubId, season.transfers),
    seasonId: season.id,
    type: 'player',
    window,
    week,
    playerId: player.id,
    fromClubId,
    toClubId,
    fee,
    salary,
  };

  season.transfers.push(transfer);
  player.transferHistory.push({
    transferId: transfer.id,
    seasonId: season.id,
    fromClubId,
    toClubId,
    fee,
  });

  state.updatedAt = new Date().toISOString();
  return transfer;
}

export function executeStaffTransfer(
  state: GameState,
  input: ExecuteStaffTransferInput,
): Transfer {
  const { staffId, toClubId, fee, salary, contractYears } = input;
  const staff = state.staff[staffId];
  if (!staff) throw new Error(`Staff member ${staffId} not found`);
  const buyer = state.clubs[toClubId];
  if (!buyer) throw new Error(`Target club ${toClubId} not found`);

  if (fee > buyer.transferBudget) {
    throw new Error(
      `Target club ${buyer.name} cannot afford transfer fee of ${fee} (budget: ${buyer.transferBudget})`,
    );
  }

  const season = currentSeason(state);
  const window: TransferWindow = season.phase === 'offseason' ? 'offseason' : 'midseason';
  const week = Math.max(1, season.phase === 'offseason' ? season.offseasonWeek : season.currentWeek);
  const fromClubId = staff.clubId;

  // Adjust budgets
  if (fee > 0) {
    buyer.transferBudget = Math.max(0, buyer.transferBudget - fee);
    if (fromClubId && state.clubs[fromClubId]) {
      state.clubs[fromClubId].transferBudget += fee;
    }
  }

  // If head coach: handle displaced coach at buyer club
  if (staff.role === 'head_coach') {
    const incumbent = Object.values(state.staff).find((s) => s.clubId === toClubId && s.role === 'head_coach' && s.id !== staff.id);
    if (incumbent) {
      incumbent.clubId = null;
      if (!season.freeAgentStaffIds.includes(incumbent.id)) {
        season.freeAgentStaffIds.push(incumbent.id);
      }
      season.transfers.push({
        id: nextTransferId(season.id, week, incumbent.id, null, season.transfers),
        seasonId: season.id,
        type: 'staff',
        window,
        week,
        staffId: incumbent.id,
        fromClubId: toClubId,
        toClubId: null,
        fee: 0,
        salary: 0,
      });
    }

    // If former club is now missing a head coach, promote assistant or hire free coach
    if (fromClubId) {
      const assistant = Object.values(state.staff).find((s) => s.clubId === fromClubId && s.role === 'assistant' && !s.retired);
      if (assistant) {
        assistant.role = 'head_coach';
        assistant.clubHistory.push({ seasonId: season.id, clubId: fromClubId, role: 'head_coach' });
      } else {
        const freeCoach = season.freeAgentStaffIds
          .map((id) => state.staff[id])
          .find((s) => s && s.role === 'head_coach' && !s.retired && s.clubId === null);
        if (freeCoach) {
          freeCoach.clubId = fromClubId;
          freeCoach.clubHistory.push({ seasonId: season.id, clubId: fromClubId, role: 'head_coach' });
          removeId(season.freeAgentStaffIds, freeCoach.id);
        } else {
          ensureClubStaff(state, createRng(`staff-refill:${season.id}:${week}:${fromClubId}`));
        }
      }
    }
  }

  if (fromClubId === null) {
    removeId(season.freeAgentStaffIds, staff.id);
  }

  staff.clubId = toClubId;
  staff.salary = salary;
  staff.contractUntilSeason = season.year + contractYears;
  staff.clubHistory.push({ seasonId: season.id, clubId: toClubId, role: staff.role });

  const transfer: Transfer = {
    id: nextTransferId(season.id, week, staff.id, toClubId, season.transfers),
    seasonId: season.id,
    type: 'staff',
    window,
    week,
    staffId: staff.id,
    fromClubId,
    toClubId,
    fee,
    salary,
  };

  season.transfers.push(transfer);
  state.updatedAt = new Date().toISOString();
  return transfer;
}
