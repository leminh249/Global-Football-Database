import { buildDisplayName } from '../../domain/personName';
import { isRealFootballName } from '../../data/realFootballNames';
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

// Naming structures: https://www.w3.org/International/questions/qa-personal-names
// These conservative simulation rates keep the exceptional football names rare.
const FOUR_PART_COUNTRIES = new Set<CountryId>([
  'country:bra', 'country:por', 'country:esp', 'country:arg', 'country:mex',
  'country:uru', 'country:chi', 'country:col', 'country:ecu', 'country:par',
  'country:per', 'country:bol', 'country:ven',
]);
// FIFA's Brazilian player lists use single-word football names; Indonesia also
// has a mononym tradition (HM Passport Office, Indonesia: Knowledge Base profile).
// https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/brazilian-players-champions
// https://www.gov.uk/government/publications/indonesia-knowledge-base-profile/indonesia-knowledge-base-profile
const MONONYM_CHANCE: Readonly<Record<CountryId, number>> = {
  'country:bra': 0.06,
  'country:idn': 0.03,
};
// IES, Getting It Right (2017), Vietnamese guide: family + middle + compound given.
// https://ies.ed.gov/sites/default/files/migrated/rel/regions/northwest/pdf/REL_2016158.pdf
const VIETNAMESE_COMPOUND_GIVEN_NAMES = [
  'Tuấn Anh', 'Đức Anh', 'Quang Huy', 'Gia Huy',
  'Minh Khang', 'Hoàng Nam', 'Quốc Bảo', 'Thành Đạt',
];

function wordCount(name: string): number {
  return name.split(/\s+/).length;
}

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
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const name = drawPersonName(country, pool, rng, options);
    if (!matchesRealPerson(name)) return name;
  }

  // Exhaust small custom pools deterministically instead of retrying forever.
  for (const firstName of pool.firstNames) {
    for (const lastName of pool.lastNames) {
      const name = drawPersonName(country, { ...pool, firstNames: [firstName], lastNames: [lastName] }, rng, options);
      if (!matchesRealPerson(name)) return name;
    }
  }
  throw new Error(`Cannot generate a fictional name from the name pool for ${country.id}`);
}

function matchesRealPerson(name: GeneratedName): boolean {
  // Check both orders and the base pair so middle names/naturalization cannot hide a match.
  return isRealFootballName(`${name.firstName} ${name.lastName}`)
    || isRealFootballName(`${name.lastName} ${name.firstName}`)
    || isRealFootballName(name.fullName)
    || isRealFootballName(name.displayName);
}

function drawPersonName(
  country: Country,
  pool: NamePool,
  rng: Rng,
  options?: GeneratePersonNameOptions,
): GeneratedName {
  let firstName = rng.pick(pool.firstNames);
  const baseLastName = rng.pick(pool.lastNames);
  if (country.id === 'country:vie' && !options?.naturalized
    && pool.middleNames?.length && rng.chance(0.08)) {
    firstName = rng.pick(VIETNAMESE_COMPOUND_GIVEN_NAMES);
  }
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
    const partnerWordBudget = 5 - wordCount(firstName) - wordCount(baseLastName)
      - (middleName ? wordCount(middleName) : 0);
    const partnerCandidates = pool.lastNames.filter(
      (surname) => surname !== baseLastName && !surname.includes('-')
        && wordCount(surname) <= partnerWordBudget,
    );
    if (partnerCandidates.length > 0) {
      lastName = `${baseLastName}-${rng.pick(partnerCandidates)}`;
      hyphenated = true;
    }
  }

  if (FOUR_PART_COUNTRIES.has(country.id) && !middleName
    && wordCount(`${firstName} ${lastName}`) === 2 && rng.chance(0.005)) {
    const givenCandidates = pool.firstNames.filter((name) => name !== firstName && !name.includes(' '));
    const surnameCandidates = pool.lastNames.filter((name) => name !== lastName && !name.includes(' '));
    if (givenCandidates.length > 0 && surnameCandidates.length > 0) {
      firstName = `${firstName} ${rng.pick(givenCandidates)}`;
      lastName = `${lastName} ${rng.pick(surnameCandidates)}`;
    }
  }

  let secondLastName: string | null = null;
  if (options?.naturalized && !hyphenated) {
    // Naturalized names use a second surname from the same country pool when
    // one is available; the primary surname stays in `lastName`.
    const usedWords = wordCount(`${firstName} ${lastName}${middleName ? ` ${middleName}` : ''}`);
    const secondLastNameCandidates = usedWords < 4
      ? pool.lastNames.filter((surname) => surname !== lastName && usedWords + wordCount(surname) <= 4)
      : [];
    if (secondLastNameCandidates.length > 0) {
      secondLastName = rng.pick(secondLastNameCandidates);
    }
  }

  const familyFirst = pool.nameOrder === 'family-first';
  const parts = familyFirst
    ? [lastName, secondLastName, middleName, firstName]
    : [firstName, middleName, lastName, secondLastName];
  const fullName = parts.filter((part): part is string => part !== null).join(' ');
  const mononymChance = MONONYM_CHANCE[country.id] ?? 0;
  const displayName = mononymChance > 0 && !familyFirst && !firstName.includes(' ')
    && rng.chance(mononymChance) ? firstName : undefined;

  return {
    firstName,
    lastName,
    fullName,
    displayName: buildDisplayName(
      { firstName, lastName, fullName, displayName, naturalized: secondLastName !== null },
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
  const givenParts = firstName.split(' ');
  const candidates = pool.middleNames.filter((name) => !givenParts.includes(name) && name !== lastName);
  // A pool whose every middle name matches a drawn part still needs a middle
  // name, so fall back to the unfiltered pool in that edge case.
  return rng.pick(candidates.length > 0 ? candidates : pool.middleNames);
}
