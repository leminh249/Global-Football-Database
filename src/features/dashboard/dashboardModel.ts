import { currentSeason } from '../../domain/selectors';
import { createRng } from '../../sim/rng';
import type {
  ClubId,
  Competition,
  CompetitionId,
  Fixture,
  GameState,
  Match,
  MatchId,
  PlayerId,
  Season,
  Standing,
  Transfer,
} from '../../domain/types';
import {
  getChampion,
  getCompetitionTable,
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
    .sort((a, b) => {
      const aStrength = a.countryId ? (game.countries[a.countryId]?.strength ?? 0) : 0;
      const bStrength = b.countryId ? (game.countries[b.countryId]?.strength ?? 0) : 0;
      return (a.tier ?? 99) - (b.tier ?? 99)
        || bStrength - aStrength
        || a.name.localeCompare(b.name);
    });
}

export function fixtureMarqueeScore(game: GameState, fixture: Fixture): number {
  const homeRep = game.clubs[fixture.homeClubId]?.reputation ?? 0;
  const awayRep = game.clubs[fixture.awayClubId]?.reputation ?? 0;
  const competition = game.competitions[fixture.competitionId];
  const country = competition?.countryId ? game.countries[competition.countryId] : null;
  let compBonus = 0;
  if (competition?.type === 'continental' || competition?.type === 'continental_super_cup') {
    compBonus = 36;
  } else if (competition?.type === 'league' && competition.tier === 1) {
    compBonus = (country?.strength ?? 1) * 7;
  } else if (competition?.type === 'cup' || competition?.type === 'domestic_cup' || competition?.type === 'domestic_super_cup') {
    compBonus = (country?.strength ?? 1) * 5;
  }
  return homeRep + awayRep + Math.min(homeRep, awayRep) * 0.5 + compBonus;
}

/**
 * Picks up to `limit` featured upcoming fixtures between strong teams across
 * major competitions, selectively randomized per world/season/week.
 */
export function getFeaturedUpcomingMatches(
  game: GameState,
  season: Season,
  week: number,
  limit = 6,
): Fixture[] {
  let candidates = season.fixtures.filter(
    (fixture) => fixture.status === 'scheduled' && fixture.week === week,
  );
  let targetWeek = week;
  if (candidates.length === 0) {
    let minFutureWeek = Infinity;
    for (let i = 0; i < season.fixtures.length; i += 1) {
      const fixture = season.fixtures[i];
      if (fixture.status === 'scheduled' && fixture.week >= week && fixture.week < minFutureWeek) {
        minFutureWeek = fixture.week;
      }
    }
    if (minFutureWeek === Infinity) return [];
    targetWeek = minFutureWeek;
    candidates = season.fixtures.filter(
      (fixture) => fixture.status === 'scheduled' && fixture.week === targetWeek,
    );
  }

  const ranked = [...candidates].sort(
    (a, b) =>
      fixtureMarqueeScore(game, b) - fixtureMarqueeScore(game, a)
      || a.date.localeCompare(b.date)
      || a.id.localeCompare(b.id),
  );

  if (ranked.length <= limit) return ranked;

  const poolSize = Math.min(ranked.length, Math.max(limit * 3, 18));
  const pool = ranked.slice(0, poolSize);
  const rng = createRng(`${game.seed}:${season.id}:next-up:${targetWeek}`);
  const shuffled = rng.shuffle(pool);

  const picked: Fixture[] = [];
  const usedCompetitions = new Set<CompetitionId>();
  const pickedIds = new Set<string>();

  for (const fixture of shuffled) {
    if (picked.length >= limit) break;
    if (usedCompetitions.has(fixture.competitionId)) continue;
    picked.push(fixture);
    usedCompetitions.add(fixture.competitionId);
    pickedIds.add(fixture.id);
  }

  for (const fixture of shuffled) {
    if (picked.length >= limit) break;
    if (pickedIds.has(fixture.id)) continue;
    picked.push(fixture);
    pickedIds.add(fixture.id);
  }

  return picked;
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
  let maxWeek = -1;
  for (const id in season.matches) {
    const week = season.matches[id].week;
    if (week > maxWeek) maxWeek = week;
  }
  return maxWeek < 0 ? null : maxWeek;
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
  let best: Match | null = null;
  for (const id in season.matches) {
    const match = season.matches[id];
    if (match.week !== week) continue;
    if (!best || compareMatches(game, match, best) < 0) best = match;
  }
  return best;
}

export function getWeekResults(
  game: GameState,
  season: Season,
  week: number,
  excludeMatchId: MatchId | null,
  limit: number,
): Match[] {
  const matches: Match[] = [];
  for (const id in season.matches) {
    const match = season.matches[id];
    if (match.week === week && match.id !== excludeMatchId) matches.push(match);
  }
  return matches.sort((a, b) => compareMatches(game, a, b)).slice(0, limit);
}

export interface ScorerGroup {
  playerId: PlayerId;
  name: string;
  minutes: string[];
}

/** Goal scorers grouped by the team the goal counts for, minutes ascending. */
export function getMatchScorers(game: GameState, match: Match): { home: ScorerGroup[]; away: ScorerGroup[] } {
  const groups: Record<'home' | 'away', Map<PlayerId, ScorerGroup>> = {
    home: new Map(),
    away: new Map(),
  };
  const events = [...match.events]
    .filter((event) => event.type === 'goal' || event.type === 'penalty_goal' || event.type === 'own_goal')
    .sort((a, b) => a.minute - b.minute || (a.stoppageMinute ?? 0) - (b.stoppageMinute ?? 0));

  for (const event of events) {
    if (!event.playerId) continue;
    const player = game.players[event.playerId];
    const name = player?.displayName;
    if (!name) continue;
    const clubId = event.clubId ?? player.clubId;
    let side: 'home' | 'away';
    if (clubId === match.homeClubId) side = 'home';
    else if (clubId === match.awayClubId) side = 'away';
    else continue;
    // An own goal is credited to the opposing team.
    if (event.type === 'own_goal') side = side === 'home' ? 'away' : 'home';

    const suffix = event.type === 'penalty_goal' ? ' (pen)' : event.type === 'own_goal' ? ' (OG)' : '';
    const minute = `${event.minute}${event.stoppageMinute ? `+${event.stoppageMinute}` : ''}'${suffix}`;
    const byPlayer = groups[side];
    const existing = byPlayer.get(event.playerId);
    if (existing) existing.minutes.push(minute);
    else byPlayer.set(event.playerId, { playerId: event.playerId, name, minutes: [minute] });
  }

  return { home: [...groups.home.values()], away: [...groups.away.values()] };
}

export function describeTransferWindow(season: Season): string {
  if (season.phase === 'offseason') return 'Off-season window open until the new season starts.';
  if (season.phase === 'midseason') return 'Mid-season window open. Clubs complete moves automatically.';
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
  let latestWeek: number | null = null;
  let latestMatches: Match[] = [];
  for (const id in season.matches) {
    const match = season.matches[id];
    if (latestWeek === null || match.week > latestWeek) {
      latestWeek = match.week;
      latestMatches = [match];
    } else if (match.week === latestWeek) {
      latestMatches.push(match);
    }
  }
  latestMatches.sort((a, b) => compareMatches(game, a, b));
  const leadMatch = latestMatches[0] ?? null;
  const results = leadMatch ? latestMatches.slice(1, 5) : [];

  const featured = getFeaturedUpcomingMatches(game, season, season.currentWeek, 7);
  const leadFixture = leadMatch ? null : featured[0] ?? null;
  const upcoming = leadMatch ? featured.slice(0, 6) : featured.slice(1, 7);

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
