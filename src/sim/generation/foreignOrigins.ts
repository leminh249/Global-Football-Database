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

/**
 * Retained for backwards compatibility with world test assertions until Task 8.
 */
export function minimumForeignOriginStrength(_club: Club): number {
  return 1;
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
    return regionalPool.map((c) => ({
      value: c.id,
      weight: fifaRankWeight(c.fifaRank),
    }));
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
    return regionalFallback.map((c) => ({
      value: c.id,
      weight: fifaRankWeight(c.fifaRank),
    }));
  }

  // Primary top 100 choices
  const top100Choices = qualifyingTop100.map((c) => ({
    value: c.id,
    weight: fifaRankWeight(c.fifaRank),
  }));

  const totalTop100Weight = top100Choices.reduce((sum, choice) => sum + choice.weight, 0);
  const tailWeight = totalTop100Weight * 0.0001;

  // Global 0.01% tail: outside-top-100 countries with name pools (excluding club's own country)
  const outsideTop100 = availableCountries.filter((c) => c.fifaRank == null || c.fifaRank > 100);
  if (outsideTop100.length === 0) {
    return top100Choices;
  }

  const perCountryTailWeight = tailWeight / outsideTop100.length;
  const tailChoices = outsideTop100.map((c) => ({
    value: c.id,
    weight: perCountryTailWeight,
  }));

  return [...top100Choices, ...tailChoices];
}
