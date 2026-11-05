import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { createRng } from '../rng';
import { releasePlayer, runStaffMarket, runTransferWeek } from './ai';

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const clubA = makeClub({ id: 'club:a', name: 'A', competitionId: competition.id, transferBudget: 10_000_000, wageBudget: 10_000_000 });
const clubB = makeClub({ id: 'club:b', name: 'B', competitionId: competition.id, transferBudget: 10_000_000, wageBudget: 10_000_000 });

function squad(clubId: string, count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => makePlayer({
    id: `player:${prefix}-${index}`,
    clubId,
    position: index < 2 ? 'GK' : index % 3 === 0 ? 'CB' : index % 3 === 1 ? 'CM' : 'ST',
    value: 1_000_000,
    salary: 100_000,
    contractUntilSeason: 2028,
  }));
}

function gameWith(countA: number, countB: number, freeAgents = 0) {
  const a = squad(clubA.id, countA, 'a');
  const b = squad(clubB.id, countB, 'b');
  const free = Array.from({ length: freeAgents }, (_, index) => makePlayer({
    id: `player:free-${index}`,
    clubId: null,
    position: 'ST',
    value: 500_000,
    salary: 50_000,
    contractUntilSeason: 2028,
  }));
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
    freeAgentPlayerIds: free.map((player) => player.id),
  });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [clubA.id]: structuredClone(clubA), [clubB.id]: structuredClone(clubB) },
    players: Object.fromEntries([...a, ...b, ...free].map((player) => [player.id, player])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('runTransferWeek', () => {
  it('signs a free agent for a club below the 22-player floor without going negative', () => {
    const game = gameWith(21, 22, 1);
    const transfers = runTransferWeek({ state: game, window: 'midseason', week: 18, rng: createRng('transfer-1') });
    const aPlayers = Object.values(game.players).filter((player) => player.clubId === clubA.id);
    expect(aPlayers.length).toBeGreaterThanOrEqual(22);
    expect(game.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(Object.values(game.players).filter((player) => player.clubId === null)).toHaveLength(0);
    expect(transfers.some((transfer) => transfer.playerId && transfer.toClubId === clubA.id)).toBe(true);
  });

  it('releases a surplus player down to 26 and never lets a club go negative', () => {
    const game = gameWith(27, 22, 0);
    const transfers = runTransferWeek({ state: game, window: 'offseason', week: 1, rng: createRng('transfer-2') });
    expect(Object.values(game.players).filter((player) => player.clubId === clubA.id).length).toBeLessThanOrEqual(26);
    expect(game.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(transfers.some((transfer) => transfer.toClubId === null)).toBe(true);
  });

  it('does not spend more than the budget and is deterministic', () => {
    const a = gameWith(21, 22, 1);
    const b = structuredClone(a);
    a.clubs[clubA.id] = { ...a.clubs[clubA.id], transferBudget: 0 };
    b.clubs[clubA.id] = { ...b.clubs[clubA.id], transferBudget: 0 };
    runTransferWeek({ state: a, window: 'midseason', week: 18, rng: createRng('transfer-3') });
    runTransferWeek({ state: b, window: 'midseason', week: 18, rng: createRng('transfer-3') });
    expect(a.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(a.seasons[0].transfers).toEqual(b.seasons[0].transfers);
  });
});

describe('releasePlayer', () => {
  it('moves a player to free agency once and records the transfer', () => {
    const game = gameWith(27, 22, 0);
    const player = Object.values(game.players).find((candidate) => candidate.clubId === clubA.id)!;
    releasePlayer(game, player.id);
    releasePlayer(game, player.id);
    expect(game.players[player.id].clubId).toBeNull();
    expect(game.seasons[0].freeAgentPlayerIds.filter((id) => id === player.id)).toHaveLength(1);
    expect(game.seasons[0].transfers).toHaveLength(1);
    expect(game.seasons[0].transfers[0]).toMatchObject({
      type: 'player',
      playerId: player.id,
      fromClubId: clubA.id,
      toClubId: null,
      fee: 0,
      salary: 0,
    });
  });
});

describe('runStaffMarket', () => {
  it('signs a missing head coach from the free-agent staff pool', () => {
    const game = gameWith(22, 22, 0);
    const coach = makeStaff({ id: 'staff:free-coach', clubId: null, role: 'head_coach', salary: 500_000 });
    game.staff[coach.id] = coach;
    game.seasons[0].freeAgentStaffIds = [coach.id];

    const transfers = runStaffMarket(game, createRng('staff-market'), 'midseason');

    expect(game.staff[coach.id].clubId).toBe(clubA.id);
    expect(game.seasons[0].freeAgentStaffIds).not.toContain(coach.id);
    expect(transfers.some((transfer) => (
      transfer.type === 'staff'
      && transfer.staffId === coach.id
      && transfer.fromClubId === null
      && transfer.toClubId === clubA.id
    ))).toBe(true);
  });
});
