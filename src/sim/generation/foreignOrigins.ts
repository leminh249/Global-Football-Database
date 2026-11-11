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
    // Lower tier: same confederation, all ranks (weighted).
    let regionalPool = availableCountries.filter(
      (c) => clubConfederation && c.confederation === clubConfederation,
    );
    if (regionalPool.length === 0) {
      regionalPool = availableCountries;
    }
    return toChoices(regionalPool, tier);
  }

  // Elite, Strong, and Mid tiers
  let qualifyingTop100: Country[];
  if (tier === 'mid') {
    // Mid tier: same confederation top 100
    qualifyingTop100 = availableCountries.filter(
      (c) => clubConfederation && c.confederation === clubConfederation && c.fifaRank != null && c.fifaRank <= 100,
    );
  } else {
    // Elite & Strong tiers: global top 100
    qualifyingTop100 = availableCountries.filter((c) => c.fifaRank != null && c.fifaRank <= 100);
  }

  // Fallback: If filtered choices are empty (e.g. OFC top-100 pool after excluding NZL),
  // fall back to same-confederation countries with name pools.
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
