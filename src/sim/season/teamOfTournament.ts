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

  for (const matchId in season.matches) {
    const match = season.matches[matchId];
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

    const ratings = match.playerRatings;
    for (const playerId in ratings) {
      const tally = tallyOf(tallies, playerId);
      tally.apps += 1;
      tally.ratingSum += ratings[playerId];
    }
    for (const event of match.events) {
      if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
      if (event.playerId) tallyOf(tallies, event.playerId).goals += 1;
      if (event.relatedPlayerId) tallyOf(tallies, event.relatedPlayerId).assists += 1;
    }
    const voteLineup = (teamId: string, lineup: typeof match.homeLineup) => {
      if (!teamId || isNationalTeamId(teamId)) return;
      for (let i = 0; i < lineup.starters.length; i += 1) {
        const playerId = lineup.starters[i];
        if (playerId in ratings) voteFor(clubVotes, playerId, match.competitionId, teamId);
      }
      for (let i = 0; i < lineup.bench.length; i += 1) {
        const playerId = lineup.bench[i];
        if (playerId in ratings) voteFor(clubVotes, playerId, match.competitionId, teamId);
      }
    };
    voteLineup(match.homeClubId, match.homeLineup);
    voteLineup(match.awayClubId, match.awayLineup);
  }

  const formations = Object.entries(FORMATION_SLOTS) as Array<[Formation, Position[]]>;
  const result: Record<string, TournamentXI> = {};
  for (const [competitionId, tallies] of byCompetition) {
    const candidates: Candidate[] = [];
    for (const [playerId, tally] of tallies) {
      const player = state.players[playerId];
      if (tally.apps < TEAM_XI_MIN_APPEARANCES || !player) continue;
      const rating = Math.round((tally.ratingSum / tally.apps) * 100) / 100;
      candidates.push({
        playerId,
        rating,
        overall: getOverallRating(player),
        goals: tally.goals,
        assists: tally.assists,
        detail: `${rating.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
      });
    }

    const candidateCount = candidates.length;
    const candidatePlayers = candidates.map((c) => state.players[c.playerId]);
    const used = new Uint8Array(candidateCount);
    let best: { formation: Formation; picks: Array<{ candidate: Candidate; position: Position }>; total: number } | null = null;

    for (let fIdx = 0; fIdx < formations.length; fIdx += 1) {
      const [formation, slots] = formations[fIdx];
      used.fill(0);
      const picks: Array<{ candidate: Candidate; position: Position }> = [];
      let total = 0;

      for (let sIdx = 0; sIdx < slots.length; sIdx += 1) {
        const position = slots[sIdx];
        let bestIdx = -1;
        let bestFit = -1;
        for (let i = 0; i < candidateCount; i += 1) {
          if (used[i]) continue;
          const fit = getPositionRating(candidatePlayers[i], position, candidates[i].overall);
          if (
            bestIdx === -1
            || fit > bestFit
            || (fit === bestFit && compareCandidates(candidates[i], candidates[bestIdx]) < 0)
          ) {
            bestIdx = i;
            bestFit = fit;
          }
        }
        if (bestIdx === -1) break;
        used[bestIdx] = 1;
        total += bestFit;
        picks.push({ candidate: candidates[bestIdx], position });
      }

      if (!best || total > best.total || (total === best.total && formation < best.formation)) {
        best = { formation, picks, total };
      }
    }

    const entries: TournamentXIEntry[] = best!.picks.map(({ candidate, position }) => {
      const seasonClubId = resolveSeasonClubId(state, season, candidate.playerId, competitionId, clubVotes);
      return {
        playerId: candidate.playerId,
        position,
        score: candidate.rating,
        detail: candidate.detail,
        ...(seasonClubId ? { clubId: seasonClubId } : {}),
      };
    });

    result[competitionId] = {
      seasonId: season.id,
      competitionId,
      formation: best!.formation,
      players: entries,
    };
  }
  return result;
}
