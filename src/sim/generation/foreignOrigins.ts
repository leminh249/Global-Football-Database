import { loadCompetitions } from '../../data/seedData';
import type { Club, Competition, CompetitionId, Country, CountryId, NamePool } from '../../domain/types';
import { getCountryAttributeBias, getCountryPlaystyleProfile } from '../match/profiles';

export interface ForeignOriginInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  leagueCountryIds?: ReadonlySet<CountryId>;
}

export type RecruitmentTier = 'elite' | 'strong' | 'mid' | 'lower';

export function getRecruitmentTier(reputationOrClub: number | Club): RecruitmentTier {
  const reputation = typeof reputationOrClub === 'number' ? reputationOrClub : reputationOrClub.reputation;
  if (reputation >= 85) return 'elite';
  if (reputation >= 75) return 'strong';
  if (reputation >= 60) return 'mid';
  return 'lower';
}

export function getLeagueCountryIds(
  competitions: Record<CompetitionId, Competition> | readonly Competition[],
): ReadonlySet<CountryId> {
  const list = Array.isArray(competitions) ? competitions : Object.values(competitions);
  const ids = new Set<CountryId>();
  for (const competition of list) {
    if (competition.type === 'league' && competition.countryId) {
      ids.add(competition.countryId);
    }
  }
  return ids;
}

let cachedSeededLeagueCountryIds: ReadonlySet<CountryId> | null = null;

function defaultLeagueCountryIds(): ReadonlySet<CountryId> {
  if (!cachedSeededLeagueCountryIds) {
    cachedSeededLeagueCountryIds = getLeagueCountryIds(loadCompetitions());
  }
  return cachedSeededLeagueCountryIds;
}

export function fifaRankWeight(
  rank: number | null | undefined,
  tier: RecruitmentTier = 'elite',
): number {
  const r = rank ?? 211;
  switch (tier) {
    case 'elite':
      if (r <= 10) return 6.0;
      if (r <= 30) return 4.5;
      if (r <= 60) return 2.5;
      if (r <= 100) return 1.0;
      return 0;
    case 'strong':
      if (r <= 10) return 4.5;
      if (r <= 30) return 4.0;
      if (r <= 60) return 3.0;
      if (r <= 100) return 1.8;
      return 0;
    case 'mid':
      if (r <= 10) return 1.5;
      if (r <= 30) return 2.2;
      if (r <= 60) return 3.0;
      if (r <= 100) return 2.8;
      if (r <= 150) return 1.8;
      return 0.6;
    case 'lower':
      if (r <= 10) return 0.4;
      if (r <= 30) return 0.8;
      if (r <= 60) return 1.6;
      if (r <= 100) return 2.5;
      if (r <= 150) return 2.8;
      return 2.0;
  }
}

const DEVELOPMENT_WEIGHTS: Record<Country['strength'], number> = {
  1: 0.6,
  2: 1.0,
  3: 1.5,
  4: 2.2,
  5: 3.0,
};

const CLUB_FIT: Record<RecruitmentTier, Record<Country['strength'], number>> = {
  elite: { 1: 0.15, 2: 0.25, 3: 0.45, 4: 0.75, 5: 1.0 },
  strong: { 1: 0.25, 2: 0.5, 3: 0.8, 4: 1.0, 5: 0.9 },
  mid: { 1: 0.6, 2: 1.0, 3: 1.0, 4: 0.8, 5: 0.45 },
  lower: { 1: 1.0, 2: 1.0, 3: 0.7, 4: 0.35, 5: 0.15 },
};

const LEAGUE_POOL_SHARE = 0.80;
const NON_LEAGUE_POOL_SHARE = 0.20;
const MID_REGIONAL_MAX_RANK = 165;
const MID_GLOBAL_MAX_RANK = 145;

export function developmentWeight(strength: Country['strength']): number {
  return DEVELOPMENT_WEIGHTS[strength];
}

export function clubFit(tier: RecruitmentTier, strength: Country['strength']): number {
  return CLUB_FIT[tier][strength];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Physicality & stamina export multiplier: countries with stronger endurance
 * (lower staminaDrainMultiplier) and higher physical attribute bias export
 * proportionally more players to foreign leagues.
 */
export function physicalityWeight(country: Country): number {
  const { staminaDrainMultiplier } = getCountryPlaystyleProfile(country);
  const { physical } = getCountryAttributeBias(country);
  const enduranceFactor = clamp(1 + (1.0 - staminaDrainMultiplier) * 1.6, 0.82, 1.30);
  const physicalFactor = clamp(1 + physical * 0.04, 0.86, 1.20);
  return Math.round(enduranceFactor * physicalFactor * 1000) / 1000;
}

type WeightedChoice = { value: CountryId; weight: number };

// Simulation weights, not measured population shares; see docs/naturalized-origins.md.
const NATURALIZED_ORIGIN_WEIGHTS: Partial<Record<CountryId, number>> = {
  'country:bra': 24, 'country:arg': 14, 'country:uru': 4,
  'country:col': 3, 'country:par': 2,
  'country:nga': 6, 'country:gha': 4, 'country:cmr': 3,
  'country:sen': 3, 'country:civ': 3,
  'country:esp': 6, 'country:por': 5, 'country:fra': 5,
  'country:eng': 4, 'country:ned': 4, 'country:ger': 3,
  'country:bel': 2, 'country:ita': 2, 'country:srb': 1,
  'country:cro': 1, 'country:bih': 1,
};

const NATURALIZED_HOST_WEIGHTS: Partial<Record<CountryId, Partial<Record<CountryId, number>>>> = {
  'country:ita': { 'country:bra': 40, 'country:arg': 45, 'country:uru': 10 },
  'country:por': { 'country:bra': 100 },
  'country:idn': { 'country:ned': 150 },
  'country:esp': { 'country:fra': 35 },
  'country:mar': { 'country:esp': 35, 'country:fra': 35, 'country:ned': 30, 'country:bel': 20 },
};

const naturalizedChoicesCache = new WeakMap<WeightedChoice[], WeightedChoice[]>();

export function naturalizedOriginChoices(input: ForeignOriginInput): WeightedChoice[] {
  // Reuse eligibility and its cache, but never the foreign recruitment weights.
  const foreignChoices = foreignOriginChoices(input);
  const cached = naturalizedChoicesCache.get(foreignChoices);
  if (cached) return cached;

  const hostWeights = NATURALIZED_HOST_WEIGHTS[input.club.countryId];
  const common: WeightedChoice[] = [];
  const rare: WeightedChoice[] = [];
  for (const value of new Set(foreignChoices.map((choice) => choice.value))) {
    const weight = hostWeights?.[value] ?? NATURALIZED_ORIGIN_WEIGHTS[value];
    if (weight !== undefined) common.push({ value, weight });
    else rare.push({ value, weight: 1 });
  }
  const result = combinePools(scaleToTotal(common, 0.90), scaleToTotal(rare, 0.10));
  naturalizedChoicesCache.set(foreignChoices, result);
  return result;
}

export function originWeight(country: Country, tier: RecruitmentTier): number {
  return fifaRankWeight(country.fifaRank, tier)
    * developmentWeight(country.strength)
    * clubFit(tier, country.strength)
    * physicalityWeight(country);
}

function toChoices(countries: readonly Country[], tier: RecruitmentTier): WeightedChoice[] {
  const choices: WeightedChoice[] = [];
  for (const country of countries) {
    const weight = originWeight(country, tier);
    if (weight > 0) {
      choices.push({ value: country.id, weight });
    }
  }
  return choices;
}

function scaleToTotal(choices: readonly WeightedChoice[], targetTotal: number): WeightedChoice[] {
  if (targetTotal <= 0 || choices.length === 0) return [];
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  if (total <= 0) return [];
  const scale = targetTotal / total;
  return choices.map((choice) => ({
    value: choice.value,
    weight: choice.weight * scale,
  }));
}

function buildNormalizedPool(
  buckets: ReadonlyArray<{ countries: readonly Country[]; share: number }>,
  tier: RecruitmentTier,
  poolTargetShare: number,
): WeightedChoice[] {
  const active: Array<{ choices: WeightedChoice[]; share: number }> = [];
  let activeShareTotal = 0;

  for (const bucket of buckets) {
    const choices = toChoices(bucket.countries, tier);
    if (choices.length > 0 && bucket.share > 0) {
      active.push({ choices, share: bucket.share });
      activeShareTotal += bucket.share;
    }
  }

  if (activeShareTotal <= 0) return [];

  const combined: WeightedChoice[] = [];
  for (const entry of active) {
    const target = poolTargetShare * (entry.share / activeShareTotal);
    combined.push(...scaleToTotal(entry.choices, target));
  }
  return combined;
}

function combinePools(
  leagueChoices: readonly WeightedChoice[],
  nonLeagueChoices: readonly WeightedChoice[],
): WeightedChoice[] {
  if (leagueChoices.length > 0 && nonLeagueChoices.length > 0) {
    return [...leagueChoices, ...nonLeagueChoices];
  }
  if (leagueChoices.length > 0) {
    return scaleToTotal(leagueChoices, 1);
  }
  if (nonLeagueChoices.length > 0) {
    return scaleToTotal(nonLeagueChoices, 1);
  }
  return [];
}

const originChoicesCache = new WeakMap<
  Record<CountryId, Country>,
  WeakMap<
    Record<CountryId, NamePool>,
    WeakMap<ReadonlySet<CountryId>, Map<string, WeightedChoice[]>>
  >
>();

export function foreignOriginChoices(
  input: ForeignOriginInput,
): Array<{ value: CountryId; weight: number }> {
  const { club, countries, namePools } = input;
  const leagueCountryIds = input.leagueCountryIds ?? defaultLeagueCountryIds();
  const tier = getRecruitmentTier(club.reputation);
  const cacheKey = `${club.countryId}:${tier}`;

  let byPools = originChoicesCache.get(countries);
  if (!byPools) {
    byPools = new WeakMap();
    originChoicesCache.set(countries, byPools);
  }
  let byLeagueSet = byPools.get(namePools);
  if (!byLeagueSet) {
    byLeagueSet = new WeakMap();
    byPools.set(namePools, byLeagueSet);
  }
  let byKey = byLeagueSet.get(leagueCountryIds);
  if (!byKey) {
    byKey = new Map();
    byLeagueSet.set(leagueCountryIds, byKey);
  }
  const cached = byKey.get(cacheKey);
  if (cached) return cached;

  const result = computeForeignOriginChoices(club, countries, namePools, leagueCountryIds, tier);
  byKey.set(cacheKey, result);
  return result;
}

function computeForeignOriginChoices(
  club: Club,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
  leagueCountryIds: ReadonlySet<CountryId>,
  tier: RecruitmentTier,
): WeightedChoice[] {
  const clubCountry = countries[club.countryId];
  const clubConfederation = clubCountry?.confederation;

  // Candidates must:
  // 1. Not be the club's own country
  // 2. Exist in countries
  // 3. Have an authentic name pool in namePools
  const availableCountries: Country[] = [];
  for (const [countryId, pool] of Object.entries(namePools)) {
    if (countryId === club.countryId) continue;
    const country = countries[countryId as CountryId];
    if (country && pool) {
      availableCountries.push(country);
    }
  }

  if (availableCountries.length === 0) {
    return [];
  }

  const isSameConf = (c: Country): boolean => Boolean(clubConfederation && c.confederation === clubConfederation);
  const rankOf = (c: Country): number => c.fifaRank ?? 211;

  // Elite & Strong tiers: strictly FIFA Top 100 (0% outside-top-100).
  if (tier === 'elite' || tier === 'strong') {
    const qualifyingTop100 = availableCountries.filter((c) => c.fifaRank != null && c.fifaRank <= 100);
    if (qualifyingTop100.length > 0) {
      return toChoices(qualifyingTop100, tier);
    }
    // Defensive fallback only for synthetic minimal test pools with no top-100 nations.
    const regionalFallback = availableCountries.filter(isSameConf);
    return toChoices(regionalFallback.length > 0 ? regionalFallback : availableCountries, 'mid');
  }

  const leagueCountries = availableCountries.filter((c) => leagueCountryIds.has(c.id));
  const nonLeagueCountries = availableCountries.filter((c) => !leagueCountryIds.has(c.id));

  if (tier === 'mid') {
    const regionalTop100League = leagueCountries.filter((c) => isSameConf(c) && rankOf(c) <= 100);
    const regionalOutsideLeague = leagueCountries.filter(
      (c) => isSameConf(c) && rankOf(c) > 100 && rankOf(c) <= MID_REGIONAL_MAX_RANK,
    );
    const regionalAllLeague = leagueCountries.filter(isSameConf);
    const globalMidLeague = leagueCountries.filter(
      (c) => !isSameConf(c) && rankOf(c) <= MID_GLOBAL_MAX_RANK,
    );

    const leagueBuckets = regionalTop100League.length > 0
      ? [
          { countries: regionalTop100League, share: 52 },
          { countries: regionalOutsideLeague, share: 14 },
          { countries: globalMidLeague, share: 14 },
        ]
      : regionalAllLeague.length > 0
        ? [
            { countries: regionalAllLeague, share: 62 },
            { countries: globalMidLeague, share: 18 },
          ]
        : [
            {
              countries: globalMidLeague.length > 0 ? globalMidLeague : leagueCountries,
              share: 80,
            },
          ];

    const regionalNonLeague = nonLeagueCountries.filter(
      (c) => isSameConf(c) && rankOf(c) <= MID_REGIONAL_MAX_RANK,
    );
    const globalNonLeague = nonLeagueCountries.filter(
      (c) => !isSameConf(c) && rankOf(c) <= MID_GLOBAL_MAX_RANK,
    );
    const nonLeagueFallback = nonLeagueCountries.filter((c) => rankOf(c) <= MID_REGIONAL_MAX_RANK);

    const nonLeagueBuckets = regionalNonLeague.length > 0 || globalNonLeague.length > 0
      ? [
          { countries: regionalNonLeague, share: 14 },
          { countries: globalNonLeague, share: 6 },
        ]
      : [
          {
            countries: nonLeagueFallback.length > 0 ? nonLeagueFallback : nonLeagueCountries,
            share: 20,
          },
        ];

    const leagueChoices = buildNormalizedPool(leagueBuckets, tier, LEAGUE_POOL_SHARE);
    const nonLeagueChoices = buildNormalizedPool(nonLeagueBuckets, tier, NON_LEAGUE_POOL_SHARE);
    return combinePools(leagueChoices, nonLeagueChoices);
  }

  // Lower tier: 80% league nations (62% regional + 18% global, all ranks)
  // + 20% non-league nations (14% regional + 6% global, all ranks).
  const regionalLeague = leagueCountries.filter(isSameConf);
  const globalLeague = leagueCountries.filter((c) => !isSameConf(c));
  const regionalNonLeague = nonLeagueCountries.filter(isSameConf);
  const globalNonLeague = nonLeagueCountries.filter((c) => !isSameConf(c));

  const leagueChoices = buildNormalizedPool(
    [
      { countries: regionalLeague, share: 62 },
      { countries: globalLeague, share: 18 },
    ],
    tier,
    LEAGUE_POOL_SHARE,
  );
  const nonLeagueChoices = buildNormalizedPool(
    [
      { countries: regionalNonLeague, share: 14 },
      { countries: globalNonLeague, share: 6 },
    ],
    tier,
    NON_LEAGUE_POOL_SHARE,
  );

  return combinePools(leagueChoices, nonLeagueChoices);
}
