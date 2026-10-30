import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './assets-manifest.json';
import { loadClubs, loadCompetitions } from './seedData';
import type { Competition } from '../domain/types';

const publicPath = (assetPath: string) => resolve(process.cwd(), 'public', assetPath.replace(/^\//, ''));

describe('club seed data', () => {
  it('has 12 competitions and 198 clubs', () => {
    expect(loadCompetitions()).toHaveLength(12);
    const clubs = loadClubs();
    expect(clubs).toHaveLength(198);
    expect(new Set(clubs.map((c) => c.id)).size).toBe(198);
    expect(clubs.filter((c) => c.tier === 1)).toHaveLength(96);
    expect(clubs.filter((c) => c.tier === 2)).toHaveLength(102);
  });

  it('matches the required league sizes', () => {
    const clubs = loadClubs();
    const count = (id: string) => clubs.filter((c) => c.competitionId === id).length;
    expect(count('competition:eng-premier-league')).toBe(20);
    expect(count('competition:eng-championship')).toBe(24);
    expect(count('competition:esp-la-liga')).toBe(20);
    expect(count('competition:esp-laliga-hypermotion')).toBe(22);
    expect(count('competition:ita-serie-a')).toBe(20);
    expect(count('competition:ita-serie-b')).toBe(20);
    expect(count('competition:ger-bundesliga')).toBe(18);
    expect(count('competition:ger-2-bundesliga')).toBe(18);
    expect(count('competition:fra-ligue-1')).toBe(18);
    expect(count('competition:fra-ligue-2')).toBe(18);
  });

  it('gives every club the tier of its competition', () => {
    const competitions = new Map(loadCompetitions().map((c) => [c.id, c.tier]));
    for (const club of loadClubs()) {
      expect(club.tier, club.id).toBe(competitions.get(club.competitionId));
    }
  });
});

describe('competition seed data', () => {
  const competitions = loadCompetitions();

  it('contains all 12 expected competitions with correct sizes and formats', () => {
    const expected: Record<string, { name: string; teamCount: number; type: Competition['type']; countryId: string | null; tier: Competition['tier']; format: Competition['format'] }> = {
      'competition:eng-premier-league': { name: 'Premier League', teamCount: 20, type: 'league', countryId: 'country:eng', tier: 1, format: 'double_round_robin' },
      'competition:eng-championship': { name: 'Championship', teamCount: 24, type: 'league', countryId: 'country:eng', tier: 2, format: 'double_round_robin' },
      'competition:esp-la-liga': { name: 'La Liga', teamCount: 20, type: 'league', countryId: 'country:esp', tier: 1, format: 'double_round_robin' },
      'competition:esp-laliga-hypermotion': { name: 'LaLiga Hypermotion', teamCount: 22, type: 'league', countryId: 'country:esp', tier: 2, format: 'double_round_robin' },
      'competition:ita-serie-a': { name: 'Serie A', teamCount: 20, type: 'league', countryId: 'country:ita', tier: 1, format: 'double_round_robin' },
      'competition:ita-serie-b': { name: 'Serie B', teamCount: 20, type: 'league', countryId: 'country:ita', tier: 2, format: 'double_round_robin' },
      'competition:ger-bundesliga': { name: 'Bundesliga', teamCount: 18, type: 'league', countryId: 'country:ger', tier: 1, format: 'double_round_robin' },
      'competition:ger-2-bundesliga': { name: '2. Bundesliga', teamCount: 18, type: 'league', countryId: 'country:ger', tier: 2, format: 'double_round_robin' },
      'competition:fra-ligue-1': { name: 'Ligue 1', teamCount: 18, type: 'league', countryId: 'country:fra', tier: 1, format: 'double_round_robin' },
      'competition:fra-ligue-2': { name: 'Ligue 2', teamCount: 18, type: 'league', countryId: 'country:fra', tier: 2, format: 'double_round_robin' },
      'competition:uefa-champions-league': { name: 'UEFA Champions League', teamCount: 36, type: 'continental', countryId: null, tier: null, format: 'continental_league_phase' },
      'competition:uefa-europa-league': { name: 'UEFA Europa League', teamCount: 36, type: 'continental', countryId: null, tier: null, format: 'continental_league_phase' },
    };
    expect(new Set(competitions.map((c) => c.id)).size).toBe(12);
    for (const [id, exp] of Object.entries(expected)) {
      const comp = competitions.find((c) => c.id === id);
      expect(comp, id).toBeDefined();
      expect(comp?.name, id).toBe(exp.name);
      expect(comp?.teamCount, id).toBe(exp.teamCount);
      expect(comp?.type, id).toBe(exp.type);
      expect(comp?.countryId, id).toBe(exp.countryId);
      expect(comp?.tier, id).toBe(exp.tier);
      expect(comp?.format, id).toBe(exp.format);
      expect(comp?.shortName.length, id).toBeGreaterThan(0);
    }
  });

  it('has local logo files for the ten domestic leagues and two UEFA competitions', () => {
    const manifestCompetitionPaths = new Set(
      Object.keys((manifest as { competitions: Record<string, string> }).competitions),
    );
    const expectedLogoIds = [
      'competition:eng-premier-league',
      'competition:eng-championship',
      'competition:esp-la-liga',
      'competition:esp-laliga-hypermotion',
      'competition:ita-serie-a',
      'competition:ita-serie-b',
      'competition:ger-bundesliga',
      'competition:ger-2-bundesliga',
      'competition:fra-ligue-1',
      'competition:fra-ligue-2',
      'competition:uefa-champions-league',
      'competition:uefa-europa-league',
    ];
    for (const id of expectedLogoIds) {
      const logo = competitions.find((c) => c.id === id)?.logo ?? null;
      expect(logo, id).toMatch(/^\/assets\/competitions\//);
      expect(logo !== null && existsSync(publicPath(logo)), id).toBe(true);
    }
    for (const comp of competitions) {
      if (comp.logo === null) continue;
      expect(comp.logo.startsWith('/assets/competitions/'), comp.id).toBe(true);
      expect(existsSync(publicPath(comp.logo)), comp.id).toBe(true);
      expect(manifestCompetitionPaths.has(comp.logo), comp.id).toBe(true);
    }
  });
});

describe('club seed data quality', () => {
  const clubs = loadClubs();
  const competitions = loadCompetitions();

  it('fills every required field on every club', () => {
    for (const club of clubs) {
      expect(club.name.length, club.id).toBeGreaterThan(0);
      expect(club.shortName.length, club.id).toBeGreaterThan(0);
      expect(club.countryId, club.id).toMatch(/^country:[a-z-]+$/);
      expect(club.city.length, club.id).toBeGreaterThan(0);
      expect(club.stadium.length, club.id).toBeGreaterThan(0);
      expect(club.capacity, club.id).toBeGreaterThan(0);
      expect(club.founded, club.id).toBeGreaterThanOrEqual(1840);
      expect(club.founded, club.id).toBeLessThanOrEqual(2025);
      expect(club.colors.primary, club.id).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(club.colors.secondary, club.id).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(club.reputation, club.id).toBeGreaterThanOrEqual(40);
      expect(club.reputation, club.id).toBeLessThanOrEqual(99);
      expect(club.transferBudget, club.id).toBeGreaterThan(0);
      expect(club.wageBudget, club.id).toBeGreaterThan(0);
      expect(club.competitionId, club.id).toMatch(/^competition:/);
      expect(club.promotionHistory, club.id).toEqual([]);
      expect(club.logo === null || club.logo.startsWith('/assets/clubs/'), club.id).toBe(true);
    }
  });

  it('references only existing competitions and matches countryId to competition country', () => {
    const compIds = new Set(competitions.map((c) => c.id));
    for (const club of clubs) {
      expect(compIds.has(club.competitionId), club.id).toBe(true);
      const comp = competitions.find((c) => c.id === club.competitionId);
      expect(comp?.countryId, club.id).toBe(club.countryId);
    }
  });

  it('has logos only for files that exist and appear in the manifest', () => {
    const manifestPaths = new Set(Object.keys((manifest as { clubs: Record<string, string> }).clubs));
    for (const club of clubs) {
      if (club.logo !== null) {
        expect(existsSync(publicPath(club.logo)), club.id).toBe(true);
        expect(manifestPaths.has(club.logo), club.id).toBe(true);
      }
    }
  });

  it('uses unique ids in club:<country>-<slug> format', () => {
    for (const club of clubs) {
      expect(club.id.startsWith(`${club.countryId.replace('country:', 'club:')}-`), club.id).toBe(true);
    }
  });
});
