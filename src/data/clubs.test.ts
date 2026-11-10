import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './assets-manifest.json';
import { loadClubs, loadCompetitions } from './seedData';

const publicPath = (assetPath: string) => resolve(process.cwd(), 'public', assetPath.replace(/^\//, ''));

describe('club seed data', () => {
  it('has 224 competitions and 922 clubs across 6 confederations', () => {
    expect(loadCompetitions()).toHaveLength(224);
    const clubs = loadClubs();
    expect(clubs).toHaveLength(922);
    expect(new Set(clubs.map((c) => c.id)).size).toBe(922);
    expect(clubs.filter((c) => c.tier === 1)).toHaveLength(820);
    expect(clubs.filter((c) => c.tier === 2)).toHaveLength(102);
  });

  it('matches the required league sizes across all 68 domestic leagues', () => {
    const clubs = loadClubs();
    const leagues = loadCompetitions().filter((c) => c.type === 'league');
    expect(leagues).toHaveLength(68);
    for (const league of leagues) {
      const count = clubs.filter((c) => c.competitionId === league.id).length;
      expect(count, league.id).toBe(league.teamCount);
    }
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

  it('contains all 224 expected competitions with valid sizes and formats', () => {
    expect(new Set(competitions.map((c) => c.id)).size).toBe(224);
    expect(competitions.filter((c) => c.type === 'league' && c.tier === 1)).toHaveLength(63);
    expect(competitions.filter((c) => c.type === 'league' && c.tier === 2)).toHaveLength(5);
    expect(competitions.filter((c) => c.type === 'cup' || c.type === 'domestic_cup')).toHaveLength(63);
    expect(competitions.filter((c) => c.type === 'domestic_super_cup')).toHaveLength(63);
    expect(competitions.filter((c) => c.type === 'continental')).toHaveLength(18);
    expect(competitions.filter((c) => c.type === 'continental_super_cup')).toHaveLength(6);
    expect(competitions.filter((c) => c.type === 'youth')).toHaveLength(6);
    for (const comp of competitions) {
      expect(comp.name.length, comp.id).toBeGreaterThan(0);
      expect(comp.shortName.length, comp.id).toBeGreaterThan(0);
      expect(comp.teamCount, comp.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('has local logo files for all 224 competitions', () => {
    const manifestCompetitionPaths = new Set(
      Object.keys((manifest as { competitions: Record<string, string> }).competitions),
    );
    for (const comp of competitions) {
      expect(comp.logo, comp.id).not.toBeNull();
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
      expect(club.reputation, club.id).toBeGreaterThanOrEqual(25);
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

  it('has official logos for all 922 clubs that exist on disk and appear in the manifest', () => {
    const manifestClubs = (manifest as { clubs: Record<string, string> }).clubs;
    expect(new Set(clubs.map((c) => c.logo)).size).toBe(922);
    const manifestUrls = clubs.map((c) => manifestClubs[c.logo!]);
    expect(new Set(manifestUrls).size).toBeGreaterThanOrEqual(920);

    for (const club of clubs) {
      expect(club.logo, club.id).not.toBeNull();
      expect(club.logo, club.id).toMatch(/^\/assets\/clubs\/[a-z0-9-]+\.(svg|png)$/);
      if (club.logo !== null) {
        expect(existsSync(publicPath(club.logo)), club.id).toBe(true);
        expect(manifestClubs[club.logo], club.id).toMatch(/^https:\/\//);
        if (club.id !== 'club:eng-arsenal') {
          expect(manifestClubs[club.logo], club.id).not.toContain('Arsenal_FC.svg');
        }
      }
    }
  });

  it('uses unique ids in club:<country>-<slug> format', () => {
    for (const club of clubs) {
      expect(club.id.startsWith(`${club.countryId.replace('country:', 'club:')}-`), club.id).toBe(true);
    }
  });
});
