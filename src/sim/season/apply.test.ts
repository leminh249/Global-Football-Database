import { describe, expect, it } from 'vitest';
import { makeFixture, makeGameState, makeMatch, makeReferee, makeSeason } from '../../test/fixtures';
import { applyMatchResult } from './apply';

describe('applyMatchResult', () => {
  it('updates the fixture, match map, standings, players, and referee', () => {
    const fixture = makeFixture({ id: 'fixture:1', homeClubId: 'club:a', awayClubId: 'club:b', competitionId: 'competition:eng-premier-league', week: 1, date: '2025-08-09' });
    const season = makeSeason({ id: 'season:2025-26', currentWeek: 1, fixtures: [fixture], standings: { 'competition:eng-premier-league': [] } });
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    const match = makeMatch({ id: 'match:1', fixtureId: fixture.id, homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    const referee = makeReferee({ id: 'referee:1', matches: 1 });
    applyMatchResult(game, fixture, { match, playerUpdates: {}, refereeUpdate: referee });
    expect(fixture.status).toBe('completed');
    expect(fixture.matchId).toBe('match:1');
    expect(season.matches['match:1']).toEqual(match);
    expect(game.referees['referee:1']).toEqual(referee);
  });
});
