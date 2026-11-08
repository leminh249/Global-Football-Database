import { describe, expect, it } from 'vitest';
import { currentSeason, getClubYouthPlayers } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { createRng } from '../rng';
import { simulateFixture } from '../season/advance';
import {
  YOUTH_LEAGUE_ID,
  YOUTH_STAGE_WEEKS,
} from './youth';

describe('UEFA Youth League Scheduling and Simulation', () => {
  it('selects 32 U19 teams from UCL clubs and schedules Round of 32 at Week 4', () => {
    const game = createNewGame('youth-test-seed');
    const season = currentSeason(game);

    expect(season.competitionClubs[YOUTH_LEAGUE_ID]).toHaveLength(32);
    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('round_of_32');

    const uclClubs = new Set(season.competitionClubs['competition:uefa-champions-league']);
    for (const clubId of season.competitionClubs[YOUTH_LEAGUE_ID]) {
      expect(uclClubs.has(clubId)).toBe(true);
    }

    const r32Fixtures = season.fixtures.filter(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'round_of_32',
    );
    expect(r32Fixtures).toHaveLength(16);
    for (const fixture of r32Fixtures) {
      expect(fixture.week).toBe(YOUTH_STAGE_WEEKS.round_of_32);
      expect(fixture.leg).toBeNull();
      expect(fixture.status).toBe('scheduled');
    }
  });

  it('exclusively fields U19 players when simulating a Youth League match', () => {
    const game = createNewGame('youth-lineup-seed');
    const season = currentSeason(game);

    const youthFixture = season.fixtures.find(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'round_of_32',
    )!;

    const result = simulateFixture(game, youthFixture, createRng('test-rng'));
    expect(result.match.homeScore).toBeGreaterThanOrEqual(0);
    expect(result.match.awayScore).toBeGreaterThanOrEqual(0);

    const homeYouthPlayerIds = new Set(
      getClubYouthPlayers(game.players, youthFixture.homeClubId).map((p) => p.id),
    );
    const awayYouthPlayerIds = new Set(
      getClubYouthPlayers(game.players, youthFixture.awayClubId).map((p) => p.id),
    );

    // Every player who participated in the match must be from the youth squad
    for (const playerId of result.match.homeLineup.starters) {
      expect(homeYouthPlayerIds.has(playerId)).toBe(true);
      expect(game.players[playerId].squad).toBe('u19');
    }
    for (const playerId of result.match.awayLineup.starters) {
      expect(awayYouthPlayerIds.has(playerId)).toBe(true);
      expect(game.players[playerId].squad).toBe('u19');
    }
  });
});
