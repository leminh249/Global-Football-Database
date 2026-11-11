import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import type { Club, Country, CountryId } from '../../domain/types';
import {
  clubFit,
  developmentWeight,
  fifaRankWeight,
  foreignOriginChoices,
  getRecruitmentTier,
  type RecruitmentTier,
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

function expectedOriginWeight(country: Country, tier: RecruitmentTier): number {
  return fifaRankWeight(country.fifaRank)
    * developmentWeight(country.strength)
    * clubFit(tier, country.strength);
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

  it('weights football development by country strength', () => {
    expect([1, 2, 3, 4, 5].map((strength) => developmentWeight(strength as Country['strength'])))
      .toEqual([0.6, 1.0, 1.5, 2.2, 3.0]);
  });

  it('applies a soft club-fit band per recruitment tier', () => {
    expect(clubFit('elite', 5)).toBe(1.0);
    expect(clubFit('elite', 1)).toBe(0.15);
    expect(clubFit('mid', 3)).toBe(1.0);
    expect(clubFit('mid', 5)).toBe(0.45);
    expect(clubFit('lower', 1)).toBe(1.0);
    expect(clubFit('lower', 5)).toBe(0.15);
    expect(clubFit('elite', 5)).toBeGreaterThan(clubFit('mid', 5));
    expect(clubFit('lower', 4)).toBeLessThan(clubFit('mid', 4));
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

    // Every choice with fifaRank <= 100 has the composite origin weight
    for (const choice of top100) {
      expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, 'elite'));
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
      expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, 'mid'));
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
      expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, 'lower'));
    }

    // Outside-top-100 choices exist and keep a positive composite weight
    const outsideTop100 = choices.filter((c) => (countryMap[c.value]?.fifaRank ?? 211) > 100);
    expect(outsideTop100.length).toBeGreaterThan(0);
    for (const choice of outsideTop100) {
      expect(choice.weight).toBeGreaterThan(0);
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

  it('treats unranked countries as outside the top 100 with positive weight', () => {
    const lowerClub = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const unrankedId: CountryId = 'country:test-unranked';
    const countries = {
      ...countryMap,
      [unrankedId]: {
        ...countryMap[lowerClub.countryId]!,
        id: unrankedId,
        name: 'Testland',
        fifaRank: null,
      },
    };
    const pools = { ...namePools, [unrankedId]: namePools[lowerClub.countryId]! };
    const choice = foreignOriginChoices({ club: lowerClub, countries, namePools: pools })
      .find((item) => item.value === unrankedId);

    expect(choice).toBeDefined();
    expect(choice!.weight).toBeGreaterThan(0);
  });

  it('returns no choices when no foreign name pool exists', () => {
    const club = findClub((c) => c.reputation >= 85);
    const choices = foreignOriginChoices({
      club,
      countries: countryMap,
      namePools: { [club.countryId]: namePools[club.countryId]! },
    });

    expect(choices).toEqual([]);
  });
});
