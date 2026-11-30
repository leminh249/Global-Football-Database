import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import type { Confederation } from '../../domain/types';
import { createRng } from '../rng';
import { generateSquad } from '../generation/players';
import { makePlayer } from '../../test/fixtures';
import {
  CONTINENTAL_PROFILES,
  getCountryAttributeBias,
  getCountryPhysiqueBias,
  getTeamDuelBias,
  getPlayerStaminaDrain,
  getTeamPlaystyleProfile,
} from './profiles';

const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const clubs = loadClubs();
const namePools = loadNamePools();

describe('continental and country football profiles', () => {
  it('keeps regional physique tendencies small with overlapping individual ranges', () => {
    const biases = Object.values(countries).map(getCountryPhysiqueBias);
    expect(new Set(biases.map((b) => `${b.heightCm}/${b.weightKg}`)).size).toBe(6);
    expect(biases.every((b) => Math.abs(b.heightCm) <= 2 && Math.abs(b.weightKg) <= 2)).toBe(true);
    expect(getCountryPhysiqueBias(undefined)).toEqual({ heightCm: 0, weightKg: 0 });
  });

  it('uses outfield physique and physical ability for a small, symmetric duel advantage', () => {
    const small = makePlayer({ heightCm: 170, weightKg: 65 });
    const tall = { ...small, heightCm: 190, weightKg: 85 };
    const bias = getTeamDuelBias([tall], [small]);
    expect(bias).toBeGreaterThan(0);
    expect(bias).toBeLessThanOrEqual(0.012);
    expect(getTeamDuelBias([small], [tall])).toBeCloseTo(-bias);
    expect(getTeamDuelBias([tall], [tall])).toBe(0);
    expect(getTeamDuelBias([], [tall])).toBe(0);
    expect(getTeamDuelBias([small, { ...tall, position: 'GK' }], [small])).toBe(0);
    expect(getTeamDuelBias([{ ...tall, heightCm: 300, weightKg: 300 }], [small])).toBeLessThanOrEqual(0.012);
    expect(getTeamDuelBias([{ ...small, attributes: { ...small.attributes, physical: 95 } }], [small])).toBeGreaterThan(0);
  });

  it('adds only a small stamina cost for heavier builds at the same height', () => {
    const player = makePlayer({ heightCm: 180, weightKg: 70 });
    const base = getPlayerStaminaDrain(player, countries, 'balanced');
    const heavy = getPlayerStaminaDrain({ ...player, weightKg: 90 }, countries, 'balanced');
    expect(heavy).toBeGreaterThan(base);
    expect(heavy / base).toBeLessThan(1.07);
  });
  it('defines distinct playstyle and stamina profiles for all 6 confederations', () => {
    const confederations: Confederation[] = ['UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC'];
    const signatures = new Set<string>();

    for (const conf of confederations) {
      const profile = CONTINENTAL_PROFILES[conf];
      expect(profile).toBeDefined();
      expect(profile.staminaDrainMultiplier).toBeGreaterThan(0.7);
      expect(profile.staminaDrainMultiplier).toBeLessThan(1.3);
      signatures.add(
        [
          profile.possessionBias,
          profile.shotTempoBias,
          profile.finishingBias,
          profile.defensiveStructureBias,
          profile.foulIntensity,
          profile.staminaDrainMultiplier,
        ].join('|'),
      );
    }

    expect(signatures.size).toBe(6);
    expect(CONTINENTAL_PROFILES.CAF.staminaDrainMultiplier).toBeLessThan(CONTINENTAL_PROFILES.UEFA.staminaDrainMultiplier);
    expect(CONTINENTAL_PROFILES.AFC.foulIntensity).toBeLessThan(CONTINENTAL_PROFILES.CONMEBOL.foulIntensity);
    expect(CONTINENTAL_PROFILES.UEFA.possessionBias).toBeGreaterThan(CONTINENTAL_PROFILES.OFC.possessionBias);
  });

  it('blends club confederation/country with active player nationalities', () => {
    const barca = clubs.find((c) => c.id === 'club:esp-barcelona')!;
    const squad = generateSquad({ club: barca, countries, namePools, rng: createRng('prof-1'), seasonYear: 2025 });
    const xi = squad.slice(0, 11);

    const espProfile = getTeamPlaystyleProfile(barca, xi, countries);
    const cafXi = xi.map((p) => ({ ...p, nationalityId: 'country:nga' }));
    const blendedCafProfile = getTeamPlaystyleProfile(barca, cafXi, countries);

    expect(espProfile.possessionBias).toBeGreaterThan(blendedCafProfile.possessionBias);
    expect(blendedCafProfile.staminaDrainMultiplier).toBeLessThan(espProfile.staminaDrainMultiplier);
  });

  it('computes lower stamina drain for high-physical, GK, and CAF/AFC players', () => {
    const barca = clubs.find((c) => c.id === 'club:esp-barcelona')!;
    const squad = generateSquad({ club: barca, countries, namePools, rng: createRng('prof-2'), seasonYear: 2025 });
    const cm = squad.find((p) => p.position === 'CM')!;
    const gk = squad.find((p) => p.position === 'GK')!;

    const lowPhys = { ...cm, nationalityId: 'country:esp', attributes: { ...cm.attributes, physical: 55 } };
    const highPhys = { ...cm, nationalityId: 'country:esp', attributes: { ...cm.attributes, physical: 88 } };
    const cafCm = { ...cm, nationalityId: 'country:sen', attributes: { ...cm.attributes, physical: 75 } };
    const ofcCm = { ...cm, nationalityId: 'country:nzl', attributes: { ...cm.attributes, physical: 75 } };

    expect(getPlayerStaminaDrain(highPhys, countries, 'balanced')).toBeLessThan(
      getPlayerStaminaDrain(lowPhys, countries, 'balanced'),
    );
    expect(getPlayerStaminaDrain(gk, countries, 'balanced')).toBeLessThan(
      getPlayerStaminaDrain(cm, countries, 'balanced'),
    );
    expect(getPlayerStaminaDrain(cafCm, countries, 'balanced')).toBeLessThan(
      getPlayerStaminaDrain(ofcCm, countries, 'balanced'),
    );
    expect(getPlayerStaminaDrain(cm, countries, 'attacking')).toBeGreaterThan(
      getPlayerStaminaDrain(cm, countries, 'defensive'),
    );
  });

  it('returns distinct attribute biases by country and confederation', () => {
    const bra = getCountryAttributeBias(countries['country:bra']);
    const ita = getCountryAttributeBias(countries['country:ita']);
    const nga = getCountryAttributeBias(countries['country:nga']);
    const jpn = getCountryAttributeBias(countries['country:jpn']);

    expect(bra.dribbling).toBeGreaterThan(ita.dribbling);
    expect(ita.defending).toBeGreaterThan(bra.defending);
    expect(nga.physical).toBeGreaterThan(jpn.physical);
    expect(jpn.discipline).toBeGreaterThan(bra.discipline);
  });

  it('gives Russia a physical, structured playstyle, physique, and stamina profile', () => {
    const rusAttr = getCountryAttributeBias(countries['country:rus']);
    const polAttr = getCountryAttributeBias(countries['country:pol']);
    expect(rusAttr.physical).toBeGreaterThan(polAttr.physical);
    expect(rusAttr.defending).toBeGreaterThan(polAttr.defending);

    const rusPhysique = getCountryPhysiqueBias(countries['country:rus']);
    const polPhysique = getCountryPhysiqueBias(countries['country:pol']);
    expect(rusPhysique.heightCm).toBeGreaterThan(polPhysique.heightCm);
    expect(rusPhysique.weightKg).toBeGreaterThan(polPhysique.weightKg);

    const rusCm = makePlayer({ position: 'CM', nationalityId: 'country:rus' });
    const polCm = makePlayer({ position: 'CM', nationalityId: 'country:pol' });
    expect(getPlayerStaminaDrain(rusCm, countries, 'balanced')).toBeLessThan(
      getPlayerStaminaDrain(polCm, countries, 'balanced'),
    );
  });
});
