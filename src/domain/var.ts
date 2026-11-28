import type { Competition, Country, MatchEventType } from './types';

const TOP_CONTINENTAL_VAR_COMPETITIONS = new Set<string>([
  'competition:uefa-champions-league',
  'competition:uefa-europa-league',
  'competition:uefa-conference-league',
  'competition:uefa-super-cup',
  'competition:conmebol-libertadores',
  'competition:conmebol-sudamericana',
  'competition:conmebol-recopa',
  'competition:concacaf-champions-cup',
  'competition:concacaf-super-cup',
  'competition:afc-champions-league-elite',
  'competition:afc-super-cup',
  'competition:caf-champions-league',
  'competition:caf-african-football-league',
  'competition:caf-super-cup',
]);

const ADDITIONAL_TOP_FLIGHT_VAR_LEAGUES = new Set<string>([
  'competition:tur-super-lig',
  'competition:sco-premiership',
  'competition:aut-bundesliga',
  'competition:aus-a-league',
  'competition:gre-super-league',
  'competition:pol-ekstraklasa',
]);

export const VAR_EVENT_TYPES = new Set<MatchEventType>([
  'var_goal_disallowed',
  'var_goal_awarded',
  'var_penalty_awarded',
  'var_penalty_cancelled',
  'var_red_card',
  'var_card_overturned',
]);

export function isVarEventType(type: MatchEventType): boolean {
  return VAR_EVENT_TYPES.has(type);
}

/**
 * Determines whether Video Assistant Referee (VAR) is active for a competition.
 * Enabled for prominent top-tier leagues, elite continental competitions,
 * and top-5-strength domestic cups & super cups. Never enabled for youth or lower divisions.
 */
export function isVarCompetition(
  competition: Competition | null | undefined,
  country?: Country | null,
): boolean {
  if (!competition) return false;
  if (competition.type === 'club_world_cup') return true;
  if (competition.type === 'youth') return false;

  if (competition.type === 'continental' || competition.type === 'continental_super_cup') {
    return TOP_CONTINENTAL_VAR_COMPETITIONS.has(competition.id);
  }

  if (competition.type === 'league') {
    if (competition.tier !== 1) return false;
    if (ADDITIONAL_TOP_FLIGHT_VAR_LEAGUES.has(competition.id)) return true;
    return (country?.strength ?? 0) >= 4;
  }

  if (
    competition.type === 'cup'
    || competition.type === 'domestic_cup'
    || competition.type === 'domestic_super_cup'
  ) {
    return (country?.strength ?? 0) >= 5;
  }

  return false;
}
