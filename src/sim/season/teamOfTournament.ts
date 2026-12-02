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
  clubId?: string;
  clubCount: number;
  clubVotes?: Map<string, number>;
}

interface Candidate {
  playerId: string;
  rating: number;
  overall: number;
  goals: number;
  assists: number;
  detail: string;
  tally: Tally;
}

interface RankedFit {
  idx: number;
  fit: number;
}

const EXCLUDED_TYPES = new Set(['international_qualifier', 'international_friendly']);
const FORMATIONS = Object.entries(FORMATION_SLOTS) as Array<[Formation, Position[]]>;
const DISTINCT_POSITIONS: Position[] = [...new Set(FORMATIONS.flatMap(([, slots]) => slots))];
const MAX_XI_SIZE = 11;

function tallyOf(map: Map<string, Tally>, id: string): Tally {
  let tally = map.get(id);
  if (!tally) {
    tally = { apps: 0, ratingSum: 0, goals: 0, assists: 0, clubCount: 0 };
    map.set(id, tally);
  }
  return tally;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  return b.rating - a.rating || b.goals - a.goals || b.assists - a.assists
    || a.playerId.localeCompare(b.playerId);
}

function voteClub(tally: Tally, clubId: string): void {
  if (tally.clubVotes) {
    tally.clubVotes.set(clubId, (tally.clubVotes.get(clubId) ?? 0) + 1);
    return;
  }
  if (!tally.clubId) {
    tally.clubId = clubId;
    tally.clubCount = 1;
    return;
  }
  if (tally.clubId === clubId) {
    tally.clubCount += 1;
    return;
  }
  const votes = new Map<string, number>();
  votes.set(tally.clubId, tally.clubCount);
  votes.set(clubId, 1);
  tally.clubVotes = votes;
}

function voteLineup(
  tallies: Map<string, Tally>,
  ratings: Record<string, number>,
  teamId: string,
  lineup: Season['matches'][string]['homeLineup'],
): void {
  if (!teamId || isNationalTeamId(teamId)) return;
  for (let i = 0; i < lineup.starters.length; i += 1) {
    const playerId = lineup.starters[i];
    if (playerId in ratings) {
      const tally = tallies.get(playerId);
      if (tally) voteClub(tally, teamId);
    }
  }
  for (let i = 0; i < lineup.bench.length; i += 1) {
    const playerId = lineup.bench[i];
    if (playerId in ratings) {
      const tally = tallies.get(playerId);
      if (tally) voteClub(tally, teamId);
    }
  }
}

function resolveSeasonClubId(
  state: GameState,
  season: Season,
  playerId: string,
  tally: Tally,
): string | undefined {
  if (tally.clubVotes && tally.clubVotes.size > 0) {
    const [topClubId] = [...tally.clubVotes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return topClubId;
  }
  if (tally.clubId) return tally.clubId;
  const history = (state.players[playerId]?.clubHistory ?? [])
    .filter((entry) => entry.seasonId === season.id)
    .sort((a, b) => b.appearances - a.appearances || a.clubId.localeCompare(b.clubId));
  return history[0]?.clubId;
}

export function computeTeamOfTournament(state: GameState, season: Season): Record<string, TournamentXI> {
  const byCompetition = new Map<string, Map<string, Tally>>();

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
    voteLineup(tallies, ratings, match.homeClubId, match.homeLineup);
    voteLineup(tallies, ratings, match.awayClubId, match.awayLineup);
  }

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
        tally,
      });
    }

    const candidateCount = candidates.length;
    const candidatePlayers = candidates.map((c) => state.players[c.playerId]);

    // Precompute the top 11 candidates per distinct position once instead of
    // rescanning all candidates for all 88 formation slots. Because at most 10
    // prior slots can mark candidates used, the best unused pick for any slot
    // is guaranteed to lie within its position's top 11.
    const topByPosition = {} as Record<Position, RankedFit[]>;
    for (let pIdx = 0; pIdx < DISTINCT_POSITIONS.length; pIdx += 1) {
      const position = DISTINCT_POSITIONS[pIdx];
      const top: RankedFit[] = [];
      for (let i = 0; i < candidateCount; i += 1) {
        const fit = getPositionRating(candidatePlayers[i], position, candidates[i].overall);
        if (top.length === MAX_XI_SIZE) {
          const worst = top[MAX_XI_SIZE - 1];
          if (fit < worst.fit) continue;
          if (fit === worst.fit && compareCandidates(candidates[i], candidates[worst.idx]) >= 0) continue;
        }
        let pos = top.length;
        while (pos > 0) {
          const prev = top[pos - 1];
          if (fit < prev.fit || (fit === prev.fit && compareCandidates(candidates[i], candidates[prev.idx]) >= 0)) {
            break;
          }
          pos -= 1;
        }
        if (pos < MAX_XI_SIZE) {
          top.splice(pos, 0, { idx: i, fit });
          if (top.length > MAX_XI_SIZE) top.pop();
        }
      }
      topByPosition[position] = top;
    }

    const used = new Uint8Array(candidateCount);
    let best: { formation: Formation; picks: Array<{ candidate: Candidate; position: Position }>; total: number } | null = null;

    for (let fIdx = 0; fIdx < FORMATIONS.length; fIdx += 1) {
      const [formation, slots] = FORMATIONS[fIdx];
      used.fill(0);
      const picks: Array<{ candidate: Candidate; position: Position }> = [];
      let total = 0;

      for (let sIdx = 0; sIdx < slots.length; sIdx += 1) {
        const position = slots[sIdx];
        const shortlist = topByPosition[position];
        let pickedIdx = -1;
        let pickedFit = -1;
        for (let k = 0; k < shortlist.length; k += 1) {
          const entry = shortlist[k];
          if (used[entry.idx]) continue;
          pickedIdx = entry.idx;
          pickedFit = entry.fit;
          break;
        }
        if (pickedIdx === -1) break;
        used[pickedIdx] = 1;
        total += pickedFit;
        picks.push({ candidate: candidates[pickedIdx], position });
      }

      if (!best || total > best.total || (total === best.total && formation < best.formation)) {
        best = { formation, picks, total };
      }
    }

    const entries: TournamentXIEntry[] = best!.picks.map(({ candidate, position }) => {
      const seasonClubId = resolveSeasonClubId(state, season, candidate.playerId, candidate.tally);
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
