import type { Competition, GameState, Season } from '../../domain/types';
import {
  getMidseasonTournamentsForYear,
  getSummerTournamentsForYear,
  isInauguralU20WcQualifierSeason,
  isNationsLeagueSeason,
} from '../../sim/international';

const ANNUAL_COMPETITION_TYPES = new Set<Competition['type']>([
  'league',
  'cup',
  'domestic_cup',
  'continental',
  'domestic_super_cup',
  'continental_super_cup',
  'youth',
  'international_friendly',
]);

function isPeriodicCompetition(competition: Competition): boolean {
  if (ANNUAL_COMPETITION_TYPES.has(competition.type)) return false;
  if (competition.type === 'international_u20' && competition.format === 'international_friendly') {
    return false;
  }
  return true;
}

function hasRecordedActivityInSeason(season: Season, competitionId: string): boolean {
  if ((season.competitionClubs[competitionId]?.length ?? 0) > 0) return true;
  if ((season.standings[competitionId]?.length ?? 0) > 0) return true;
  if (season.tournamentDraws?.[competitionId]) return true;
  if ((season.tournamentHosts?.[competitionId]?.length ?? 0) > 0) return true;
  return season.fixtures.some((fixture) => fixture.competitionId === competitionId);
}

function isScheduledForSeason(game: GameState, season: Season, competition: Competition): boolean {
  const summerYear = season.year + 1;

  if (competition.type === 'club_world_cup') {
    return summerYear >= 2025 && (summerYear - 2025) % 4 === 0;
  }

  if (competition.type === 'international_nations_league') {
    return isNationsLeagueSeason(season.year);
  }

  if (competition.type === 'international_regional') {
    return getMidseasonTournamentsForYear(season.year).some(
      (spec) => spec.competitionId === competition.id,
    );
  }

  if (competition.type === 'international_qualifier') {
    if (competition.id === 'competition:wcq-intercontinental-playoff') {
      return ((summerYear % 4) + 4) % 4 === 2;
    }
    // WCQ runs across the 3 seasons preceding each World Cup (excludes post-WC off-years where year % 4 === 2).
    return ((season.year % 4) + 4) % 4 !== 2;
  }

  if (competition.type === 'international_u20' && competition.format === 'u20_qualifier') {
    return summerYear % 2 === 0 || isInauguralU20WcQualifierSeason(game, season);
  }

  if (competition.type === 'international_tournament' || competition.type === 'international_u20') {
    return getSummerTournamentsForYear(summerYear).some(
      (spec) => spec.competitionId === competition.id,
    );
  }

  return true;
}

/**
 * Returns the seasons (newest first) in which `competition` exists.
 * Annual competitions include all seasons; biennial/quadrennial/periodic competitions
 * only include seasons where an edition occurred or is scheduled.
 */
export function getCompetitionSeasons(game: GameState, competition: Competition): Season[] {
  const sorted = [...game.seasons].sort((a, b) => b.year - a.year);
  if (!isPeriodicCompetition(competition)) return sorted;
  return sorted.filter(
    (season) => hasRecordedActivityInSeason(season, competition.id) || isScheduledForSeason(game, season, competition),
  );
}
