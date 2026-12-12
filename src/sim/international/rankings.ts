import { getStrengthTierFromRank } from '../../domain/teams';
import type {
  CompetitionType,
  FixtureStage,
  GameState,
  NationalTeam,
  NationalTeamId,
} from '../../domain/types';

export type FifaMatchOutcome = 'win' | 'draw' | 'loss' | 'pen_win' | 'pen_loss';

const KNOCKOUT_STAGES: ReadonlySet<FixtureStage> = new Set([
  'round_of_32',
  'round_of_16',
  'quarter_final',
  'semi_final',
  'third_place',
  'final',
]);

export function seedFifaPoints(fifaRank: number | null | undefined): number {
  const rank = Math.min(211, Math.max(1, fifaRank ?? 150));
  // Smooth monotonic curve from ~1860 (rank 1) down to ~800 (rank 211)
  const normalized = (rank - 1) / 210;
  const points = 1860 - 1060 * Math.pow(normalized, 0.78);
  return Math.round(points * 100) / 100;
}

export function getMatchImportanceWeight(
  competitionType: CompetitionType,
  stage: FixtureStage | null,
  isWorldCup = false,
): number {
  if (competitionType === 'international_u20') return 0;
  if (competitionType === 'international_friendly') return 10;
  const isKnockout = stage !== null && (KNOCKOUT_STAGES.has(stage) || stage === 'playoff');
  if (competitionType === 'international_nations_league') {
    return isKnockout ? 25 : 15;
  }
  if (competitionType === 'international_qualifier' || competitionType === 'international_regional') {
    return 25;
  }
  if (isWorldCup) {
    return isKnockout ? 60 : 50;
  }
  return isKnockout ? 40 : 35;
}

export function calculateFifaPointDelta(
  teamPoints: number,
  opponentPoints: number,
  outcome: FifaMatchOutcome,
  importance: number,
  isKnockoutProtected: boolean,
): number {
  const expected = 1 / (1 + Math.pow(10, -(teamPoints - opponentPoints) / 600));
  const actual =
    outcome === 'win'
      ? 1
      : outcome === 'pen_win'
        ? 0.75
        : outcome === 'draw' || outcome === 'pen_loss'
          ? 0.5
          : 0;
  const rawDelta = importance * (actual - expected);
  const clamped = isKnockoutProtected && rawDelta < 0 ? 0 : rawDelta;
  return Math.round(clamped * 100) / 100;
}

export function recalculateAllFifaRanks(state: GameState): void {
  const nationalTeams = state.nationalTeams;
  if (!nationalTeams) return;

  const seniorTeams = Object.values(nationalTeams).filter((nt) => nt.tier === 'senior');
  seniorTeams.sort((a, b) => {
    if (b.fifaPoints !== a.fifaPoints) return b.fifaPoints - a.fifaPoints;
    return a.countryId.localeCompare(b.countryId);
  });

  const rankByCountry = new Map<string, number>();
  for (let index = 0; index < seniorTeams.length; index += 1) {
    const team = seniorTeams[index];
    const nextRank = index + 1;
    team.previousFifaRank = team.fifaRank;
    team.fifaRank = nextRank;
    team.strengthTier = getStrengthTierFromRank(nextRank);
    rankByCountry.set(team.countryId, nextRank);

    const country = state.countries[team.countryId];
    if (country) {
      country.fifaRank = nextRank;
    }
  }

  // Keep U20 teams synced with their country's live FIFA tier/rank
  for (const team of Object.values(nationalTeams)) {
    if (team.tier !== 'u20') continue;
    const rank = rankByCountry.get(team.countryId);
    if (rank !== undefined) {
      team.previousFifaRank = team.fifaRank;
      team.fifaRank = rank;
      team.strengthTier = getStrengthTierFromRank(rank);
    }
  }
}

export function updateFifaRankingsForMatch(
  state: GameState,
  homeId: NationalTeamId,
  awayId: NationalTeamId,
  homeScore: number,
  awayScore: number,
  homePenaltyScore: number | null,
  awayPenaltyScore: number | null,
  competitionType: CompetitionType,
  stage: FixtureStage | null,
  isWorldCup = false,
): void {
  // U20 matches never count toward FIFA rankings, whatever the teams' ids.
  if (competitionType === 'international_u20') return;
  const nationalTeams = state.nationalTeams;
  if (!nationalTeams) return;
  const home = nationalTeams[homeId];
  const away = nationalTeams[awayId];
  if (!home || !away || home.tier !== 'senior' || away.tier !== 'senior') return;

  const importance = getMatchImportanceWeight(competitionType, stage, isWorldCup);
  const isFinalsKnockout =
    competitionType === 'international_tournament' &&
    stage !== null &&
    KNOCKOUT_STAGES.has(stage);

  let homeOutcome: FifaMatchOutcome;
  let awayOutcome: FifaMatchOutcome;

  if (homeScore > awayScore) {
    homeOutcome = 'win';
    awayOutcome = 'loss';
  } else if (awayScore > homeScore) {
    homeOutcome = 'loss';
    awayOutcome = 'win';
  } else if (homePenaltyScore !== null && awayPenaltyScore !== null) {
    if (homePenaltyScore > awayPenaltyScore) {
      homeOutcome = 'pen_win';
      awayOutcome = 'pen_loss';
    } else {
      homeOutcome = 'pen_loss';
      awayOutcome = 'pen_win';
    }
  } else {
    homeOutcome = 'draw';
    awayOutcome = 'draw';
  }

  const homeDelta = calculateFifaPointDelta(
    home.fifaPoints,
    away.fifaPoints,
    homeOutcome,
    importance,
    isFinalsKnockout,
  );
  const awayDelta = calculateFifaPointDelta(
    away.fifaPoints,
    home.fifaPoints,
    awayOutcome,
    importance,
    isFinalsKnockout,
  );

  home.fifaPoints = Math.max(400, Math.round((home.fifaPoints + homeDelta) * 100) / 100);
  away.fifaPoints = Math.max(400, Math.round((away.fifaPoints + awayDelta) * 100) / 100);

  recalculateAllFifaRanks(state);
}

export function getNationalTeam(state: GameState, id: NationalTeamId): NationalTeam | undefined {
  return state.nationalTeams?.[id];
}
