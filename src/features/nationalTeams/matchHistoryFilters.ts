import type { Competition, Fixture } from '../../domain/types';
import { hasFixtureRound, KNOCKOUT_STAGES } from '../competitions/currentRound';
import { getFixtureStageLabel } from '../display';

export interface MatchHistoryOption {
  value: string;
  label: string;
}

/** Competitions present in the given fixtures, sorted by competition name. */
export function getCompetitionOptions(
  fixtures: readonly Fixture[],
  competitions: Record<string, Competition>,
): MatchHistoryOption[] {
  const seen = new Map<string, string>();
  for (const fixture of fixtures) {
    if (!seen.has(fixture.competitionId)) {
      seen.set(fixture.competitionId, competitions[fixture.competitionId]?.name ?? fixture.competitionId);
    }
  }
  return [...seen.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Round options for one competition: numbered group/league rounds first,
 * then knockout stages in bracket order — the same vocabulary as the
 * competition page's Fixtures round filter.
 */
export function getRoundOptions(
  fixtures: readonly Fixture[],
  competition: Competition,
): MatchHistoryOption[] {
  const rounds = [...new Set(
    fixtures.filter((fixture) => hasFixtureRound(competition, fixture)).map((fixture) => fixture.round),
  )].sort((a, b) => a - b);
  const stages = KNOCKOUT_STAGES.filter(
    (stage) => fixtures.some((fixture) => fixture.stage === stage),
  );
  return [
    ...rounds.map((round) => ({ value: String(round), label: `Round ${round}` })),
    ...stages.map((stage) => ({ value: stage, label: getFixtureStageLabel(stage) ?? stage })),
  ];
}

/** A round filter only helps when the competition actually spans rounds/stages. */
export function shouldShowRoundFilter(
  fixtures: readonly Fixture[],
  competition: Competition,
): boolean {
  const options = getRoundOptions(fixtures, competition);
  const numericCount = options.filter((option) => /^\d+$/.test(option.value)).length;
  return numericCount > 1 || options.length > numericCount;
}

export function filterFixturesByRound(
  fixtures: readonly Fixture[],
  competition: Competition,
  round: string,
): Fixture[] {
  if (round === 'all') return [...fixtures];
  if ((KNOCKOUT_STAGES as readonly string[]).includes(round)) {
    return fixtures.filter((fixture) => fixture.stage === round);
  }
  const roundNumber = Number(round);
  return fixtures.filter(
    (fixture) => hasFixtureRound(competition, fixture) && fixture.round === roundNumber,
  );
}
