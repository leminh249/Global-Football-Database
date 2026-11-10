import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { executePlayerTransfer, executeStaffTransfer } from './manual';

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const clubA = makeClub({
  id: 'club:a',
  name: 'Club A',
  competitionId: competition.id,
  transferBudget: 50_000_000,
  wageBudget: 5_000_000,
});
const clubB = makeClub({
  id: 'club:b',
  name: 'Club B',
  competitionId: competition.id,
  transferBudget: 10_000_000,
  wageBudget: 2_000_000,
});

function createTestGame() {
  const player = makePlayer({
    id: 'player:star',
    clubId: clubA.id,
    value: 20_000_000,
    salary: 100_000,
    seasonStats: {
      appearances: 15,
      goals: 8,
      assists: 4,
      yellowCards: 2,
      redCards: 0,
      minutes: 1200,
      ratingSum: 108,
    },
    clubHistory: [
      { seasonId: 'season:2024-25', clubId: clubA.id, appearances: 30, goals: 15, assists: 8, ratingSum: 220 },
    ],
    transferHistory: [],
  });

  const coachA = makeStaff({
    id: 'staff:coach-a',
    clubId: clubA.id,
    role: 'head_coach',
    salary: 200_000,
  });
  const asstA = makeStaff({
    id: 'staff:asst-a',
    clubId: clubA.id,
    role: 'assistant',
    salary: 80_000,
  });
  const coachB = makeStaff({
    id: 'staff:coach-b',
    clubId: clubB.id,
    role: 'head_coach',
    salary: 120_000,
  });

  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 19,
    phase: 'regular',
    competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
  });

  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [clubA.id]: structuredClone(clubA), [clubB.id]: structuredClone(clubB) },
    players: { [player.id]: player },
    staff: { [coachA.id]: coachA, [asstA.id]: asstA, [coachB.id]: coachB },
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('manual transfers', () => {
  describe('executePlayerTransfer', () => {
    it('transfers a player from Club A to Club B with fee and salary updates', () => {
      const game = createTestGame();
      const transfer = executePlayerTransfer(game, {
        playerId: 'player:star',
        toClubId: clubB.id,
        fee: 8_000_000,
        salary: 150_000,
        contractYears: 3,
      });

      expect(transfer.type).toBe('player');
      expect(transfer.fromClubId).toBe(clubA.id);
      expect(transfer.toClubId).toBe(clubB.id);
      expect(transfer.fee).toBe(8_000_000);
      expect(transfer.salary).toBe(150_000);

      // Budgets updated
      expect(game.clubs[clubB.id].transferBudget).toBe(2_000_000);
      expect(game.clubs[clubA.id].transferBudget).toBe(58_000_000);

      // Player state updated
      const player = game.players['player:star'];
      expect(player.clubId).toBe(clubB.id);
      expect(player.salary).toBe(150_000);
      expect(player.contractUntilSeason).toBe(2028);

      // Midseason stats snapshotted into clubHistory under Club A
      const oldClubHistory = player.clubHistory.find((h) => h.seasonId === 'season:2025-26' && h.clubId === clubA.id);
      expect(oldClubHistory).toBeDefined();
      expect(oldClubHistory?.appearances).toBe(15);
      expect(oldClubHistory?.goals).toBe(8);

      // Reset seasonStats for new club
      expect(player.seasonStats.appearances).toBe(0);
      expect(player.seasonStats.goals).toBe(0);

      // Transfer histories recorded
      expect(game.seasons[0].transfers).toContainEqual(transfer);
      expect(player.transferHistory).toContainEqual(expect.objectContaining({
        fromClubId: clubA.id,
        toClubId: clubB.id,
        fee: 8_000_000,
      }));
    });

    it('throws error when fee exceeds buyer transfer budget', () => {
      const game = createTestGame();
      expect(() => {
        executePlayerTransfer(game, {
          playerId: 'player:star',
          toClubId: clubB.id,
          fee: 25_000_000, // Club B only has 10_000_000
          salary: 100_000,
          contractYears: 3,
        });
      }).toThrow(/cannot afford transfer fee/i);
    });
  });

  describe('executeStaffTransfer', () => {
    it('transfers head coach, compensates former club, and maintains head coach invariant', () => {
      const game = createTestGame();
      const transfer = executeStaffTransfer(game, {
        staffId: 'staff:coach-a',
        toClubId: clubB.id,
        fee: 500_000,
        salary: 250_000,
        contractYears: 2,
      });

      expect(transfer.type).toBe('staff');
      expect(transfer.fromClubId).toBe(clubA.id);
      expect(transfer.toClubId).toBe(clubB.id);
      expect(transfer.fee).toBe(500_000);

      // Coach A is now at Club B
      expect(game.staff['staff:coach-a'].clubId).toBe(clubB.id);

      // Former Club B head coach is displaced to free agency
      expect(game.staff['staff:coach-b'].clubId).toBeNull();
      expect(game.seasons[0].freeAgentStaffIds).toContain('staff:coach-b');

      // Former Club A promoted assistant to head coach (or filled vacancy)
      const clubACoaches = Object.values(game.staff).filter((s) => s.clubId === clubA.id && s.role === 'head_coach');
      expect(clubACoaches).toHaveLength(1);
      expect(clubACoaches[0].id).toBe('staff:asst-a');
    });

    it('generates an emergency coach when former club has neither assistant nor free coach', () => {
      const game = createTestGame();
      // Remove assistant coach from Club A
      delete game.staff['staff:asst-a'];
      game.seasons[0].freeAgentStaffIds = [];

      executeStaffTransfer(game, {
        staffId: 'staff:coach-a',
        toClubId: clubB.id,
        fee: 500_000,
        salary: 250_000,
        contractYears: 2,
      });

      // Club A must still have a head coach
      const clubACoaches = Object.values(game.staff).filter(
        (s) => s.clubId === clubA.id && s.role === 'head_coach' && !s.retired,
      );
      expect(clubACoaches.length).toBeGreaterThanOrEqual(1);
    });
  });
});
