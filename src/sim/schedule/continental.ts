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

export const UEFA_SLOTS_LEGACY: Record<CompetitionId, { ucl: number; uel: number }> = {
  'competition:eng-premier-league': { ucl: 8, uel: 8 },
  'competition:esp-la-liga': { ucl: 8, uel: 8 },
  'competition:ita-serie-a': { ucl: 8, uel: 8 },
  'competition:ger-bundesliga': { ucl: 6, uel: 6 },
  'competition:fra-ligue-1': { ucl: 6, uel: 6 },
};

export const UEFA_SLOTS_EXPANDED: Record<CompetitionId, { ucl: number; uel: number }> = {
  'competition:eng-premier-league': { ucl: 5, uel: 5 },
  'competition:esp-la-liga': { ucl: 5, uel: 5 },
  'competition:ita-serie-a': { ucl: 5, uel: 5 },
  'competition:ger-bundesliga': { ucl: 4, uel: 4 },
  'competition:fra-ligue-1': { ucl: 4, uel: 4 },
  'competition:por-primeira-liga': { ucl: 3, uel: 3 },
  'competition:ned-eredivisie': { ucl: 3, uel: 3 },
  'competition:bel-pro-league': { ucl: 3, uel: 3 },
  'competition:tur-super-lig': { ucl: 3, uel: 3 },
  'competition:sco-premiership': { ucl: 1, uel: 1 },
};

export const UEFA_SLOTS = UEFA_SLOTS_EXPANDED;

export const UEFA_COMPETITIONS = {
  ucl: 'competition:uefa-champions-league',
  uel: 'competition:uefa-europa-league',
  uecl: 'competition:uefa-conference-league',
} as const;

export interface ConfederationPyramidConfig {
  confederation: 'UEFA' | 'CONMEBOL' | 'CONCACAF' | 'AFC' | 'CAF' | 'OFC';
  c1: CompetitionId;
  c2: CompetitionId;
  c3: CompetitionId;
  superCup: CompetitionId;
  youthLeague: CompetitionId;
  clubCount: 36 | 24 | 16 | 8;
  youthClubCount: 32 | 16 | 8;
  countries: readonly string[];
  slots: Record<CompetitionId, { c1: number; c2: number }>;
}

export const CONFEDERATION_PYRAMIDS: readonly ConfederationPyramidConfig[] = [
  {
    confederation: 'UEFA',
    c1: 'competition:uefa-champions-league',
    c2: 'competition:uefa-europa-league',
    c3: 'competition:uefa-conference-league',
    superCup: 'competition:uefa-super-cup',
    youthLeague: 'competition:uefa-youth-league',
    clubCount: 36,
    youthClubCount: 32,
    countries: [
      'country:eng', 'country:esp', 'country:ita', 'country:ger', 'country:fra',
      'country:por', 'country:ned', 'country:bel', 'country:sco', 'country:tur',
    ],
    slots: {
      'competition:eng-premier-league': { c1: 5, c2: 5 },
      'competition:esp-la-liga': { c1: 5, c2: 5 },
      'competition:ita-serie-a': { c1: 5, c2: 5 },
      'competition:ger-bundesliga': { c1: 4, c2: 4 },
      'competition:fra-ligue-1': { c1: 4, c2: 4 },
      'competition:por-primeira-liga': { c1: 3, c2: 3 },
      'competition:ned-eredivisie': { c1: 3, c2: 3 },
      'competition:bel-pro-league': { c1: 3, c2: 3 },
      'competition:tur-super-lig': { c1: 3, c2: 3 },
      'competition:sco-premiership': { c1: 1, c2: 1 },
    },
  },
  {
    confederation: 'CONMEBOL',
    c1: 'competition:conmebol-libertadores',
    c2: 'competition:conmebol-sudamericana',
    c3: 'competition:conmebol-copa-conmebol',
    superCup: 'competition:conmebol-recopa',
    youthLeague: 'competition:conmebol-youth-league',
    clubCount: 24,
    youthClubCount: 32,
    countries: ['country:bra', 'country:arg', 'country:col', 'country:chi', 'country:uru'],
    slots: {
      'competition:bra-serie-a': { c1: 6, c2: 6 },
      'competition:arg-primera-division': { c1: 6, c2: 6 },
      'competition:col-primera-a': { c1: 4, c2: 4 },
      'competition:chi-primera-division': { c1: 4, c2: 4 },
      'competition:uru-primera-division': { c1: 4, c2: 4 },
    },
  },
  {
    confederation: 'CONCACAF',
    c1: 'competition:concacaf-champions-cup',
    c2: 'competition:concacaf-league',
    c3: 'competition:concacaf-central-american-cup',
    superCup: 'competition:concacaf-super-cup',
    youthLeague: 'competition:concacaf-youth-league',
    clubCount: 16,
    youthClubCount: 32,
    countries: ['country:usa', 'country:mex', 'country:crc'],
    slots: {
      'competition:usa-mls': { c1: 6, c2: 6 },
      'competition:mex-liga-mx': { c1: 6, c2: 6 },
      'competition:crc-liga-fpd': { c1: 4, c2: 4 },
    },
  },
  {
    confederation: 'AFC',
    c1: 'competition:afc-champions-league-elite',
    c2: 'competition:afc-champions-league-two',
    c3: 'competition:afc-challenge-league',
    superCup: 'competition:afc-super-cup',
    youthLeague: 'competition:afc-youth-league',
    clubCount: 24,
    youthClubCount: 32,
    countries: ['country:jpn', 'country:kor', 'country:ksa', 'country:aus', 'country:vie'],
    slots: {
      'competition:jpn-j1-league': { c1: 6, c2: 6 },
      'competition:ksa-pro-league': { c1: 6, c2: 6 },
      'competition:kor-k-league-1': { c1: 4, c2: 4 },
      'competition:aus-a-league': { c1: 4, c2: 4 },
      'competition:vie-v-league-1': { c1: 4, c2: 4 },
    },
  },
  {
    confederation: 'CAF',
    c1: 'competition:caf-champions-league',
    c2: 'competition:caf-confederation-cup',
    c3: 'competition:caf-african-football-league',
    superCup: 'competition:caf-super-cup',
    youthLeague: 'competition:caf-youth-league',
    clubCount: 16,
    youthClubCount: 32,
    countries: ['country:egy', 'country:mar', 'country:rsa', 'country:alg'],
    slots: {
      'competition:egy-premier-league': { c1: 5, c2: 5 },
      'competition:mar-botola-pro': { c1: 5, c2: 5 },
      'competition:rsa-premiership': { c1: 3, c2: 3 },
      'competition:alg-ligue-1': { c1: 3, c2: 3 },
    },
  },
  {
    confederation: 'OFC',
    c1: 'competition:ofc-champions-league',
    c2: 'competition:ofc-development-league',
    c3: 'competition:ofc-pacific-cup',
    superCup: 'competition:ofc-super-cup',
    youthLeague: 'competition:ofc-youth-league',
    clubCount: 8,
    youthClubCount: 16,
    countries: ['country:nzl', 'country:fij'],
    slots: {
      'competition:nzl-national-league': { c1: 4, c2: 4 },
      'competition:fij-premier-league': { c1: 4, c2: 4 },
    },
  },
] as const;

export const THIRD_TIER_CONTINENTAL_COMPETITIONS = new Set<CompetitionId>(
  CONFEDERATION_PYRAMIDS.map((p) => p.c3),
);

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

export function selectConfederationClubs(
  config: ConfederationPyramidConfig,
  input: EuropeanSelectionInput,
): { c1: ClubId[]; c2: ClubId[]; c3: ClubId[] } {
  const byId = new Map(input.clubs.map((club) => [club.id, club]));
  const c1: ClubId[] = [];
  const c2: ClubId[] = [];

  const isLegacyUefa =
    config.confederation === 'UEFA'
    && !(input.season.competitionClubs['competition:por-primeira-liga']?.length);

  const slotTable: Record<CompetitionId, { c1: number; c2: number }> = isLegacyUefa
    ? Object.fromEntries(
        Object.entries(UEFA_SLOTS_LEGACY).map(([k, v]) => [k, { c1: v.ucl, c2: v.uel }]),
      )
    : config.slots;

  for (const [competitionId, slots] of Object.entries(slotTable)) {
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
    c1.push(...ranked.slice(0, slots.c1).map((club) => club.id));
    c2.push(...ranked.slice(slots.c1, slots.c1 + slots.c2).map((club) => club.id));
  }

  const expected = config.clubCount;
  if (c1.length !== expected || c2.length !== expected) {
    throw new Error(`${config.confederation} allocation must produce ${expected}+${expected} clubs, got ${c1.length}+${c2.length}`);
  }
  if (new Set([...c1, ...c2]).size !== expected * 2) {
    throw new Error(`A club cannot enter both ${config.confederation} competitions`);
  }

  const previousSeason = input.previousSeason;
  const relegated = new Set<ClubId>(
    previousSeason
      ? input.clubs
        .filter((club) => club.promotionHistory.some((record) => (
          record.seasonId === previousSeason.id && record.type === 'relegated'
        )))
        .map((club) => club.id)
      : [],
  );
  const countrySet = new Set(config.countries);
  const selected = new Set<ClubId>([...c1, ...c2]);
  const c3 = input.clubs
    .filter((club) => countrySet.has(club.countryId) && !selected.has(club.id) && !relegated.has(club.id))
    .sort((a, b) => (
      a.tier - b.tier
      || b.reputation - a.reputation
      || a.name.localeCompare(b.name)
      || a.id.localeCompare(b.id)
    ))
    .slice(0, expected)
    .map((club) => club.id);

  if (c3.length !== expected) {
    throw new Error(`${config.confederation} C3 allocation must produce ${expected} clubs, got ${c3.length}`);
  }
  if (new Set([...c1, ...c2, ...c3]).size !== expected * 3) {
    throw new Error(`A club cannot enter more than one ${config.confederation} competition`);
  }
  return { c1, c2, c3 };
}

export function selectEuropeanClubs(input: EuropeanSelectionInput): { ucl: ClubId[]; uel: ClubId[]; uecl: ClubId[] } {
  const { c1, c2, c3 } = selectConfederationClubs(CONFEDERATION_PYRAMIDS[0], input);
  return { ucl: c1, uel: c2, uecl: c3 };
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
  if (![36, 24, 16, 8].includes(input.clubIds.length)) {
    throw new Error(`Continental league phase requires 36, 24, 16, or 8 clubs, got ${input.clubIds.length}`);
  }
  const rounds = generateRoundRobin(input.clubIds, input.rng).slice(0, 8);
  balanceHomeAway(rounds);
  const weeks = LEAGUE_PHASE_WEEKS;
  // Third-tier continental clubs can also play domestic midweek fixtures, so
  // their matches are scheduled on Monday to keep at least two rest days.
  const isThirdTier = THIRD_TIER_CONTINENTAL_COMPETITIONS.has(input.competitionId);

  const fixtures = rounds.flatMap((pairs, roundIndex) => pairs.map((pair, matchIndex) => ({
    id: `fixture:${input.seasonId}:${input.competitionId}:league:${roundIndex + 1}:${pair.homeClubId}:${pair.awayClubId}`,
    seasonId: input.seasonId,
    competitionId: input.competitionId,
    week: weeks[roundIndex],
    round: roundIndex + 1,
    date: getEuropeanDate(
      input.seasonYear,
      weeks[roundIndex],
      isThirdTier ? 'mon' : matchIndex % 2 === 0 ? 'tue' : 'wed',
    ),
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
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  const allClubs = Object.values(state.clubs);

  for (const config of CONFEDERATION_PYRAMIDS) {
    if (!state.competitions[config.c1] || !state.competitions[config.c2] || !state.competitions[config.c3]) {
      continue;
    }
    const { c1, c2, c3 } = selectConfederationClubs(config, {
      clubs: allClubs,
      season,
      previousSeason,
    });

    for (const [competitionId, clubIds] of [
      [config.c1, c1],
      [config.c2, c2],
      [config.c3, c3],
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
  }
  return state;
}
