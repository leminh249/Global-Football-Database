import type { Competition, Fixture, FixtureStage, Season } from '../../domain/types';

export const KNOCKOUT_STAGES: readonly FixtureStage[] = [
  'preliminary', 'round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'third_place', 'final',
];

export function hasFixtureRound(competition: Competition, fixture: Fixture): boolean {
  return fixture.round > 0 && (
    (competition.type === 'league' && fixture.stage == null)
    || fixture.stage === 'group_stage'
    || fixture.stage === 'league_phase'
  );
}

/**
 * The round/stage a competition has currently reached: the first league,
 * group, or league-phase round that is not fully played; once those rounds
 * are done, the first knockout stage with an unplayed tie; the last round
 * or final once everything is complete. Returned in the same vocabulary as
 * the Fixtures panel round filter (a round number or a knockout stage).
 */
export function getCurrentRoundValue(season: Season, competition: Competition): string | null {
  const fixtures = season.fixtures.filter((fixture) => fixture.competitionId === competition.id);
  if (fixtures.length === 0) return null;

  const rounds = [...new Set(
    fixtures.filter((fixture) => hasFixtureRound(competition, fixture)).map((fixture) => fixture.round),
  )].sort((a, b) => a - b);
  for (const round of rounds) {
    const roundFixtures = fixtures.filter(
      (fixture) => hasFixtureRound(competition, fixture) && fixture.round === round,
    );
    if (roundFixtures.some((fixture) => fixture.status !== 'completed')) return String(round);
  }

  for (const stage of KNOCKOUT_STAGES) {
    const stageFixtures = fixtures.filter((fixture) => fixture.stage === stage);
    if (stageFixtures.length > 0 && stageFixtures.some((fixture) => fixture.status !== 'completed')) {
      return stage;
    }
  }

  const playedKnockoutStages = KNOCKOUT_STAGES.filter(
    (stage) => fixtures.some((fixture) => fixture.stage === stage),
  );
  if (playedKnockoutStages.length > 0) {
    return playedKnockoutStages[playedKnockoutStages.length - 1];
  }
  return rounds.length > 0 ? String(rounds[rounds.length - 1]) : null;
}

/** The knockout stage form of {@link getCurrentRoundValue}, for bracket defaults. */
export function getCurrentKnockoutStage(season: Season, competition: Competition): string | null {
  const value = getCurrentRoundValue(season, competition);
  return value && KNOCKOUT_STAGES.includes(value as FixtureStage) ? value : null;
}
