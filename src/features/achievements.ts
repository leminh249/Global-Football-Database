import { isNationalTeamId } from '../domain/teams';
import type {
  ClubId,
  Competition,
  CompetitionId,
  CompetitionType,
  Fixture,
  FixtureStage,
  GameState,
  Match,
  PlayerId,
  Season,
  SeasonId,
  TournamentAwards,
} from '../domain/types';
import { getMatchWinner } from '../sim/match/knockout';
import { sortStandings } from '../sim/season/standings';
import { deriveTournamentAwards } from '../sim/season/teamOfTournament';
import { getFixtureStageLabel } from './display';

export type ClubAchievementOutcome =
  | 'winner'
  | 'runner_up'
  | 'third_place'
  | 'fourth_place'
  | 'semi_final'
  | 'quarter_final'
  | 'round_of_16'
  | 'playoff'
  | 'group_stage'
  | 'league_phase'
  | 'round_of_32'
  | 'preliminary'
  | 'league_finish'
  | 'in_progress';

export interface ClubCompetitionAchievement {
  seasonId: SeasonId;
  seasonYear: number;
  competitionId: CompetitionId;
  competitionName: string;
  competitionType: CompetitionType;
  clubId: ClubId;
  outcome: ClubAchievementOutcome;
  label: string;
  completed: boolean;
  isHonor: boolean;
  rank?: number;
  totalTeams?: number;
  points?: number;
  played?: number;
}

export interface ClubHonorSummaryRow {
  competitionId: CompetitionId;
  competitionName: string;
  competitionType: CompetitionType;
  winners: SeasonId[];
  runnersUp: SeasonId[];
  thirdPlaces: SeasonId[];
}

export interface PlayerClubAchievement extends ClubCompetitionAchievement {
  appearances: number;
  goals: number;
  assists: number;
}

export type PlayerIndividualAwardKind =
  | 'ballon_dor'
  | 'golden_boot'
  | 'young_player'
  | 'best_goalkeeper'
  | 'legend'
  | 'legend_top_scorer'
  | 'tournament_best_player'
  | 'tournament_best_goalkeeper'
  | 'tournament_best_young_player'
  | 'team_of_tournament';

export interface PlayerIndividualAward {
  kind: PlayerIndividualAwardKind;
  title: string;
  seasonId: SeasonId;
  seasonYear: number;
  competitionId?: CompetitionId;
  competitionName?: string;
  clubId?: ClubId;
  rank?: number;
  score: number;
  detail: string;
}

const CLUB_COMPETITION_TYPES: ReadonlySet<CompetitionType> = new Set([
  'league',
  'cup',
  'domestic_cup',
  'domestic_super_cup',
  'continental',
  'continental_super_cup',
  'club_world_cup',
  'youth',
]);

const STAGE_ORDER: Record<FixtureStage, number> = {
  preliminary: 1,
  round_of_32: 2,
  league_phase: 3,
  group_stage: 3,
  playoff: 4,
  round_of_16: 5,
  quarter_final: 6,
  semi_final: 7,
  third_place: 8,
  final: 9,
};

const COMPETITION_TYPE_ORDER: Record<CompetitionType, number> = {
  club_world_cup: 0,
  continental: 1,
  continental_super_cup: 2,
  league: 3,
  domestic_cup: 4,
  cup: 4,
  domestic_super_cup: 5,
  youth: 6,
  international_tournament: 7,
  international_nations_league: 8,
  international_regional: 9,
  international_u20: 10,
  international_qualifier: 11,
  international_friendly: 12,
};

const OUTCOME_ORDER: Record<ClubAchievementOutcome, number> = {
  winner: 0,
  runner_up: 1,
  third_place: 2,
  fourth_place: 3,
  semi_final: 4,
  quarter_final: 5,
  round_of_16: 6,
  playoff: 7,
  group_stage: 8,
  league_phase: 9,
  round_of_32: 10,
  preliminary: 11,
  league_finish: 12,
  in_progress: 13,
};

const INDIVIDUAL_AWARD_ORDER: Record<PlayerIndividualAwardKind, number> = {
  ballon_dor: 0,
  golden_boot: 1,
  best_goalkeeper: 2,
  young_player: 3,
  legend_top_scorer: 4,
  legend: 5,
  tournament_best_player: 6,
  tournament_best_goalkeeper: 7,
  tournament_best_young_player: 8,
  team_of_tournament: 9,
};

const SEASON_AWARD_META: ReadonlyArray<{
  field: 'ballonDor' | 'goldenBoot' | 'youngPlayer' | 'bestGoalkeeper';
  kind: PlayerIndividualAwardKind;
  title: string;
}> = [
  { field: 'ballonDor', kind: 'ballon_dor', title: "Ballon d'Or" },
  { field: 'goldenBoot', kind: 'golden_boot', title: 'Golden Boot' },
  { field: 'youngPlayer', kind: 'young_player', title: 'Young Player of the Year' },
  { field: 'bestGoalkeeper', kind: 'best_goalkeeper', title: 'Best Goalkeeper' },
];

interface ClubSlice {
  achievementByKey: Map<string, ClubCompetitionAchievement>;
  clubAchievements: Map<ClubId, ClubCompetitionAchievement[]>;
  clubHonorSummaries: Map<ClubId, ClubHonorSummaryRow[]>;
}

interface AwardsSlice {
  playerIndividualAwards: Map<PlayerId, PlayerIndividualAward[]>;
  tournamentAwards: Map<string, TournamentAwards | null>;
}

interface StateAchievementsCache {
  key: string;
  clubSlice?: ClubSlice;
  awardsSlice?: AwardsSlice;
  playerAchievements: Map<PlayerId, PlayerClubAchievement[]>;
}

const achievementsCache = new WeakMap<GameState, StateAchievementsCache>();
const tournamentAwardsCache = new WeakMap<GameState, { key: string; byKey: Map<string, TournamentAwards | null> }>();

const EMPTY_CLUB_ACHIEVEMENTS: ClubCompetitionAchievement[] = [];
const EMPTY_CLUB_HONOR_SUMMARY: ClubHonorSummaryRow[] = [];
const EMPTY_PLAYER_ACHIEVEMENTS: PlayerClubAchievement[] = [];
const EMPTY_PLAYER_INDIVIDUAL_AWARDS: PlayerIndividualAward[] = [];

function compareAchievements(a: ClubCompetitionAchievement, b: ClubCompetitionAchievement): number {
  return b.seasonYear - a.seasonYear
    || b.seasonId.localeCompare(a.seasonId)
    || COMPETITION_TYPE_ORDER[a.competitionType] - COMPETITION_TYPE_ORDER[b.competitionType]
    || OUTCOME_ORDER[a.outcome] - OUTCOME_ORDER[b.outcome]
    || a.competitionName.localeCompare(b.competitionName)
    || a.competitionId.localeCompare(b.competitionId);
}

function compareHonorSummary(a: ClubHonorSummaryRow, b: ClubHonorSummaryRow): number {
  return b.winners.length - a.winners.length
    || b.runnersUp.length - a.runnersUp.length
    || b.thirdPlaces.length - a.thirdPlaces.length
    || COMPETITION_TYPE_ORDER[a.competitionType] - COMPETITION_TYPE_ORDER[b.competitionType]
    || a.competitionName.localeCompare(b.competitionName);
}

function compareIndividualAwards(a: PlayerIndividualAward, b: PlayerIndividualAward): number {
  return b.seasonYear - a.seasonYear
    || b.seasonId.localeCompare(a.seasonId)
    || INDIVIDUAL_AWARD_ORDER[a.kind] - INDIVIDUAL_AWARD_ORDER[b.kind]
    || (a.rank ?? 0) - (b.rank ?? 0)
    || (a.competitionName ?? '').localeCompare(b.competitionName ?? '')
    || (a.competitionId ?? '').localeCompare(b.competitionId ?? '');
}

function isContenderEntry(detail: string): boolean {
  return detail.startsWith('Contender');
}

function resolveSeasonYearMap(state: GameState): Map<SeasonId, Season> {
  const byId = new Map<SeasonId, Season>();
  for (const season of state.seasons) {
    byId.set(season.id, season);
  }
  return byId;
}

function parseSeasonYearFallback(seasonId: SeasonId): number {
  const match = /^season:(\d{4})-\d{2,4}$/.exec(seasonId);
  return match ? Number(match[1]) : 0;
}

function resolveKnockoutAchievements(
  state: GameState,
  season: Season,
  competition: Competition,
  compFixtures: Fixture[],
  continentalCompsByClub: Map<ClubId, Set<CompetitionId>>,
  outByKey: Map<string, ClubCompetitionAchievement>,
): void {
  const inRoster = new Set<ClubId>(season.competitionClubs[competition.id] ?? []);
  const completedStagesByClub = new Map<ClubId, Set<FixtureStage>>();
  const hasScheduledByClub = new Set<ClubId>();
  let finalFixture: Fixture | null = null;
  let thirdPlaceFixture: Fixture | null = null;

  for (let i = 0; i < compFixtures.length; i += 1) {
    const f = compFixtures[i];
    if (f.status === 'completed') {
      if (f.stage === 'final' && f.matchId !== null) finalFixture = f;
      if (f.stage === 'third_place' && f.matchId !== null) thirdPlaceFixture = f;
      const stage: FixtureStage = f.stage ?? 'group_stage';
      for (const cid of [f.homeClubId, f.awayClubId]) {
        if (isNationalTeamId(cid)) continue;
        let set = completedStagesByClub.get(cid);
        if (!set) {
          set = new Set();
          completedStagesByClub.set(cid, set);
        }
        set.add(stage);
      }
    } else {
      if (!isNationalTeamId(f.homeClubId)) hasScheduledByClub.add(f.homeClubId);
      if (!isNationalTeamId(f.awayClubId)) hasScheduledByClub.add(f.awayClubId);
    }
  }

  const resolvedClubs = new Set<ClubId>();
  const add = (
    clubId: ClubId,
    outcome: ClubAchievementOutcome,
    label: string,
    completed: boolean,
    isHonor: boolean,
  ) => {
    if (isNationalTeamId(clubId)) return;
    resolvedClubs.add(clubId);
    outByKey.set(`${season.id}|${competition.id}|${clubId}`, {
      seasonId: season.id,
      seasonYear: season.year,
      competitionId: competition.id,
      competitionName: competition.name,
      competitionType: competition.type,
      clubId,
      outcome,
      label,
      completed,
      isHonor,
    });
  };

  if (finalFixture?.matchId) {
    const match = season.matches[finalFixture.matchId];
    if (match) {
      const winner = getMatchWinner(match);
      if (winner) {
        const runnerUp = winner === match.homeClubId ? match.awayClubId : match.homeClubId;
        add(winner, 'winner', 'Winner', true, true);
        add(runnerUp, 'runner_up', 'Runner-up', true, true);
      }
    }
  }

  if (thirdPlaceFixture?.matchId) {
    const match = season.matches[thirdPlaceFixture.matchId];
    if (match) {
      const third = getMatchWinner(match);
      if (third) {
        const fourth = third === match.homeClubId ? match.awayClubId : match.homeClubId;
        if (!resolvedClubs.has(third)) add(third, 'third_place', '3rd place', true, true);
        if (!resolvedClubs.has(fourth)) add(fourth, 'fourth_place', '4th place', true, false);
      }
    }
  }

  const isCompComplete = season.continentalStages[competition.id] === 'complete'
    || finalFixture !== null
    || season.id !== state.currentSeasonId;

  // During the continental playoff stage, direct top-8 (or top-4 in 16-club format) qualifiers
  // have a bye to the knockout rounds and have no scheduled fixtures until the playoff finishes.
  const directQualifiersAwaitingKnockout = new Set<ClubId>();
  if (!isCompComplete && competition.type === 'continental' && season.continentalStages[competition.id] === 'playoff') {
    const table = sortStandings(season.standings[competition.id] ?? []);
    if (table.length > 0) {
      const directCount = table.length <= 16 ? 4 : 8;
      for (let idx = 0; idx < Math.min(directCount, table.length); idx += 1) {
        directQualifiersAwaitingKnockout.add(table[idx].clubId);
      }
    }
  }

  for (const [clubId, stages] of completedStagesByClub) {
    if (resolvedClubs.has(clubId)) continue;

    // Continental preliminary dropouts that entered another continental competition this season
    // only keep the lower continental competition's achievement.
    if (
      competition.type === 'continental'
      && !inRoster.has(clubId)
      && stages.size === 1
      && stages.has('preliminary')
    ) {
      const otherContinental = continentalCompsByClub.get(clubId);
      if (otherContinental && otherContinental.size > 1) {
        continue;
      }
    }

    let highestStage: FixtureStage = 'preliminary';
    let highestOrder = 0;
    for (const stage of stages) {
      const order = STAGE_ORDER[stage] ?? 0;
      if (order > highestOrder) {
        highestOrder = order;
        highestStage = stage;
      }
    }

    const stageLabel = getFixtureStageLabel(highestStage) ?? 'Participated';
    const stillActive = !isCompComplete && (
      hasScheduledByClub.has(clubId) || directQualifiersAwaitingKnockout.has(clubId)
    );
    if (stillActive) {
      add(clubId, 'in_progress', stageLabel, false, false);
    } else {
      const outcome: ClubAchievementOutcome = highestStage === 'final'
        ? 'runner_up'
        : highestStage === 'third_place'
          ? 'fourth_place'
          : highestStage;
      const isHonor = outcome === 'runner_up';
      const label = outcome === 'runner_up' ? 'Runner-up' : outcome === 'fourth_place' ? '4th place' : stageLabel;
      add(clubId, outcome, label, true, isHonor);
    }
  }
}

function buildClubSlice(state: GameState): ClubSlice {
  const seasonsById = resolveSeasonYearMap(state);
  const newestSeasons = [...state.seasons].sort((a, b) => b.year - a.year || a.id.localeCompare(b.id));

  const achievementByKey = new Map<string, ClubCompetitionAchievement>();

  for (const season of newestSeasons) {
    // Group fixtures by competitionId in a single pass
    const fixturesByComp = new Map<CompetitionId, Fixture[]>();
    const continentalCompsByClub = new Map<ClubId, Set<CompetitionId>>();

    for (let i = 0; i < season.fixtures.length; i += 1) {
      const fixture = season.fixtures[i];
      const comp = state.competitions[fixture.competitionId];
      if (!comp || !CLUB_COMPETITION_TYPES.has(comp.type)) continue;
      let list = fixturesByComp.get(fixture.competitionId);
      if (!list) {
        list = [];
        fixturesByComp.set(fixture.competitionId, list);
      }
      list.push(fixture);

      if (comp.type === 'continental' && fixture.status === 'completed') {
        for (const cid of [fixture.homeClubId, fixture.awayClubId]) {
          if (isNationalTeamId(cid)) continue;
          let set = continentalCompsByClub.get(cid);
          if (!set) {
            set = new Set();
            continentalCompsByClub.set(cid, set);
          }
          set.add(fixture.competitionId);
        }
      }
    }

    // Also include active continental roster memberships so C1->C2 drops before C2 match 1 are detected
    for (const compId in season.competitionClubs) {
      const comp = state.competitions[compId];
      if (comp?.type !== 'continental') continue;
      const clubIds = season.competitionClubs[compId] ?? [];
      for (let i = 0; i < clubIds.length; i += 1) {
        const cid = clubIds[i];
        if (isNationalTeamId(cid)) continue;
        let set = continentalCompsByClub.get(cid);
        if (!set) {
          set = new Set();
          continentalCompsByClub.set(cid, set);
        }
        set.add(compId);
      }
    }

    const compIds = new Set<CompetitionId>([
      ...Object.keys(season.competitionClubs),
      ...fixturesByComp.keys(),
    ]);

    for (const competitionId of compIds) {
      const competition = state.competitions[competitionId];
      if (!competition || !CLUB_COMPETITION_TYPES.has(competition.type)) continue;
      const compFixtures = fixturesByComp.get(competitionId) ?? [];

      if (competition.type === 'league') {
        const table = sortStandings(season.standings[competitionId] ?? []);
        if (table.length === 0) continue;
        const allCompleted = compFixtures.length > 0 && compFixtures.every((f) => f.status === 'completed');
        const totalTeams = table.length;
        for (let idx = 0; idx < table.length; idx += 1) {
          const row = table[idx];
          if (isNationalTeamId(row.clubId)) continue;
          const rank = idx + 1;
          let outcome: ClubAchievementOutcome;
          let label: string;
          let isHonor = false;
          if (!allCompleted) {
            outcome = 'in_progress';
            label = `#${rank} of ${totalTeams}`;
          } else if (rank === 1) {
            outcome = 'winner';
            label = 'Winner';
            isHonor = true;
          } else if (rank === 2) {
            outcome = 'runner_up';
            label = 'Runner-up';
            isHonor = true;
          } else if (rank === 3) {
            outcome = 'third_place';
            label = '3rd place';
            isHonor = true;
          } else {
            outcome = 'league_finish';
            label = `#${rank} of ${totalTeams}`;
          }
          achievementByKey.set(`${season.id}|${competitionId}|${row.clubId}`, {
            seasonId: season.id,
            seasonYear: season.year,
            competitionId,
            competitionName: competition.name,
            competitionType: competition.type,
            clubId: row.clubId,
            outcome,
            label,
            completed: allCompleted,
            isHonor,
            rank,
            totalTeams,
            points: row.points,
            played: row.played,
          });
        }
        continue;
      }

      if (compFixtures.length === 0) continue;
      resolveKnockoutAchievements(
        state,
        season,
        competition,
        compFixtures,
        continentalCompsByClub,
        achievementByKey,
      );
    }
  }

  // Group club achievements & build honor summaries
  const clubAchievements = new Map<ClubId, ClubCompetitionAchievement[]>();
  const clubHonorBuckets = new Map<ClubId, Map<CompetitionId, ClubHonorSummaryRow>>();

  for (const achievement of achievementByKey.values()) {
    let list = clubAchievements.get(achievement.clubId);
    if (!list) {
      list = [];
      clubAchievements.set(achievement.clubId, list);
    }
    list.push(achievement);

    if (achievement.isHonor) {
      let byComp = clubHonorBuckets.get(achievement.clubId);
      if (!byComp) {
        byComp = new Map();
        clubHonorBuckets.set(achievement.clubId, byComp);
      }
      let summary = byComp.get(achievement.competitionId);
      if (!summary) {
        summary = {
          competitionId: achievement.competitionId,
          competitionName: achievement.competitionName,
          competitionType: achievement.competitionType,
          winners: [],
          runnersUp: [],
          thirdPlaces: [],
        };
        byComp.set(achievement.competitionId, summary);
      }
      if (achievement.outcome === 'winner') summary.winners.push(achievement.seasonId);
      else if (achievement.outcome === 'runner_up') summary.runnersUp.push(achievement.seasonId);
      else if (achievement.outcome === 'third_place') summary.thirdPlaces.push(achievement.seasonId);
    }
  }

  for (const list of clubAchievements.values()) {
    list.sort(compareAchievements);
  }

  const sortSeasonsDesc = (ids: SeasonId[]) => {
    ids.sort((a, b) => (
      (seasonsById.get(b)?.year ?? parseSeasonYearFallback(b))
      - (seasonsById.get(a)?.year ?? parseSeasonYearFallback(a))
      || b.localeCompare(a)
    ));
  };

  const clubHonorSummaries = new Map<ClubId, ClubHonorSummaryRow[]>();
  for (const [clubId, byComp] of clubHonorBuckets) {
    const rows = [...byComp.values()];
    for (const row of rows) {
      sortSeasonsDesc(row.winners);
      sortSeasonsDesc(row.runnersUp);
      sortSeasonsDesc(row.thirdPlaces);
    }
    rows.sort(compareHonorSummary);
    clubHonorSummaries.set(clubId, rows);
  }

  return {
    achievementByKey,
    clubAchievements,
    clubHonorSummaries,
  };
}

function lineupContainsPlayer(lineup: Match['homeLineup'], playerId: PlayerId): boolean {
  for (let i = 0; i < lineup.starters.length; i += 1) {
    if (lineup.starters[i] === playerId) return true;
  }
  for (let i = 0; i < lineup.bench.length; i += 1) {
    if (lineup.bench[i] === playerId) return true;
  }
  return false;
}

function computePlayerClubAchievements(
  state: GameState,
  playerId: PlayerId,
  achievementByKey: Map<string, ClubCompetitionAchievement>,
): PlayerClubAchievement[] {
  const byAch = new Map<string, { appearances: number; goals: number; assists: number }>();

  for (let sIdx = 0; sIdx < state.seasons.length; sIdx += 1) {
    const season = state.seasons[sIdx];
    const matches = season.matches;
    for (const matchId in matches) {
      const match = matches[matchId];
      // Fast O(1) reject: 99.9% of matches do not involve this player.
      if (typeof match.playerRatings[playerId] !== 'number') continue;

      const competition = state.competitions[match.competitionId];
      if (!competition || !CLUB_COMPETITION_TYPES.has(competition.type)) continue;

      const homeKey = !isNationalTeamId(match.homeClubId)
        && lineupContainsPlayer(match.homeLineup, playerId)
        ? `${season.id}|${match.competitionId}|${match.homeClubId}`
        : null;
      const awayKey = !isNationalTeamId(match.awayClubId)
        && lineupContainsPlayer(match.awayLineup, playerId)
        ? `${season.id}|${match.competitionId}|${match.awayClubId}`
        : null;

      const homeValid = homeKey !== null && achievementByKey.has(homeKey);
      const awayValid = awayKey !== null && achievementByKey.has(awayKey);
      if (!homeValid && !awayValid) continue;

      let goals = 0;
      let assists = 0;
      const events = match.events;
      for (let i = 0; i < events.length; i += 1) {
        const event = events[i];
        if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
        if (event.playerId === playerId) goals += 1;
        if (event.relatedPlayerId === playerId) assists += 1;
      }

      const addSide = (achKey: string) => {
        const existing = byAch.get(achKey);
        if (existing) {
          existing.appearances += 1;
          existing.goals += goals;
          existing.assists += assists;
        } else {
          byAch.set(achKey, { appearances: 1, goals, assists });
        }
      };

      if (homeValid && homeKey) addSide(homeKey);
      if (awayValid && awayKey) addSide(awayKey);
    }
  }

  if (byAch.size === 0) return EMPTY_PLAYER_ACHIEVEMENTS;

  const rows: PlayerClubAchievement[] = [];
  for (const [achKey, stats] of byAch) {
    const base = achievementByKey.get(achKey);
    if (!base) continue;
    rows.push({ ...base, ...stats });
  }
  rows.sort(compareAchievements);
  return rows;
}

function buildAwardsSlice(state: GameState): AwardsSlice {
  const seasonsById = resolveSeasonYearMap(state);

  // Individual awards & tournament awards
  const playerIndividualAwards = new Map<PlayerId, PlayerIndividualAward[]>();
  const pushIndividualAward = (playerId: PlayerId, award: PlayerIndividualAward) => {
    let list = playerIndividualAwards.get(playerId);
    if (!list) {
      list = [];
      playerIndividualAwards.set(playerId, list);
    }
    list.push(award);
  };

  const currentSeasonObj = seasonsById.get(state.currentSeasonId);
  const currentSeasonFinalized = Boolean(
    currentSeasonObj && currentSeasonObj.phase === 'offseason' && currentSeasonObj.offseasonWeek >= 8,
  );

  // Lifetime legend deduplication: keep most recent qualifying season per player
  const latestLegend = new Map<PlayerId, PlayerIndividualAward>();
  const latestLegendTopScorer = new Map<PlayerId, PlayerIndividualAward>();

  if (state.awards) {
    for (const seasonId in state.awards) {
      if (seasonId === state.currentSeasonId && !currentSeasonFinalized) continue;
      const snapshot = state.awards[seasonId];
      for (const meta of SEASON_AWARD_META) {
        const entries = snapshot[meta.field];
        const limit = Math.min(3, entries.length);
        for (let idx = 0; idx < limit; idx += 1) {
          const entry = entries[idx];
          pushIndividualAward(entry.personId, {
            kind: meta.kind,
            title: meta.title,
            seasonId: snapshot.seasonId,
            seasonYear: snapshot.year,
            rank: idx + 1,
            score: entry.score,
            detail: entry.detail,
          });
        }
      }

      for (let i = 0; i < snapshot.legends.length; i += 1) {
        const entry = snapshot.legends[i];
        if (isContenderEntry(entry.detail)) continue;
        const prev = latestLegend.get(entry.personId);
        if (!prev || snapshot.year > prev.seasonYear) {
          latestLegend.set(entry.personId, {
            kind: 'legend',
            title: 'Legendary',
            seasonId: snapshot.seasonId,
            seasonYear: snapshot.year,
            score: entry.score,
            detail: entry.detail,
          });
        }
      }

      const topLegend = snapshot.legendTopScorer[0];
      if (topLegend && !isContenderEntry(topLegend.detail)) {
        const prev = latestLegendTopScorer.get(topLegend.personId);
        if (!prev || snapshot.year > prev.seasonYear) {
          latestLegendTopScorer.set(topLegend.personId, {
            kind: 'legend_top_scorer',
            title: 'Legendary Top Scorer',
            seasonId: snapshot.seasonId,
            seasonYear: snapshot.year,
            score: topLegend.score,
            detail: topLegend.detail,
          });
        }
      }
    }
  }

  for (const [playerId, award] of latestLegend) pushIndividualAward(playerId, award);
  for (const [playerId, award] of latestLegendTopScorer) pushIndividualAward(playerId, award);

  const tournamentAwards = new Map<string, TournamentAwards | null>();
  if (state.teamOfTournament) {
    for (const seasonId in state.teamOfTournament) {
      const season = seasonsById.get(seasonId);
      const seasonYear = season?.year ?? parseSeasonYearFallback(seasonId);
      const byComp = state.teamOfTournament[seasonId];

      // Pre-bucket season.matches by competitionId once per season only when a legacy XI lacks `.awards`.
      let legacyMatchesByComp: Map<CompetitionId, Match[]> | null = null;
      if (season) {
        let needsLegacyScan = false;
        for (const competitionId in byComp) {
          const xi = byComp[competitionId];
          if (!xi.awards && xi.players.length > 0) {
            needsLegacyScan = true;
            break;
          }
        }
        if (needsLegacyScan) {
          legacyMatchesByComp = new Map();
          for (const matchId in season.matches) {
            const match = season.matches[matchId];
            let list = legacyMatchesByComp.get(match.competitionId);
            if (!list) {
              list = [];
              legacyMatchesByComp.set(match.competitionId, list);
            }
            list.push(match);
          }
        }
      }

      for (const competitionId in byComp) {
        const xi = byComp[competitionId];
        const competitionName = state.competitions[competitionId]?.name ?? competitionId;

        const seenXiPlayers = new Set<PlayerId>();
        for (let i = 0; i < xi.players.length; i += 1) {
          const entry = xi.players[i];
          if (seenXiPlayers.has(entry.playerId)) continue;
          seenXiPlayers.add(entry.playerId);
          pushIndividualAward(entry.playerId, {
            kind: 'team_of_tournament',
            title: 'Team of the Tournament',
            seasonId,
            seasonYear,
            competitionId,
            competitionName,
            clubId: entry.clubId,
            score: entry.score,
            detail: entry.detail,
          });
        }

        const resolved = deriveTournamentAwards(
          state,
          season,
          xi,
          legacyMatchesByComp ? (legacyMatchesByComp.get(competitionId) ?? []) : undefined,
        );
        tournamentAwards.set(`${seasonId}|${competitionId}`, resolved);
        if (resolved) {
          if (resolved.bestPlayer) {
            pushIndividualAward(resolved.bestPlayer.playerId, {
              kind: 'tournament_best_player',
              title: 'Best Player',
              seasonId,
              seasonYear,
              competitionId,
              competitionName,
              clubId: resolved.bestPlayer.clubId,
              score: resolved.bestPlayer.score,
              detail: resolved.bestPlayer.detail,
            });
          }
          if (resolved.bestGoalkeeper) {
            pushIndividualAward(resolved.bestGoalkeeper.playerId, {
              kind: 'tournament_best_goalkeeper',
              title: 'Best Goalkeeper',
              seasonId,
              seasonYear,
              competitionId,
              competitionName,
              clubId: resolved.bestGoalkeeper.clubId,
              score: resolved.bestGoalkeeper.score,
              detail: resolved.bestGoalkeeper.detail,
            });
          }
          if (resolved.bestYoungPlayer) {
            pushIndividualAward(resolved.bestYoungPlayer.playerId, {
              kind: 'tournament_best_young_player',
              title: 'Best Young Player',
              seasonId,
              seasonYear,
              competitionId,
              competitionName,
              clubId: resolved.bestYoungPlayer.clubId,
              score: resolved.bestYoungPlayer.score,
              detail: resolved.bestYoungPlayer.detail,
            });
          }
        }
      }
    }
  }

  for (const list of playerIndividualAwards.values()) {
    list.sort(compareIndividualAwards);
  }

  return {
    playerIndividualAwards,
    tournamentAwards,
  };
}

function getStateCache(state: GameState): StateAchievementsCache {
  const key = state.updatedAt;
  const cached = achievementsCache.get(state);
  if (cached && cached.key === key) return cached;
  const fresh: StateAchievementsCache = {
    key,
    playerAchievements: new Map(),
  };
  achievementsCache.set(state, fresh);
  return fresh;
}

function getClubSlice(state: GameState): ClubSlice {
  const cache = getStateCache(state);
  if (!cache.clubSlice) {
    cache.clubSlice = buildClubSlice(state);
  }
  return cache.clubSlice;
}

function getAwardsSlice(state: GameState): AwardsSlice {
  const cache = getStateCache(state);
  if (!cache.awardsSlice) {
    cache.awardsSlice = buildAwardsSlice(state);
  }
  return cache.awardsSlice;
}

export function getClubCompetitionAchievements(
  state: GameState,
  clubId: ClubId,
): ClubCompetitionAchievement[] {
  return getClubSlice(state).clubAchievements.get(clubId) ?? EMPTY_CLUB_ACHIEVEMENTS;
}

export function getClubHonorSummary(
  state: GameState,
  clubId: ClubId,
): ClubHonorSummaryRow[] {
  return getClubSlice(state).clubHonorSummaries.get(clubId) ?? EMPTY_CLUB_HONOR_SUMMARY;
}

export function getPlayerClubAchievements(
  state: GameState,
  playerId: PlayerId,
): PlayerClubAchievement[] {
  const cache = getStateCache(state);
  const existing = cache.playerAchievements.get(playerId);
  if (existing) return existing;
  const rows = computePlayerClubAchievements(state, playerId, getClubSlice(state).achievementByKey);
  cache.playerAchievements.set(playerId, rows);
  return rows;
}

export function getPlayerIndividualAwards(
  state: GameState,
  playerId: PlayerId,
): PlayerIndividualAward[] {
  return getAwardsSlice(state).playerIndividualAwards.get(playerId) ?? EMPTY_PLAYER_INDIVIDUAL_AWARDS;
}

export function getTournamentAwards(
  state: GameState,
  seasonId: SeasonId,
  competitionId: CompetitionId,
): TournamentAwards | null {
  const xi = state.teamOfTournament?.[seasonId]?.[competitionId];
  if (!xi) return null;
  if (xi.awards) {
    return xi.awards.bestPlayer || xi.awards.bestGoalkeeper || xi.awards.bestYoungPlayer
      ? xi.awards
      : null;
  }

  const cacheKey = `${seasonId}|${competitionId}`;
  const existingCache = achievementsCache.get(state);
  if (existingCache && existingCache.key === state.updatedAt && existingCache.awardsSlice) {
    return existingCache.awardsSlice.tournamentAwards.get(cacheKey) ?? null;
  }

  let awardsCache = tournamentAwardsCache.get(state);
  if (!awardsCache || awardsCache.key !== state.updatedAt) {
    awardsCache = { key: state.updatedAt, byKey: new Map() };
    tournamentAwardsCache.set(state, awardsCache);
  }
  if (awardsCache.byKey.has(cacheKey)) {
    return awardsCache.byKey.get(cacheKey) ?? null;
  }

  const season = state.seasons.find((candidate) => candidate.id === seasonId);
  const resolved = deriveTournamentAwards(state, season, xi);
  awardsCache.byKey.set(cacheKey, resolved);
  return resolved;
}
