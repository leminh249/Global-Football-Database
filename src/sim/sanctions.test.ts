import { describe, expect, it } from 'vitest';
import { SANCTIONED_COUNTRIES } from '../domain/constants';
import { createNewGame } from './generation/world';
import { computeAllConfederationRankings } from './schedule/coefficients';
import { CONFEDERATION_PYRAMIDS } from './schedule/continental';

const RUSSIA = 'country:rus';
const RUSSIA_NT = 'nt:senior:country:rus';
const EUROPEAN_CUPS = [
  'competition:uefa-champions-league',
  'competition:uefa-europa-league',
  'competition:uefa-conference-league',
];

describe('sanctioned nation (Russia)', () => {
  const game = createNewGame('sanctions-test');
  const season = game.seasons.find((s) => s.id === game.currentSeasonId)!;
  const russianClubIds = new Set(
    Object.values(game.clubs).filter((club) => club.countryId === RUSSIA).map((club) => club.id),
  );

  it('keeps an active national team so FIFA ranking and friendlies are unaffected', () => {
    expect(Object.values(game.clubs).some((club) => club.countryId === RUSSIA)).toBe(true);
    expect(game.nationalTeams?.[RUSSIA_NT]?.active).toBe(true);
    expect(game.nationalTeams?.[RUSSIA_NT]?.fifaRank).toBeGreaterThan(0);
  });

  it('gets no UEFA club competition entries', () => {
    for (const competitionId of EUROPEAN_CUPS) {
      const entrants = season.competitionClubs[competitionId] ?? [];
      expect(entrants.some((id) => russianClubIds.has(id))).toBe(false);
    }
  });

  it('is absent from the confederation coefficient table', () => {
    const rankings = computeAllConfederationRankings(game);
    expect(rankings.UEFA.some((row) => row.countryId === RUSSIA)).toBe(false);
  });

  it('is absent from World Cup and Euro fixtures', () => {
    const banned = new Set([RUSSIA_NT, 'nt:u20:country:rus']);
    for (const fixture of season.fixtures) {
      if (fixture.competitionId === 'competition:wcq-uefa' || fixture.competitionId === 'competition:uefa-euro') {
        expect(banned.has(fixture.homeClubId)).toBe(false);
        expect(banned.has(fixture.awayClubId)).toBe(false);
      }
    }
  });

  it('allows every non-sanctioned tier-1 league into a confederation pyramid', () => {
    const pyramidCountries = new Set(CONFEDERATION_PYRAMIDS.flatMap((p) => p.countries));
    const tierOneCountries = Object.values(game.competitions)
      .filter((c) => c.type === 'league' && c.tier === 1 && c.countryId)
      .map((c) => c.countryId!);
    const missing = [...new Set(tierOneCountries)].filter(
      (id) => !SANCTIONED_COUNTRIES.has(id) && !pyramidCountries.has(id),
    );
    expect(missing).toEqual([]);
  });

  it('keeps Russia out of every confederation pyramid', () => {
    for (const pyramid of CONFEDERATION_PYRAMIDS) {
      expect(pyramid.countries).not.toContain(RUSSIA);
    }
  });
});
