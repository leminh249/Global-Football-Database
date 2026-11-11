import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { buildDisplayName } from '../../domain/personName';
import { getOverallRating } from '../../domain/ratings';
import type { Club, NamePool } from '../../domain/types';
import { createRng } from '../rng';
import { generateSquad, generateYouthPlayer, generateYouthSquad } from './players';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
const clubs = loadClubs();

function findClub(predicate: (club: Club) => boolean): Club {
  const club = clubs.find(predicate);
  if (!club) throw new Error('Test club not found');
  return club;
}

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

  it('keeps display names short and uses valid name pool foreigners', () => {
    const club = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('squad-seed'), seasonYear: 2025 });
    expect(squad.every((p) => p.displayName === buildDisplayName(
      p, namePools[p.birthCountryId]!.nameOrder ?? 'given-first',
    ))).toBe(true);
    expect(squad.every((p) => !/^[A-Z]\./.test(p.displayName))).toBe(true);
    const foreigners = squad.filter((p) => p.nationalityId !== club.countryId);
    expect(foreigners.length / squad.length).toBeGreaterThanOrEqual(0.25);
    expect(foreigners.length / squad.length).toBeLessThanOrEqual(0.55);
    expect(foreigners.every((p) => Boolean(namePools[p.nationalityId]))).toBe(true);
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

  it('keeps elite senior imports primarily from top-100 football nations', () => {
    const club = clubs.find((c) => c.id === 'club:ger-bayern-munich')!;
    let totalImports = 0;
    let top100Imports = 0;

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
        expect(namePools[player.nationalityId]).toBeDefined();
        totalImports += 1;
        if ((countryMap[player.nationalityId]?.fifaRank ?? 211) <= 100) {
          top100Imports += 1;
        }
      }
      for (const player of squad.filter((candidate) => candidate.naturalized)) {
        expect(namePools[player.birthCountryId]).toBeDefined();
      }
    }
    expect(top100Imports / totalImports).toBeGreaterThanOrEqual(0.99);
  });

  it('keeps elite U19 imports primarily from top-100 football nations', () => {
    const club = clubs.find((c) => c.id === 'club:ger-bayern-munich')!;
    let totalImports = 0;
    let top100Imports = 0;

    for (let seed = 0; seed < 40; seed += 1) {
      const squad = generateYouthSquad({
        club,
        countries: countryMap,
        namePools,
        rng: createRng(`elite-youth-imports-${seed}`),
        seasonYear: 2025,
      });
      for (const player of squad.filter((candidate) => candidate.nationalityId !== club.countryId)) {
        expect(namePools[player.nationalityId]).toBeDefined();
        totalImports += 1;
        if ((countryMap[player.nationalityId]?.fifaRank ?? 211) <= 100) {
          top100Imports += 1;
        }
      }
      for (const player of squad.filter((candidate) => candidate.naturalized)) {
        expect(namePools[player.birthCountryId]).toBeDefined();
      }
    }
    expect(top100Imports / totalImports).toBeGreaterThanOrEqual(0.99);
  });

  it('generates squad foreign counts conforming to recruitment tiers and at most one naturalized player', () => {
    const eliteClub = findClub((c) => c.reputation >= 85);
    const strongClub = findClub((c) => c.reputation >= 75 && c.reputation < 85);
    const midClub = findClub((c) => c.reputation >= 60 && c.reputation < 75);
    const lowerClub = findClub((c) => c.reputation >= 50 && c.reputation < 60);
    const lowRepClub = findClub((c) => c.reputation < 50);

    for (let seed = 0; seed < 10; seed += 1) {
      // Elite: Senior foreign 10-14; Youth foreign 3-5; naturalized is occasional.
      const eliteSenior = generateSquad({ club: eliteClub, countries: countryMap, namePools, rng: createRng(`elite-s-${seed}`), seasonYear: 2025 });
      const eliteForeign = eliteSenior.filter((p) => p.nationalityId !== eliteClub.countryId);
      const eliteNat = eliteSenior.filter((p) => p.naturalized);
      expect(eliteForeign.length).toBeGreaterThanOrEqual(10);
      expect(eliteForeign.length).toBeLessThanOrEqual(14);
      expect(eliteNat.length).toBeLessThanOrEqual(1);

      const eliteYouth = generateYouthSquad({ club: eliteClub, countries: countryMap, namePools, rng: createRng(`elite-y-${seed}`), seasonYear: 2025 });
      const eliteYForeign = eliteYouth.filter((p) => p.nationalityId !== eliteClub.countryId);
      const eliteYNat = eliteYouth.filter((p) => p.naturalized);
      expect(eliteYForeign.length).toBeGreaterThanOrEqual(3);
      expect(eliteYForeign.length).toBeLessThanOrEqual(5);
      expect(eliteYNat.length).toBeLessThanOrEqual(1);

      // Strong: Senior foreign 7-11; Youth foreign 2-4.
      const strongSenior = generateSquad({ club: strongClub, countries: countryMap, namePools, rng: createRng(`strong-s-${seed}`), seasonYear: 2025 });
      const strongForeign = strongSenior.filter((p) => p.nationalityId !== strongClub.countryId);
      const strongNat = strongSenior.filter((p) => p.naturalized);
      expect(strongForeign.length).toBeGreaterThanOrEqual(7);
      expect(strongForeign.length).toBeLessThanOrEqual(11);
      expect(strongNat.length).toBeLessThanOrEqual(1);

      const strongYouth = generateYouthSquad({ club: strongClub, countries: countryMap, namePools, rng: createRng(`strong-y-${seed}`), seasonYear: 2025 });
      const strongYForeign = strongYouth.filter((p) => p.nationalityId !== strongClub.countryId);
      const strongYNat = strongYouth.filter((p) => p.naturalized);
      expect(strongYForeign.length).toBeGreaterThanOrEqual(2);
      expect(strongYForeign.length).toBeLessThanOrEqual(4);
      expect(strongYNat.length).toBeLessThanOrEqual(1);

      // Mid: Senior foreign 4-7; Youth foreign 1-3.
      const midSenior = generateSquad({ club: midClub, countries: countryMap, namePools, rng: createRng(`mid-s-${seed}`), seasonYear: 2025 });
      const midForeign = midSenior.filter((p) => p.nationalityId !== midClub.countryId);
      const midNat = midSenior.filter((p) => p.naturalized);
      expect(midForeign.length).toBeGreaterThanOrEqual(4);
      expect(midForeign.length).toBeLessThanOrEqual(7);
      expect(midNat.length).toBeLessThanOrEqual(1);

      const midYouth = generateYouthSquad({ club: midClub, countries: countryMap, namePools, rng: createRng(`mid-y-${seed}`), seasonYear: 2025 });
      const midYForeign = midYouth.filter((p) => p.nationalityId !== midClub.countryId);
      const midYNat = midYouth.filter((p) => p.naturalized);
      expect(midYForeign.length).toBeGreaterThanOrEqual(1);
      expect(midYForeign.length).toBeLessThanOrEqual(3);
      expect(midYNat.length).toBeLessThanOrEqual(1);

      // Lower (rep 50..59): Senior foreign 2-4, naturalized occasional; Youth foreign 0-2, naturalized 0
      const lowerSenior = generateSquad({ club: lowerClub, countries: countryMap, namePools, rng: createRng(`lower-s-${seed}`), seasonYear: 2025 });
      const lowerForeign = lowerSenior.filter((p) => p.nationalityId !== lowerClub.countryId);
      const lowerNat = lowerSenior.filter((p) => p.naturalized);
      expect(lowerForeign.length).toBeGreaterThanOrEqual(2);
      expect(lowerForeign.length).toBeLessThanOrEqual(4);
      expect(lowerNat.length).toBeLessThanOrEqual(1);

      const lowerYouth = generateYouthSquad({ club: lowerClub, countries: countryMap, namePools, rng: createRng(`lower-y-${seed}`), seasonYear: 2025 });
      const lowerYForeign = lowerYouth.filter((p) => p.nationalityId !== lowerClub.countryId);
      const lowerYNat = lowerYouth.filter((p) => p.naturalized);
      expect(lowerYForeign.length).toBeGreaterThanOrEqual(0);
      expect(lowerYForeign.length).toBeLessThanOrEqual(2);
      expect(lowerYNat.length).toBe(0);

      // Low rep (rep < 50): Senior foreign 0-2, naturalized 0; Youth foreign 0-1, naturalized 0
      const lowRepSenior = generateSquad({ club: lowRepClub, countries: countryMap, namePools, rng: createRng(`lowrep-s-${seed}`), seasonYear: 2025 });
      const lowRepForeign = lowRepSenior.filter((p) => p.nationalityId !== lowRepClub.countryId);
      const lowRepNat = lowRepSenior.filter((p) => p.naturalized);
      expect(lowRepForeign.length).toBeGreaterThanOrEqual(0);
      expect(lowRepForeign.length).toBeLessThanOrEqual(2);
      expect(lowRepNat.length).toBe(0);

      const lowRepYouth = generateYouthSquad({ club: lowRepClub, countries: countryMap, namePools, rng: createRng(`lowrep-y-${seed}`), seasonYear: 2025 });
      const lowRepYForeign = lowRepYouth.filter((p) => p.nationalityId !== lowRepClub.countryId);
      const lowRepYNat = lowRepYouth.filter((p) => p.naturalized);
      expect(lowRepYForeign.length).toBeGreaterThanOrEqual(0);
      expect(lowRepYForeign.length).toBeLessThanOrEqual(1);
      expect(lowRepYNat.length).toBe(0);
    }
  });

  it('gives only a minority of clubs a naturalized player', () => {
    const sample = [
      ...clubs.filter((c) => c.reputation >= 85).slice(0, 10),
      ...clubs.filter((c) => c.reputation >= 75 && c.reputation < 85).slice(0, 10),
      ...clubs.filter((c) => c.reputation >= 60 && c.reputation < 75).slice(0, 10),
      ...clubs.filter((c) => c.reputation >= 50 && c.reputation < 60).slice(0, 10),
      ...clubs.filter((c) => c.reputation < 50).slice(0, 10),
    ];
    let seniorSquads = 0;
    let seniorWithNaturalized = 0;
    let youthSquads = 0;
    let youthWithNaturalized = 0;

    for (const club of sample) {
      for (let seed = 0; seed < 20; seed += 1) {
        const senior = generateSquad({
          club,
          countries: countryMap,
          namePools,
          rng: createRng(`naturalized-frequency-senior-${club.id}-${seed}`),
          seasonYear: 2025,
        });
        const youth = generateYouthSquad({
          club,
          countries: countryMap,
          namePools,
          rng: createRng(`naturalized-frequency-youth-${club.id}-${seed}`),
          seasonYear: 2025,
        });
        seniorSquads += 1;
        youthSquads += 1;
        if (senior.some((p) => p.naturalized)) seniorWithNaturalized += 1;
        if (youth.some((p) => p.naturalized)) youthWithNaturalized += 1;
      }
    }

    expect(seniorWithNaturalized).toBeGreaterThan(0);
    expect(seniorWithNaturalized / seniorSquads).toBeLessThanOrEqual(0.35);
    expect(youthWithNaturalized).toBeGreaterThan(0);
    expect(youthWithNaturalized / youthSquads).toBeLessThanOrEqual(0.25);
  });

  it('generates naturalized players with two nationalities and long names', () => {
    const club = findClub((c) => c.reputation >= 85);
    const naturalized: ReturnType<typeof generateSquad> = [];
    for (let seed = 0; seed < 100 && naturalized.length === 0; seed += 1) {
      const squad = generateSquad({
        club,
        countries: countryMap,
        namePools,
        rng: createRng(`naturalized-squad-${seed}`),
        seasonYear: 2025,
      });
      naturalized.push(...squad.filter((p) => p.naturalized));
    }
    expect(naturalized.length).toBeGreaterThan(0);
    expect(naturalized.every((p) => p.secondNationalityId && p.birthCountryId !== p.nationalityId)).toBe(true);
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
    expect(ovrRewa).toBeLessThanOrEqual(55);
    expect(squadRewa.every((p) => p.value < 1_000_000)).toBe(true);
    expect(squadRewa.some((p) => p.value <= 100_000)).toBe(true);
  });

  it('scales youth squad player salaries with club wage budget', () => {
    const rakiraki = clubs.find((c) => c.id === 'club:fij-rakiraki')!;
    const youthSquad = generateYouthSquad({ club: rakiraki, countries: countryMap, namePools, rng: createRng('youth-rakiraki'), seasonYear: 2025 });
    expect(youthSquad.every((p) => p.salary <= 2_000)).toBe(true);
  });
});
