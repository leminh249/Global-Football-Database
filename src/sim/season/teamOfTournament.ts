import { FORMATION_SLOTS } from '../../domain/constants';
import { getOverallRating, getPositionRating } from '../../domain/ratings';
import { isNationalTeamId } from '../../domain/teams';
import type { Formation, GameState, Position, Season, TournamentXI, TournamentXIEntry } from '../../domain/types';

export const TEAM_XI_MIN_APPEARANCES = 3;

interface Tally {
  apps: number;
  ratingSum: number;
  goals: number;
  assists: number;
}

interface Candidate {
  playerId: string;
  rating: number;
  overall: number;
  goals: number;
  assists: number;
  detail: string;
}

const EXCLUDED_TYPES = new Set(['international_qualifier', 'international_friendly']);

function tallyOf(map: Map<string, Tally>, id: string): Tally {
  let tally = map.get(id);
  if (!tally) {
    tally = { apps: 0, ratingSum: 0, goals: 0, assists: 0 };
    map.set(id, tally);
  }
  return tally;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  return b.rating - a.rating || b.goals - a.goals || b.assists - a.assists
    || a.playerId.localeCompare(b.playerId);
}

function voteFor(map: Map<string, Map<string, Map<string, number>>>, playerId: string, competitionId: string, clubId: string): void {
  let byCompetition = map.get(playerId);
  if (!byCompetition) {
    byCompetition = new Map();
    map.set(playerId, byCompetition);
  }
  let votes = byCompetition.get(competitionId);
  if (!votes) {
    votes = new Map();
    byCompetition.set(competitionId, votes);
  }
  votes.set(clubId, (votes.get(clubId) ?? 0) + 1);
}

function resolveSeasonClubId(
  state: GameState,
  season: Season,
  playerId: string,
  competitionId: string,
  clubVotes: Map<string, Map<string, Map<string, number>>>,
): string | undefined {
  const votes = clubVotes.get(playerId)?.get(competitionId);
  if (votes && votes.size > 0) {
    const [topClubId] = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return topClubId;
  }
  const history = (state.players[playerId]?.clubHistory ?? [])
    .filter((entry) => entry.seasonId === season.id)
    .sort((a, b) => b.appearances - a.appearances || a.clubId.localeCompare(b.clubId));
  return history[0]?.clubId;
}

export function computeTeamOfTournament(state: GameState, season: Season): Record<string, TournamentXI> {
  const byCompetition = new Map<string, Map<string, Tally>>();
  const clubVotes = new Map<string, Map<string, Map<string, number>>>();

  for (const match of Object.values(season.matches)) {
    const competition = state.competitions[match.competitionId];
    if (
      !competition
      || EXCLUDED_TYPES.has(competition.type)
      || competition.format === 'u20_qualifier'
      || competition.format === 'international_friendly'
    ) continue;

    let tallies = byCompetition.get(match.competitionId);
    if (!tallies) {
      tallies = new Map();
      byCompetition.set(match.competitionId, tallies);
    }

    for (const [playerId, rating] of Object.entries(match.playerRatings)) {
      const tally = tallyOf(tallies, playerId);
      tally.apps += 1;
      tally.ratingSum += rating;
    }
    for (const event of match.events) {
      if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
      if (event.playerId) tallyOf(tallies, event.playerId).goals += 1;
      if (event.relatedPlayerId) tallyOf(tallies, event.relatedPlayerId).assists += 1;
    }
    for (const [teamId, lineup] of [[match.homeClubId, match.homeLineup], [match.awayClubId, match.awayLineup]] as const) {
      if (!teamId || isNationalTeamId(teamId)) continue;
      const participants = new Set([...lineup.starters, ...lineup.bench]);
      for (const playerId of Object.keys(match.playerRatings)) {
        if (participants.has(playerId)) voteFor(clubVotes, playerId, match.competitionId, teamId);
      }
    }
  }

  const result: Record<string, TournamentXI> = {};
  for (const [competitionId, tallies] of byCompetition) {
    const candidates: Candidate[] = [];
    for (const [playerId, tally] of tallies) {
      if (tally.apps < TEAM_XI_MIN_APPEARANCES || !state.players[playerId]) continue;
      const rating = Math.round((tally.ratingSum / tally.apps) * 100) / 100;
      candidates.push({
        playerId,
        rating,
        overall: getOverallRating(state.players[playerId]),
        goals: tally.goals,
        assists: tally.assists,
        detail: `${rating.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
      });
    }

    let best: { formation: Formation; entries: TournamentXIEntry[]; total: number } | null = null;
    for (const [formation, slots] of Object.entries(FORMATION_SLOTS) as Array<[Formation, Position[]]>) {
      const remaining = [...candidates];
      const entries: TournamentXIEntry[] = [];
      let total = 0;

      for (const position of slots) {
        const options = remaining
          .map((candidate) => ({ candidate, fit: getPositionRating(state.players[candidate.playerId], position, candidate.overall) }))
          .sort((a, b) => b.fit - a.fit || compareCandidates(a.candidate, b.candidate));
        const chosen = options[0];
        if (!chosen) break;
        remaining.splice(remaining.indexOf(chosen.candidate), 1);
        total += chosen.fit;
        const seasonClubId = resolveSeasonClubId(state, season, chosen.candidate.playerId, competitionId, clubVotes);
        entries.push({
          playerId: chosen.candidate.playerId,
          position,
          score: chosen.candidate.rating,
          detail: chosen.candidate.detail,
          ...(seasonClubId ? { clubId: seasonClubId } : {}),
        });
      }

      if (!best || total > best.total || (total === best.total && formation < best.formation)) {
        best = { formation, entries, total };
      }
    }

    result[competitionId] = {
      seasonId: season.id,
      competitionId,
      formation: best!.formation,
      players: best!.entries,
    };
  }
  return result;
}
