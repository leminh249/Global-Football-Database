import type { Competition, Country, CountryId } from '../../domain/types';
import { normalizeText } from '../../lib/normalize';

import { getCompetitionConfederation } from '../../domain/competitionConfederation';

export { getCompetitionConfederation };

export type CompetitionCategory =
  | 'featured'
  | 'all'
  | 'top'
  | 'second'
  | 'third'
  | 'domestic_cups'
  | 'super_cups'
  | 'continental'
  | 'youth'
  | 'international';

/** Popular club and international competitions shown before the user filters or asks to see all. */
export const FEATURED_COMPETITION_IDS: readonly string[] = [
  'competition:eng-premier-league',
  'competition:esp-la-liga',
  'competition:ita-serie-a',
  'competition:ger-bundesliga',
  'competition:fra-ligue-1',
  'competition:bra-serie-a',
  'competition:uefa-champions-league',
  'competition:uefa-europa-league',
  'competition:conmebol-libertadores',
  'competition:afc-champions-league-elite',
  'competition:fifa-club-world-cup',
  'competition:fifa-world-cup',
  'competition:uefa-euro',
  'competition:conmebol-copa-america',
  'competition:afc-asian-cup',
  'competition:caf-afcon',
  'competition:concacaf-gold-cup',
  'competition:fifa-u20-world-cup',
];

const FEATURED_COMPETITION_ID_SET = new Set(FEATURED_COMPETITION_IDS);

export interface CompetitionFilterCriteria {
  search?: string;
  confederation?: string;
  countryId?: string;
  category?: CompetitionCategory;
}

/**
 * Checks if a competition matches a specific category.
 */
export function matchesCategory(competition: Competition, category: CompetitionCategory): boolean {
  switch (category) {
    case 'featured':
      return FEATURED_COMPETITION_ID_SET.has(competition.id);
    case 'top':
      return competition.type === 'league' && competition.tier === 1;
    case 'second':
      return competition.type === 'league' && competition.tier === 2;
    case 'third':
      return competition.type === 'league' && competition.tier === 3;
    case 'domestic_cups':
      return competition.type === 'domestic_cup' || competition.type === 'cup';
    case 'super_cups':
      return (
        competition.type === 'domestic_super_cup' || competition.type === 'continental_super_cup'
      );
    case 'continental':
      return competition.type === 'continental' || competition.type === 'club_world_cup';
    case 'youth':
      return competition.type === 'youth' || competition.type === 'international_u20';
    case 'international':
      return (
        competition.type === 'international_tournament'
        || competition.type === 'international_nations_league'
        || competition.type === 'international_qualifier'
        || competition.type === 'international_regional'
        || competition.type === 'international_friendly'
        || competition.type === 'international_u20'
      );
    case 'all':
    default:
      return true;
  }
}

/**
 * Filters competitions based on search query, confederation, country, and category.
 */
export function filterCompetitions(
  competitions: Competition[],
  countries: Record<CountryId, Country>,
  criteria: CompetitionFilterCriteria,
): Competition[] {
  const { search = '', confederation = 'all', countryId = 'all', category = 'all' } = criteria;

  const normalizedQuery = normalizeText(search.trim());
  const queryTokens = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];

  return competitions.filter((comp) => {
    // 1. Category check
    if (category !== 'all' && !matchesCategory(comp, category)) {
      return false;
    }

    // 2. Confederation check
    if (confederation !== 'all') {
      const compConf = getCompetitionConfederation(comp, countries);
      if (compConf !== confederation) {
        return false;
      }
    }

    // 3. Country check
    if (countryId !== 'all') {
      if (comp.countryId !== countryId) {
        return false;
      }
    }

    // 4. Text search tokens check
    if (queryTokens.length > 0) {
      const country = comp.countryId ? countries[comp.countryId] : null;
      const haystack = `${normalizeText(comp.name)} ${normalizeText(comp.shortName)} ${
        country ? normalizeText(country.name) : ''
      }`;
      const matchesAllTokens = queryTokens.every((token) => haystack.includes(token));
      if (!matchesAllTokens) {
        return false;
      }
    }

    return true;
  });
}
