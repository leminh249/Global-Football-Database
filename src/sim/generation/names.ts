import { buildDisplayName } from '../../domain/personName';
import type { Country, CountryId, NamePool } from '../../domain/types';
import type { Rng } from '../rng';

export interface GeneratedName {
  firstName: string;
  lastName: string;
  fullName: string;
  displayName: string;
}

export interface GeneratePersonNameOptions {
  naturalized?: boolean;
  allowHyphenatedSurname?: boolean;
  hyphenatedSurnameChance?: number;
}

const HIGH_HYPHEN_CHANCE = 0.14;
const MEDIUM_HYPHEN_CHANCE = 0.06;
const LOW_HYPHEN_CHANCE = 0.03;

// Real-world tiered prevalence of double-barrelled hyphenated surnames
// (e.g. "Callum Lewis-Potter"). Countries with space-separated dual surnames
// (Spain, Portugal, Latin America) or single-surname/family-first traditions
// (Italy, Eastern Europe, Arab North Africa, Asia except Australia) stay at 0.
const HYPHENATED_SURNAME_CHANCE_BY_COUNTRY: Readonly<Record<CountryId, number>> = {
  // High (~14%): UK, Ireland & Anglophone Caribbean
  'country:eng': HIGH_HYPHEN_CHANCE,
  'country:sco': HIGH_HYPHEN_CHANCE,
  'country:wal': HIGH_HYPHEN_CHANCE,
  'country:nir': HIGH_HYPHEN_CHANCE,
  'country:irl': HIGH_HYPHEN_CHANCE,
  'country:jam': HIGH_HYPHEN_CHANCE,
  'country:tri': HIGH_HYPHEN_CHANCE,
  'country:brb': HIGH_HYPHEN_CHANCE,
  'country:grn': HIGH_HYPHEN_CHANCE,
  'country:guy': HIGH_HYPHEN_CHANCE,
  'country:skn': HIGH_HYPHEN_CHANCE,
  'country:lca': HIGH_HYPHEN_CHANCE,
  'country:vin': HIGH_HYPHEN_CHANCE,
  'country:atg': HIGH_HYPHEN_CHANCE,
  'country:bah': HIGH_HYPHEN_CHANCE,
  'country:ber': HIGH_HYPHEN_CHANCE,
  'country:dma': HIGH_HYPHEN_CHANCE,
  'country:cay': HIGH_HYPHEN_CHANCE,
  'country:aia': HIGH_HYPHEN_CHANCE,
  'country:msr': HIGH_HYPHEN_CHANCE,
  'country:tca': HIGH_HYPHEN_CHANCE,
  'country:vgb': HIGH_HYPHEN_CHANCE,
  'country:vir': HIGH_HYPHEN_CHANCE,
  'country:blz': HIGH_HYPHEN_CHANCE,
  // Medium (~6%): USA, Canada, Australia (AFC), New Zealand (OFC)
  'country:usa': MEDIUM_HYPHEN_CHANCE,
  'country:can': MEDIUM_HYPHEN_CHANCE,
  'country:aus': MEDIUM_HYPHEN_CHANCE,
  'country:nzl': MEDIUM_HYPHEN_CHANCE,
  // Low (~3%): Western/Nordic Europe + select Anglo/Franco Africa & Pacific
  'country:fra': LOW_HYPHEN_CHANCE,
  'country:bel': LOW_HYPHEN_CHANCE,
  'country:sui': LOW_HYPHEN_CHANCE,
  'country:ned': LOW_HYPHEN_CHANCE,
  'country:ger': LOW_HYPHEN_CHANCE,
  'country:aut': LOW_HYPHEN_CHANCE,
  'country:swe': LOW_HYPHEN_CHANCE,
  'country:den': LOW_HYPHEN_CHANCE,
  'country:nor': LOW_HYPHEN_CHANCE,
  'country:rsa': LOW_HYPHEN_CHANCE,
  'country:zim': LOW_HYPHEN_CHANCE,
  'country:gha': LOW_HYPHEN_CHANCE,
  'country:nga': LOW_HYPHEN_CHANCE,
  'country:civ': LOW_HYPHEN_CHANCE,
  'country:cmr': LOW_HYPHEN_CHANCE,
  'country:sen': LOW_HYPHEN_CHANCE,
  'country:cod': LOW_HYPHEN_CHANCE,
  'country:fij': LOW_HYPHEN_CHANCE,
  'country:ncl': LOW_HYPHEN_CHANCE,
  'country:tah': LOW_HYPHEN_CHANCE,
};

export const HYPHENATED_SURNAME_COUNTRIES: ReadonlySet<CountryId> = new Set<CountryId>(
  Object.keys(HYPHENATED_SURNAME_CHANCE_BY_COUNTRY),
);

export const CLUB_HYPHENATED_SURNAME_GATE = 0.75;

export function hyphenatedSurnameChanceFor(
  countryId: CountryId,
  pool?: Pick<NamePool, 'nameOrder'>,
): number {
  if (pool?.nameOrder === 'family-first') {
    return 0;
  }
  return HYPHENATED_SURNAME_CHANCE_BY_COUNTRY[countryId] ?? 0;
}

export function supportsHyphenatedSurname(
  countryId: CountryId,
  pool?: Pick<NamePool, 'nameOrder'>,
): boolean {
  return hyphenatedSurnameChanceFor(countryId, pool) > 0;
}

export function generatePersonName(
  country: Country,
  pool: NamePool,
  rng: Rng,
  options?: GeneratePersonNameOptions,
): GeneratedName {
  const firstName = rng.pick(pool.firstNames);
  const baseLastName = rng.pick(pool.lastNames);
  const middleName = pickMiddleName(pool, firstName, baseLastName, rng);

  const countryChance = hyphenatedSurnameChanceFor(country.id, pool);
  const hyphenChance = options?.allowHyphenatedSurname === false
    ? 0
    : options?.hyphenatedSurnameChance !== undefined
      ? (countryChance > 0 ? options.hyphenatedSurnameChance : 0)
      : countryChance;

  let lastName = baseLastName;
  let hyphenated = false;

  if (
    hyphenChance > 0
    && !baseLastName.includes('-')
    && rng.chance(hyphenChance)
  ) {
    const partnerCandidates = pool.lastNames.filter(
      (surname) => surname !== baseLastName && !surname.includes('-'),
    );
    if (partnerCandidates.length > 0) {
      lastName = `${baseLastName}-${rng.pick(partnerCandidates)}`;
      hyphenated = true;
    }
  }

  let secondLastName: string | null = null;
  if (options?.naturalized && !hyphenated) {
    // Naturalized names use a second surname from the same country pool when
    // one is available; the primary surname stays in `lastName`.
    const secondLastNameCandidates = pool.lastNames.filter((surname) => surname !== lastName);
    if (secondLastNameCandidates.length > 0) {
      secondLastName = rng.pick(secondLastNameCandidates);
    }
  }

  const familyFirst = pool.nameOrder === 'family-first';
  const parts = familyFirst
    ? [lastName, secondLastName, middleName, firstName]
    : [firstName, middleName, lastName, secondLastName];
  const fullName = parts.filter((part): part is string => part !== null).join(' ');

  return {
    firstName,
    lastName,
    fullName,
    displayName: buildDisplayName(
      { firstName, lastName, fullName, naturalized: secondLastName !== null },
      pool.nameOrder ?? 'given-first',
    ),
  };
}

function pickMiddleName(
  pool: NamePool,
  firstName: string,
  lastName: string,
  rng: Rng,
): string | null {
  if (!pool.middleNames || pool.middleNames.length === 0) {
    return null;
  }
  const candidates = pool.middleNames.filter((name) => name !== firstName && name !== lastName);
  // A pool whose every middle name matches a drawn part still needs a middle
  // name, so fall back to the unfiltered pool in that edge case.
  return rng.pick(candidates.length > 0 ? candidates : pool.middleNames);
}
