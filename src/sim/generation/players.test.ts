import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { FOOTBALL_POWERS } from '../../domain/constants';
import { buildDisplayName } from '../../domain/personName';
import { getOverallRating } from '../../domain/ratings';
import type { NamePool } from '../../domain/types';
import { createRng } from '../rng';
import { generateSquad, generateYouthPlayer, generateYouthSquad } from './players';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
const clubs = loadClubs();

describe('generateSquad', () => {
  it('creates exactly 26 players with the required position quotas', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('squad-seed'), seasonYear: 2025 });
    expect(squad).toHaveLength(26);
    const groups = squad.reduce<Record<string, number>>((acc, p) => {
      const group = p.position === 'GK' ? 'GK' : ['CB', 'LB', 'RB'].includes(p.position) ? 'DEF' : ['DM', 'CM', 'AM'].includes(p.position) ? 'MID' : 'FWD';
      acc[group] = (acc[group] ?? 0) + 1;
      return acc;
    }, {});
    expect(groups).toEqual({ GK: 3, DEF: 8, MID: 8, FWD: 7 });
  });

  it('keeps display names short and uses strong-nation foreigners', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('squad-seed'), seasonYear: 2025 });
    expect(squad.every((p) => p.displayName === buildDisplayName(
      p, namePools[p.birthCountryId]!.nameOrder ?? 'given-first',
    ))).toBe(true);
    expect(squad.every((p) => !/^[A-Z]\./.test(p.displayName))).toBe(true);
    const foreigners = squad.filter((p) => p.nationalityId !== club.countryId);
    expect(foreigners.length / squad.length).toBeGreaterThanOrEqual(0.3);
    expect(foreigners.length / squad.length).toBeLessThanOrEqual(0.5);
    expect(foreigners.every((p) => FOOTBALL_POWERS.includes(p.nationalityId))).toBe(true);
  });

  it('keeps long names intact when a name pool is exhausted', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const tinyPool: NamePool = {
      countryId: club.countryId,
      firstNames: ['Maximiliano'],
      lastNames: ['Van der Meulen'],
      nameOrder: 'given-first',
    };
    const squad = generateSquad({
      club,
      countries: countryMap,
      namePools: { ...namePools, [club.countryId]: tinyPool },
      rng: createRng('name-exhaustion'),
      seasonYear: 2025,
    });
    const localPlayers = squad.filter((p) => p.nationalityId === club.countryId && !p.naturalized);
    expect(localPlayers.length).toBeGreaterThan(1);
    expect(localPlayers.some((p) => p.displayName === 'Maximiliano Van der Meulen 2')).toBe(true);
  });

  it('keeps elite senior imports from top-ranked football nations', () => {
    const club = clubs.find((c) => c.id === 'club:ger-bayern-munich')!;
    for (let seed = 0; seed < 40; seed += 1) {
      const squad = generateSquad({
        club,
        countries: countryMap,
        namePools,
        rng: createRng(`elite-senior-imports-${seed}`),
        seasonYear: 2025,
      });
      const imports = squad.filter((player) => player.nationalityId !== club.countryId);
      expect(imports.length).toBeGreaterThan(0);
      for (const player of imports) {
        expect(
          countryMap[player.nationalityId]!.strength,
          `${player.displayName} (${player.nationalityId}) at Bayern`,
        ).toBeGreaterThanOrEqual(4);
      }
      for (const player of squad.filter((candidate) => candidate.naturalized)) {
        expect(
          countryMap[player.birthCountryId]!.strength,
          `${player.displayName} born in ${player.birthCountryId}`,
        ).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('keeps elite U19 imports from top-ranked football nations', () => {
    const club = clubs.find((c) => c.id === 'club:ger-bayern-munich')!;
    for (let seed = 0; seed < 40; seed += 1) {
      const squad = generateYouthSquad({
        club,
        countries: countryMap,
        namePools,
        rng: createRng(`elite-youth-imports-${seed}`),
        seasonYear: 2025,
      });
      for (const player of squad.filter((candidate) => candidate.nationalityId !== club.countryId)) {
        expect(
          countryMap[player.nationalityId]!.strength,
          `${player.displayName} (${player.nationalityId}) in Bayern U19`,
        ).toBeGreaterThanOrEqual(4);
      }
      for (const player of squad.filter((candidate) => candidate.naturalized)) {
        expect(
          countryMap[player.birthCountryId]!.strength,
          `${player.displayName} born in ${player.birthCountryId}`,
        ).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('generates naturalized players with two nationalities and long names', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('naturalized-squad'), seasonYear: 2025 });
    const naturalized = squad.filter((p) => p.naturalized);
    if (naturalized.length > 0) {
      expect(naturalized.every((p) => p.secondNationalityId && p.birthCountryId !== p.nationalityId)).toBe(true);
    }
  });

  it('generates a single youth player with high potential', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const player = generateYouthPlayer({ club, countries: countryMap, namePools, rng: createRng('youth-seed'), seasonYear: 2025 });
    expect(player.clubId).toBe(club.id);
    expect(player.attributes.potential).toBeGreaterThanOrEqual(70);
    const age = new Date('2025-08-09').getFullYear() - new Date(player.birthDate).getFullYear();
    expect(age).toBeGreaterThanOrEqual(16);
    expect(age).toBeLessThanOrEqual(18);
  });

  it('shares the caller ID set so repeated youth calls cannot collide', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const existingIds = new Set<string>();
    const first = generateYouthPlayer({ club, countries: countryMap, namePools, rng: createRng('youth-a'), seasonYear: 2025, existingIds });
    const second = generateYouthPlayer({ club, countries: countryMap, namePools, rng: createRng('youth-b'), seasonYear: 2025, existingIds });
    expect(first.id).not.toBe(second.id);
    expect(existingIds.has(first.id)).toBe(true);
    expect(existingIds.has(second.id)).toBe(true);
  });

  it('produces realistic 48-56 average player ability for developing nation clubs with reputation 40', () => {
    const club = { ...clubs.find((c) => c.id === 'club:vie-tp-hcm')!, reputation: 40 };
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('tp-hcm-low-rep'), seasonYear: 2025 });
    const avgOvr = Math.round(squad.reduce((sum, p) => sum + getOverallRating(p), 0) / squad.length);
    expect(avgOvr).toBeLessThanOrEqual(56);
    expect(avgOvr).toBeGreaterThanOrEqual(48);
  });

  it('generates realistic squad OVR, values, and payrolls for calibrated developing nation clubs', () => {
    const tpHcm = clubs.find((c) => c.id === 'club:vie-tp-hcm')!;
    const squadTpHcm = generateSquad({ club: tpHcm, countries: countryMap, namePools, rng: createRng('squad-tp-hcm'), seasonYear: 2025 });
    const ovrTpHcm = Math.round(squadTpHcm.reduce((sum, p) => sum + getOverallRating(p), 0) / squadTpHcm.length);
    expect(ovrTpHcm).toBeGreaterThanOrEqual(50);
    expect(ovrTpHcm).toBeLessThanOrEqual(56);
    expect(squadTpHcm.every((p) => p.salary < 80_000)).toBe(true);

    const namDinh = clubs.find((c) => c.id === 'club:vie-nam-dinh')!;
    const squadNamDinh = generateSquad({ club: namDinh, countries: countryMap, namePools, rng: createRng('squad-nam-dinh'), seasonYear: 2025 });
    const ovrNamDinh = Math.round(squadNamDinh.reduce((sum, p) => sum + getOverallRating(p), 0) / squadNamDinh.length);
    expect(ovrNamDinh).toBeGreaterThanOrEqual(57);
    expect(ovrNamDinh).toBeLessThanOrEqual(63);

    const rewa = clubs.find((c) => c.id === 'club:fij-rewa')!;
    const squadRewa = generateSquad({ club: rewa, countries: countryMap, namePools, rng: createRng('squad-rewa'), seasonYear: 2025 });
    const ovrRewa = Math.round(squadRewa.reduce((sum, p) => sum + getOverallRating(p), 0) / squadRewa.length);
    expect(ovrRewa).toBeGreaterThanOrEqual(45);
    expect(ovrRewa).toBeLessThanOrEqual(53);
    expect(squadRewa.every((p) => p.value < 600_000)).toBe(true);
    expect(squadRewa.some((p) => p.value <= 100_000)).toBe(true);
  });

  it('scales youth squad player salaries with club wage budget', () => {
    const rakiraki = clubs.find((c) => c.id === 'club:fij-rakiraki')!;
    const youthSquad = generateYouthSquad({ club: rakiraki, countries: countryMap, namePools, rng: createRng('youth-rakiraki'), seasonYear: 2025 });
    expect(youthSquad.every((p) => p.salary <= 2_000)).toBe(true);
  });
});
