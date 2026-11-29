import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions, loadCountries, loadNamePools } from '../../data/seedData';
import type { Club, Country, CountryId } from '../../domain/types';
import { createRng } from '../rng';
import {
  clubFit,
  developmentWeight,
  fifaRankWeight,
  foreignOriginChoices,
  getLeagueCountryIds,
  getRecruitmentTier,
  physicalityWeight,
  naturalizedOriginChoices,
  type RecruitmentTier,
} from './foreignOrigins';

const countries = loadCountries();
const competitions = loadCompetitions();
const namePools = loadNamePools();
const countryMap = Object.fromEntries(countries.map((country) => [country.id, country]));
const clubs = loadClubs();
const seededLeagueCountries = getLeagueCountryIds(competitions);
// Explicit partial league subset for testing the 80/20 league vs non-league split
// (used by custom World Editor worlds where some nations have no domestic league).
const partialLeagueCountries = new Set<CountryId>(
  countries
    .filter((c) => c.confederation === 'CONMEBOL' || (c.fifaRank ?? 211) <= 155)
    .map((c) => c.id),
);

function findClub(predicate: (club: Club) => boolean): Club {
  const club = clubs.find(predicate);
  if (!club) throw new Error('Test club not found');
  return club;
}

function expectedOriginWeight(country: Country, tier: RecruitmentTier): number {
  return fifaRankWeight(country.fifaRank, tier)
    * developmentWeight(country.strength)
    * clubFit(tier, country.strength)
    * physicalityWeight(country);
}

type OriginChoices = ReturnType<typeof foreignOriginChoices>;

function weightShare(
  choices: OriginChoices,
  predicate: (choice: OriginChoices[number]) => boolean,
): number {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  if (total <= 0) return 0;
  return choices.filter(predicate).reduce((sum, choice) => sum + choice.weight, 0) / total;
}

describe('foreign origin policy & recruitment tiers', () => {
  it.each([
    ['country:ita', ['country:bra', 'country:arg'], 0.50],
    ['country:por', ['country:bra'], 0.50],
    ['country:idn', ['country:ned'], 0.50],
    ['country:esp', ['country:fra'], 0.20],
    ['country:mar', ['country:esp', 'country:fra', 'country:ned', 'country:bel'], 0.50],
  ] as const)('uses established birth-country corridors for naturalization in %s', (host, origins, minimum) => {
    const club = { ...clubs[0], countryId: host, reputation: 65 } as Club;
    const choices = naturalizedOriginChoices({ club, countries: countryMap, namePools });
    expect(weightShare(choices, (choice) => (origins as readonly string[]).includes(choice.value))).toBeGreaterThan(minimum);
    expect(choices.some((choice) => choice.value === host)).toBe(false);
    expect(new Set(choices.map((choice) => choice.value)).size).toBe(choices.length);
  });

  it('normalizes sparse naturalization pools and preserves rare eligible birth countries', () => {
    const club = { ...clubs[0], countryId: 'country:vie', reputation: 40 } as Club;
    const input = { club, countries: countryMap, namePools };
    const choices = naturalizedOriginChoices(input);
    expect(choices.reduce((sum, choice) => sum + choice.weight, 0)).toBeCloseTo(1);
    expect(weightShare(choices, (choice) => choice.value === 'country:fij')).toBeGreaterThan(0);
    for (const confederation of ['AFC', 'CONCACAF', 'OFC']) {
      const share = weightShare(choices, (choice) => countryMap[choice.value]?.confederation === confederation);
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(0.10);
    }
    expect(weightShare(choices, (choice) => !['UEFA', 'CAF', 'CONMEBOL'].includes(countryMap[choice.value]!.confederation))).toBeLessThanOrEqual(0.10);
    const rareOnly = naturalizedOriginChoices({ ...input, namePools: { 'country:fij': namePools['country:fij']! } });
    expect(rareOnly).toEqual([{ value: 'country:fij', weight: 1 }]);
    const commonOnly = naturalizedOriginChoices({ ...input, namePools: { 'country:bra': namePools['country:bra']! } });
    expect(commonOnly).toEqual([{ value: 'country:bra', weight: 1 }]);
    expect(naturalizedOriginChoices({ ...input, namePools: {} })).toEqual([]);
    expect(naturalizedOriginChoices(input)).toBe(choices);
  });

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

  it('assigns tier-calibrated FIFA rank weights favoring stronger ranks for elite and broader ranks for mid/lower', () => {
    // Elite & strong block outside-top-100 completely
    expect(fifaRankWeight(5, 'elite')).toBe(6.0);
    expect(fifaRankWeight(20, 'elite')).toBe(4.5);
    expect(fifaRankWeight(45, 'elite')).toBe(2.5);
    expect(fifaRankWeight(80, 'elite')).toBe(1.0);
    expect(fifaRankWeight(101, 'elite')).toBe(0);
    expect(fifaRankWeight(148, 'elite')).toBe(0);

    expect(fifaRankWeight(5, 'strong')).toBe(4.5);
    expect(fifaRankWeight(80, 'strong')).toBe(1.8);
    expect(fifaRankWeight(101, 'strong')).toBe(0);

    // Mid peaks in ranks 31-100 and keeps 101-150 meaningful
    expect(fifaRankWeight(45, 'mid')).toBeGreaterThan(fifaRankWeight(5, 'mid'));
    expect(fifaRankWeight(80, 'mid')).toBeGreaterThan(fifaRankWeight(5, 'mid'));
    expect(fifaRankWeight(120, 'mid')).toBeGreaterThan(0);

    // Lower favors ranks 61-211 over FIFA Top 10
    expect(fifaRankWeight(120, 'lower')).toBeGreaterThan(fifaRankWeight(5, 'lower'));
    expect(fifaRankWeight(165, 'lower')).toBeGreaterThan(fifaRankWeight(15, 'lower'));
  });

  it('weights football development by country strength', () => {
    expect([1, 2, 3, 4, 5].map((strength) => developmentWeight(strength as Country['strength'])))
      .toEqual([0.6, 1.0, 1.5, 2.2, 3.0]);
  });

  it('weights international exportability by physicality and stamina endurance', () => {
    const sen = countryMap['country:sen']!;
    const esp = countryMap['country:esp']!;
    const nzl = countryMap['country:nzl']!;
    expect(physicalityWeight(sen)).toBeGreaterThan(physicalityWeight(esp));
    expect(physicalityWeight(sen)).toBeGreaterThan(physicalityWeight(nzl));
    for (const country of countries) {
      const w = physicalityWeight(country);
      expect(w, country.id).toBeGreaterThanOrEqual(0.75);
      expect(w, country.id).toBeLessThanOrEqual(1.56);
    }
  });

  it('gracefully normalizes league origins to 100% when all countries have leagues', () => {
    const club = findClub((c) => c.reputation >= 60 && c.reputation < 75);
    const allCountryIds = new Set(countries.map((c) => c.id));
    const choices = foreignOriginChoices({
      club,
      countries: countryMap,
      namePools,
      leagueCountryIds: allCountryIds,
    });
    const total = choices.reduce((sum, c) => sum + c.weight, 0);
    expect(choices.length).toBeGreaterThan(50);
    expect(total).toBeCloseTo(1.0, 4);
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

  it('strictly excludes outside-top-100 nations (e.g. Fiji) for elite and strong clubs', () => {
    const bayern = findClub((c) => c.id === 'club:ger-bayern-munich');
    const strongClub = findClub((c) => c.reputation >= 75 && c.reputation < 85);
    expect(bayern.reputation).toBeGreaterThanOrEqual(85);

    for (const [club, tier] of [[bayern, 'elite'], [strongClub, 'strong']] as const) {
      const choices = foreignOriginChoices({ club, countries: countryMap, namePools });
      expect(choices.length).toBeGreaterThan(0);
      expect(choices.some((c) => c.value === club.countryId)).toBe(false);
      expect(choices.every((c) => Boolean(namePools[c.value]))).toBe(true);
      expect(choices.every((c) => c.weight > 0)).toBe(true);

      // Strictly 0 outside-top-100 countries (no Fiji #148 at Bayern!)
      expect(choices.some((c) => (countryMap[c.value]?.fifaRank ?? 211) > 100)).toBe(false);
      expect(choices.some((c) => c.value === 'country:fij')).toBe(false);

      // Top-100 non-league nations (e.g. Wales #39, Georgia #74) are allowed
      expect(choices.some((c) => c.value === 'country:wal')).toBe(true);
      expect(choices.some((c) => c.value === 'country:geo')).toBe(true);

      for (const choice of choices) {
        expect(choice.weight).toBeCloseTo(expectedOriginWeight(countryMap[choice.value]!, tier));
      }
    }

    // Verify across 10,000 draws that Bayern never draws an outside-top-100 nation
    const bayernChoices = foreignOriginChoices({ club: bayern, countries: countryMap, namePools });
    const rng = createRng('elite-zero-outside-100');
    let outside = 0;
    for (let i = 0; i < 10_000; i += 1) {
      const country = countryMap[rng.weighted(bayernChoices)]!;
      if ((country.fifaRank ?? 211) > 100) outside += 1;
    }
    expect(outside).toBe(0);
  });

  it('gives mid clubs 20% non-league and 80% league origins with strong less-popular visibility', () => {
    const club = findClub((c) => c.reputation >= 60 && c.reputation < 75 && c.countryId === 'country:aus');
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools, leagueCountryIds: partialLeagueCountries });
    const conf = countryMap[club.countryId]!.confederation;
    const sameConf = (id: CountryId) => countryMap[id]!.confederation === conf;
    const top100 = (id: CountryId) => (countryMap[id]!.fifaRank ?? 211) <= 100;
    const isLeague = (id: CountryId) => partialLeagueCountries.has(id);

    expect(choices.some((c) => c.value === club.countryId)).toBe(false);
    expect(new Set(choices.map((c) => c.value)).size).toBe(choices.length);

    const nonLeagueShare = weightShare(choices, (c) => !isLeague(c.value));
    const leagueShare = weightShare(choices, (c) => isLeague(c.value));
    const regionalOutsideLeague = weightShare(choices, (c) => isLeague(c.value) && sameConf(c.value) && !top100(c.value));
    const globalLeague = weightShare(choices, (c) => isLeague(c.value) && !sameConf(c.value));

    expect(nonLeagueShare).toBeCloseTo(0.20, 2);
    expect(leagueShare).toBeCloseTo(0.80, 2);
    expect(regionalOutsideLeague).toBeCloseTo(0.14, 2);
    expect(globalLeague).toBeCloseTo(0.14, 2);
    // Less-popular global nations (rank 101-145) can appear at mid clubs
    expect(choices.some((c) => isLeague(c.value) && !sameConf(c.value) && !top100(c.value))).toBe(true);
  });

  it('keeps 20% non-league share for CONMEBOL mid clubs via global fallback (CONMEBOL has 0 regional non-league)', () => {
    const club = findClub(
      (c) => c.reputation >= 60
        && c.reputation < 75
        && countryMap[c.countryId]?.confederation === 'CONMEBOL',
    );
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools, leagueCountryIds: partialLeagueCountries });
    const nonLeagueShare = weightShare(choices, (c) => !partialLeagueCountries.has(c.value));
    const leagueShare = weightShare(choices, (c) => partialLeagueCountries.has(c.value));

    expect(nonLeagueShare).toBeCloseTo(0.20, 2);
    expect(leagueShare).toBeCloseTo(0.80, 2);
    expect(new Set(choices.map((c) => c.value)).size).toBe(choices.length);
  });

  it('handles OFC synthetic mid clubs without regional top-100 league rivals cleanly', () => {
    const auckland = findClub((c) => c.countryId === 'country:nzl');
    const syntheticMid: Club = { ...auckland, reputation: 62 };
    const choices = foreignOriginChoices({ club: syntheticMid, countries: countryMap, namePools, leagueCountryIds: partialLeagueCountries });
    const conf = countryMap[syntheticMid.countryId]!.confederation;

    expect(choices.some((choice) => choice.value === syntheticMid.countryId)).toBe(false);
    expect(weightShare(choices, (c) => !partialLeagueCountries.has(c.value))).toBeCloseTo(0.20, 2);
    expect(choices.some((choice) => (
      countryMap[choice.value]!.confederation === conf
      && (countryMap[choice.value]!.fifaRank ?? 211) > 100
    ))).toBe(true);
    expect(new Set(choices.map((choice) => choice.value)).size).toBe(choices.length);
  });

  it('gives lower clubs 20% non-league and 80% league origins including global outside-top-100 nations', () => {
    const club = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools, leagueCountryIds: partialLeagueCountries });
    const conf = countryMap[club.countryId]!.confederation;
    const sameConf = (id: CountryId) => countryMap[id]!.confederation === conf;
    const isLeague = (id: CountryId) => partialLeagueCountries.has(id);

    expect(choices.some((c) => c.value === club.countryId)).toBe(false);
    expect(new Set(choices.map((c) => c.value)).size).toBe(choices.length);

    const nonLeagueShare = weightShare(choices, (c) => !isLeague(c.value));
    const regionalLeagueShare = weightShare(choices, (c) => isLeague(c.value) && sameConf(c.value));
    const globalLeagueShare = weightShare(choices, (c) => isLeague(c.value) && !sameConf(c.value));

    expect(nonLeagueShare).toBeCloseTo(0.20, 2);
    expect(regionalLeagueShare).toBeCloseTo(0.62, 2);
    expect(globalLeagueShare).toBeCloseTo(0.18, 2);

    // Lower clubs can draw global outside-top-100 league & non-league nations
    expect(choices.some((c) => isLeague(c.value) && !sameConf(c.value) && (countryMap[c.value]!.fifaRank ?? 211) > 100)).toBe(true);
    expect(choices.some((c) => !isLeague(c.value) && sameConf(c.value))).toBe(true);
    expect(choices.some((c) => !isLeague(c.value) && !sameConf(c.value))).toBe(true);

    // Empirical check over 2,000 draws lands near 20% non-league
    const rng = createRng('lower-nonleague-share');
    let nonLeagueDraws = 0;
    for (let i = 0; i < 2_000; i += 1) {
      if (!isLeague(rng.weighted(choices))) nonLeagueDraws += 1;
    }
    expect(nonLeagueDraws / 2_000).toBeGreaterThanOrEqual(0.16);
    expect(nonLeagueDraws / 2_000).toBeLessThanOrEqual(0.24);
  });

  it('reclassifies a country dynamically when custom leagueCountryIds includes it (World Editor)', () => {
    const club = findClub((c) => c.reputation >= 60 && c.reputation < 75 && c.countryId === 'country:eng');
    const expandedLeagues = new Set([...partialLeagueCountries, 'country:mda' as CountryId]);
    const choices = foreignOriginChoices({
      club,
      countries: countryMap,
      namePools,
      leagueCountryIds: expandedLeagues,
    });

    // Moldova (#158) is now counted inside the 80% league share, while remaining non-league nations still total 20%
    expect(choices.some((c) => c.value === 'country:mda')).toBe(true);
    expect(weightShare(choices, (c) => !expandedLeagues.has(c.value))).toBeCloseTo(0.20, 2);
    expect(weightShare(choices, (c) => expandedLeagues.has(c.value))).toBeCloseTo(0.80, 2);
  });

  it('falls back cleanly when namePools contains only league nations (no non-league pools)', () => {
    const club = findClub((c) => c.reputation >= 60 && c.reputation < 75 && c.countryId === 'country:aus');
    const leagueOnlyPools = Object.fromEntries(
      Object.entries(namePools).filter(([id]) => seededLeagueCountries.has(id as CountryId)),
    );
    const choices = foreignOriginChoices({ club, countries: countryMap, namePools: leagueOnlyPools });

    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((c) => Number.isFinite(c.weight) && c.weight > 0)).toBe(true);
    expect(new Set(choices.map((c) => c.value)).size).toBe(choices.length);
  });

  it('falls back to global all ranks when a lower club has no regional pool', () => {
    const club = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const orphanClub: Club = { ...club, countryId: 'country:not-in-seed' };
    const choices = foreignOriginChoices({ club: orphanClub, countries: countryMap, namePools });

    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((choice) => choice.weight > 0)).toBe(true);
    expect(new Set(choices.map((choice) => choice.value)).size).toBe(choices.length);
  });

  it('treats unranked countries as outside the top 100 with positive weight for lower clubs', () => {
    const lowerClub = findClub((c) => c.reputation < 60 && c.countryId === 'country:aus');
    const unrankedId: CountryId = 'country:test-unranked';
    const customCountries = {
      ...countryMap,
      [unrankedId]: {
        ...countryMap[lowerClub.countryId]!,
        id: unrankedId,
        name: 'Testland',
        fifaRank: null,
      },
    };
    const pools = { ...namePools, [unrankedId]: namePools[lowerClub.countryId]! };
    const choice = foreignOriginChoices({ club: lowerClub, countries: customCountries, namePools: pools })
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
