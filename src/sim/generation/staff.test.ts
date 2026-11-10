import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { FORMATION_SLOTS } from '../../domain/constants';
import { buildDisplayName } from '../../domain/personName';
import type { Club } from '../../domain/types';
import { createRng } from '../rng';
import { foreignStaffChance, generateClubStaff, seedPreCareerStaffHistory } from './staff';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((c) => [c.id, c]));
const clubs = loadClubs();
const club = clubs[0];
const eliteClub = clubs.find((candidate) => candidate.id === 'club:ger-bayern-munich')!;

function findClub(predicate: (club: Club) => boolean): Club {
  const c = clubs.find(predicate);
  if (!c) throw new Error('Test club not found');
  return c;
}

describe('generateClubStaff', () => {
  it('creates one head coach and one assistant', () => {
    const staff = generateClubStaff({ club, countries: countryMap, namePools, rng: createRng('staff-seed'), seasonYear: 2025 });
    expect(staff).toHaveLength(2);
    expect(staff.map((s) => s.role).sort()).toEqual(['assistant', 'head_coach']);
    expect(staff.every((s) => s.clubId === club.id)).toBe(true);
    expect(staff.every((s) => s.attributes.tactics >= 30 && s.attributes.tactics <= 95)).toBe(true);
  });

  it('satisfies the staff invariants and is deterministic', () => {
    const input = { club, countries: countryMap, namePools, rng: createRng('staff-invariants'), seasonYear: 2025 };
    const a = generateClubStaff(input);
    const b = generateClubStaff({ ...input, rng: createRng('staff-invariants') });
    expect(a).toEqual(b);

    expect(new Set(a.map((member) => member.id)).size).toBe(2);
    for (const member of a) {
      expect(member.id).toMatch(/^staff:[a-z0-9-]+-(head|assistant)-001$/);
      expect(member.retired).toBe(false);
      expect(member.displayName).toBe(buildDisplayName(
        member, namePools[member.nationalityId]!.nameOrder ?? 'given-first',
      ));
      expect(member.nationalityId === club.countryId || Boolean(namePools[member.nationalityId])).toBe(true);
      const age = 2025 - Number(member.birthDate.slice(0, 4));
      expect(age).toBeGreaterThanOrEqual(35);
      expect(age).toBeLessThanOrEqual(65);
      expect(member.contractUntilSeason).toBeGreaterThanOrEqual(2026);
      expect(member.contractUntilSeason).toBeLessThanOrEqual(2029);
      expect(member.salary).toBeGreaterThan(0);
      expect(member.preferredFormation in FORMATION_SLOTS).toBe(true);
      expect(['attacking', 'balanced', 'defensive']).toContain(member.style);
      expect(member.clubHistory).toEqual([
        { seasonId: 'season:2025-26', clubId: club.id, role: member.role },
      ]);
      for (const value of Object.values(member.attributes)) {
        expect(value).toBeGreaterThanOrEqual(30);
        expect(value).toBeLessThanOrEqual(95);
      }
    }
    expect(new Set(a.map((member) => member.displayName)).size).toBe(2);
  });

  it('determines foreign staff chance based on club recruitment tier', () => {
    const elite = findClub((c) => c.reputation >= 85);
    const strong = findClub((c) => c.reputation >= 75 && c.reputation < 85);
    const mid = findClub((c) => c.reputation >= 60 && c.reputation < 75);
    const lower = findClub((c) => c.reputation < 60);

    expect(foreignStaffChance(elite)).toBe(0.50);
    expect(foreignStaffChance(strong)).toBe(0.40);
    expect(foreignStaffChance(mid)).toBe(0.30);
    expect(foreignStaffChance(lower)).toBe(0.15);
  });

  it('keeps elite club staff from top-ranked football nations', () => {
    let totalForeign = 0;
    let top100Foreign = 0;

    for (let seed = 0; seed < 50; seed += 1) {
      const staff = generateClubStaff({
        club: eliteClub,
        countries: countryMap,
        namePools,
        rng: createRng(`elite-staff-imports-${seed}`),
        seasonYear: 2025,
      });
      for (const member of staff.filter((candidate) => candidate.nationalityId !== eliteClub.countryId)) {
        expect(namePools[member.nationalityId]).toBeDefined();
        totalForeign += 1;
        if ((countryMap[member.nationalityId]?.fifaRank ?? 211) <= 100) {
          top100Foreign += 1;
        }
      }
    }
    expect(totalForeign).toBeGreaterThan(0);
    expect(top100Foreign / totalForeign).toBeGreaterThanOrEqual(0.95);
  });

  it('scales empirical foreign staff rate with recruitment tiers', () => {
    const elite = findClub((c) => c.reputation >= 85);
    const lower = findClub((c) => c.reputation < 60);

    let eliteForeignCount = 0;
    let lowerForeignCount = 0;
    const totalStaffSamples = 100; // 50 runs * 2 staff members = 100 staff

    for (let seed = 0; seed < 50; seed += 1) {
      const eStaff = generateClubStaff({ club: elite, countries: countryMap, namePools, rng: createRng(`scale-e-${seed}`), seasonYear: 2025 });
      eliteForeignCount += eStaff.filter((s) => s.nationalityId !== elite.countryId).length;

      const lStaff = generateClubStaff({ club: lower, countries: countryMap, namePools, rng: createRng(`scale-l-${seed}`), seasonYear: 2025 });
      lowerForeignCount += lStaff.filter((s) => s.nationalityId !== lower.countryId).length;
    }

    const eliteRate = eliteForeignCount / totalStaffSamples;
    const lowerRate = lowerForeignCount / totalStaffSamples;

    // Expected ~0.50 vs ~0.15: elite rate should be significantly higher than lower rate
    expect(eliteRate).toBeGreaterThan(0.35);
    expect(eliteRate).toBeLessThan(0.65);
    expect(lowerRate).toBeGreaterThan(0.05);
    expect(lowerRate).toBeLessThan(0.25);
    expect(eliteRate).toBeGreaterThan(lowerRate * 2);
  });

  it('reuses a caller ID set so replacements cannot overwrite released staff', () => {
    const slug = club.id.replace(/^club:/, '');
    const releasedHeadCoachId = `staff:${slug}-head-001`;
    const existingIds = new Set([releasedHeadCoachId]);
    const staff = generateClubStaff({
      club,
      countries: countryMap,
      namePools,
      rng: createRng('staff-replacement'),
      seasonYear: 2025,
      existingIds,
    });
    expect(staff.map((member) => member.id)).not.toContain(releasedHeadCoachId);
    expect(staff.every((member) => existingIds.has(member.id))).toBe(true);
  });

  it('keeps IDs disjoint across clubs', () => {
    const ids = new Set<string>();
    for (const squadClub of loadClubs().slice(0, 3)) {
      for (const member of generateClubStaff({
        club: squadClub,
        countries: countryMap,
        namePools,
        rng: createRng(`staff-cross:${squadClub.id}`),
        seasonYear: 2025,
      })) {
        expect(ids.has(member.id)).toBe(false);
        ids.add(member.id);
      }
    }
    expect(ids.size).toBe(6);
  });

  it('generates plausible pre-career managerial history for staff', () => {
    const clubs = loadClubs();
    const staff = generateClubStaff({
      club,
      countries: countryMap,
      namePools,
      rng: createRng('staff-history-test'),
      seasonYear: 2025,
    })[0]; // head coach, age >= 35

    const withHistory = seedPreCareerStaffHistory(staff, clubs, createRng('staff-hist-seed'), 2025);
    expect(withHistory.clubHistory.length).toBeGreaterThan(1);
    // Last entry is the current season
    const currentEntry = withHistory.clubHistory[withHistory.clubHistory.length - 1];
    expect(currentEntry.seasonId).toBe('season:2025-26');
    expect(currentEntry.clubId).toBe(club.id);

    // Prior entries are in previous seasons
    for (let i = 0; i < withHistory.clubHistory.length - 1; i += 1) {
      const entry = withHistory.clubHistory[i];
      const year = Number(entry.seasonId.slice(7, 11));
      expect(year).toBeLessThan(2025);
      expect(['head_coach', 'assistant']).toContain(entry.role);
      expect(clubs.some((c) => c.id === entry.clubId)).toBe(true);
    }
  });
});
