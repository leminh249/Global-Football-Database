import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './assets-manifest.json';
import { loadClubs, loadCompetitions } from './seedData';

const publicPath = (assetPath: string) => resolve(process.cwd(), 'public', assetPath.replace(/^\//, ''));

// Countries added by the 34-nation expansion.
const NEW_LEAGUE_PREFIXES = [
  'sui', 'cro', 'den', 'aut', 'nor', 'swe', 'pol', 'ukr', 'ecu', 'par', 'ven', 'per', 'bol',
  'can', 'pan', 'hon', 'jam', 'cuw', 'hai', 'irn', 'uzb', 'qat', 'irq', 'uae', 'jor', 'oma',
  'sen', 'civ', 'nga', 'cod', 'cmr', 'mli', 'sol', 'ncl',
  'wal', 'aze', 'svk', 'svn', 'irl', 'bih', 'isl', 'fin',
  'ken', 'zam', 'uga', 'bfa', 'gui', 'cpv',
  'ind', 'bhr', 'tjk', 'syr', 'lbn',
  'nca', 'dom', 'sur', 'cub',
  'van', 'sam',
].map((code) => `club:${code}-`);

describe('club seed data', () => {
  it('has 665 competitions and 3,271 clubs across 6 confederations', () => {
    expect(loadCompetitions()).toHaveLength(665);
    const clubs = loadClubs();
    expect(clubs).toHaveLength(3271);
    expect(new Set(clubs.map((c) => c.id)).size).toBe(3271);
    expect(clubs.filter((c) => c.tier === 1)).toHaveLength(2355);
    expect(clubs.filter((c) => c.tier === 2)).toHaveLength(916);
  });

  it('matches the required league sizes across all 317 domestic leagues', () => {
    const clubs = loadClubs();
    const leagues = loadCompetitions().filter((c) => c.type === 'league');
    expect(leagues).toHaveLength(317);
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

  it('contains all 665 expected competitions with valid sizes and formats', () => {
    expect(new Set(competitions.map((c) => c.id)).size).toBe(665);
    expect(competitions.filter((c) => c.type === 'league' && c.tier === 1)).toHaveLength(211);
    expect(competitions.filter((c) => c.type === 'league' && c.tier === 2)).toHaveLength(106);
    expect(competitions.filter((c) => c.type === 'cup' || c.type === 'domestic_cup')).toHaveLength(211);
    expect(competitions.filter((c) => c.type === 'domestic_super_cup')).toHaveLength(107);
    expect(competitions.filter((c) => c.type === 'continental')).toHaveLength(18);
    expect(competitions.filter((c) => c.type === 'continental_super_cup')).toHaveLength(6);
    expect(competitions.filter((c) => c.type === 'youth')).toHaveLength(6);
    for (const comp of competitions) {
      expect(comp.name.length, comp.id).toBeGreaterThan(0);
      expect(comp.shortName.length, comp.id).toBeGreaterThan(0);
      expect(comp.teamCount, comp.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('has local logo files for all 665 competitions', () => {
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

  it('has official logos for all 3,271 clubs that exist on disk and appear in the manifest', () => {
    const manifestClubs = (manifest as { clubs: Record<string, string> }).clubs;
    expect(new Set(clubs.map((c) => c.logo)).size).toBe(3271);
    const manifestUrls = clubs.map((c) => manifestClubs[c.logo!]);
    expect(new Set(manifestUrls).size).toBeGreaterThanOrEqual(1120);

    for (const club of clubs) {
      expect(club.logo, club.id).not.toBeNull();
      expect(club.logo, club.id).toMatch(/^\/assets\/clubs\/[a-z0-9-]+\.(svg|png|jpg|jpeg|webp)$/);
      if (club.logo !== null) {
        expect(existsSync(publicPath(club.logo)), club.id).toBe(true);
        expect(manifestClubs[club.logo], club.id).toMatch(/^https:\/\//);
        if (club.id !== 'club:eng-arsenal') {
          expect(manifestClubs[club.logo], club.id).not.toContain('Arsenal_FC.svg');
        }
      }
    }
  });

  it('ships downloaded crests, never generated placeholder SVGs', () => {
    // Markers emitted by the old generator in scripts/buildSeedAndAssets.mjs.
    const generatedMarkers = ['shieldGrad_', 'compGrad_', 'goldGrad_'];
    const logos = [
      ...clubs.map((club) => [club.id, club.logo] as const),
      ...competitions.map((comp) => [comp.id, comp.logo] as const),
    ];
    for (const [id, logo] of logos) {
      if (logo === null) continue;
      const file = publicPath(logo);
      if (!existsSync(file)) continue;
      const content = readFileSync(file).toString('latin1');
      for (const marker of generatedMarkers) {
        expect(content.includes(marker), `${id} has a generated logo (${logo})`).toBe(false);
      }
    }
  });

  it('maps every new-league club to its own crest URL, allowing documented federation/league fallbacks for minor clubs', () => {
    const manifestClubs = (manifest as { clubs: Record<string, string> }).clubs;
    const byUrl = new Map<string, string[]>();
    for (const club of clubs) {
      const url = manifestClubs[club.logo!];
      byUrl.set(url, [...(byUrl.get(url) ?? []), club.id]);
    }
    const shared = [...byUrl.entries()].filter(([, ids]) => ids.length > 1 && ids.some((id) => NEW_LEAGUE_PREFIXES.some((p) => id.startsWith(p))));
    // Documented federation / league crest URLs for minor regional clubs without standalone Wikipedia emblems
    const allowedSharedUrls = new Set([
      'https://upload.wikimedia.org/wikipedia/en/1/1c/Curacao_Football_Federation.svg',
      'https://upload.wikimedia.org/wikipedia/fr/d/dd/Logo_F%C3%A9d%C3%A9ration_Cal%C3%A9donienne_Football.svg',
      'https://upload.wikimedia.org/wikipedia/en/8/86/Solomon_Islands_FA.svg',
      'https://upload.wikimedia.org/wikipedia/en/b/b2/Liga_Paname%C3%B1a_de_F%C3%BAtbol_%282018%29.png',
      'https://upload.wikimedia.org/wikipedia/en/c/ce/Cape_Verdean_Football_Federation_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/5/59/Guinean_Football_Federation_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/7/77/Nicaragua_FA_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/9/97/Football_Federation_Samoa_logo_%282025%29.png',
      'https://upload.wikimedia.org/wikipedia/en/a/ac/Vanuatu_Football_Federation_Logo.svg',
      // Wave 7: Honduran minor clubs without their own crest use the real national federation crest.
      'https://upload.wikimedia.org/wikipedia/commons/1/11/Honduras_football_crest.svg',
      // Wave 8: Second-division clubs without a Wikipedia crest use their verified national football federation crest.
      'https://upload.wikimedia.org/wikipedia/en/d/d4/Bolivian_Football_Federation_logo.svg',
      'https://upload.wikimedia.org/wikipedia/fr/a/a5/Logo_F%C3%A9d%C3%A9ration_Ivoirienne_de_Football_%28FIF%29_2023.svg',
      'https://upload.wikimedia.org/wikipedia/en/e/e8/Cameroon_2010crest.png',
      'https://upload.wikimedia.org/wikipedia/en/6/62/Congolese_Association_Football_Federation_logo.png',
      'https://upload.wikimedia.org/wikipedia/commons/1/11/Iraq_Football_Association_logo.svg',
      'https://upload.wikimedia.org/wikipedia/commons/3/30/Jamaica_FA.svg',
      'https://upload.wikimedia.org/wikipedia/en/0/01/New_Caledonia_FA.svg',
      'https://upload.wikimedia.org/wikipedia/en/e/ee/Panamanian_Football_Federation_logo_2024.svg',
      'https://upload.wikimedia.org/wikipedia/en/1/16/Senegalese_Football_Federation_logo.svg',
      'https://upload.wikimedia.org/wikipedia/commons/e/e9/United_Arab_Emirates_Football_Association_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/3/3d/Uzbekistan_Football_Association.svg',
      'https://upload.wikimedia.org/wikipedia/commons/5/57/Logotipo_de_la_Federaci%C3%B3n_Venezolana_de_F%C3%BAtbol.svg',
      // Wave 9: Second-division clubs without a Wikipedia crest use their verified national football federation crest.
      'https://upload.wikimedia.org/wikipedia/en/3/3f/Burkinab%C3%A9_Football_Federation_logo.png',
      'https://upload.wikimedia.org/wikipedia/en/6/6e/Bahrain_FA_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/d/df/F%C3%A9d%C3%A9ration_Ha%C3%AFtienne_de_Football_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/5/5d/Football_Kenya_Federation_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/3/3b/Mali_FF_%28New%29.png',
      'https://upload.wikimedia.org/wikipedia/en/b/bd/Oman_Football_Association_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/b/bd/Surinaamse_Voetbal_Bond_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/8/8a/Syrian_Football_Association_logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/7/74/Tajikistan_Football_Federation_Logo.svg',
      'https://upload.wikimedia.org/wikipedia/en/7/70/ZambiaFA.png',
    ]);
    const unexpectedShared = shared.filter(([url]) => !allowedSharedUrls.has(url));
    expect(unexpectedShared).toEqual([]);
  });

  it('uses unique ids in club:<country>-<slug> format', () => {
    for (const club of clubs) {
      expect(club.id.startsWith(`${club.countryId.replace('country:', 'club:')}-`), club.id).toBe(true);
    }
  });
});
