import type {
  ClubId,
  Competition,
  CompetitionType,
  FixtureStage,
  GameState,
  Season,
} from '../../domain/types';
import { getFixtureStageLabel } from '../display';
import { getChampion, getCompetitionTable } from '../queries';

export interface ClubPrizeRow {
  competitionId: string;
  competitionName: string;
  quality: string;
  progress: string;
  amount: number;
}

const CLUB_COMPETITION_TYPES: ReadonlySet<CompetitionType> = new Set([
  'league',
  'cup',
  'domestic_cup',
  'domestic_super_cup',
  'continental',
  'continental_super_cup',
  'club_world_cup',
]);

const DOMESTIC_BASE = 5_000_000;
const CONTINENTAL_BASE = 10_000_000;
const CLUB_WORLD_CUP_BASE = 25_000_000;

const CONFEDERATION_WEIGHT: Record<string, number> = {
  uefa: 1.3,
  conmebol: 1.15,
  afc: 0.9,
  concacaf: 0.85,
  caf: 0.7,
  ofc: 0.5,
  fifa: 1,
};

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

const STAGE_MULTIPLIER: Record<FixtureStage, number> = {
  preliminary: 0.05,
  round_of_32: 0.2,
  league_phase: 0.15,
  group_stage: 0.15,
  playoff: 0.3,
  round_of_16: 0.4,
  quarter_final: 0.55,
  semi_final: 0.7,
  third_place: 0.8,
  final: 0.85,
};

function confederationKey(competition: Competition): string {
  return competition.id.toLowerCase().replace(/^competition:/, '').split('-')[0] ?? '';
}

function competitionBase(state: GameState, competition: Competition): number {
  if (competition.type === 'club_world_cup') return CLUB_WORLD_CUP_BASE;

  if (competition.countryId) {
    const country = state.countries[competition.countryId];
    const strength = country?.strength ?? 1;
    const tierFactor = competition.tier === 2 ? 0.3 : competition.tier === 3 ? 0.1 : 1;
    const typeFactor = competition.type === 'league'
      ? 1
      : competition.type === 'domestic_super_cup' ? 0.15 : 0.4;
    return DOMESTIC_BASE * strength * tierFactor * typeFactor;
  }

  const id = competition.id.toLowerCase();
  const weight = CONFEDERATION_WEIGHT[confederationKey(competition)] ?? 0.6;
  const tier = /champions-league|libertadores/.test(id) ? 1
    : /europa-league|sudamericana/.test(id) ? 0.6
      : /conference/.test(id) ? 0.35
        : /super-cup/.test(id) ? 0.25 : 0.5;
  return CONTINENTAL_BASE * weight * tier;
}

function qualityLabel(state: GameState, competition: Competition): string {
  if (competition.type === 'club_world_cup') return 'World';
  if (competition.countryId) {
    const country = state.countries[competition.countryId];
    const tier = competition.tier ? `Tier ${competition.tier} · ` : '';
    return `${tier}${country?.name ?? competition.countryId}`;
  }
  return `${confederationKey(competition).toUpperCase()} · ${competition.shortName}`;
}

function progress(
  state: GameState,
  season: Season,
  competition: Competition,
  clubId: ClubId,
): { label: string; multiplier: number } {
  if (competition.type === 'league') {
    const table = getCompetitionTable(season, competition.id);
    const index = table.findIndex((row) => row.clubId === clubId);
    if (index === -1) return { label: 'Not ranked', multiplier: 0.1 };
    const multiplier = Math.max(0.1, 1 - (0.9 * index) / Math.max(1, table.length - 1));
    return { label: `#${index + 1} of ${table.length}`, multiplier };
  }

  if (getChampion(state, season.id, competition.id) === clubId) {
    return { label: 'Winner', multiplier: 1 };
  }

  const played = season.fixtures.filter((fixture) => (
    fixture.competitionId === competition.id
    && fixture.status === 'completed'
    && fixture.stage
    && (fixture.homeClubId === clubId || fixture.awayClubId === clubId)
  ));
  if (played.length === 0) return { label: 'Not started', multiplier: 0.05 };

  const stage = played.reduce<FixtureStage>(
    (best, fixture) => STAGE_ORDER[fixture.stage!] > STAGE_ORDER[best] ? fixture.stage! : best,
    played[0].stage!,
  );
  if (stage === 'final') return { label: 'Runner-up', multiplier: STAGE_MULTIPLIER.final };
  return { label: getFixtureStageLabel(stage) ?? '—', multiplier: STAGE_MULTIPLIER[stage] };
}

export function estimateClubSeasonPrizes(
  state: GameState,
  clubId: ClubId,
  season: Season,
): { rows: ClubPrizeRow[]; total: number } {
  const rows = Object.keys(season.competitionClubs)
    .filter((id) => season.competitionClubs[id]?.includes(clubId))
    .map((id) => state.competitions[id])
    .filter((competition): competition is Competition => (
      Boolean(competition) && CLUB_COMPETITION_TYPES.has(competition.type)
    ))
    .map((competition) => {
      const reached = progress(state, season, competition, clubId);
      return {
        competitionId: competition.id,
        competitionName: competition.name,
        quality: qualityLabel(state, competition),
        progress: reached.label,
        amount: Math.round(competitionBase(state, competition) * reached.multiplier),
      };
    })
    .sort((a, b) => b.amount - a.amount || a.competitionName.localeCompare(b.competitionName));

  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}
