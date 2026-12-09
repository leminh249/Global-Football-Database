import type { Confederation, Country, CountryId, NamePool, NationalTeam } from '../../domain/types';
import {
  ELITE_COACHING_NATIONS,
  ESTABLISHED_UEFA_COACHING_NATIONS,
  foreignCoachOriginChoices,
  type CoachMarketTier,
} from '../generation/staff';

export interface NationalCoachPolicy {
  /** 0 = never foreign, 1 = very open. Used as the quota-selection weight. */
  foreignBias: number;
  /** When present, acts as an allow-list of realistic foreign source countries. */
  preferredForeignCountries?: readonly CountryId[];
}

const EAST_ASIAN_SOURCES: readonly CountryId[] = ['country:kor', 'country:jpn'];
const AFRICAN_FOREIGN_SOURCES: readonly CountryId[] = [
  'country:fra', 'country:por', 'country:esp', 'country:ita', 'country:ger',
  'country:ned', 'country:bel', 'country:eng', 'country:bra',
];

/** Sourced from Wikipedia/VFF/Yonhap/CAF/FIFA research, Sept–Nov 2026. */
const POLICY_OVERRIDES: Partial<Record<CountryId, NationalCoachPolicy>> = {
  'country:bra': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:arg': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:ger': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:ita': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:esp': { foreignBias: 0.08, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:fra': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:por': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:ned': { foreignBias: 0.12, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:cro': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:uru': { foreignBias: 0.10, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:eng': { foreignBias: 0.15, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:kor': { foreignBias: 0.05, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:jpn': { foreignBias: 0 },
  'country:irn': { foreignBias: 0 },
  'country:chn': { foreignBias: 0.10, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:ind': { foreignBias: 0.10, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:aus': { foreignBias: 0.15, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:vie': { foreignBias: 0.85, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:tha': { foreignBias: 0.60, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:idn': { foreignBias: 0.60, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:mas': { foreignBias: 0.55, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:sgp': { foreignBias: 0.50, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:phi': { foreignBias: 0.50, preferredForeignCountries: EAST_ASIAN_SOURCES },
  'country:ksa': { foreignBias: 0.35, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:qat': { foreignBias: 0.50, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:uae': { foreignBias: 0.50, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:irq': { foreignBias: 0.60, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:mar': { foreignBias: 0.20, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:egy': { foreignBias: 0.20, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:alg': { foreignBias: 0.30, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:tun': { foreignBias: 0.25, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:sen': { foreignBias: 0.25, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:cmr': { foreignBias: 0.25, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:civ': { foreignBias: 0.40, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:nga': { foreignBias: 0.45, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:gha': { foreignBias: 0.50, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:cod': { foreignBias: 0.55, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:rsa': { foreignBias: 0.30, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:ken': { foreignBias: 0.50, preferredForeignCountries: AFRICAN_FOREIGN_SOURCES },
  'country:mex': { foreignBias: 0.30, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:usa': { foreignBias: 0.20, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:can': { foreignBias: 0.30, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:crc': { foreignBias: 0.35, preferredForeignCountries: ELITE_COACHING_NATIONS },
  'country:hon': { foreignBias: 0.50, preferredForeignCountries: ELITE_COACHING_NATIONS },
};

const CONFEDERATION_BIAS: Record<Confederation, number> = {
  UEFA: 0.12,
  CONMEBOL: 0.12,
  CONCACAF: 0.40,
  CAF: 0.55,
  AFC: 0.50,
  OFC: 0.35,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function coachTierForRank(fifaRank: number): CoachMarketTier {
  if (fifaRank <= 20) return 'elite';
  if (fifaRank <= 50) return 'strong';
  if (fifaRank <= 110) return 'mid';
  return 'lower';
}

export function getNationalCoachPolicy(country: Country | undefined): NationalCoachPolicy {
  if (!country) return { foreignBias: 0 };
  const override = POLICY_OVERRIDES[country.id];
  if (override) return override;
  const rank = country.fifaRank ?? 211;
  return {
    foreignBias: clamp(CONFEDERATION_BIAS[country.confederation] + (rank > 80 ? 0.15 : 0), 0, 1),
  };
}

export function foreignCoachSourceWeights(
  team: NationalTeam,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
): Array<{ value: CountryId; weight: number }> {
  const policy = getNationalCoachPolicy(countries[team.countryId]);
  const base = foreignCoachOriginChoices({
    hostCountryId: team.countryId,
    tier: coachTierForRank(team.fifaRank ?? 211),
    countries,
    namePools,
  });
  const allowed = policy.preferredForeignCountries
    ? new Set<string>(policy.preferredForeignCountries)
    : null;
  if (allowed && team.tier === 'u20') {
    for (const countryId of ELITE_COACHING_NATIONS) allowed.add(countryId);
  }
  return base
    .filter(({ value }) =>
      (countries[value].fifaRank ?? 211) <= 80
      || ELITE_COACHING_NATIONS.includes(value)
      || ESTABLISHED_UEFA_COACHING_NATIONS.includes(value),
    )
    .filter((candidate) => !allowed || allowed.has(candidate.value))
    .map((candidate) => ({ ...candidate, weight: allowed ? candidate.weight * 8 : candidate.weight }));
}
