import type {
  ClubId,
  CompetitionId,
  Fixture,
  GameState,
  Match,
  PlayerId,
  Season,
  SeasonId,
  Standing,
} from '../domain/types';
import { getMatchWinner } from '../sim/match/knockout';
import { sortStandings } from '../sim/season/standings';

export interface ScorerRow {
  playerId: PlayerId;
  name: string;
  clubId: ClubId | null;
  goals: number;
  assists: number;
  appearances: number;
}

export function getCompetitionTable(
  season: Season,
  competitionId: CompetitionId,
): Standing[] {
  return sortStandings(season.standings[competitionId] ?? []);
}

export function getCompetitionProgress(
  season: Season,
  competitionId: CompetitionId,
): { played: number; total: number } {
  const fixtures = season.fixtures.filter((fixture) => fixture.competitionId === competitionId);
  return {
    played: fixtures.filter((fixture) => fixture.status === 'completed').length,
    total: fixtures.length,
  };
}

export function getCompetitionFixtures(
  season: Season,
  competitionId: CompetitionId,
  week?: number,
): Fixture[] {
  return season.fixtures
    .filter((fixture) => fixture.competitionId === competitionId && (week === undefined || fixture.week === week))
    .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function getUpcomingFixtures(season: Season, week: number): Fixture[] {
  return season.fixtures
    .filter((fixture) => fixture.week === week && fixture.status === 'scheduled')
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function clubStrength(state: GameState, fixture: Fixture): number {
  return (state.clubs[fixture.homeClubId]?.reputation ?? 0)
    + (state.clubs[fixture.awayClubId]?.reputation ?? 0);
}

export function getFeaturedFixtures(
  state: GameState,
  season: Season,
  week: number,
  limit: number,
): Fixture[] {
  let candidates = getUpcomingFixtures(season, week);

  if (candidates.length === 0) {
    const next = season.fixtures
      .filter((fixture) => fixture.status === 'scheduled' && fixture.week > week)
      .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
    if (next) candidates = getUpcomingFixtures(season, next.week);
  }

  return [...candidates]
    .sort((a, b) => clubStrength(state, b) - clubStrength(state, a)
      || a.date.localeCompare(b.date)
      || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export function getRecentMatches(season: Season, limit: number): Match[] {
  return Object.values(season.matches)
    .sort((a, b) => b.date.localeCompare(a.date) || b.week - a.week || b.id.localeCompare(a.id))
    .slice(0, limit);
}

function currentSeasonScorers(
  state: GameState,
  season: Season,
  competitionId?: CompetitionId,
): ScorerRow[] {
  const clubIds = competitionId
    ? new Set(season.competitionClubs[competitionId] ?? [])
    : null;

  return Object.values(state.players)
    .filter((player) => !player.retired && player.seasonStats.appearances > 0)
    .filter((player) => clubIds === null || (player.clubId !== null && clubIds.has(player.clubId)))
    .map((player) => ({
      playerId: player.id,
      name: player.displayName,
      clubId: player.clubId,
      goals: player.seasonStats.goals,
      assists: player.seasonStats.assists,
      appearances: player.seasonStats.appearances,
    }));
}

function pastSeasonScorers(
  state: GameState,
  season: Season,
  competitionId?: CompetitionId,
): ScorerRow[] {
  const clubIds = competitionId
    ? new Set(season.competitionClubs[competitionId] ?? [])
    : null;
  const rows = new Map<PlayerId, ScorerRow>();
  const appearancesByClub = new Map<PlayerId, Map<ClubId, number>>();

  for (const player of Object.values(state.players)) {
    for (const entry of player.clubHistory) {
      if (entry.seasonId !== season.id) continue;
      if (clubIds !== null && !clubIds.has(entry.clubId)) continue;

      const existing = rows.get(player.id);
      const clubAppearances = appearancesByClub.get(player.id) ?? new Map<ClubId, number>();
      clubAppearances.set(entry.clubId, (clubAppearances.get(entry.clubId) ?? 0) + entry.appearances);
      appearancesByClub.set(player.id, clubAppearances);

      if (existing) {
        existing.goals += entry.goals;
        existing.assists += entry.assists;
        existing.appearances += entry.appearances;
      } else {
        rows.set(player.id, {
          playerId: player.id,
          name: player.displayName,
          clubId: entry.clubId,
          goals: entry.goals,
          assists: entry.assists,
          appearances: entry.appearances,
        });
      }
    }
  }

  for (const row of rows.values()) {
    const clubAppearances = appearancesByClub.get(row.playerId);
    if (!clubAppearances) continue;
    let bestClub: ClubId | null = row.clubId;
    let bestAppearances = -1;
    for (const [clubId, appearances] of clubAppearances) {
      if (appearances > bestAppearances || (appearances === bestAppearances && clubId.localeCompare(bestClub ?? '') < 0)) {
        bestClub = clubId;
        bestAppearances = appearances;
      }
    }
    row.clubId = bestClub;
  }

  return [...rows.values()];
}

function seasonPlayerRows(
  state: GameState,
  seasonId: SeasonId,
  competitionId?: CompetitionId,
): ScorerRow[] {
  const season = state.seasons.find((candidate) => candidate.id === seasonId);
  if (!season) return [];

  return season.id === state.currentSeasonId
    ? currentSeasonScorers(state, season, competitionId)
    : pastSeasonScorers(state, season, competitionId);
}

export function getTopScorers(
  state: GameState,
  seasonId: SeasonId,
  competitionId?: CompetitionId,
  limit = 10,
): ScorerRow[] {
  return seasonPlayerRows(state, seasonId, competitionId)
    .sort((a, b) => b.goals - a.goals
      || b.assists - a.assists
      || a.name.localeCompare(b.name)
      || a.playerId.localeCompare(b.playerId))
    .slice(0, limit);
}

export function getTopAssists(
  state: GameState,
  seasonId: SeasonId,
  competitionId?: CompetitionId,
  limit = 10,
): ScorerRow[] {
  return seasonPlayerRows(state, seasonId, competitionId)
    .sort((a, b) => b.assists - a.assists
      || b.goals - a.goals
      || a.name.localeCompare(b.name)
      || a.playerId.localeCompare(b.playerId))
    .slice(0, limit);
}

export function getTransferWindowStatus(
  season: Season,
): { open: boolean; label: string } {
  if (season.phase === 'offseason') {
    return { open: true, label: 'Off-season window open' };
  }
  if (season.currentWeek >= 18 && season.currentWeek <= 21) {
    return { open: true, label: 'Mid-season window open' };
  }
  return { open: false, label: 'Window closed' };
}

export function getOffseasonProgress(
  season: Season,
): { week: number; total: 8; complete: boolean } {
  return {
    week: season.offseasonWeek,
    total: 8,
    complete: season.offseasonWeek >= 8,
  };
}

export function getChampion(
  state: GameState,
  seasonId: SeasonId,
  competitionId: CompetitionId,
): ClubId | null {
  const season = state.seasons.find((candidate) => candidate.id === seasonId);
  const competition = state.competitions[competitionId];
  if (!season || !competition) return null;

  const fixtures = season.fixtures.filter((fixture) => fixture.competitionId === competitionId);

  if (competition.type === 'continental') {
    if (season.continentalStages[competitionId] !== 'complete') return null;
    const final = fixtures.find((fixture) => fixture.stage === 'final' && fixture.matchId !== null);
    if (!final?.matchId) return null;
    const match = season.matches[final.matchId];
    return match ? getMatchWinner(match) : null;
  }

  if (fixtures.length === 0 || fixtures.some((fixture) => fixture.status !== 'completed')) {
    return null;
  }
  return getCompetitionTable(season, competitionId)[0]?.clubId ?? null;
}
