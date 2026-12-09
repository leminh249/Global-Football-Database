import { describe, expect, it } from 'vitest';
import { makeCompetition, makeGameState, makeSeason } from '../../test/fixtures';
import { INTERNATIONAL_COMPETITIONS } from '../../sim/international';
import { CLUB_WORLD_CUP_COMPETITION } from '../../sim/schedule/clubWorldCup';
import { getCompetitionSeasons } from './competitionSeasons';

function makeSixSeasonGame() {
  const seasons = [2022, 2023, 2024, 2025, 2026, 2027].map((year) =>
    makeSeason({ id: `season:${year}-${String(year + 1).slice(-2)}`, year }),
  );
  const competitions = {
    'competition:eng-premier-league': makeCompetition({
      id: 'competition:eng-premier-league',
      type: 'league',
      countryId: 'country:eng',
      tier: 1,
    }),
    'competition:uefa-champions-league': makeCompetition({
      id: 'competition:uefa-champions-league',
      type: 'continental',
      countryId: null,
      tier: 1,
    }),
    [CLUB_WORLD_CUP_COMPETITION.id]: CLUB_WORLD_CUP_COMPETITION,
    ...Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
  };
  return makeGameState({
    competitions,
    seasons,
    currentSeasonId: seasons[seasons.length - 1].id,
  });
}

describe('getCompetitionSeasons', () => {
  it('returns all seasons for annual leagues and club continental competitions', () => {
    const game = makeSixSeasonGame();
    expect(getCompetitionSeasons(game, game.competitions['competition:eng-premier-league']).map((s) => s.year))
      .toEqual([2027, 2026, 2025, 2024, 2023, 2022]);
    expect(getCompetitionSeasons(game, game.competitions['competition:uefa-champions-league']).map((s) => s.year))
      .toEqual([2027, 2026, 2025, 2024, 2023, 2022]);
  });

  it('filters quadrennial and biennial competitions to only seasons with an actual edition', () => {
    const game = makeSixSeasonGame();
    expect(getCompetitionSeasons(game, game.competitions['competition:fifa-world-cup']).map((s) => s.year))
      .toEqual([2025]);
    expect(getCompetitionSeasons(game, game.competitions['competition:fifa-club-world-cup']).map((s) => s.year))
      .toEqual([2024]);
    expect(getCompetitionSeasons(game, game.competitions['competition:uefa-nations-league']).map((s) => s.year))
      .toEqual([2026, 2024, 2022]);
    expect(getCompetitionSeasons(game, game.competitions['competition:uefa-euro']).map((s) => s.year))
      .toEqual([2027, 2023]);
    expect(getCompetitionSeasons(game, game.competitions['competition:afc-asian-cup']).map((s) => s.year))
      .toEqual([2026, 2022]);
    expect(getCompetitionSeasons(game, game.competitions['competition:caf-afcon']).map((s) => s.year))
      .toEqual([2026, 2024, 2022]);
    expect(getCompetitionSeasons(game, game.competitions['competition:fifa-u20-world-cup']).map((s) => s.year))
      .toEqual([2026, 2024, 2022]);
    expect(getCompetitionSeasons(game, game.competitions['competition:fifa-arab-cup']).map((s) => s.year))
      .toEqual([2025]);
    expect(getCompetitionSeasons(game, game.competitions['competition:aff-championship']).map((s) => s.year))
      .toEqual([2027, 2025, 2023]);
    expect(getCompetitionSeasons(game, game.competitions['competition:wcq-uefa']).map((s) => s.year))
      .toEqual([2027, 2025, 2024, 2023]);
    expect(getCompetitionSeasons(game, game.competitions['competition:wcq-intercontinental-playoff']).map((s) => s.year))
      .toEqual([2025]);
    expect(getCompetitionSeasons(game, game.competitions['competition:u20q-uefa']).map((s) => s.year))
      .toEqual([2027, 2025, 2023, 2022]);
  });

  it('returns an empty list before a periodic competition has reached its first edition', () => {
    const season2022 = makeSeason({ id: 'season:2022-23', year: 2022 });
    const game = makeGameState({
      competitions: {
        [CLUB_WORLD_CUP_COMPETITION.id]: CLUB_WORLD_CUP_COMPETITION,
        ...Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
      },
      seasons: [season2022],
      currentSeasonId: season2022.id,
    });
    expect(getCompetitionSeasons(game, game.competitions['competition:fifa-world-cup'])).toEqual([]);
    expect(getCompetitionSeasons(game, game.competitions['competition:fifa-club-world-cup'])).toEqual([]);
    expect(getCompetitionSeasons(game, game.competitions['competition:uefa-euro'])).toEqual([]);
  });
});
