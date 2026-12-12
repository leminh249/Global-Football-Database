import { describe, expect, it } from 'vitest';
import { loadCompetitions } from '../../data/seedData';
import { currentSeason } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { advanceWeek } from '../season/advance';
import { getChampion } from '../../features/queries';
import {
  ALL_SUPER_CUPS,
  DOMESTIC_SUPER_CUPS,
  initializeSuperCups,
  SUPER_CUP_CUPS,
  SUPER_CUP_LEAGUES,
} from './supercup';
import { createRng } from '../rng';

describe('Super Cups Scheduling and Simulation', () => {
  it('loads all 666 competitions with correct type and tier distributions', () => {
    const competitions = loadCompetitions();
    expect(competitions).toHaveLength(666);
    expect(new Set(competitions.map((c) => c.id)).size).toBe(666);

    const leagues = competitions.filter((c) => c.type === 'league');
    expect(leagues).toHaveLength(317);
    expect(leagues.filter((c) => c.tier === 1)).toHaveLength(211);
    expect(leagues.filter((c) => c.tier === 2)).toHaveLength(106);

    const cups = competitions.filter((c) => c.type === 'cup' || c.type === 'domestic_cup');
    expect(cups).toHaveLength(211);

    const superCups = competitions.filter((c) => c.type === 'domestic_super_cup');
    expect(superCups).toHaveLength(107);

    const continental = competitions.filter((c) => c.type === 'continental');
    expect(continental).toHaveLength(19);

    const continentalSuperCups = competitions.filter((c) => c.type === 'continental_super_cup');
    expect(continentalSuperCups).toHaveLength(6);

    const youth = competitions.filter((c) => c.type === 'youth');
    expect(youth).toHaveLength(6);
  });

  it('contains all 107 domestic super cups with valid league and cup mappings', () => {
    expect(DOMESTIC_SUPER_CUPS).toHaveLength(107);
    expect(new Set(DOMESTIC_SUPER_CUPS).size).toBe(107);
    expect(Object.keys(SUPER_CUP_LEAGUES)).toHaveLength(107);
    expect(Object.keys(SUPER_CUP_CUPS)).toHaveLength(107);

    const competitions = new Map(loadCompetitions().map((c) => [c.id, c]));

    for (const cupId of DOMESTIC_SUPER_CUPS) {
      const leagueId = SUPER_CUP_LEAGUES[cupId];
      const cupCompId = SUPER_CUP_CUPS[cupId];

      expect(leagueId, `League ID for ${cupId}`).toBeDefined();
      expect(leagueId, `League format for ${cupId}`).toMatch(/^competition:[a-z0-9-]+$/);
      expect(competitions.get(leagueId)?.type, `League type for ${leagueId}`).toBe('league');

      expect(cupCompId, `Cup ID for ${cupId}`).toBeDefined();
      expect(cupCompId, `Cup format for ${cupId}`).toMatch(/^competition:[a-z0-9-]+$/);
      expect(['cup', 'domestic_cup']).toContain(competitions.get(cupCompId)?.type);
    }
  });
  it('schedules exactly 6 super cup finals in Week 1 for Season 1', () => {
    const game = createNewGame('supercup-test-seed');
    const season = currentSeason(game);

    for (const cupId of ALL_SUPER_CUPS) {
      if (!game.competitions[cupId]) continue;
      if (!season.competitionClubs[cupId]?.length) continue;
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

  it('selectively randomizes Season 1 super cup contenders from top-tier clubs across seeds', () => {
    const pairs = new Set<string>();
    for (const seed of ['supercup-seed-a', 'supercup-seed-b', 'supercup-seed-c', 'supercup-seed-d', 'supercup-seed-e']) {
      const game = createNewGame(seed);
      const season = currentSeason(game);
      const communityShield = season.fixtures.find((f) => f.competitionId === 'competition:eng-community-shield')!;
      expect(communityShield).toBeDefined();
      expect(communityShield.homeClubId).not.toBe(communityShield.awayClubId);

      const engTop6 = Object.values(game.clubs)
        .filter((c) => c.countryId === 'country:eng' && c.tier === 1)
        .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id))
        .slice(0, 6)
        .map((c) => c.id);
      expect(engTop6).toContain(communityShield.homeClubId);
      expect(engTop6).toContain(communityShield.awayClubId);
      pairs.add([communityShield.homeClubId, communityShield.awayClubId].sort().join(':'));

      const uefaSuperCup = season.fixtures.find((f) => f.competitionId === 'competition:uefa-super-cup')!;
      expect(uefaSuperCup).toBeDefined();
      expect(uefaSuperCup.homeClubId).not.toBe(uefaSuperCup.awayClubId);
    }
    expect(pairs.size).toBeGreaterThan(1);
  }, 120_000);

  it('produces a winner and marks competition complete after week 1 is simulated', () => {
    const game = createNewGame('supercup-sim-seed');
    advanceWeek(game);
    const season = game.seasons[0];

    for (const cupId of ALL_SUPER_CUPS) {
      if (!game.competitions[cupId]) continue;
      if (!season.competitionClubs[cupId]?.length) continue;
      expect(season.continentalStages[cupId]).toBe('complete');
      const champion = getChampion(game, season.id, cupId);
      expect(champion).not.toBeNull();
      expect(season.competitionClubs[cupId]).toContain(champion);
    }
  }, 60_000);

  it('skips a super cup when fallback or previous participants are deleted instead of selecting non-existent clubs', () => {
    const game = createNewGame('supercup-deleted-fallback');
    const prevSeason = currentSeason(game);

    // Delete all English clubs and the hardcoded fallback clubs
    for (const [clubId, club] of Object.entries(game.clubs)) {
      if (
        club.countryId === 'country:eng'
        || clubId === 'club:esp-real-madrid'
        || clubId === 'club:ita-atalanta'
      ) {
        delete game.clubs[clubId];
      }
    }

    const nextSeason = {
      ...structuredClone(prevSeason),
      id: 'season:2026-27',
      year: 2026,
      currentWeek: 1,
      fixtures: [] as typeof prevSeason.fixtures,
      matches: {} as typeof prevSeason.matches,
      standings: {} as typeof prevSeason.standings,
      competitionClubs: {} as typeof prevSeason.competitionClubs,
      continentalStages: {} as typeof prevSeason.continentalStages,
    };
    game.seasons.push(nextSeason);
    game.currentSeasonId = nextSeason.id;

    expect(() => initializeSuperCups(game, createRng('supercup-next'), prevSeason)).not.toThrow();
    expect(nextSeason.competitionClubs['competition:eng-community-shield']).toBeUndefined();
    expect(
      nextSeason.fixtures.filter((f) => f.competitionId === 'competition:eng-community-shield'),
    ).toHaveLength(0);
    for (const fixture of nextSeason.fixtures) {
      expect(game.clubs[fixture.homeClubId]).toBeDefined();
      expect(game.clubs[fixture.awayClubId]).toBeDefined();
      expect(fixture.homeClubId).not.toBe(fixture.awayClubId);
    }
  });
});
