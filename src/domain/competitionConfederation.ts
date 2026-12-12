import type { Competition, Confederation, Country, CountryId } from './types';

const CONFEDERATION_PREFIXES: Record<string, Confederation> = {
  uefa: 'UEFA',
  conmebol: 'CONMEBOL',
  concacaf: 'CONCACAF',
  afc: 'AFC',
  asean: 'AFC',
  caf: 'CAF',
  ofc: 'OFC',
  aff: 'AFC',
  waff: 'AFC',
  saff: 'AFC',
  eaff: 'AFC',
  cafa: 'AFC',
};

/**
 * Resolves the confederation for a competition.
 * For domestic competitions, it takes the confederation of the country.
 * For continental/youth tournaments, it inspects the competition id/prefix.
 */
export function getCompetitionConfederation(
  competition: Competition,
  countries: Record<CountryId, Country>,
): Confederation | null {
  if (competition.countryId && countries[competition.countryId]) {
    return countries[competition.countryId].confederation;
  }

  const tokens = competition.id.toLowerCase().split(/[:-]/);
  for (const token of tokens) {
    const conf = CONFEDERATION_PREFIXES[token];
    if (conf) {
      return conf;
    }
  }

  return null;
}
