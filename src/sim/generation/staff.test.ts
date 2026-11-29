import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { FORMATION_SLOTS } from '../../domain/constants';
import { buildDisplayName } from '../../domain/personName';
import type { Club } from '../../domain/types';
import { makeStaff } from '../../test/fixtures';
import { createRng } from '../rng';
import {
  clubCoachNationalityWeight,
  coachCountryQualityWeight,
  ELITE_COACHING_NATIONS,
  ESTABLISHED_UEFA_COACHING_NATIONS,
  foreignCoachCountryWeight,
  foreignCoachOriginChoices,
  foreignStaffChance,
  generateClubStaff,
  seedPreCareerStaffHistory,
} from './staff';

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

  it('uses a 55% domestic / 45% foreign staff generation rate for clubs', () => {
    const elite = findClub((c) => c.reputation >= 85);
    const strong = findClub((c) => c.reputation >= 75 && c.reputation < 85);
    const mid = findClub((c) => c.reputation >= 60 && c.reputation < 75);
    const lower = findClub((c) => c.reputation < 60);

    expect(foreignStaffChance(elite)).toBe(0.45);
    expect(foreignStaffChance(strong)).toBe(0.45);
    expect(foreignStaffChance(mid)).toBe(0.45);
    expect(foreignStaffChance(lower)).toBe(0.45);
  });

  it('keeps elite club staff strictly within realistic football coaching schools (never random AFC/CAF/OFC)', () => {
    const brazilClub = findClub((c) => c.countryId === 'country:bra' && c.reputation >= 80);
    const allowedElite = new Set([...ELITE_COACHING_NATIONS]);

    for (const targetClub of [eliteClub, brazilClub]) {
      const choices = foreignCoachOriginChoices({
        hostCountryId: targetClub.countryId,
        tier: 'elite',
        countries: countryMap,
        namePools,
      });
      expect(choices.length).toBeGreaterThan(0);
      expect(choices.some((c) => c.value === 'country:kor')).toBe(false);
      expect(choices.some((c) => c.value === 'country:qat')).toBe(false);
      expect(choices.some((c) => c.value === 'country:uzb')).toBe(false);
      for (const c of choices) {
        const country = countryMap[c.value]!;
        const isSameConfElite = country.confederation === countryMap[targetClub.countryId]!.confederation
          && (country.fifaRank ?? 211) <= 30;
        expect(allowedElite.has(c.value) || isSameConfElite, c.value).toBe(true);
      }
    }

    // Lower AFC club (e.g. Vietnam) hires AFC regional powers or UEFA/CONMEBOL coaching schools,
    // never random weak out-of-region nations (e.g. Djibouti or Anguilla).
    const vieChoices = foreignCoachOriginChoices({
      hostCountryId: 'country:vie',
      tier: 'lower',
      countries: countryMap,
      namePools,
    });
    const allowedCross = new Set([...ELITE_COACHING_NATIONS, ...ESTABLISHED_UEFA_COACHING_NATIONS]);
    expect(vieChoices.some((c) => c.value === 'country:kor')).toBe(true);
    expect(vieChoices.some((c) => c.value === 'country:jpn')).toBe(true);
    expect(vieChoices.some((c) => c.value === 'country:fra')).toBe(true);
    expect(vieChoices.some((c) => c.value === 'country:dji')).toBe(false);
    expect(vieChoices.some((c) => c.value === 'country:aia')).toBe(false);
    for (const c of vieChoices) {
      const country = countryMap[c.value]!;
      expect(country.confederation === 'AFC' || allowedCross.has(c.value), c.value).toBe(true);
    }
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

  it('empirically generates roughly 55% domestic and 45% foreign club staff', () => {
    const elite = findClub((c) => c.reputation >= 85);
    const lower = findClub((c) => c.reputation < 60);

    let eliteForeignCount = 0;
    let lowerForeignCount = 0;
    const totalStaffSamples = 200; // 100 runs * 2 staff members = 200 staff

    for (let seed = 0; seed < 100; seed += 1) {
      const eStaff = generateClubStaff({ club: elite, countries: countryMap, namePools, rng: createRng(`scale-e-${seed}`), seasonYear: 2025 });
      eliteForeignCount += eStaff.filter((s) => s.nationalityId !== elite.countryId).length;

      const lStaff = generateClubStaff({ club: lower, countries: countryMap, namePools, rng: createRng(`scale-l-${seed}`), seasonYear: 2025 });
      lowerForeignCount += lStaff.filter((s) => s.nationalityId !== lower.countryId).length;
    }

    const eliteRate = eliteForeignCount / totalStaffSamples;
    const lowerRate = lowerForeignCount / totalStaffSamples;

    expect(eliteRate).toBeGreaterThan(0.33);
    expect(eliteRate).toBeLessThan(0.57);
    expect(lowerRate).toBeGreaterThan(0.33);
    expect(lowerRate).toBeLessThan(0.57);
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

  it.each(['head_coach', 'assistant'] as const)('occasionally starts a 50-year-old %s career without previous jobs', (role) => {
    const member = makeStaff({ birthDate: '1975-01-01', role, clubId: club.id, clubHistory: [{ seasonId: 'season:2025-26', clubId: club.id, role }] });
    let debutants = 0;
    for (let i = 0; i < 500; i += 1) {
      const rngSeed = `late-staff-debut-${role}-${i}`;
      const result = seedPreCareerStaffHistory(member, clubs, createRng(rngSeed), 2025);
      if (result.clubHistory.length === 1) {
        debutants += 1;
        expect(result.clubHistory).toEqual(member.clubHistory);
        expect(seedPreCareerStaffHistory(member, clubs, createRng(rngSeed), 2025)).toEqual(result);
      }
    }
    expect(debutants).toBeGreaterThan(0);
    expect(debutants).toBeLessThan(35);
  });

  it('occasionally generates a coaching career with years away between jobs', () => {
    const member = makeStaff({ birthDate: '1975-01-01', clubId: club.id, clubHistory: [{ seasonId: 'season:2025-26', clubId: club.id, role: 'head_coach' }] });
    let careersWithBreaks = 0;
    let sawThreeYearBreak = false;
    let sawBreakBeforeCurrentJob = false;
    for (let i = 0; i < 1000; i += 1) {
      const result = seedPreCareerStaffHistory(member, clubs, createRng(`staff-break-${i}`), 2025);
      const years = result.clubHistory.map(entry => Number(entry.seasonId.slice(7, 11)));
      const gaps = years.slice(1).map((year, index) => year - years[index]);
      if (gaps.some(gap => gap > 1)) careersWithBreaks += 1;
      if (gaps.some(gap => gap === 4)) sawThreeYearBreak = true;
      if (gaps.at(-1) === 4) sawBreakBeforeCurrentJob = true;
      expect(years.at(-1)).toBe(2025);
    }
    expect(careersWithBreaks).toBeGreaterThan(0);
    expect(careersWithBreaks).toBeLessThan(200);
    expect(sawThreeYearBreak).toBe(true);
    expect(sawBreakBeforeCurrentJob).toBe(true);
  });

  it('produces realistic occasional hyphenated surnames for club staff without flooding clubs', () => {
    const engClubs = clubs.filter((c) => c.countryId === 'country:eng');
    const rng = createRng('eng-club-staff-hyphen');
    let totalStaff = 0;
    let hyphenatedStaff = 0;
    let clubsWithZero = 0;
    let clubsWithHyphen = 0;

    for (let run = 0; run < 4; run += 1) {
      for (const engClub of engClubs) {
        const staff = generateClubStaff({
          club: engClub,
          countries: countryMap,
          namePools,
          rng,
          seasonYear: 2025,
        });
        const count = staff.filter((member) => member.lastName.includes('-')).length;
        totalStaff += staff.length;
        hyphenatedStaff += count;
        if (count === 0) clubsWithZero += 1;
        else clubsWithHyphen += 1;
      }
    }

    expect(clubsWithZero).toBeGreaterThan(clubsWithHyphen);
    expect(clubsWithHyphen).toBeGreaterThan(0);
    const rate = hyphenatedStaff / totalStaff;
    expect(rate).toBeGreaterThanOrEqual(0.03);
    expect(rate).toBeLessThanOrEqual(0.15);
  });

  it('weights coach origins by FIFA ranking, football development, and physicality across continents', () => {
    const kor = countryMap['country:kor']!;
    const jpn = countryMap['country:jpn']!;
    const bhr = countryMap['country:bhr']!;
    const sen = countryMap['country:sen']!;
    const dji = countryMap['country:dji']!;
    const usa = countryMap['country:usa']!;
    const aia = countryMap['country:aia']!;
    const esp = countryMap['country:esp']!;
    const and = countryMap['country:and']!;

    // Within each continent, stronger FIFA rank + development + physicality/stamina scores clearly higher
    expect(coachCountryQualityWeight(kor)).toBeGreaterThan(coachCountryQualityWeight(bhr) * 4);
    expect(coachCountryQualityWeight(jpn)).toBeGreaterThan(coachCountryQualityWeight(bhr) * 4);
    expect(coachCountryQualityWeight(sen)).toBeGreaterThan(coachCountryQualityWeight(dji) * 10);
    expect(coachCountryQualityWeight(usa)).toBeGreaterThan(coachCountryQualityWeight(aia) * 10);
    expect(coachCountryQualityWeight(esp)).toBeGreaterThan(coachCountryQualityWeight(and) * 10);

    // Korean coaches are strictly ineligible at European & South American clubs, strongly domestic in Korea, and welcome across AFC
    const engClub = findClub((c) => c.countryId === 'country:eng' && c.reputation >= 80);
    const braClub = findClub((c) => c.countryId === 'country:bra' && c.reputation >= 75);
    const korClub = findClub((c) => c.countryId === 'country:kor');
    const vieClub = findClub((c) => c.countryId === 'country:vie');
    const jpnClub = findClub((c) => c.countryId === 'country:jpn');
    const mexClub = findClub((c) => c.countryId === 'country:mex');
    const nzlClub = findClub((c) => c.countryId === 'country:nzl');
    const ausClub = findClub((c) => c.countryId === 'country:aus');

    expect(clubCoachNationalityWeight('country:kor', engClub, countryMap)).toBe(0);
    expect(clubCoachNationalityWeight('country:kor', braClub, countryMap)).toBe(0);
    expect(clubCoachNationalityWeight('country:sen', engClub, countryMap)).toBe(0);
    expect(clubCoachNationalityWeight('country:mex', engClub, countryMap)).toBe(0);
    expect(clubCoachNationalityWeight('country:nzl', engClub, countryMap)).toBe(0);

    const korAtKor = clubCoachNationalityWeight('country:kor', korClub, countryMap);
    const korAtJpn = clubCoachNationalityWeight('country:kor', jpnClub, countryMap);
    const korAtVie = clubCoachNationalityWeight('country:kor', vieClub, countryMap);
    expect(korAtKor).toBeGreaterThan(korAtJpn);
    expect(korAtJpn).toBeGreaterThan(0);
    expect(korAtVie).toBeGreaterThan(0);

    // Real-world regional corridors: CONMEBOL -> CONCACAF, Australia <-> New Zealand, and CONMEBOL excludes random non-elite UEFA
    expect(clubCoachNationalityWeight('country:col', mexClub, countryMap)).toBeGreaterThan(0);
    expect(clubCoachNationalityWeight('country:aus', nzlClub, countryMap)).toBeGreaterThan(0);
    expect(clubCoachNationalityWeight('country:nzl', ausClub, countryMap)).toBeGreaterThan(0);
    expect(foreignCoachCountryWeight(countryMap['country:hun']!, countryMap['country:bra']!, 'mid')).toBe(0);
  });

  it('prefers eligible same-confederation clubs over European clubs in pre-career history when a coach has no domestic league', () => {
    const engClub = findClub((c) => c.countryId === 'country:eng');
    const jpnClub = findClub((c) => c.countryId === 'country:jpn');
    const korCoach = makeStaff({
      id: 'staff:kor-no-dom',
      nationalityId: 'country:kor',
      birthDate: '1978-06-15',
      clubId: null,
      clubHistory: [],
    });
    const withHistory = seedPreCareerStaffHistory(
      korCoach,
      [engClub, jpnClub],
      createRng('kor-precareer-conf'),
      2025,
      countryMap,
    );
    expect(withHistory.clubHistory.length).toBeGreaterThan(0);
    expect(withHistory.clubHistory.every((entry) => entry.clubId === jpnClub.id)).toBe(true);
  });
});
