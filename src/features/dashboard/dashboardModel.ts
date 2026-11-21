import { currentSeason } from '../../domain/selectors';
import type {
  ClubId,
  Competition,
  CompetitionId,
  Fixture,
  GameState,
  Match,
  MatchId,
  Season,
  Standing,
  Transfer,
} from '../../domain/types';
import {
  getChampion,
  getCompetitionTable,
  getFeaturedFixtures,
  getOffseasonProgress,
  getTopScorers,
  getTransferWindowStatus,
  type ScorerRow,
} from '../queries';

export const FOCUS_LEAGUE_STORAGE_KEY = 'gfd.focusLeague';
export const DEFAULT_FOCUS_LEAGUE_ID = 'competition:eng-premier-league';

export interface DashboardModel {
  latestWeek: number | null;
  leadMatch: Match | null;
  leadFixture: Fixture | null;
  results: Match[];
  upcoming: Fixture[];
  leagues: Competition[];
  focusCompetition: Competition | null;
  focusTable: Standing[];
  scorers: ScorerRow[];
  transfers: Transfer[];
  championId: ClubId | null;
  transferStatus: { open: boolean; label: string };
  transferNote: string;
  offseasonProgress: { week: number; total: 8; complete: boolean };
}

export function getLeagueOptions(game: GameState, season: Season): Competition[] {
  return Object.values(game.competitions)
    .filter(
      (competition) =>
        competition.type === 'league'
        && competition.teamCount > 0
        && (season.competitionClubs[competition.id]?.length ?? 0) > 0,
    )
    .sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99) || a.name.localeCompare(b.name));
}

export function resolveFocusLeagueId(
  game: GameState,
  season: Season,
  storedId: string | null,
): CompetitionId | null {
  const options = getLeagueOptions(game, season);
  if (storedId && options.some((competition) => competition.id === storedId)) return storedId;
  if (options.some((competition) => competition.id === DEFAULT_FOCUS_LEAGUE_ID)) {
    return DEFAULT_FOCUS_LEAGUE_ID;
  }
  return options[0]?.id ?? null;
}

export function getLatestPlayedWeek(season: Season): number | null {
  const weeks = Object.values(season.matches).map((match) => match.week);
  return weeks.length === 0 ? null : Math.max(...weeks);
}

function matchStrength(game: GameState, match: Match): number {
  return (game.clubs[match.homeClubId]?.reputation ?? 0)
    + (game.clubs[match.awayClubId]?.reputation ?? 0);
}

function compareMatches(game: GameState, a: Match, b: Match): number {
  return matchStrength(game, b) - matchStrength(game, a)
    || b.date.localeCompare(a.date)
    || a.id.localeCompare(b.id);
}

export function getLeadMatch(game: GameState, season: Season): Match | null {
  const week = getLatestPlayedWeek(season);
  if (week === null) return null;
  return Object.values(season.matches)
    .filter((match) => match.week === week)
    .sort((a, b) => compareMatches(game, a, b))[0] ?? null;
}

export function getWeekResults(
  game: GameState,
  season: Season,
  week: number,
  excludeMatchId: MatchId | null,
  limit: number,
): Match[] {
  return Object.values(season.matches)
    .filter((match) => match.week === week && match.id !== excludeMatchId)
    .sort((a, b) => compareMatches(game, a, b))
    .slice(0, limit);
}

export function getMatchScorers(game: GameState, match: Match): string[] {
  return [...match.events]
    .filter((event) => event.type === 'goal' || event.type === 'penalty_goal' || event.type === 'own_goal')
    .sort((a, b) => a.minute - b.minute)
    .slice(0, 6)
    .map((event) => {
      const name = event.playerId ? game.players[event.playerId]?.displayName : null;
      if (!name) return null;
      if (event.type === 'own_goal') return `${name} (OG)`;
      if (event.type === 'penalty_goal') return `${name} (pen)`;
      return name;
    })
    .filter((name): name is string => name !== null);
}

export function describeTransferWindow(season: Season): string {
  if (season.phase === 'offseason') return 'Off-season window open until the new season starts.';
  if (season.currentWeek < 18) return 'Mid-season window opens in week 18.';
  if (season.currentWeek <= 21) return 'Clubs can complete moves this week.';
  return 'Off-season window opens after week 34.';
}

export function readStoredFocusLeague(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(FOCUS_LEAGUE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writeStoredFocusLeague(id: CompetitionId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FOCUS_LEAGUE_STORAGE_KEY, id);
  } catch {
    // Storage can be blocked; the session selection still works in memory.
  }
}

export function buildDashboardModel(game: GameState, storedFocusId: string | null): DashboardModel {
  const season = currentSeason(game);
  const latestWeek = getLatestPlayedWeek(season);
  const leadMatch = getLeadMatch(game, season);
  const results = latestWeek === null
    ? []
    : getWeekResults(game, season, latestWeek, leadMatch?.id ?? null, 4);

  const featured = getFeaturedFixtures(game, season, season.currentWeek, 4);
  const leadFixture = leadMatch ? null : featured[0] ?? null;
  const upcoming = leadMatch ? featured.slice(0, 3) : featured.slice(1, 4);

  const leagues = getLeagueOptions(game, season);
  const focusId = resolveFocusLeagueId(game, season, storedFocusId);
  const focusCompetition = focusId ? game.competitions[focusId] ?? null : null;
  const focusTable = focusId ? getCompetitionTable(season, focusId) : [];

  return {
    latestWeek,
    leadMatch,
    leadFixture,
    results,
    upcoming,
    leagues,
    focusCompetition,
    focusTable,
    scorers: getTopScorers(game, season.id, undefined, 5),
    transfers: [...season.transfers]
      .sort((a, b) => b.week - a.week || b.id.localeCompare(a.id))
      .slice(0, 3),
    championId: focusId ? getChampion(game, season.id, focusId) : null,
    transferStatus: getTransferWindowStatus(season),
    transferNote: describeTransferWindow(season),
    offseasonProgress: getOffseasonProgress(season),
  };
}
