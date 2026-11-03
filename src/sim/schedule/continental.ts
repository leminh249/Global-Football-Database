import type {
  Club,
  ClubId,
  CompetitionId,
  Fixture,
  GameState,
  Season,
  SeasonId,
  Standing,
} from '../../domain/types';
import type { Rng } from '../rng';
import { getEuropeanDate } from './calendar';
import { generateRoundRobin, type Round } from './roundRobin';

export const UEFA_SLOTS: Record<CompetitionId, { ucl: number; uel: number }> = {
  'competition:eng-premier-league': { ucl: 8, uel: 8 },
  'competition:esp-la-liga': { ucl: 8, uel: 8 },
  'competition:ita-serie-a': { ucl: 8, uel: 8 },
  'competition:ger-bundesliga': { ucl: 6, uel: 6 },
  'competition:fra-ligue-1': { ucl: 6, uel: 6 },
};

export const UEFA_COMPETITIONS = {
  ucl: 'competition:uefa-champions-league',
  uel: 'competition:uefa-europa-league',
} as const;

const LEAGUE_PHASE_WEEKS = [3, 5, 7, 9, 11, 13, 15, 17] as const;

export interface EuropeanSelectionInput {
  clubs: Club[];
  season: Season;
  previousSeason?: Season;
}

function previousRanking(competitionId: CompetitionId, season: Season, previousSeason?: Season): ClubId[] {
  const currentIds = new Set(season.competitionClubs[competitionId] ?? []);
  if (!previousSeason) return [];
  // The stored table already encodes the full head-to-head chain; this stable
  // sort only anchors it on points and goal difference.
  const ranked = [...(previousSeason.standings[competitionId] ?? [])]
    .sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor)
    .map((standing) => standing.clubId)
    .filter((id) => currentIds.has(id));
  return ranked;
}

export function selectEuropeanClubs(input: EuropeanSelectionInput): { ucl: ClubId[]; uel: ClubId[] } {
  const byId = new Map(input.clubs.map((club) => [club.id, club]));
  const ucl: ClubId[] = [];
  const uel: ClubId[] = [];

  for (const [competitionId, slots] of Object.entries(UEFA_SLOTS)) {
    const current = (input.season.competitionClubs[competitionId] ?? [])
      .map((id) => byId.get(id))
      .filter((club): club is Club => Boolean(club));
    const rankedIds = previousRanking(competitionId, input.season, input.previousSeason);
    const byRank = new Map(rankedIds.map((id, index) => [id, index]));
    const ranked = [...current].sort((a, b) => {
      const aRank = byRank.get(a.id);
      const bRank = byRank.get(b.id);
      if (aRank !== undefined || bRank !== undefined) {
        if (aRank === undefined) return 1;
        if (bRank === undefined) return -1;
        return aRank - bRank;
      }
      return b.reputation - a.reputation || a.name.localeCompare(b.name);
    });
    ucl.push(...ranked.slice(0, slots.ucl).map((club) => club.id));
    uel.push(...ranked.slice(slots.ucl, slots.ucl + slots.uel).map((club) => club.id));
  }

  if (ucl.length !== 36 || uel.length !== 36) {
    throw new Error(`UEFA allocation must produce 36+36 clubs, got ${ucl.length}+${uel.length}`);
  }
  if (new Set([...ucl, ...uel]).size !== 72) {
    throw new Error('A club cannot enter both UEFA competitions');
  }
  return { ucl, uel };
}

export interface ContinentalLeaguePhaseInput {
  competitionId: CompetitionId;
  clubIds: ClubId[];
  seasonId: SeasonId;
  seasonYear: number;
  rng: Rng;
}

function balanceHomeAway(rounds: Round[]): void {
  const pairs = rounds.flat();
  const adjacency = new Map<ClubId, Array<{ to: ClubId; index: number }>>();
  for (const clubId of new Set(pairs.flatMap((pair) => [pair.homeClubId, pair.awayClubId]))) {
    adjacency.set(clubId, []);
  }
  pairs.forEach((pair, index) => {
    adjacency.get(pair.homeClubId)!.push({ to: pair.awayClubId, index });
    adjacency.get(pair.awayClubId)!.push({ to: pair.homeClubId, index });
  });

  // Every club has degree 8, so the graph is Eulerian. Orienting every edge
  // along one Eulerian circuit gives every club exactly 4 home and 4 away games.
  const used = new Set<number>();
  const stack: Array<{ clubId: ClubId; via?: number }> = [{ clubId: [...adjacency.keys()][0] }];
  const oriented: Array<{ from: ClubId; index: number }> = [];
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const next = adjacency.get(top.clubId)!.find((edge) => !used.has(edge.index));
    if (next) {
      used.add(next.index);
      stack.push({ clubId: next.to, via: next.index });
    } else {
      const popped = stack.pop()!;
      if (popped.via !== undefined && stack.length > 0) {
        oriented.push({ from: stack[stack.length - 1].clubId, index: popped.via });
      }
    }
  }
  if (used.size !== pairs.length) throw new Error('Continental schedule is not Eulerian');
  for (const step of oriented) {
    const pair = pairs[step.index];
    if (pair.homeClubId !== step.from) {
      [pair.homeClubId, pair.awayClubId] = [pair.awayClubId, pair.homeClubId];
    }
  }
  for (const clubId of adjacency.keys()) {
    const home = pairs.filter((pair) => pair.homeClubId === clubId).length;
    if (home !== 4) throw new Error(`Unbalanced continental home schedule for ${clubId}: ${home}`);
  }
}

export function generateContinentalLeaguePhase(input: ContinentalLeaguePhaseInput): { fixtures: Fixture[]; standings: Standing[] } {
  if (input.clubIds.length !== 36) throw new Error('UEFA league phase requires 36 clubs');
  const rounds = generateRoundRobin(input.clubIds, input.rng).slice(0, 8);
  balanceHomeAway(rounds);
  const weeks = LEAGUE_PHASE_WEEKS;

  const fixtures = rounds.flatMap((pairs, roundIndex) => pairs.map((pair, matchIndex) => ({
    id: `fixture:${input.seasonId}:${input.competitionId}:league:${roundIndex + 1}:${pair.homeClubId}:${pair.awayClubId}`,
    seasonId: input.seasonId,
    competitionId: input.competitionId,
    week: weeks[roundIndex],
    round: roundIndex + 1,
    date: getEuropeanDate(input.seasonYear, weeks[roundIndex], matchIndex % 2 === 0 ? 'tue' : 'wed'),
    homeClubId: pair.homeClubId,
    awayClubId: pair.awayClubId,
    status: 'scheduled' as const,
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: 'league_phase' as const,
    leg: null,
  })));

  const standings: Standing[] = input.clubIds.map((clubId) => ({
    competitionId: input.competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  }));

  return { fixtures, standings };
}

export function initializeContinentalCompetitions(
  state: GameState,
  rng: Rng,
  previousSeason?: Season,
): GameState {
  // Single-call contract per season: this appends fixtures and overwrites the
  // two UEFA fields. Task 21 must build a fresh empty season before calling.
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  const { ucl, uel } = selectEuropeanClubs({ clubs: Object.values(state.clubs), season, previousSeason });

  for (const [competitionId, clubIds] of [
    [UEFA_COMPETITIONS.ucl, ucl],
    [UEFA_COMPETITIONS.uel, uel],
  ] as const) {
    season.competitionClubs[competitionId] = [...clubIds];
    const { fixtures, standings } = generateContinentalLeaguePhase({
      competitionId,
      clubIds,
      seasonId: season.id,
      seasonYear: season.year,
      rng,
    });
    season.fixtures.push(...fixtures);
    season.standings[competitionId] = standings;
    season.continentalStages[competitionId] = 'league_phase';
  }
  return state;
}
