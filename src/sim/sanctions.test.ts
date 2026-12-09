import { describe, expect, it } from 'vitest';
import { SANCTIONED_COUNTRIES } from '../domain/constants';
import { createNewGame } from './generation/world';
import { initializeWorldCupQualifiersForSeason } from './international/qualifiers';
import { createRng } from './rng';
import { computeAllConfederationRankings } from './schedule/coefficients';
import { CONFEDERATION_PYRAMIDS } from './schedule/continental';

const RUSSIA = 'country:rus';
const RUSSIA_NT = 'nt:senior:country:rus';
const EUROPEAN_CUPS = [
  'competition:uefa-champions-league',
  'competition:uefa-europa-league',
  'competition:uefa-conference-league',
];

describe('Russia international and UEFA club eligibility', () => {
  const game = createNewGame('russia-reinstated-test');
  const season = game.seasons.find((s) => s.id === game.currentSeasonId)!;
  const russianClubIds = new Set(
    Object.values(game.clubs).filter((club) => club.countryId === RUSSIA).map((club) => club.id),
  );

  it('is no longer sanctioned and keeps an active national team with FIFA ranking', () => {
    expect(SANCTIONED_COUNTRIES.has(RUSSIA)).toBe(false);
    expect(Object.values(game.clubs).some((club) => club.countryId === RUSSIA)).toBe(true);
    expect(game.nationalTeams?.[RUSSIA_NT]?.active).toBe(true);
    expect(game.nationalTeams?.[RUSSIA_NT]?.fifaRank).toBeGreaterThan(0);
  });

  it('places Russian clubs into UEFA C1/C2/C3 competitions according to UEFA coefficient slots', () => {
    const uefaRankings = computeAllConfederationRankings(game).UEFA;
    const russiaRow = uefaRankings.find((row) => row.countryId === RUSSIA);
    expect(russiaRow).toBeDefined();
    const expectedSlots = russiaRow!.slots.c1Direct + russiaRow!.slots.c1Qual
      + russiaRow!.slots.c2Direct + russiaRow!.slots.c2Qual
      + russiaRow!.slots.c3Direct + russiaRow!.slots.c3Qual;
    expect(expectedSlots).toBeGreaterThan(0);

    const enteredRussianClubs = EUROPEAN_CUPS.flatMap((competitionId) =>
      (season.competitionClubs[competitionId] ?? []).filter((id) => russianClubIds.has(id)),
    );
    expect(enteredRussianClubs.length).toBeGreaterThan(0);
  });

  it('includes Russia in UEFA Nations League (2022/23) and UEFA World Cup qualifying fixtures (2023/24)', () => {
    const russiaNlFixtures = season.fixtures.filter(
      (fixture) =>
        fixture.competitionId === 'competition:uefa-nations-league'
        && (fixture.homeClubId === RUSSIA_NT || fixture.awayClubId === RUSSIA_NT),
    );
    expect(russiaNlFixtures.length).toBeGreaterThan(0);

    const wcqSeason = structuredClone(season);
    wcqSeason.id = 'season:2023-24';
    wcqSeason.year = 2023;
    wcqSeason.fixtures = [];
    const wcqState = { ...game, seasons: [...game.seasons, wcqSeason], currentSeasonId: wcqSeason.id };
    initializeWorldCupQualifiersForSeason(wcqState, wcqSeason, createRng('russia-wcq'));
    const russiaWcqFixtures = wcqSeason.fixtures.filter(
      (fixture) =>
        fixture.competitionId === 'competition:wcq-uefa'
        && (fixture.homeClubId === RUSSIA_NT || fixture.awayClubId === RUSSIA_NT),
    );
    expect(russiaWcqFixtures.length).toBeGreaterThan(0);
  });

  it('includes every tier-1 league (including Russia) in a confederation pyramid', () => {
    const pyramidCountries = new Set(CONFEDERATION_PYRAMIDS.flatMap((p) => p.countries));
    const uefaPyramid = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'UEFA')!;
    expect(uefaPyramid.countries).toContain(RUSSIA);
    const tierOneCountries = Object.values(game.competitions)
      .filter((c) => c.type === 'league' && c.tier === 1 && c.countryId)
      .map((c) => c.countryId!);
    const missing = [...new Set(tierOneCountries)].filter(
      (id) => !SANCTIONED_COUNTRIES.has(id) && !pyramidCountries.has(id),
    );
    expect(missing).toEqual([]);
  });
});
