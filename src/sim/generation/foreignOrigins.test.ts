import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import type { Club } from '../../domain/types';
import {
  fifaRankWeight,
  foreignOriginChoices,
  getRecruitmentTier,
} from './foreignOrigins';

const countries = loadCountries();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((country) => [country.id, country]));
const clubs = loadClubs();

function findClub(predicate: (club: Club) => boolean): Club {
  const club = clubs.find(predicate);
  if (!club) throw new Error('Test club not found');
  return club;
}

describe('foreign origin policy & recruitment tiers', () => {
  it('correctly maps club reputation to recruitment tier', () => {
    expect(getRecruitmentTier(95)).toBe('elite');
    expect(getRecruitmentTier(85)).toBe('elite');
    expect(getRecruitmentTier(84)).toBe('strong');
    expect(getRecruitmentTier(75)).toBe('strong');
    expect(getRecruitmentTier(74)).toBe('mid');
    expect(getRecruitmentTier(60)).toBe('mid');
    expect(getRecruitmentTier(59)).toBe('lower');
    expect(getRecruitmentTier(40)).toBe('lower');
  });

  it('assigns correct weights to FIFA rank bands', () => {
    expect(fifaRankWeight(1)).toBe(8);
    expect(fifaRankWeight(10)).toBe(8);
    expect(fifaRankWeight(11)).toBe(5);
    expect(fifaRankWeight(30)).toBe(5);
    expect(fifaRankWeight(31)).toBe(3);
    expect(fifaRankWeight(60)).toBe(3);
    expect(fifaRankWeight(61)).toBe(1);
    expect(fifaRankWeight(100)).toBe(1);
    expect(fifaRankWeight(101)).toBe(1.5);
    expect(fifaRankWeight(150)).toBe(1.5);
    expect(fifaRankWeight(151)).toBe(1.0);
    expect(fifaRankWeight(200)).toBe(1.0);
  });

  it('limits elite clubs (Bayern Munich) to top 100 with <= 0.0002 tail weight fraction', () => {
    const bayern = findClub((c) => c.id === 'club:ger-bayern-munich');
    expect(bayern.reputation).toBeGreaterThanOrEqual(85);

    const choices = foreignOriginChoices({ club: bayern, countries: countryMap, namePools });
    expect(choices.length).toBeGreaterThan(0);

    // Club's own country is never included
    expect(choices.some((c) => c.value === bayern.countryId)).toBe(false);

    // Every choice has a name pool
    expect(choices.every((c) => Boolean(namePools[c.value]))).toBe(true);

    const totalWeight = choices.reduce((sum, c) => sum + c.weight, 0);
    const outsideTop100 = choices.filter((c) => (countryMap[c.value]?.fifaRank ?? 211) > 100);
    const top100 = choices.filter((c) => (countryMap[c.value]?.fifaRank ?? 211) <= 100);

    // Primary pool is top 100 nations
    expect(top100.length).toBeGreaterThan(0);
    expect(outsideTop100.length).toBeGreaterThan(0);

    const tailWeightSum = outsideTop100.reduce((sum, c) => sum + c.weight, 0);
    const tailFraction = tailWeightSum / totalWeight;

    // Tail weight fraction <= 0.0002
    expect(tailFraction).toBeLessThanOrEqual(0.0002);
    expect(tailFraction).toBeGreaterThan(0);

    // Every choice with fifaRank <= 100 has primary rank band weight
    for (const choice of top100) {
      expect(choice.weight).toBe(fifaRankWeight(countryMap[choice.value]!.fifaRank));
    }
  });

  it('requires all non-tail choices for mid clubs to be in the same confederation', () => {
    // Find a European mid club (rep 60..74)
    const midEuroClub = findClub((c) => c.reputation >= 60 && c.reputation < 75 && countryMap[c.countryId]?.confederation === 'UEFA');
    const choices = foreignOriginChoices({ club: midEuroClub, countries: countryMap, namePools });

    // Club country excluded
    expect(choices.some((c) => c.value === midEuroClub.countryId)).toBe(false);

    // Non-tail choices (fifaRank <= 100) must be UEFA
    const nonTail = choices.filter((c) => (countryMap[c.value]?.fifaRank ?? 211) <= 100);
    expect(nonTail.length).toBeGreaterThan(0);
    for (const choice of nonTail) {
      expect(countryMap[choice.value]!.confederation).toBe('UEFA');
      expect(choice.weight).toBe(fifaRankWeight(countryMap[choice.value]!.fifaRank));
    }

    // Tail choices (outside top 100) exist and have tail weight fraction <= 0.0002
    const totalWeight = choices.reduce((sum, c) => sum + c.weight, 0);
    const tail = choices.filter((c) => (countryMap[c.value]?.fifaRank ?? 211) > 100);
    const tailWeightSum = tail.reduce((sum, c) => sum + c.weight, 0);
    expect(tailWeightSum / totalWeight).toBeLessThanOrEqual(0.0002);
  });

  it('restricts lower tier clubs to same confederation across all ranks with positive weights', () => {
    const lowerClub = findClub((c) => c.reputation < 60 && countryMap[c.countryId]?.confederation === 'AFC');
    const choices = foreignOriginChoices({ club: lowerClub, countries: countryMap, namePools });

    expect(choices.length).toBeGreaterThan(0);
    expect(choices.some((c) => c.value === lowerClub.countryId)).toBe(false);

    // All choices must be in same confederation (AFC)
    for (const choice of choices) {
      expect(countryMap[choice.value]!.confederation).toBe('AFC');
      expect(choice.weight).toBeGreaterThan(0);
      expect(choice.weight).toBe(fifaRankWeight(countryMap[choice.value]!.fifaRank));
    }

    // Outside-top-100 choices exist and have positive weight (1.5 or 1.0)
    const outsideTop100 = choices.filter((c) => (countryMap[c.value]?.fifaRank ?? 211) > 100);
    expect(outsideTop100.length).toBeGreaterThan(0);
    for (const choice of outsideTop100) {
      expect(choice.weight).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('falls back to same-confederation pool when regional top-100 is empty', () => {
    // Auckland City (NZL, OFC, rep ~62)
    // Only NZL in OFC is top 100 (rank 85). Excluding NZL leaves 0 top-100 OFC nations.
    const auckland = findClub((c) => c.countryId === 'country:nzl');
    const choices = foreignOriginChoices({ club: auckland, countries: countryMap, namePools });

    expect(choices.length).toBeGreaterThan(0);
    expect(choices.some((c) => c.value === 'country:nzl')).toBe(false);

    // Fallback choices are same-confederation (OFC: FIJ, SOL, NCL)
    for (const choice of choices) {
      expect(countryMap[choice.value]!.confederation).toBe('OFC');
      expect(choice.weight).toBeGreaterThan(0);
    }
  });
});
