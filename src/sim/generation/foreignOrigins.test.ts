import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import type { Club, Country, CountryId } from '../../domain/types';
import { createRng } from '../rng';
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

type OriginChoices = ReturnType<typeof foreignOriginChoices>;

function weightShare(
  choices: OriginChoices,
  predicate: (choice: OriginChoices[number]) => boolean,
): number {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  return choices.filter(predicate).reduce((sum, choice) => sum + choice.weight, 0) / total;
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

  it('mixes regional and global top-100 origins for mid clubs', () => {
    const club = findClub((c) => c.reputation >= 60 && c.reputation < 75 && c.countryId === 'country:aus');
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
    const conf = countryMap[club.countryId]!.confederation;
    const sameConf = (id: CountryId) => countryMap[id]!.confederation === conf;
    const top100 = (id: CountryId) => (countryMap[id]!.fifaRank ?? 211) <= 100;

    expect(choices.some((c) => c.value === club.countryId)).toBe(false);
    expect(choices.some((c) => sameConf(c.value) && top100(c.value))).toBe(true);
    expect(choices.some((c) => sameConf(c.value) && !top100(c.value))).toBe(true);
    expect(choices.some((c) => !sameConf(c.value) && top100(c.value))).toBe(true);

    const sample = choices.find((c) => sameConf(c.value) && top100(c.value))!;
    expect(sample.weight).toBeCloseTo(expectedOriginWeight(countryMap[sample.value]!, 'mid'));

    const regionalTop100 = weightShare(choices, (c) => sameConf(c.value) && top100(c.value));
    const regionalOutside = weightShare(choices, (c) => sameConf(c.value) && !top100(c.value));
    const globalTop100 = weightShare(choices, (c) => !sameConf(c.value) && top100(c.value));

    expect(regionalTop100).toBeGreaterThanOrEqual(0.80);
    expect(regionalTop100).toBeLessThanOrEqual(0.88);
    expect(regionalOutside).toBeGreaterThanOrEqual(0.03);
    expect(regionalOutside).toBeLessThanOrEqual(0.08);
    expect(globalTop100).toBeGreaterThanOrEqual(0.08);
    expect(globalTop100).toBeLessThanOrEqual(0.12);
    expect(regionalTop100 + regionalOutside + globalTop100).toBeCloseTo(1);
  });

  it('redistributes the empty regional-outside share for mid clubs', () => {
    const club = findClub(
      (c) => c.reputation >= 60
        && c.reputation < 75
        && countryMap[c.countryId]?.confederation === 'UEFA',
    );
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
    const conf = countryMap[club.countryId]!.confederation;

    expect(choices.every((choice) => (
      countryMap[choice.value]!.confederation !== conf
      || (countryMap[choice.value]!.fifaRank ?? 211) <= 100
    ))).toBe(true);

    const globalTop100 = weightShare(
      choices,
      (choice) => countryMap[choice.value]!.confederation !== conf
        && (countryMap[choice.value]!.fifaRank ?? 211) <= 100,
    );
    expect(globalTop100).toBeGreaterThanOrEqual(0.08);
    expect(globalTop100).toBeLessThanOrEqual(0.14);
  });

  it('falls back to regional all ranks for mid clubs without a regional top-100 pool', () => {
    const auckland = findClub((c) => c.countryId === 'country:nzl');
    const syntheticMid: Club = { ...auckland, reputation: 62 };
    const choices = foreignOriginChoices({ club: syntheticMid, countries: countryMap, namePools });
    const conf = countryMap[syntheticMid.countryId]!.confederation;

    expect(choices.some((choice) => choice.value === syntheticMid.countryId)).toBe(false);
    expect(choices.some((choice) => (
      countryMap[choice.value]!.confederation === conf
      && (countryMap[choice.value]!.fifaRank ?? 211) > 100
    ))).toBe(true);
    expect(choices.some((choice) => (
      countryMap[choice.value]!.confederation !== conf
      && (countryMap[choice.value]!.fifaRank ?? 211) <= 100
    ))).toBe(true);

    const ids = choices.map((choice) => choice.value);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('draws regional outside-top-100 mid origins at a realistic rate', () => {
    const club = findClub((c) => c.reputation >= 60 && c.reputation < 75 && c.countryId === 'country:aus');
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
    const conf = countryMap[club.countryId]!.confederation;
    const rng = createRng('mid-regional-outside');
    const draws = 1_000;
    let outside = 0;

    for (let i = 0; i < draws; i += 1) {
      const country = countryMap[rng.weighted(choices)]!;
      if (country.confederation === conf && (country.fifaRank ?? 211) > 100) {
        outside += 1;
      }
    }

    expect(outside / draws).toBeGreaterThanOrEqual(0.03);
    expect(outside / draws).toBeLessThanOrEqual(0.08);
  });

  it('adds a small global top-100 pool for lower clubs', () => {
    const club = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
    const conf = countryMap[club.countryId]!.confederation;
    const sameConf = (id: CountryId) => countryMap[id]!.confederation === conf;
    const top100 = (id: CountryId) => (countryMap[id]!.fifaRank ?? 211) <= 100;

    expect(choices.some((c) => c.value === club.countryId)).toBe(false);
    expect(choices.some((c) => sameConf(c.value) && !top100(c.value))).toBe(true);
    expect(choices.some((c) => !sameConf(c.value) && top100(c.value))).toBe(true);

    const sample = choices.find((c) => sameConf(c.value))!;
    expect(sample.weight).toBeCloseTo(expectedOriginWeight(countryMap[sample.value]!, 'lower'));

    const globalShare = weightShare(choices, (c) => !sameConf(c.value) && top100(c.value));
    expect(globalShare).toBeGreaterThanOrEqual(0.05);
    expect(globalShare).toBeLessThanOrEqual(0.12);

    const ids = choices.map((c) => c.value);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('falls back to global all ranks when a lower club has no regional pool', () => {
    const club = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const orphanClub: Club = { ...club, countryId: 'country:not-in-seed' };
    const choices = foreignOriginChoices({ club: orphanClub, countries: countryMap, namePools });

    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((choice) => choice.weight > 0)).toBe(true);
    const ids = choices.map((choice) => choice.value);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps lower OFC clubs regional while allowing rare global top-100 imports', () => {
    const auckland = findClub((c) => c.countryId === 'country:nzl');
    const choices = foreignOriginChoices({ club: auckland, countries: countryMap, namePools });
    const conf = countryMap[auckland.countryId]!.confederation;

    expect(choices.some((choice) => choice.value === auckland.countryId)).toBe(false);
    expect(choices.some((choice) => (
      countryMap[choice.value]!.confederation === conf
      && (countryMap[choice.value]!.fifaRank ?? 211) > 100
    ))).toBe(true);
    expect(choices.some((choice) => (
      countryMap[choice.value]!.confederation !== conf
      && (countryMap[choice.value]!.fifaRank ?? 211) <= 100
    ))).toBe(true);
  });

  it('draws occasional global top-100 lower origins at a realistic rate', () => {
    const club = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
    const conf = countryMap[club.countryId]!.confederation;
    const rng = createRng('lower-global-top100');
    const draws = 1_000;
    let globalTop100 = 0;

    for (let i = 0; i < draws; i += 1) {
      const country = countryMap[rng.weighted(choices)]!;
      if (country.confederation !== conf && (country.fifaRank ?? 211) <= 100) {
        globalTop100 += 1;
      }
    }

    expect(globalTop100 / draws).toBeGreaterThanOrEqual(0.04);
    expect(globalTop100 / draws).toBeLessThanOrEqual(0.12);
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

  it('keeps the elite outside-top-100 draw frequency at the 0.01% tail', () => {
    const bayern = findClub((c) => c.id === 'club:ger-bayern-munich');
    const choices = foreignOriginChoices({ club: bayern, countries: countryMap, namePools });
    const rng = createRng('elite-tail-frequency');
    const draws = 10_000;
    let outside = 0;

    for (let i = 0; i < draws; i += 1) {
      const country = countryMap[rng.weighted(choices)]!;
      if ((country.fifaRank ?? 211) > 100) outside += 1;
    }

    expect(outside / draws).toBeLessThanOrEqual(0.0002);
  });
});
