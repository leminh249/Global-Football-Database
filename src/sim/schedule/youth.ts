import type {
  ClubId,
  CompetitionId,
  Fixture,
  FixtureStage,
  GameState,
  Season,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import type { Rng } from '../rng';
import { getWeekDate } from './calendar';
import { CONFEDERATION_PYRAMIDS, type ConfederationPyramidConfig } from './continental';

export const YOUTH_LEAGUE_ID: CompetitionId = 'competition:uefa-youth-league';
export const ALL_YOUTH_LEAGUES: readonly CompetitionId[] = CONFEDERATION_PYRAMIDS.map(
  (p) => p.youthLeague,
);

export const YOUTH_STAGE_WEEKS = {
  round_of_32: 4,
  round_of_16: 8,
  quarter_final: 14,
  semi_final: 20,
  final: 26,
} as const;

export const YOUTH_GROUP_WEEKS = [3, 5, 7, 9, 11, 13] as const;
export const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export function drawYouthGroups(
  clubIds: ClubId[],
  groupCount: 8 | 4,
  state: GameState,
  rng: Rng,
): Record<string, ClubId[]> {
  const sorted = [...clubIds].sort(
    (a, b) => (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0) || a.localeCompare(b),
  );

  const potSize = groupCount;
  const pots: ClubId[][] = [];
  for (let i = 0; i < 4; i++) {
    pots.push(rng.shuffle(sorted.slice(i * potSize, (i + 1) * potSize)));
  }

  const groups: Record<string, ClubId[]> = {};
  for (let g = 0; g < groupCount; g++) {
    const letter = GROUP_LETTERS[g];
    groups[letter] = [pots[0][g], pots[1][g], pots[2][g], pots[3][g]];
  }

  return groups;
}

export function generateYouthGroupFixtures(
  season: Season,
  competitionId: CompetitionId,
  groups: Record<string, ClubId[]>,
): Fixture[] {
  const fixtures: Fixture[] = [];

  for (const [group, clubs] of Object.entries(groups)) {
    const [c1, c2, c3, c4] = clubs;
    const matchdays: Array<[ClubId, ClubId][]> = [
      [[c1, c2], [c3, c4]],
      [[c2, c3], [c4, c1]],
      [[c1, c3], [c4, c2]],
      [[c2, c1], [c4, c3]],
      [[c3, c2], [c1, c4]],
      [[c3, c1], [c2, c4]],
    ];

    matchdays.forEach((pairs, mdIndex) => {
      const week = YOUTH_GROUP_WEEKS[mdIndex];
      const round = mdIndex + 1;
      for (const [home, away] of pairs) {
        fixtures.push({
          id: `fixture:${season.id}:${competitionId}:group_stage:${group}:${round}:${home}:${away}`,
          seasonId: season.id,
          competitionId,
          week,
          round,
          date: getWeekDate(season.year, week, 'midweek'),
          homeClubId: home,
          awayClubId: away,
          status: 'scheduled',
          homeScore: null,
          awayScore: null,
          matchId: null,
          stage: 'group_stage',
          leg: null,
          group,
        });
      }
    });
  }

  return fixtures;
}

export function createYouthGroupStandings(
  competitionId: CompetitionId,
  groups: Record<string, ClubId[]>,
): Standing[] {
  const standings: Standing[] = [];
  for (const [group, clubs] of Object.entries(groups)) {
    for (const clubId of clubs) {
      standings.push({
        competitionId,
        clubId,
        group,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
        form: [],
      });
    }
  }
  return standings;
}

export const CONFEDERATION_YOUTH_SLOTS: Record<CompetitionId, number> = {
  // UEFA (32 slots)
  'competition:eng-premier-league': 4,
  'competition:esp-la-liga': 4,
  'competition:ita-serie-a': 4,
  'competition:ger-bundesliga': 4,
  'competition:fra-ligue-1': 4,
  'competition:por-primeira-liga': 3,
  'competition:ned-eredivisie': 3,
  'competition:bel-pro-league': 3,
  'competition:tur-super-lig': 2,
  'competition:sco-premiership': 1,
  // CONMEBOL (32 slots)
  'competition:bra-serie-a': 8,
  'competition:arg-primera-division': 8,
  'competition:col-primera-a': 6,
  'competition:chi-primera-division': 5,
  'competition:uru-primera-division': 5,
  // CONCACAF (32 slots)
  'competition:usa-mls': 12,
  'competition:mex-liga-mx': 12,
  'competition:crc-liga-fpd': 8,
  // AFC (32 slots)
  'competition:jpn-j1-league': 8,
  'competition:ksa-pro-league': 8,
  'competition:kor-k-league-1': 6,
  'competition:aus-a-league': 5,
  'competition:vie-v-league-1': 5,
  // CAF (32 slots)
  'competition:egy-premier-league': 9,
  'competition:mar-botola-pro': 9,
  'competition:rsa-premiership': 7,
  'competition:alg-ligue-1': 7,
  // OFC (16 slots)
  'competition:nzl-national-league': 8,
  'competition:fij-premier-league': 8,
};

export function selectConfederationYouthClubs(
  config: ConfederationPyramidConfig,
  state: GameState,
  season: Season,
  previousSeason?: Season,
): ClubId[] {
  const count = config.youthClubCount;
  const selected: ClubId[] = [];
  const selectedSet = new Set<ClubId>();

  // Determine domestic leagues in this confederation
  const leagueIds = Object.keys(config.slots) as CompetitionId[];

  for (const leagueId of leagueIds) {
    const slots = CONFEDERATION_YOUTH_SLOTS[leagueId] ?? 0;
    if (slots <= 0) continue;

    const currentClubs = season.competitionClubs[leagueId] ?? [];
    if (currentClubs.length === 0) continue;

    const prevStandings = previousSeason?.standings[leagueId];
    let ranked: ClubId[];

    if (prevStandings && prevStandings.length > 0) {
      const byRank = new Map(
        [...prevStandings]
          .sort((a, b) => (
            b.points - a.points
            || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
            || b.goalsFor - a.goalsFor
            || a.clubId.localeCompare(b.clubId)
          ))
          .map((row, index) => [row.clubId, index]),
      );

      ranked = [...currentClubs].sort((a, b) => {
        const rankA = byRank.get(a);
        const rankB = byRank.get(b);
        if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
        if (rankA !== undefined) return -1;
        if (rankB !== undefined) return 1;
        return (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0) || a.localeCompare(b);
      });
    } else {
      ranked = [...currentClubs].sort((a, b) => (
        (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0)
        || a.localeCompare(b)
      ));
    }

    const leagueQualifiers = ranked.slice(0, slots);
    for (const clubId of leagueQualifiers) {
      if (!selectedSet.has(clubId)) {
        selected.push(clubId);
        selectedSet.add(clubId);
      }
    }
  }

  // Defending champion check
  if (previousSeason) {
    const youthFinal = previousSeason.fixtures.find(
      (f) => f.competitionId === config.youthLeague && f.stage === 'final' && f.status === 'completed',
    );
    if (youthFinal && youthFinal.matchId) {
      const match = previousSeason.matches[youthFinal.matchId];
      if (match) {
        const defendingChampion = getMatchWinner(match);
        if (defendingChampion && !selectedSet.has(defendingChampion)) {
          const championClub = state.clubs[defendingChampion];
          if (championClub && config.countries.includes(championClub.countryId)) {
            selected.sort((a, b) => (state.clubs[a]?.reputation ?? 0) - (state.clubs[b]?.reputation ?? 0));
            const replaced = selected.shift()!;
            selectedSet.delete(replaced);
            selected.push(defendingChampion);
            selectedSet.add(defendingChampion);
          }
        }
      }
    }
  }

  // Fallback if needed to reach count
  if (selected.length < count) {
    const countrySet = new Set(config.countries);
    const pool = Object.values(state.clubs)
      .filter((c) => countrySet.has(c.countryId) && c.tier === 1 && !selectedSet.has(c.id))
      .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));

    for (const club of pool) {
      if (selected.length >= count) break;
      selected.push(club.id);
      selectedSet.add(club.id);
    }
  }

  return selected.slice(0, count);
}

export function selectYouthLeagueClubs(state: GameState, season: Season, previousSeason?: Season): ClubId[] {
  return selectConfederationYouthClubs(CONFEDERATION_PYRAMIDS[0], state, season, previousSeason);
}

function makeYouthFixture(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
  week: number,
  homeClubId: ClubId,
  awayClubId: ClubId,
): Fixture {
  return {
    id: `fixture:${season.id}:${competitionId}:${stage}:${round}:${homeClubId}:${awayClubId}`,
    seasonId: season.id,
    competitionId,
    week,
    round,
    date: getWeekDate(season.year, week, 'midweek'),
    homeClubId,
    awayClubId,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage,
    leg: null,
  };
}

function addYouthSingleLegRound(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  week: number,
  clubIds: ClubId[],
  rng: Rng,
): Fixture[] {
  const shuffled = rng.shuffle(clubIds);
  const fixtures: Fixture[] = [];
  for (let index = 0; index < shuffled.length; index += 2) {
    const round = index / 2 + 1;
    fixtures.push(
      makeYouthFixture(
        season,
        competitionId,
        stage,
        round,
        week,
        shuffled[index],
        shuffled[index + 1],
      ),
    );
  }
  season.fixtures.push(...fixtures);
  season.continentalStages[competitionId] = stage;
  return fixtures;
}

function stageWinners(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
): ClubId[] {
  const fixtures = season.fixtures
    .filter((fixture) => fixture.competitionId === competitionId && fixture.stage === stage)
    .sort((a, b) => a.round - b.round || a.id.localeCompare(b.id));

  return fixtures.map((fixture) => {
    const match = fixture.matchId ? season.matches[fixture.matchId] ?? null : null;
    const winner = match ? getMatchWinner(match) : null;
    if (!winner) {
      throw new Error(`Missing ${stage} winner for round ${fixture.round} in ${competitionId}`);
    }
    return winner;
  });
}

export function initializeYouthLeague(state: GameState, rng: Rng, previousSeason?: Season): GameState {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');

  const priorSeason = previousSeason ?? state.seasons.find((s) => s.year === season.year - 1);

  for (const config of CONFEDERATION_PYRAMIDS) {
    const competitionId = config.youthLeague;
    if (!state.competitions[competitionId]) continue;

    const youthClubs = selectConfederationYouthClubs(config, state, season, priorSeason);
    if (youthClubs.length < config.youthClubCount) continue;

    season.competitionClubs[competitionId] = youthClubs;

    const groupCount = config.youthClubCount === 32 ? 8 : 4;
    const groups = drawYouthGroups(youthClubs, groupCount, state, rng);

    season.standings[competitionId] = createYouthGroupStandings(competitionId, groups);
    const groupFixtures = generateYouthGroupFixtures(season, competitionId, groups);
    season.fixtures.push(...groupFixtures);
    season.continentalStages[competitionId] = 'group_stage';
  }

  return state;
}

export function advanceYouthLeague(state: GameState, rng: Rng): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) return;

  for (const competitionId of ALL_YOUTH_LEAGUES) {
    const stage = season.continentalStages[competitionId];
    if (!stage || stage === 'complete') continue;

    if (season.currentWeek === YOUTH_STAGE_WEEKS.round_of_32 && stage === 'round_of_32') {
      const winners = stageWinners(season, competitionId, 'round_of_32');
      addYouthSingleLegRound(season, competitionId, 'round_of_16', YOUTH_STAGE_WEEKS.round_of_16, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.round_of_16 && stage === 'round_of_16') {
      const winners = stageWinners(season, competitionId, 'round_of_16');
      addYouthSingleLegRound(season, competitionId, 'quarter_final', YOUTH_STAGE_WEEKS.quarter_final, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.quarter_final && stage === 'quarter_final') {
      const winners = stageWinners(season, competitionId, 'quarter_final');
      addYouthSingleLegRound(season, competitionId, 'semi_final', YOUTH_STAGE_WEEKS.semi_final, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.semi_final && stage === 'semi_final') {
      const winners = stageWinners(season, competitionId, 'semi_final');
      addYouthSingleLegRound(season, competitionId, 'final', YOUTH_STAGE_WEEKS.final, winners, rng);
    } else if (season.currentWeek === YOUTH_STAGE_WEEKS.final && stage === 'final') {
      season.continentalStages[competitionId] = 'complete';
    }
  }
}
