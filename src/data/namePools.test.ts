import { describe, expect, it } from 'vitest';
import { loadNamePools as loadFromLightweight } from './namePools';
import { loadNamePools as loadFromSeed } from './seedData';
import namePoolSources from './seed/name-pools.sources.json';

function foldDiacritics(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[øØ]/g, 'o')
    .replace(/[đĐ]/g, 'd')
    .replace(/[łŁ]/g, 'l')
    .toLowerCase();
}

const FOOTBALL_ROSTER_DOMAIN_RE =
  /transfermarkt|fbref|sofifa|fifaindex|worldfootball\.net|soccerway|national-football-teams/i;

describe('lightweight name pool loader', () => {
  it('returns the same pools as the full seed loader', () => {
    expect(loadFromLightweight()).toEqual(loadFromSeed());
  });

  it('has at least 150 combined names (>= 65 given, >= 50 surnames) for each of the 211 countries', () => {
    const pools = Object.values(loadFromSeed());
    expect(pools).toHaveLength(211);
    for (const pool of pools) {
      expect(pool.firstNames.length, `${pool.countryId} firstNames`).toBeGreaterThanOrEqual(65);
      expect(pool.lastNames.length, `${pool.countryId} lastNames`).toBeGreaterThanOrEqual(50);
      expect(
        pool.firstNames.length + pool.lastNames.length,
        `${pool.countryId} combined names`,
      ).toBeGreaterThanOrEqual(150);

      const hasMiddle = (pool.middleNames?.length ?? 0) > 0;
      const maxFirstWords = Math.max(...pool.firstNames.map((n) => n.split(' ').length));
      const maxLastWords = Math.max(...pool.lastNames.map((n) => n.split(' ').length));
      if (hasMiddle) {
        expect(maxFirstWords, `${pool.countryId} middleNames pool firstName words`).toBe(1);
        expect(maxLastWords, `${pool.countryId} middleNames pool lastName words`).toBe(1);
      }
      expect(
        maxFirstWords + maxLastWords + (hasMiddle ? 1 : 0),
        `${pool.countryId} max words`,
      ).toBeLessThanOrEqual(4);

      for (const [label, list] of [['firstName', pool.firstNames], ['lastName', pool.lastNames]] as const) {
        const seen = new Set<string>();
        for (const name of list) {
          expect(name.trim(), `${pool.countryId} blank ${label}`).toBe(name);
          expect(name.length, `${pool.countryId} empty ${label}`).toBeGreaterThan(0);
          expect(name, `${pool.countryId} whitespace ${label}: ${name}`).not.toMatch(/\s{2,}|[\t\r\n]/);
          expect(name).not.toMatch(/^\p{Lu}\.$/u);
          const key = name.toLowerCase();
          expect(seen.has(key), `${pool.countryId} duplicate ${label}: ${name}`).toBe(false);
          seen.add(key);
        }
      }

      if (pool.countryId !== 'country:vie') {
        const distinctFirst = new Set(pool.firstNames.map(foldDiacritics)).size;
        const distinctLast = new Set(pool.lastNames.map(foldDiacritics)).size;
        expect(
          distinctFirst + distinctLast,
          `${pool.countryId} diacritic-distinct combined names`,
        ).toBeGreaterThanOrEqual(150);
      }
    }
  });

  it('records online non-football source provenance for the 150-name expansion', () => {
    const poolsById = loadFromSeed();
    const sources = namePoolSources as {
      targetMinimumCombinedNames?: number;
      countries: {
        countryId: string;
        sources: string[];
        previousFirstCount: number;
        previousLastCount: number;
        addedFirstNames: string[];
        addedLastNames: string[];
      }[];
    };
    expect(sources.targetMinimumCombinedNames).toBe(150);
    expect(sources.countries.length).toBeGreaterThanOrEqual(207);

    const seenIds = new Set<string>();
    for (const entry of sources.countries) {
      expect(seenIds.has(entry.countryId), `duplicate provenance ${entry.countryId}`).toBe(false);
      seenIds.add(entry.countryId);

      const pool = poolsById[entry.countryId];
      expect(pool, `unknown provenance country ${entry.countryId}`).toBeDefined();
      expect(
        entry.previousFirstCount + entry.addedFirstNames.length,
        `${entry.countryId} firstNames reconciliation`,
      ).toBe(pool.firstNames.length);
      expect(
        entry.previousLastCount + entry.addedLastNames.length,
        `${entry.countryId} lastNames reconciliation`,
      ).toBe(pool.lastNames.length);

      if (entry.countryId !== 'country:vie') {
        const baseFirstFolded = new Set(pool.firstNames.slice(0, entry.previousFirstCount).map(foldDiacritics));
        for (const added of entry.addedFirstNames) {
          const folded = foldDiacritics(added);
          expect(
            baseFirstFolded.has(folded),
            `${entry.countryId} diacritic-duplicate added firstName: ${added}`,
          ).toBe(false);
          baseFirstFolded.add(folded);
        }
        const baseLastFolded = new Set(pool.lastNames.slice(0, entry.previousLastCount).map(foldDiacritics));
        for (const added of entry.addedLastNames) {
          const folded = foldDiacritics(added);
          expect(
            baseLastFolded.has(folded),
            `${entry.countryId} diacritic-duplicate added lastName: ${added}`,
          ).toBe(false);
          baseLastFolded.add(folded);
        }
      }

      expect(entry.sources.length, `${entry.countryId} sources`).toBeGreaterThan(0);
      for (const url of entry.sources) {
        expect(url, `${entry.countryId} source url`).toMatch(/^https:\/\//);
        expect(url, `${entry.countryId} non-football source url`).not.toMatch(FOOTBALL_ROSTER_DOMAIN_RE);
      }
    }
  });
});

describe('name capitalization', () => {
  it('starts every first and last name with an uppercase letter', () => {
    for (const pool of Object.values(loadFromSeed())) {
      for (const name of [...pool.firstNames, ...pool.lastNames]) {
        expect(name, `${pool.countryId} name: ${name}`).toMatch(/^\p{Lu}/u);
      }
    }
  });
});
