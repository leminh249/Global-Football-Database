import { expect, it } from 'vitest';
import { makeClub, makeFixture, makeGameState, makeSeason } from '../../test/fixtures';
import { getFixtureTeamOptions } from './fixtureTeams';

it('uses the selected season roster and fixtures rather than current club membership', () => {
  const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: 'competition:new' });
  const b = makeClub({ id: 'club:b', name: 'Beta' });
  const c = makeClub({ id: 'club:c', name: 'Gamma' });
  const game = makeGameState({ clubs: { [a.id]: a, [b.id]: b, [c.id]: c } });
  const season = makeSeason({
    competitionClubs: { old: [a.id], other: [c.id] },
    fixtures: [makeFixture({ competitionId: 'old', homeClubId: a.id, awayClubId: b.id })],
  });
  expect(getFixtureTeamOptions(game, season, 'old').map((option) => option.value)).toEqual([a.id, b.id]);
  expect(getFixtureTeamOptions(game, season).map((option) => option.value)).toEqual([a.id, b.id, c.id]);
});
