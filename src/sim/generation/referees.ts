import type { Country, CountryId, NamePool, Referee } from '../../domain/types';
import type { Rng } from '../rng';
import { generatePersonName } from './names';

const LEGACY_REFEREE_COUNTRIES: CountryId[] = [
  'country:fra', 'country:esp', 'country:ita', 'country:ger', 'country:eng',
  'country:por', 'country:ned', 'country:bel', 'country:cro', 'country:nor',
  'country:den', 'country:swe', 'country:bra', 'country:arg', 'country:uru',
  'country:col', 'country:chi', 'country:mex', 'country:usa', 'country:jpn',
  'country:kor', 'country:sen', 'country:civ', 'country:mar', 'country:nga',
  'country:gha', 'country:cmr', 'country:egy', 'country:alg', 'country:sui',
  'country:sco', 'country:tur', 'country:crc', 'country:ksa', 'country:aus',
  'country:vie', 'country:rsa', 'country:nzl', 'country:fij',
];

export interface RefereeGenerationInput {
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  rng: Rng;
}

// Referee input has no season anchor (per the plan's pinned interface), so
// ages are relative to the game's initial season.
const REFEREE_ANCHOR_YEAR = 2025;

export function generateReferees(count: number, input: RefereeGenerationInput): Referee[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`Invalid referee count: ${count}`);
  }

  const { countries, namePools, rng } = input;
  const countryIds = LEGACY_REFEREE_COUNTRIES.filter(
    (countryId) => countries[countryId] && namePools[countryId],
  );
  if (countryIds.length === 0) {
    throw new Error('No referee name pools are available');
  }

  const counters = new Map<string, number>();
  const referees: Referee[] = [];
  const seededCountries = count >= countryIds.length ? rng.shuffle(countryIds) : [];

  for (let index = 0; index < count; index += 1) {
    const countryId = index < seededCountries.length ? seededCountries[index] : rng.pick(countryIds);
    const country = countries[countryId];
    const pool = namePools[countryId];
    const name = generatePersonName(country, pool, rng);
    const age = rng.int(28, 55);
    const slug = countrySlug(countryId);
    const nextNumber = (counters.get(slug) ?? 0) + 1;
    counters.set(slug, nextNumber);

    referees.push({
      id: `referee:${slug}-${String(nextNumber).padStart(3, '0')}`,
      firstName: name.firstName,
      lastName: name.lastName,
      displayName: name.displayName,
      fullName: name.fullName,
      birthDate: `${REFEREE_ANCHOR_YEAR - age}-06-15`,
      nationalityId: countryId,
      strictness: rng.int(30, 95),
      consistency: rng.int(40, 95),
      matches: 0,
      yellowCards: 0,
      redCards: 0,
      penalties: 0,
    });
  }

  return referees;
}

function countrySlug(countryId: CountryId): string {
  return countryId.startsWith('country:') ? countryId.slice('country:'.length) : countryId;
}
