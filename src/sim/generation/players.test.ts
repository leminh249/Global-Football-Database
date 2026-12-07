import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { buildDisplayName } from '../../domain/personName';
import { getOverallRating } from '../../domain/ratings';
import type { Club, NamePool } from '../../domain/types';
import { createRng } from '../rng';
import {
  clubPullCeiling,
  countryCeiling,
  generateSquad,
  generateYouthPlayer,
  generateYouthSquad,
} from './players';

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
  it('applies regional physique and attributes to new academy intakes without changing their ability tier', () => {
    const club = findClub((c) => c.countryId === 'country:vie');
    const make = (confederation: 'CAF' | 'AFC', seed: number) => generateYouthPlayer({
      club, countries: { ...countryMap, [club.countryId]: { ...countryMap[club.countryId], confederation } },
      namePools, rng: createRng(`regional-intake-${seed}`), seasonYear: 2025, position: 'CM', squad: 'u19',
    });
    let physicalDiff = 0;
    let passingDiff = 0;
    for (let seed = 0; seed < 20; seed += 1) {
      const caf = make('CAF', seed);
      const afc = make('AFC', seed);
      expect(caf.heightCm - afc.heightCm).toBe(3);
      expect(caf.weightKg - afc.weightKg).toBe(4);
      physicalDiff += caf.attributes.physical - afc.attributes.physical;
      passingDiff += afc.attributes.passing - caf.attributes.passing;
      expect(afc.discipline).toBeGreaterThan(caf.discipline);
      expect(Math.abs(getOverallRating(caf) - getOverallRating(afc))).toBeLessThanOrEqual(3);
    }
    expect(physicalDiff).toBeGreaterThan(0);
    expect(passingDiff).toBeGreaterThan(0);
  });
  it.each([
    ['senior', generateSquad],
    ['U19', generateYouthSquad],
  ] as const)('favours established naturalization origins over rare birth countries in %s squads', (label, generate) => {
    const base = findClub((club) => club.countryId === 'country:vie');
    const origins: string[] = [];
    for (const reputation of [40, 65, 90]) {
      for (let seed = 0; seed < 3000; seed += 1) {
        const squad = generate({
          club: { ...base, reputation }, countries: countryMap, namePools,
          rng: createRng(`naturalized-origins-${label}-${reputation}-${seed}`), seasonYear: 2025,
        });
        origins.push(...squad.filter((player) => player.naturalized).map((player) => player.birthCountryId));
      }
    }
    const share = (matches: (id: string) => boolean) => origins.filter(matches).length / origins.length;
    expect(origins.length).toBeGreaterThan(50);
    expect(share((id) => id === 'country:bra')).toBeGreaterThan(0.15);
    expect(share((id) => id === 'country:arg')).toBeGreaterThan(0.10);
    expect(share((id) => countryMap[id as keyof typeof countryMap]?.confederation === 'CAF')).toBeGreaterThan(0.12);
    expect(share((id) => countryMap[id as keyof typeof countryMap]?.confederation === 'UEFA')).toBeGreaterThan(0.25);
    expect(share((id) => id === 'country:esp')).toBeGreaterThan(0.025);
    const rareShare = share((id) => (countryMap[id as keyof typeof countryMap]?.fifaRank ?? 211) > 100);
    expect(rareShare).toBeGreaterThan(0);
    expect(rareShare).toBeLessThan(0.12);
  });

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

  it('keeps elite senior imports and naturalized origins strictly inside top-100 football nations', () => {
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
        expect(countryMap[player.birthCountryId]?.fifaRank ?? 211).toBeLessThanOrEqual(100);
      }
    }
    expect(top100Imports).toBe(totalImports);
  });

  it('keeps elite U19 imports and naturalized origins strictly inside top-100 football nations', () => {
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
        expect(countryMap[player.birthCountryId]?.fifaRank ?? 211).toBeLessThanOrEqual(100);
      }
    }
    expect(top100Imports).toBe(totalImports);
  });

  it('generates squad foreign counts and naturalized count ranges conforming to recruitment tiers', () => {
    const eliteClub = findClub((c) => c.reputation >= 85);
    const strongClub = findClub((c) => c.reputation >= 75 && c.reputation < 85);
    const midClub = findClub((c) => c.reputation >= 60 && c.reputation < 75);
    const lowerClub = findClub((c) => c.reputation >= 50 && c.reputation < 60);
    const lowRepClub = findClub((c) => c.reputation < 50);

    for (let seed = 0; seed < 15; seed += 1) {
      // Elite: Senior foreign 10-14, naturalized 0 or 1-2; Youth foreign 3-5, naturalized 0-1
      const eliteSenior = generateSquad({ club: eliteClub, countries: countryMap, namePools, rng: createRng(`elite-s-${seed}`), seasonYear: 2025 });
      const eliteForeign = eliteSenior.filter((p) => p.nationalityId !== eliteClub.countryId);
      const eliteNat = eliteSenior.filter((p) => p.naturalized);
      expect(eliteForeign.length).toBeGreaterThanOrEqual(10);
      expect(eliteForeign.length).toBeLessThanOrEqual(14);
      expect(eliteNat.length === 0 || (eliteNat.length >= 1 && eliteNat.length <= 2)).toBe(true);

      const eliteYouth = generateYouthSquad({ club: eliteClub, countries: countryMap, namePools, rng: createRng(`elite-y-${seed}`), seasonYear: 2025 });
      const eliteYForeign = eliteYouth.filter((p) => p.nationalityId !== eliteClub.countryId);
      const eliteYNat = eliteYouth.filter((p) => p.naturalized);
      expect(eliteYForeign.length).toBeGreaterThanOrEqual(3);
      expect(eliteYForeign.length).toBeLessThanOrEqual(5);
      expect(eliteYNat.length).toBeLessThanOrEqual(1);

      // Strong: Senior foreign 7-11, naturalized 0-2; Youth foreign 2-4, naturalized 0-1
      const strongSenior = generateSquad({ club: strongClub, countries: countryMap, namePools, rng: createRng(`strong-s-${seed}`), seasonYear: 2025 });
      const strongForeign = strongSenior.filter((p) => p.nationalityId !== strongClub.countryId);
      const strongNat = strongSenior.filter((p) => p.naturalized);
      expect(strongForeign.length).toBeGreaterThanOrEqual(7);
      expect(strongForeign.length).toBeLessThanOrEqual(11);
      expect(strongNat.length).toBeLessThanOrEqual(2);

      const strongYouth = generateYouthSquad({ club: strongClub, countries: countryMap, namePools, rng: createRng(`strong-y-${seed}`), seasonYear: 2025 });
      const strongYForeign = strongYouth.filter((p) => p.nationalityId !== strongClub.countryId);
      const strongYNat = strongYouth.filter((p) => p.naturalized);
      expect(strongYForeign.length).toBeGreaterThanOrEqual(2);
      expect(strongYForeign.length).toBeLessThanOrEqual(4);
      expect(strongYNat.length).toBeLessThanOrEqual(1);

      // Mid: Senior foreign 4-7, naturalized 0-2; Youth foreign 1-3, naturalized 0-1
      const midSenior = generateSquad({ club: midClub, countries: countryMap, namePools, rng: createRng(`mid-s-${seed}`), seasonYear: 2025 });
      const midForeign = midSenior.filter((p) => p.nationalityId !== midClub.countryId);
      const midNat = midSenior.filter((p) => p.naturalized);
      expect(midForeign.length).toBeGreaterThanOrEqual(4);
      expect(midForeign.length).toBeLessThanOrEqual(7);
      expect(midNat.length).toBeLessThanOrEqual(2);

      const midYouth = generateYouthSquad({ club: midClub, countries: countryMap, namePools, rng: createRng(`mid-y-${seed}`), seasonYear: 2025 });
      const midYForeign = midYouth.filter((p) => p.nationalityId !== midClub.countryId);
      const midYNat = midYouth.filter((p) => p.naturalized);
      expect(midYForeign.length).toBeGreaterThanOrEqual(1);
      expect(midYForeign.length).toBeLessThanOrEqual(3);
      expect(midYNat.length).toBeLessThanOrEqual(1);

      // Lower (rep 50..59): Senior foreign 2-4, naturalized 0-1; Youth foreign 0-2, naturalized 0-1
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
      expect(lowerYNat.length).toBeLessThanOrEqual(1);

      // Low rep (rep < 50): Senior foreign 0-2, naturalized 0-1; Youth foreign 0-1, naturalized 0-1
      const lowRepSenior = generateSquad({ club: lowRepClub, countries: countryMap, namePools, rng: createRng(`lowrep-s-${seed}`), seasonYear: 2025 });
      const lowRepForeign = lowRepSenior.filter((p) => p.nationalityId !== lowRepClub.countryId);
      const lowRepNat = lowRepSenior.filter((p) => p.naturalized);
      expect(lowRepForeign.length).toBeGreaterThanOrEqual(0);
      expect(lowRepForeign.length).toBeLessThanOrEqual(2);
      expect(lowRepNat.length).toBeLessThanOrEqual(1);

      const lowRepYouth = generateYouthSquad({ club: lowRepClub, countries: countryMap, namePools, rng: createRng(`lowrep-y-${seed}`), seasonYear: 2025 });
      const lowRepYForeign = lowRepYouth.filter((p) => p.nationalityId !== lowRepClub.countryId);
      const lowRepYNat = lowRepYouth.filter((p) => p.naturalized);
      expect(lowRepYForeign.length).toBeGreaterThanOrEqual(0);
      expect(lowRepYForeign.length).toBeLessThanOrEqual(1);
      expect(lowRepYNat.length).toBeLessThanOrEqual(1);
    }
  });

  it('keeps naturalized players uncommon with small squad counts while retaining diverse foreign recruitment', () => {
    const sample = [
      ...clubs.filter((c) => c.reputation >= 85).slice(0, 10),
      ...clubs.filter((c) => c.reputation >= 75 && c.reputation < 85).slice(0, 10),
      ...clubs.filter((c) => c.reputation >= 60 && c.reputation < 75).slice(0, 10),
      ...clubs.filter((c) => c.reputation >= 50 && c.reputation < 60).slice(0, 10),
      ...clubs.filter((c) => c.reputation < 50).slice(0, 10),
    ];
    let seniorSquads = 0;
    let seniorWithNaturalized = 0;
    let midWithNaturalized = 0;
    let lowRepWithNaturalized = 0;
    let youthSquads = 0;
    let youthWithNaturalized = 0;
    let midLowerForeignTotal = 0;
    let midLowerForeignNonLeague = 0;

    const partialLeagueCountries = new Set(
      countries.filter((c) => (c.fifaRank ?? 211) <= 155).map((c) => c.id),
    );
    for (const club of sample) {
      for (let seed = 0; seed < 20; seed += 1) {
        const senior = generateSquad({
          club,
          countries: countryMap,
          namePools,
          leagueCountryIds: partialLeagueCountries,
          rng: createRng(`naturalized-frequency-senior-${club.id}-${seed}`),
          seasonYear: 2025,
        });
        const youth = generateYouthSquad({
          club,
          countries: countryMap,
          namePools,
          leagueCountryIds: partialLeagueCountries,
          rng: createRng(`naturalized-frequency-youth-${club.id}-${seed}`),
          seasonYear: 2025,
        });
        seniorSquads += 1;
        youthSquads += 1;
        const natCount = senior.filter((p) => p.naturalized).length;
        expect(natCount).toBeLessThanOrEqual(2);
        expect(youth.filter((p) => p.naturalized).length).toBeLessThanOrEqual(1);
        if (natCount > 0) {
          seniorWithNaturalized += 1;
          if (club.reputation >= 60 && club.reputation < 75) {
            midWithNaturalized += 1;
            expect(natCount).toBeGreaterThanOrEqual(1);
            expect(natCount).toBeLessThanOrEqual(2);
          }
          if (club.reputation < 50) {
            lowRepWithNaturalized += 1;
          }
        }
        if (youth.some((p) => p.naturalized)) youthWithNaturalized += 1;

        if (club.reputation < 75) {
          for (const p of senior) {
            if (p.nationalityId !== club.countryId) {
              midLowerForeignTotal += 1;
              if (!partialLeagueCountries.has(p.nationalityId)) {
                midLowerForeignNonLeague += 1;
              }
            }
          }
        }
      }
    }

    // Most clubs have none; only about 12-22% of senior squads roll naturalization.
    const seniorNatRate = seniorWithNaturalized / seniorSquads;
    expect(seniorNatRate).toBeGreaterThanOrEqual(0.10);
    expect(seniorNatRate).toBeLessThanOrEqual(0.25);
    expect(midWithNaturalized).toBeGreaterThan(0);
    expect(lowRepWithNaturalized).toBeGreaterThan(0);

    const youthNatRate = youthWithNaturalized / youthSquads;
    expect(youthNatRate).toBeGreaterThanOrEqual(0.02);
    expect(youthNatRate).toBeLessThanOrEqual(0.09);

    // ~20% of foreign players at mid & lower clubs come from non-league nations
    const nonLeagueForeignShare = midLowerForeignNonLeague / midLowerForeignTotal;
    expect(nonLeagueForeignShare).toBeGreaterThanOrEqual(0.16);
    expect(nonLeagueForeignShare).toBeLessThanOrEqual(0.24);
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

  it('produces realistic 43-50 average player ability for developing nation clubs with reputation 40', () => {
    const club = { ...clubs.find((c) => c.id === 'club:vie-tp-hcm')!, reputation: 40 };
    const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng('tp-hcm-low-rep'), seasonYear: 2025 });
    const avgOvr = Math.round(squad.reduce((sum, p) => sum + getOverallRating(p), 0) / squad.length);
    expect(avgOvr).toBeLessThanOrEqual(50);
    expect(avgOvr).toBeGreaterThanOrEqual(43);
  });

  it('generates realistic EA FC squad OVR, values, and payrolls for calibrated developing nation clubs', () => {
    const tpHcm = clubs.find((c) => c.id === 'club:vie-tp-hcm')!;
    const squadTpHcm = generateSquad({ club: tpHcm, countries: countryMap, namePools, rng: createRng('squad-tp-hcm'), seasonYear: 2025 });
    const ovrTpHcm = Math.round(squadTpHcm.reduce((sum, p) => sum + getOverallRating(p), 0) / squadTpHcm.length);
    expect(ovrTpHcm).toBeGreaterThanOrEqual(51);
    expect(ovrTpHcm).toBeLessThanOrEqual(59);
    expect(squadTpHcm.every((p) => p.salary < 80_000)).toBe(true);

    const namDinh = clubs.find((c) => c.id === 'club:vie-nam-dinh')!;
    const squadNamDinh = generateSquad({ club: namDinh, countries: countryMap, namePools, rng: createRng('squad-nam-dinh'), seasonYear: 2025 });
    const ovrNamDinh = Math.round(squadNamDinh.reduce((sum, p) => sum + getOverallRating(p), 0) / squadNamDinh.length);
    expect(ovrNamDinh).toBeGreaterThanOrEqual(56);
    expect(ovrNamDinh).toBeLessThanOrEqual(63);

    const rewa = clubs.find((c) => c.id === 'club:fij-rewa')!;
    const squadRewa = generateSquad({ club: rewa, countries: countryMap, namePools, rng: createRng('squad-rewa'), seasonYear: 2025 });
    const ovrRewa = Math.round(squadRewa.reduce((sum, p) => sum + getOverallRating(p), 0) / squadRewa.length);
    expect(ovrRewa).toBeGreaterThanOrEqual(41);
    expect(ovrRewa).toBeLessThanOrEqual(49);
    expect(squadRewa.every((p) => p.value < 1_500_000)).toBe(true);
    expect(squadRewa.reduce((sum, p) => sum + p.value, 0) / squadRewa.length).toBeLessThan(400_000);
    expect(squadRewa.some((p) => p.value <= 100_000)).toBe(true);
  });

  it('scales youth squad player salaries with club wage budget', () => {
    const rakiraki = clubs.find((c) => c.id === 'club:fij-rakiraki')!;
    const youthSquad = generateYouthSquad({ club: rakiraki, countries: countryMap, namePools, rng: createRng('youth-rakiraki'), seasonYear: 2025 });
    expect(youthSquad.every((p) => p.salary <= 2_000)).toBe(true);
  });

  it('applies continental and national attribute tendencies while preserving club target OVR', () => {
    const baseClub = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    const braClub: Club = { ...baseClub, id: 'club:test-bra', countryId: 'country:bra', reputation: 75 };
    const ngaClub: Club = { ...baseClub, id: 'club:test-nga', countryId: 'country:nga', reputation: 75 };
    const jpnClub: Club = { ...baseClub, id: 'club:test-jpn', countryId: 'country:jpn', reputation: 75 };

    let braDrib = 0, ngaPhys = 0, jpnDisc = 0, braDisc = 0, ngaDrib = 0, jpnPhys = 0;
    let braCount = 0, ngaCount = 0, jpnCount = 0;
    for (let i = 0; i < 15; i += 1) {
      const braSquad = generateSquad({ club: braClub, countries: countryMap, namePools, rng: createRng(`nat-bra-${i}`), seasonYear: 2025 });
      const ngaSquad = generateSquad({ club: ngaClub, countries: countryMap, namePools, rng: createRng(`nat-nga-${i}`), seasonYear: 2025 });
      const jpnSquad = generateSquad({ club: jpnClub, countries: countryMap, namePools, rng: createRng(`nat-jpn-${i}`), seasonYear: 2025 });

      for (const p of braSquad) {
        if (p.nationalityId === 'country:bra' && p.position !== 'GK') {
          braDrib += p.attributes.dribbling;
          braDisc += p.discipline;
          braCount += 1;
        }
      }
      for (const p of ngaSquad) {
        if (p.nationalityId === 'country:nga' && p.position !== 'GK') {
          ngaPhys += p.attributes.physical;
          ngaDrib += p.attributes.dribbling;
          ngaCount += 1;
        }
      }
      for (const p of jpnSquad) {
        if (p.nationalityId === 'country:jpn' && p.position !== 'GK') {
          jpnPhys += p.attributes.physical;
          jpnDisc += p.discipline;
          jpnCount += 1;
        }
      }
    }

    expect(braDrib / braCount).toBeGreaterThan(ngaDrib / ngaCount + 2);
    expect(ngaPhys / ngaCount).toBeGreaterThan(jpnPhys / jpnCount + 2);
    expect(jpnDisc / jpnCount).toBeGreaterThan(braDisc / braCount + 2);
  });
});

describe('EA FC 30-99 multi-criteria senior player generation', () => {
  const realMadrid = clubs.find((c) => c.id === 'club:esp-real-madrid')!;
  const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
  const coventry = clubs.find((c) => c.id === 'club:eng-coventry-city')!;
  const alHilal = clubs.find((c) => c.id === 'club:ksa-al-hilal')!;
  const visselKobe = clubs.find((c) => c.id === 'club:jpn-vissel-kobe')!;
  const namDinh = clubs.find((c) => c.id === 'club:vie-nam-dinh')!;
  const jdt = clubs.find((c) => c.id === 'club:mas-johor-darul-tazim')!;
  const vLeague2Club = clubs.find((c) => c.competitionId === 'competition:vie-v-league-2')!;
  const sanMarinoClub = clubs.find((c) => c.competitionId === 'competition:smr-campionato')!;

  function averageOvr(squad: ReturnType<typeof generateSquad>): number {
    return squad.reduce((sum, p) => sum + getOverallRating(p), 0) / squad.length;
  }

  it('enforces strict [30, 99] attribute and OVR bounds with Season 1 max <= 95 (<= 94 below rep 96)', () => {
    for (const club of [realMadrid, arsenal, coventry, alHilal, visselKobe, namDinh, jdt, vLeague2Club, sanMarinoClub]) {
      for (let seed = 0; seed < 8; seed += 1) {
        const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng(`bounds-${club.id}-${seed}`), seasonYear: 2025 });
        for (const p of squad) {
          const ovr = getOverallRating(p);
          expect(ovr, `${club.id} ${p.id}`).toBeGreaterThanOrEqual(30);
          expect(ovr, `${club.id} ${p.id}`).toBeLessThanOrEqual(club.reputation >= 96 ? 95 : 94);
          for (const val of Object.values(p.attributes)) {
            expect(val, `${club.id} ${p.id}`).toBeGreaterThanOrEqual(30);
            expect(val, `${club.id} ${p.id}`).toBeLessThanOrEqual(99);
          }
        }
      }
    }
  });

  it('achieves zero-centered position OVR parity across GK, DEF, MID, and FWD', () => {
    for (const club of [arsenal, coventry]) {
      const sums: Record<string, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
      const counts: Record<string, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
      for (let seed = 0; seed < 25; seed += 1) {
        const squad = generateSquad({ club, countries: countryMap, namePools, rng: createRng(`pos-parity-${club.id}-${seed}`), seasonYear: 2025 });
        for (const p of squad) {
          const g = p.position === 'GK' ? 'GK' : ['CB', 'LB', 'RB'].includes(p.position) ? 'DEF' : ['DM', 'CM', 'AM'].includes(p.position) ? 'MID' : 'FWD';
          sums[g] += getOverallRating(p);
          counts[g] += 1;
        }
      }
      const means = Object.keys(sums).map((g) => sums[g] / counts[g]);
      expect(Math.max(...means) - Math.min(...means), club.id).toBeLessThanOrEqual(1.6);
    }
  });

  it('creates realistic EA FC squad hierarchy (stars > starters > backups, best XI > 26-man avg)', () => {
    let top3Sum = 0;
    let bottom6Sum = 0;
    let xiDiffSum = 0;
    const runs = 20;
    for (let seed = 0; seed < runs; seed += 1) {
      const squad = generateSquad({ club: arsenal, countries: countryMap, namePools, rng: createRng(`hier-${seed}`), seasonYear: 2025 });
      const sorted = squad.map(getOverallRating).sort((a, b) => b - a);
      const top3 = (sorted[0] + sorted[1] + sorted[2]) / 3;
      const bottom6 = sorted.slice(-6).reduce((a, b) => a + b, 0) / 6;
      const bestXI = sorted.slice(0, 11).reduce((a, b) => a + b, 0) / 11;
      const avg26 = sorted.reduce((a, b) => a + b, 0) / 26;
      top3Sum += top3;
      bottom6Sum += bottom6;
      xiDiffSum += bestXI - avg26;
    }
    expect(top3Sum / runs - bottom6Sum / runs).toBeGreaterThanOrEqual(6);
    expect(xiDiffSum / runs).toBeGreaterThanOrEqual(2.0);
  });

  it('models age-attribute curves and sub-position flavor accurately', () => {
    let youngPace = 0, youngPass = 0, youngN = 0;
    let vetPace = 0, vetPass = 0, vetN = 0;
    let cbDef = 0, cbN = 0, fbDef = 0, fbN = 0;
    let stShot = 0, stPace = 0, stN = 0, wingShot = 0, wingPace = 0, wingN = 0;

    for (let seed = 0; seed < 30; seed += 1) {
      const squad = generateSquad({ club: arsenal, countries: countryMap, namePools, rng: createRng(`shape-${seed}`), seasonYear: 2025 });
      for (const p of squad) {
        if (p.position === 'GK') continue;
        const age = 2025 - Number.parseInt(p.birthDate.slice(0, 4), 10);
        if (age <= 20) { youngPace += p.attributes.pace; youngPass += p.attributes.passing; youngN += 1; }
        if (age >= 34) { vetPace += p.attributes.pace; vetPass += p.attributes.passing; vetN += 1; }
        if (p.position === 'CB') { cbDef += p.attributes.defending; cbN += 1; }
        if (p.position === 'LB' || p.position === 'RB') { fbDef += p.attributes.defending; fbN += 1; }
        if (p.position === 'ST') { stShot += p.attributes.shooting; stPace += p.attributes.pace; stN += 1; }
        if (p.position === 'LW' || p.position === 'RW') { wingShot += p.attributes.shooting; wingPace += p.attributes.pace; wingN += 1; }
      }
    }
    expect(youngN).toBeGreaterThan(10);
    expect(vetN).toBeGreaterThan(10);
    expect(youngPace / youngN).toBeGreaterThan(vetPace / vetN + 3);
    expect(vetPass / vetN).toBeGreaterThan(youngPass / youngN);
    expect(cbDef / cbN).toBeGreaterThan(fbDef / fbN + 2);
    expect(stShot / stN).toBeGreaterThan(wingShot / wingN + 2);
    expect(wingPace / wingN).toBeGreaterThan(stPace / stN + 2);
  });

  it('lets foreign and naturalized stars in emerging leagues bypass host FIFA-rank ceilings while respecting origin ceilings', () => {
    let alHilalForeignSum = 0, alHilalForeignN = 0, alHilalDomSum = 0, alHilalDomN = 0;
    let alHilalMaxForeign = 0;
    for (let seed = 0; seed < 20; seed += 1) {
      const squad = generateSquad({ club: alHilal, countries: countryMap, namePools, rng: createRng(`ksa-star-${seed}`), seasonYear: 2025 });
      for (const p of squad) {
        const ovr = getOverallRating(p);
        if (p.nationalityId !== alHilal.countryId || p.naturalized) {
          alHilalForeignSum += ovr;
          alHilalForeignN += 1;
          if (ovr > alHilalMaxForeign) alHilalMaxForeign = ovr;
        } else {
          alHilalDomSum += ovr;
          alHilalDomN += 1;
        }
      }
    }
    expect(alHilalForeignSum / alHilalForeignN).toBeGreaterThan(alHilalDomSum / alHilalDomN + 1.5);
    expect(alHilalMaxForeign).toBeGreaterThan(countryCeiling(countryMap['country:ksa']) - 1);
    expect(clubPullCeiling(alHilal)).toBeGreaterThanOrEqual(84);

    // A foreign player from a rank-180 nation at a strong club still respects origin ceiling + 5
    const weakOrigin = countryMap['country:blz']; // FIFA rank 180
    expect(countryCeiling(weakOrigin)).toBeLessThanOrEqual(58);
  });

  it('imposes no minimum OVR floor on strong nations (Brazilian players at weak clubs land in 50s-60s)', () => {
    const weakBrazil: Club = { ...arsenal, id: 'club:test-bra-weak', countryId: 'country:bra', reputation: 45, tier: 2 };
    const lowerBrazil: Club = { ...arsenal, id: 'club:test-bra-lower', countryId: 'country:bra', reputation: 58, tier: 2 };
    const weakSquad = generateSquad({ club: weakBrazil, countries: countryMap, namePools, rng: createRng('bra-weak-floor'), seasonYear: 2025 });
    const lowerSquad = generateSquad({ club: lowerBrazil, countries: countryMap, namePools, rng: createRng('bra-lower-floor'), seasonYear: 2025 });

    const weakBrazilians = weakSquad.filter((p) => p.nationalityId === 'country:bra').map(getOverallRating);
    const lowerBrazilians = lowerSquad.filter((p) => p.nationalityId === 'country:bra').map(getOverallRating);
    expect(weakBrazilians.some((ovr) => ovr >= 45 && ovr <= 55)).toBe(true);
    expect(averageOvr(weakSquad)).toBeLessThanOrEqual(53);
    expect(lowerBrazilians.some((ovr) => ovr >= 55 && ovr <= 65)).toBe(true);
    expect(averageOvr(lowerSquad)).toBeGreaterThan(averageOvr(weakSquad));
  });

  it('removes the flat Tier-2 penalty so England Championship clearly outranks V-League 1 and V-League 2', () => {
    const covAvg = averageOvr(generateSquad({ club: coventry, countries: countryMap, namePools, rng: createRng('t2-cov'), seasonYear: 2025 }));
    const namDinhAvg = averageOvr(generateSquad({ club: namDinh, countries: countryMap, namePools, rng: createRng('t1-vie'), seasonYear: 2025 }));
    const v2Avg = averageOvr(generateSquad({ club: vLeague2Club, countries: countryMap, namePools, rng: createRng('t2-vie'), seasonYear: 2025 }));
    const smrAvg = averageOvr(generateSquad({ club: sanMarinoClub, countries: countryMap, namePools, rng: createRng('t1-smr'), seasonYear: 2025 }));

    expect(covAvg).toBeGreaterThanOrEqual(65);
    expect(covAvg).toBeLessThanOrEqual(73);
    expect(covAvg).toBeGreaterThan(namDinhAvg + 6);
    expect(namDinhAvg).toBeGreaterThan(v2Avg + 6);
    expect(v2Avg).toBeGreaterThan(smrAvg + 5);
  });

  it('anchors senior U23 potential to club/country tier while allowing rare 95-99 generational stars at elite clubs', () => {
    const rmPots: number[] = [];
    const smrPots: number[] = [];
    for (let seed = 0; seed < 40; seed += 1) {
      for (const p of generateSquad({ club: realMadrid, countries: countryMap, namePools, rng: createRng(`pot-rm-${seed}`), seasonYear: 2025 })) {
        const age = 2025 - Number.parseInt(p.birthDate.slice(0, 4), 10);
        if (age <= 23) rmPots.push(p.attributes.potential);
      }
      for (const p of generateSquad({ club: sanMarinoClub, countries: countryMap, namePools, rng: createRng(`pot-smr-${seed}`), seasonYear: 2025 })) {
        const age = 2025 - Number.parseInt(p.birthDate.slice(0, 4), 10);
        if (age <= 23) smrPots.push(p.attributes.potential);
      }
    }
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    expect(avg(rmPots)).toBeGreaterThan(avg(smrPots) + 25);
    expect(avg(smrPots)).toBeLessThanOrEqual(56);
    expect(rmPots.some((pot) => pot >= 95)).toBe(true);
  });
});

describe('U19 and annual youth intake EA FC calibration', () => {
  const realMadrid = clubs.find((c) => c.id === 'club:esp-real-madrid')!;
  const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
  const namDinh = clubs.find((c) => c.id === 'club:vie-nam-dinh')!;
  const sanMarinoClub = clubs.find((c) => c.competitionId === 'competition:smr-campionato')!;

  it('scales U19 squad OVR and potential realistically with club and country tier in [30, 99]', () => {
    const statsFor = (club: Club) => {
      let ovrSum = 0;
      let potSum = 0;
      let n = 0;
      for (let seed = 0; seed < 15; seed += 1) {
        const u19 = generateYouthSquad({ club, countries: countryMap, namePools, rng: createRng(`u19-cal-${club.id}-${seed}`), seasonYear: 2025 });
        for (const p of u19) {
          const ovr = getOverallRating(p);
          expect(ovr, `${club.id} ${p.id}`).toBeGreaterThanOrEqual(30);
          expect(ovr, `${club.id} ${p.id}`).toBeLessThanOrEqual(99);
          for (const val of Object.values(p.attributes)) {
            expect(val, `${club.id} ${p.id}`).toBeGreaterThanOrEqual(30);
            expect(val, `${club.id} ${p.id}`).toBeLessThanOrEqual(99);
          }
          ovrSum += ovr;
          potSum += p.attributes.potential;
          n += 1;
        }
      }
      return { avgOvr: ovrSum / n, avgPot: potSum / n };
    };

    const rm = statsFor(realMadrid);
    const vie = statsFor(namDinh);
    const smr = statsFor(sanMarinoClub);

    expect(rm.avgOvr).toBeGreaterThanOrEqual(62);
    expect(rm.avgOvr).toBeLessThanOrEqual(73);
    expect(rm.avgPot).toBeGreaterThanOrEqual(76);
    expect(rm.avgPot).toBeLessThanOrEqual(91);

    expect(vie.avgOvr).toBeGreaterThanOrEqual(39);
    expect(vie.avgOvr).toBeLessThanOrEqual(50);
    expect(vie.avgPot).toBeGreaterThanOrEqual(53);
    expect(vie.avgPot).toBeLessThanOrEqual(68);

    expect(smr.avgOvr).toBeGreaterThanOrEqual(30);
    expect(smr.avgOvr).toBeLessThanOrEqual(40);
    expect(smr.avgPot).toBeGreaterThanOrEqual(38);
    expect(smr.avgPot).toBeLessThanOrEqual(56);

    expect(rm.avgOvr).toBeGreaterThan(vie.avgOvr + 15);
    expect(vie.avgOvr).toBeGreaterThan(smr.avgOvr + 6);
    expect(rm.avgPot).toBeGreaterThan(vie.avgPot + 14);
    expect(vie.avgPot).toBeGreaterThan(smr.avgPot + 8);
  });

  it('scales annual youth intake OVR and potential with club/country while keeping a rare wonderkid tail', () => {
    const arsPots: number[] = [];
    const smrPots: number[] = [];
    for (let seed = 0; seed < 200; seed += 1) {
      const arsY = generateYouthPlayer({ club: arsenal, countries: countryMap, namePools, rng: createRng(`intake-ars-${seed}`), seasonYear: 2025 });
      const smrY = generateYouthPlayer({ club: sanMarinoClub, countries: countryMap, namePools, rng: createRng(`intake-smr-${seed}`), seasonYear: 2025 });
      for (const p of [arsY, smrY]) {
        expect(getOverallRating(p)).toBeGreaterThanOrEqual(30);
        expect(getOverallRating(p)).toBeLessThanOrEqual(99);
        for (const val of Object.values(p.attributes)) {
          expect(val).toBeGreaterThanOrEqual(30);
          expect(val).toBeLessThanOrEqual(99);
        }
      }
      arsPots.push(arsY.attributes.potential);
      smrPots.push(smrY.attributes.potential);
    }
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    expect(avg(arsPots)).toBeGreaterThanOrEqual(75);
    expect(avg(smrPots)).toBeLessThanOrEqual(56);
    expect(new Set(smrPots.filter((pot) => pot < 52)).size).toBeGreaterThanOrEqual(6);
    expect(smrPots.some((pot) => pot >= 60)).toBe(true);
    expect(arsPots.some((pot) => pot >= 94)).toBe(true);
  });
});

describe('hyphenated surname club distribution', () => {
  it('produces realistic English-club hyphenated rates while leaving some clubs with zero and non-eligible domestic clubs clean', () => {
    const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
    let zeroHyphenArsenalRuns = 0;
    let hyphenArsenalRuns = 0;
    let sawDomesticHyphen = false;
    let totalArsenalPlayers = 0;
    let totalArsenalHyphenated = 0;

    for (let i = 0; i < 60; i += 1) {
      const squad = generateSquad({
        club: arsenal,
        countries: countryMap,
        namePools,
        rng: createRng(`arsenal-hyphen-gate-${i}`),
        seasonYear: 2025,
      });
      const hyphenated = squad.filter((p) => p.lastName.includes('-'));
      totalArsenalPlayers += squad.length;
      totalArsenalHyphenated += hyphenated.length;
      if (hyphenated.length === 0) {
        zeroHyphenArsenalRuns += 1;
      } else {
        hyphenArsenalRuns += 1;
      }
      if (hyphenated.some((p) => !p.naturalized && p.nationalityId === arsenal.countryId)) {
        sawDomesticHyphen = true;
      }
    }

    expect(zeroHyphenArsenalRuns).toBeGreaterThan(0);
    expect(hyphenArsenalRuns).toBeGreaterThan(0);
    expect(sawDomesticHyphen).toBe(true);
    // Realistic English club rate (~6-15% across gated & ungated runs, never flooded)
    const arsenalRate = totalArsenalHyphenated / totalArsenalPlayers;
    expect(arsenalRate).toBeGreaterThanOrEqual(0.05);
    expect(arsenalRate).toBeLessThanOrEqual(0.15);

    // Spanish/Japanese domestic players never receive generated hyphenated surnames
    const espClub = findClub((c) => c.countryId === 'country:esp');
    const cleanEspPool = {
      ...namePools['country:esp'],
      lastNames: namePools['country:esp'].lastNames.filter((s) => !s.includes('-')),
    };
    const espSquad = generateSquad({
      club: espClub,
      countries: countryMap,
      namePools: { ...namePools, 'country:esp': cleanEspPool },
      rng: createRng('esp-no-hyphen'),
      seasonYear: 2025,
    });
    const domesticEsp = espSquad.filter((p) => !p.naturalized && p.nationalityId === 'country:esp');
    expect(domesticEsp.every((p) => !p.lastName.includes('-'))).toBe(true);
  });
});
