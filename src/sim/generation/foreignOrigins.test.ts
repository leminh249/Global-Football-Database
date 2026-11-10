import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import type { Club, CountryId } from '../../domain/types';
import { foreignOriginChoices, minimumForeignOriginStrength } from './foreignOrigins';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((country) => [country.id, country]));
const clubs = loadClubs();

function findClub(predicate: (club: Club) => boolean): Club {
  const club = clubs.find(predicate);
  if (!club) throw new Error('Test club not found');
  return club;
}

function originPool(club: Club): CountryId[] {
  return foreignOriginChoices({ club, countries: countryMap, namePools })
    .map((choice) => choice.value);
}

describe('foreign origin policy', () => {
  it('limits elite clubs to players from top-ranked football nations', () => {
    const bayern = findClub((club) => club.id === 'club:ger-bayern-munich');
    expect(minimumForeignOriginStrength(bayern)).toBe(4);

    const pool = originPool(bayern);
    expect(pool).toContain('country:fra');
    expect(pool).toContain('country:bra');
    expect(pool).not.toContain('country:fij');
    expect(pool).not.toContain('country:ger');
    expect(pool.every((countryId) => countryMap[countryId]!.strength >= 4)).toBe(true);
  });

  it('limits strong clubs to players from top-70 football nations', () => {
    const club = findClub((candidate) => candidate.reputation >= 80 && candidate.reputation < 90);
    expect(minimumForeignOriginStrength(club)).toBe(3);

    const pool = originPool(club);
    expect(pool).toContain('country:aus');
    expect(pool).not.toContain('country:fij');
    expect(pool.every((countryId) => countryMap[countryId]!.strength >= 3)).toBe(true);
  });

  it('allows lower-ranked origins at mid and lower clubs', () => {
    const club = findClub((candidate) => candidate.reputation >= 70 && candidate.reputation < 80);
    expect(minimumForeignOriginStrength(club)).toBe(1);

    const pool = originPool(club);
    expect(pool).toContain('country:fij');
    expect(pool).toContain('country:vie');
    expect(pool).not.toContain(club.countryId);
  });
});
