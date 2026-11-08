import { describe, expect, it } from 'vitest';
import { currentSeason } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { advanceWeek } from '../season/advance';
import { getChampion } from '../../features/queries';
import { ALL_SUPER_CUPS } from './supercup';

describe('Super Cups Scheduling and Simulation', () => {
  it('schedules exactly 6 super cup finals in Week 1 for Season 1', () => {
    const game = createNewGame('supercup-test-seed');
    const season = currentSeason(game);

    for (const cupId of ALL_SUPER_CUPS) {
      if (!game.competitions[cupId]) continue;
      const fixtures = season.fixtures.filter((f) => f.competitionId === cupId);
      expect(fixtures).toHaveLength(1);
      const final = fixtures[0];
      expect(final.week).toBe(1);
      expect(final.stage).toBe('final');
      expect(final.leg).toBeNull();
      expect(final.status).toBe('scheduled');
      expect(season.competitionClubs[cupId]).toHaveLength(2);
      expect(season.continentalStages[cupId]).toBe('final');
    }
  });

  it('matches real-world inaugural participants in Season 1', () => {
    const game = createNewGame('supercup-test-seed');
    const season = currentSeason(game);

    const communityShield = season.fixtures.find((f) => f.competitionId === 'competition:eng-community-shield')!;
    expect([communityShield.homeClubId, communityShield.awayClubId].sort()).toEqual([
      'club:eng-manchester-city',
      'club:eng-manchester-united',
    ].sort());

    const supercopa = season.fixtures.find((f) => f.competitionId === 'competition:esp-supercopa')!;
    expect([supercopa.homeClubId, supercopa.awayClubId].sort()).toEqual([
      'club:esp-athletic-club',
      'club:esp-real-madrid',
    ].sort());

    const dfbSupercup = season.fixtures.find((f) => f.competitionId === 'competition:ger-supercup')!;
    expect([dfbSupercup.homeClubId, dfbSupercup.awayClubId].sort()).toEqual([
      'club:ger-bayer-leverkusen',
      'club:ger-vfb-stuttgart',
    ].sort());

    const supercoppa = season.fixtures.find((f) => f.competitionId === 'competition:ita-supercoppa')!;
    expect([supercoppa.homeClubId, supercoppa.awayClubId].sort()).toEqual([
      'club:ita-inter',
      'club:ita-juventus',
    ].sort());

    const trophee = season.fixtures.find((f) => f.competitionId === 'competition:fra-trophee-des-champions')!;
    expect([trophee.homeClubId, trophee.awayClubId].sort()).toEqual([
      'club:fra-monaco',
      'club:fra-paris-saint-germain',
    ].sort());

    const uefaSuperCup = season.fixtures.find((f) => f.competitionId === 'competition:uefa-super-cup')!;
    expect([uefaSuperCup.homeClubId, uefaSuperCup.awayClubId].sort()).toEqual([
      'club:esp-real-madrid',
      'club:ita-atalanta',
    ].sort());
  });

  it('produces a winner and marks competition complete after week 1 is simulated', () => {
    const game = createNewGame('supercup-sim-seed');
    advanceWeek(game);
    const season = game.seasons[0];

    for (const cupId of ALL_SUPER_CUPS) {
      if (!game.competitions[cupId]) continue;
      expect(season.continentalStages[cupId]).toBe('complete');
      const champion = getChampion(game, season.id, cupId);
      expect(champion).not.toBeNull();
      expect(season.competitionClubs[cupId]).toContain(champion);
    }
  }, 60_000);
});
