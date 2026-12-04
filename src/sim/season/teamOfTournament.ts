import { FORMATION_SLOTS } from '../../domain/constants';
import { getAge } from '../../domain/format';
import { isNationalTeamId } from '../../domain/teams';
import type {
  Competition,
  Formation,
  GameState,
  Match,
  Position,
  Season,
  TournamentAwards,
  TournamentXI,
  TournamentXIEntry,
} from '../../domain/types';

export const TEAM_XI_MIN_APPEARANCES = 3;
const YOUNG_PLAYER_MAX_AGE = 21;
const RATING_FLOOR = 6.8 - 1e-9;

interface Tally {
  apps: number;
  ratingSum: number;
  goodMatches: number;
  goals: number;
  assists: number;
  clubId?: string;
  clubCount: number;
  clubVotes?: Map<string, number>;
}

interface Candidate {
  playerId: string;
  rating: number;
  merit: number;
  goals: number;
  assists: number;
  detail: string;
  tally: Tally;
}

const EXCLUDED_TYPES = new Set(['international_qualifier', 'international_friendly']);
const FORMATIONS = Object.entries(FORMATION_SLOTS) as Array<[Formation, Position[]]>;
function tallyOf(map: Map<string, Tally>, id: string): Tally {
  let tally = map.get(id);
  if (!tally) {
    tally = { apps: 0, ratingSum: 0, goodMatches: 0, goals: 0, assists: 0, clubCount: 0 };
    map.set(id, tally);
  }
  return tally;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  return b.merit - a.merit || b.rating - a.rating || b.goals - a.goals || b.assists - a.assists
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

function isSingleMatchFinalCompetition(competition: Competition | undefined): boolean {
  if (!competition) return false;
  return competition.format === 'single_match_final'
    || competition.type === 'domestic_super_cup'
    || competition.type === 'continental_super_cup';
}

function buildEntryFromCandidate(
  state: GameState,
  season: Season,
  candidate: Candidate,
  position: Position,
): TournamentXIEntry {
  const seasonClubId = resolveSeasonClubId(state, season, candidate.playerId, candidate.tally);
  return {
    playerId: candidate.playerId,
    position,
    score: candidate.rating,
    detail: candidate.detail,
    ...(seasonClubId ? { clubId: seasonClubId } : {}),
  };
}

function pickBestYoungCandidate(
  state: GameState,
  season: Season,
  tallies: Map<string, Tally>,
  tournamentLength: number,
  minApps: number,
  applyQualityFloor: boolean,
): TournamentXIEntry | undefined {
  const youngDate = `${season.year}-01-01`;
  const highQuality: Array<{ candidate: Candidate; position: Position }> = [];
  const fallback: Array<{ candidate: Candidate; position: Position }> = [];

  for (const [playerId, tally] of tallies) {
    if (tally.apps < minApps) continue;
    const player = state.players[playerId];
    if (!player) continue;
    if (getAge(player.birthDate, youngDate) > YOUNG_PLAYER_MAX_AGE) continue;

    const average = tally.ratingSum / tally.apps;
    const rating = Math.round(average * 100) / 100;
    const candidate: Candidate = {
      playerId,
      rating,
      merit: average + 0.25 * tally.apps / tournamentLength + 0.2 * tally.goodMatches / tally.apps,
      goals: tally.goals,
      assists: tally.assists,
      detail: `${rating.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
      tally,
    };
    const item = { candidate, position: player.position };
    if (!applyQualityFloor || average >= RATING_FLOOR) {
      highQuality.push(item);
    } else {
      fallback.push(item);
    }
  }

  const pool = highQuality.length > 0 ? highQuality : fallback;
  if (pool.length === 0) return undefined;
  pool.sort((a, b) => compareCandidates(a.candidate, b.candidate));
  return buildEntryFromCandidate(state, season, pool[0].candidate, pool[0].position);
}

function parseEntryCounts(detail: string): { goals: number; assists: number } {
  const goalsMatch = /(\d+)\s+goals?\b/i.exec(detail);
  const assistsMatch = /(\d+)\s+assists?\b/i.exec(detail);
  return {
    goals: goalsMatch ? Number(goalsMatch[1]) : 0,
    assists: assistsMatch ? Number(assistsMatch[1]) : 0,
  };
}

function compareEntriesForAward(a: TournamentXIEntry, b: TournamentXIEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  const aCounts = parseEntryCounts(a.detail);
  const bCounts = parseEntryCounts(b.detail);
  return bCounts.goals - aCounts.goals
    || bCounts.assists - aCounts.assists
    || a.playerId.localeCompare(b.playerId);
}

export function deriveTournamentAwards(
  state: GameState,
  season: Season | undefined,
  xi: TournamentXI,
  competitionMatches?: readonly Match[],
): TournamentAwards | null {
  if (xi.awards) {
    return xi.awards.bestPlayer || xi.awards.bestGoalkeeper || xi.awards.bestYoungPlayer
      ? xi.awards
      : null;
  }
  if (xi.players.length === 0) return null;

  const sortedPlayers = [...xi.players].sort(compareEntriesForAward);
  const bestPlayer = sortedPlayers[0];
  const keepers = xi.players.filter((entry) => entry.position === 'GK').sort(compareEntriesForAward);
  const bestGoalkeeper = keepers[0];

  let bestYoungPlayer: TournamentXIEntry | undefined;
  if (season) {
    const competition = state.competitions[xi.competitionId];
    const tallies = new Map<string, Tally>();
    const games = new Map<string, number>();
    const tallyCompetitionMatch = (match: Match) => {
      for (const side of [match.homeClubId, match.awayClubId]) {
        games.set(side, (games.get(side) ?? 0) + 1);
      }
      const ratings = match.playerRatings;
      for (const playerId in ratings) {
        const tally = tallyOf(tallies, playerId);
        tally.apps += 1;
        tally.ratingSum += ratings[playerId];
        if (ratings[playerId] >= 7) tally.goodMatches += 1;
      }
      for (const event of match.events) {
        if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
        if (event.playerId) tallyOf(tallies, event.playerId).goals += 1;
        if (event.relatedPlayerId) tallyOf(tallies, event.relatedPlayerId).assists += 1;
      }
      voteLineup(tallies, ratings, match.homeClubId, match.homeLineup);
      voteLineup(tallies, ratings, match.awayClubId, match.awayLineup);
    };

    if (competitionMatches) {
      for (let i = 0; i < competitionMatches.length; i += 1) {
        tallyCompetitionMatch(competitionMatches[i]);
      }
    } else {
      for (const matchId in season.matches) {
        const match = season.matches[matchId];
        if (match.competitionId !== xi.competitionId) continue;
        tallyCompetitionMatch(match);
      }
    }
    if (games.size > 0) {
      const tournamentLength = Math.max(...games.values());
      const singleMatch = isSingleMatchFinalCompetition(competition);
      const minApps = singleMatch ? 1 : Math.max(TEAM_XI_MIN_APPEARANCES, Math.ceil(tournamentLength / 2));
      bestYoungPlayer = pickBestYoungCandidate(state, season, tallies, tournamentLength, minApps, !singleMatch);
    }
  }

  if (!bestYoungPlayer && season) {
    const youngDate = `${season.year}-01-01`;
    bestYoungPlayer = sortedPlayers.find((entry) => {
      const player = state.players[entry.playerId];
      return player ? getAge(player.birthDate, youngDate) <= YOUNG_PLAYER_MAX_AGE : false;
    });
  }

  const awards: TournamentAwards = {
    ...(bestPlayer ? { bestPlayer } : {}),
    ...(bestGoalkeeper ? { bestGoalkeeper } : {}),
    ...(bestYoungPlayer ? { bestYoungPlayer } : {}),
  };
  return awards.bestPlayer || awards.bestGoalkeeper || awards.bestYoungPlayer ? awards : null;
}

export function computeTeamOfTournament(state: GameState, season: Season): Record<string, TournamentXI> {
  const byCompetition = new Map<string, { tallies: Map<string, Tally>; games: Map<string, number> }>();

  for (const matchId in season.matches) {
    const match = season.matches[matchId];
    const competition = state.competitions[match.competitionId];
    if (
      !competition
      || EXCLUDED_TYPES.has(competition.type)
      || competition.format === 'u20_qualifier'
      || competition.format === 'international_friendly'
    ) continue;

    let stats = byCompetition.get(match.competitionId);
    if (!stats) {
      stats = { tallies: new Map(), games: new Map() };
      byCompetition.set(match.competitionId, stats);
    }
    const { tallies, games } = stats;
    for (const side of [match.homeClubId, match.awayClubId]) {
      games.set(side, (games.get(side) ?? 0) + 1);
    }

    const ratings = match.playerRatings;
    for (const playerId in ratings) {
      const tally = tallyOf(tallies, playerId);
      tally.apps += 1;
      tally.ratingSum += ratings[playerId];
      if (ratings[playerId] >= 7) tally.goodMatches += 1;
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
  for (const [competitionId, { tallies, games }] of byCompetition) {
    const competition = state.competitions[competitionId];
    const singleMatch = isSingleMatchFinalCompetition(competition);
    const tournamentLength = Math.max(...games.values());
    const minApps = singleMatch ? 1 : Math.max(TEAM_XI_MIN_APPEARANCES, Math.ceil(tournamentLength / 2));
    const byPosition = new Map<Position, Candidate[]>();
    for (const [playerId, tally] of tallies) {
      const player = state.players[playerId];
      if (tally.apps < minApps || !player) continue;
      const average = tally.ratingSum / tally.apps;
      if (!singleMatch && average < RATING_FLOOR) continue;
      const rating = Math.round(average * 100) / 100;
      const candidates = byPosition.get(player.position) ?? [];
      candidates.push({
        playerId,
        rating,
        merit: average + 0.25 * tally.apps / tournamentLength + 0.2 * tally.goodMatches / tally.apps,
        goals: tally.goals,
        assists: tally.assists,
        detail: `${rating.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
        tally,
      });
      byPosition.set(player.position, candidates);
    }

    for (const candidates of byPosition.values()) candidates.sort(compareCandidates);
    let best: { formation: Formation; picks: Array<{ candidate: Candidate; position: Position }>; total: number } | undefined;
    for (const [formation, slots] of FORMATIONS) {
      const used = new Map<Position, number>();
      const picks = [];
      let total = 0;
      for (const position of slots) {
        const index = used.get(position) ?? 0;
        const candidate = byPosition.get(position)?.[index];
        if (!candidate) continue;
        used.set(position, index + 1);
        total += candidate.merit;
        picks.push({ candidate, position });
      }
      if (!best || picks.length > best.picks.length || (picks.length === best.picks.length &&
        (total > best.total || (total === best.total && formation < best.formation)))) {
        best = { formation, picks, total };
      }
    }

    const entries: TournamentXIEntry[] = best!.picks.map(({ candidate, position }) => (
      buildEntryFromCandidate(state, season, candidate, position)
    ));

    let awards: TournamentAwards | undefined;
    if (best!.picks.length > 0) {
      const bestPick = [...best!.picks].sort((a, b) => compareCandidates(a.candidate, b.candidate))[0];
      const bestPlayer = buildEntryFromCandidate(state, season, bestPick.candidate, bestPick.position);
      const bestGoalkeeper = entries.find((entry) => entry.position === 'GK');
      const bestYoungPlayer = pickBestYoungCandidate(
        state,
        season,
        tallies,
        tournamentLength,
        minApps,
        !singleMatch,
      );
      awards = {
        bestPlayer,
        ...(bestGoalkeeper ? { bestGoalkeeper } : {}),
        ...(bestYoungPlayer ? { bestYoungPlayer } : {}),
      };
    }

    result[competitionId] = {
      seasonId: season.id,
      competitionId,
      formation: best!.formation,
      players: entries,
      ...(awards ? { awards } : {}),
    };
  }
  return result;
}
