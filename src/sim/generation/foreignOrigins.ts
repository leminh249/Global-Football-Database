import type { Club, Country, CountryId, NamePool } from '../../domain/types';

export interface ForeignOriginInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
}

export type RecruitmentTier = 'elite' | 'strong' | 'mid' | 'lower';

export function getRecruitmentTier(reputationOrClub: number | Club): RecruitmentTier {
  const reputation = typeof reputationOrClub === 'number' ? reputationOrClub : reputationOrClub.reputation;
  if (reputation >= 85) return 'elite';
  if (reputation >= 75) return 'strong';
  if (reputation >= 60) return 'mid';
  return 'lower';
}

export function fifaRankWeight(rank: number | null | undefined): number {
  const r = rank ?? 211;
  if (r <= 10) return 8;
  if (r <= 30) return 5;
  if (r <= 60) return 3;
  if (r <= 100) return 1;
  if (r <= 150) return 1.5;
  return 1.0;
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

const MID_REGIONAL_OUTSIDE_SHARE = 5 / 85;
const MID_GLOBAL_TOP100_SHARE = 10 / 85;
const LOWER_GLOBAL_TOP100_SHARE = 8 / 92;

export function developmentWeight(strength: Country['strength']): number {
  return DEVELOPMENT_WEIGHTS[strength];
}

export function clubFit(tier: RecruitmentTier, strength: Country['strength']): number {
  return CLUB_FIT[tier][strength];
}

type WeightedChoice = { value: CountryId; weight: number };

function originWeight(country: Country, tier: RecruitmentTier): number {
  return fifaRankWeight(country.fifaRank)
    * developmentWeight(country.strength)
    * clubFit(tier, country.strength);
}

function toChoices(countries: readonly Country[], tier: RecruitmentTier): WeightedChoice[] {
  return countries.map((country) => ({
    value: country.id,
    weight: originWeight(country, tier),
  }));
}

function scaleToTotal(choices: readonly WeightedChoice[], targetTotal: number): WeightedChoice[] {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  if (total <= 0) return [];
  const scale = targetTotal / total;
  return choices.map((choice) => ({
    value: choice.value,
    weight: choice.weight * scale,
  }));
}

export function foreignOriginChoices(
  input: ForeignOriginInput,
): Array<{ value: CountryId; weight: number }> {
  const { club, countries, namePools } = input;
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

  const tier = getRecruitmentTier(club.reputation);

  if (tier === 'lower') {
    // Lower tier: same confederation, all ranks, plus a small global
    // top-100 pool outside the confederation.
    const regionalAll = availableCountries.filter(
      (c) => clubConfederation && c.confederation === clubConfederation,
    );
    const primaryCountries = regionalAll.length > 0 ? regionalAll : availableCountries;
    const primaryChoices = toChoices(primaryCountries, tier);
    const primaryTotal = primaryChoices.reduce((sum, choice) => sum + choice.weight, 0);

    if (regionalAll.length === 0) {
      return primaryChoices;
    }

    const globalTop100Outside = availableCountries.filter(
      (c) => (!clubConfederation || c.confederation !== clubConfederation)
        && c.fifaRank != null
        && c.fifaRank <= 100,
    );

    return [
      ...primaryChoices,
      ...scaleToTotal(
        toChoices(globalTop100Outside, tier),
        primaryTotal * LOWER_GLOBAL_TOP100_SHARE,
      ),
    ];
  }

  if (tier === 'mid') {
    // Mid tier: regional top 100 primary, regional outside top 100, and a
    // smaller global top-100 pool outside the confederation.
    const regionalTop100 = availableCountries.filter(
      (c) => clubConfederation
        && c.confederation === clubConfederation
        && c.fifaRank != null
        && c.fifaRank <= 100,
    );
    const regionalOutside100 = availableCountries.filter(
      (c) => clubConfederation
        && c.confederation === clubConfederation
        && (c.fifaRank == null || c.fifaRank > 100),
    );
    const regionalAll = availableCountries.filter(
      (c) => clubConfederation && c.confederation === clubConfederation,
    );
    const globalTop100Outside = availableCountries.filter(
      (c) => (!clubConfederation || c.confederation !== clubConfederation)
        && c.fifaRank != null
        && c.fifaRank <= 100,
    );

    let primaryCountries: Country[];
    let includeRegionalOutside: boolean;
    let includeGlobalTop100: boolean;

    if (regionalTop100.length > 0) {
      primaryCountries = regionalTop100;
      includeRegionalOutside = true;
      includeGlobalTop100 = true;
    } else if (regionalAll.length > 0) {
      primaryCountries = regionalAll;
      includeRegionalOutside = false;
      includeGlobalTop100 = true;
    } else {
      primaryCountries = availableCountries;
      includeRegionalOutside = false;
      includeGlobalTop100 = false;
    }

    const primaryChoices = toChoices(primaryCountries, tier);
    const primaryTotal = primaryChoices.reduce((sum, choice) => sum + choice.weight, 0);
    const result = [...primaryChoices];

    if (includeRegionalOutside) {
      result.push(...scaleToTotal(
        toChoices(regionalOutside100, tier),
        primaryTotal * MID_REGIONAL_OUTSIDE_SHARE,
      ));
    }
    if (includeGlobalTop100) {
      result.push(...scaleToTotal(
        toChoices(globalTop100Outside, tier),
        primaryTotal * MID_GLOBAL_TOP100_SHARE,
      ));
    }
    return result;
  }

  // Elite & Strong tiers: global top 100
  const qualifyingTop100 = availableCountries.filter((c) => c.fifaRank != null && c.fifaRank <= 100);

  // Fallback: If filtered choices are empty, fall back to same-confederation
  // countries with name pools, then to the global pool.
  if (qualifyingTop100.length === 0) {
    let regionalFallback = availableCountries.filter(
      (c) => clubConfederation && c.confederation === clubConfederation,
    );
    if (regionalFallback.length === 0) {
      regionalFallback = availableCountries;
    }
    return toChoices(regionalFallback, tier);
  }

  // Primary top 100 choices
  const top100Choices = toChoices(qualifyingTop100, tier);

  const totalTop100Weight = top100Choices.reduce((sum, choice) => sum + choice.weight, 0);
  const tailWeight = totalTop100Weight * 0.0001;

  // Global 0.01% tail: outside-top-100 countries with name pools (excluding club's own country)
  const outsideTop100 = availableCountries.filter((c) => c.fifaRank == null || c.fifaRank > 100);
  if (outsideTop100.length === 0) {
    return top100Choices;
  }

  const tailChoices = scaleToTotal(toChoices(outsideTop100, tier), tailWeight);

  return [...top100Choices, ...tailChoices];
}
