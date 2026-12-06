import { currentSeason } from '../../domain/selectors';
import type { ClubId, GameState, NationalTeamId, Staff, StaffId, TransferWindow } from '../../domain/types';
import type { Rng } from '../rng';
import { removeUpcomingStaffHistory } from '../season/lifecycle';
import { ensureNationalTeamStaff } from './staff';

interface CoachChange {
  teamId: NationalTeamId;
  previous: Staff;
  replacement: Staff;
  fromClubId: ClubId | null;
}

export function reviewNationalCoachesInWindow(
  state: GameState,
  rng: Rng,
  window: TransferWindow,
  excludedStaffIds: ReadonlySet<StaffId>,
): CoachChange[] {
  if (!state.nationalTeams) return [];
  const season = currentSeason(state);
  const reviewed = new Set(season.nationalCoachReviewedTournaments);
  const excluded = new Set(excludedStaffIds);
  const changes: CoachChange[] = [];
  const departing = new Map<NationalTeamId, Staff>();
  const tournamentParticipants = new Set<NationalTeamId>();
  const tournamentFixtures = new Map<string, typeof season.fixtures>();
  const isAssistantLedRegional = (compType: string | undefined, teamId: NationalTeamId): boolean => {
    if (compType !== 'international_regional') return false;
    if ((season.regionalAlternateSquads?.[teamId]?.length ?? 0) === 0) return false;
    const nt = state.nationalTeams?.[teamId];
    const assistant = nt?.assistantCoachId ? state.staff[nt.assistantCoachId] : undefined;
    return Boolean(assistant && !assistant.retired);
  };

  for (const fixture of season.fixtures) {
    const comp = state.competitions[fixture.competitionId];
    const type = comp?.type;
    if (
      (type !== 'international_tournament' && type !== 'international_u20' && type !== 'international_regional')
      || comp?.format === 'u20_qualifier'
      || comp?.format === 'international_friendly'
    ) continue;
    if (!isAssistantLedRegional(type, fixture.homeClubId)) {
      tournamentParticipants.add(fixture.homeClubId);
    }
    if (!isAssistantLedRegional(type, fixture.awayClubId)) {
      tournamentParticipants.add(fixture.awayClubId);
    }
    const fixtures = tournamentFixtures.get(fixture.competitionId) ?? [];
    fixtures.push(fixture);
    tournamentFixtures.set(fixture.competitionId, fixtures);
  }

  function reviewTeam(teamId: NationalTeamId, probability: number): void {
    const team = state.nationalTeams![teamId];
    const previous = team?.headCoachId ? state.staff[team.headCoachId] : undefined;
    if (!team?.active || !previous || previous.retired || previous.nationalTeamId !== teamId) return;
    if (!rng.chance(probability)) return;
    removeUpcomingStaffHistory(previous, season);
    previous.nationalTeamId = null;
    team.headCoachId = null;
    excluded.add(previous.id);
    if (!season.freeAgentStaffIds.includes(previous.id)) season.freeAgentStaffIds.push(previous.id);
    departing.set(teamId, previous);
  }

  const wcParticipants = new Set<NationalTeamId>(season.competitionClubs['competition:fifa-world-cup'] ?? []);

  for (const competitionId of Object.keys(season.continentalStages).sort()) {
    if (reviewed.has(competitionId) || season.continentalStages[competitionId] !== 'complete') continue;
    const comp = state.competitions[competitionId];
    const type = comp?.type;
    if (
      (type !== 'international_tournament' && type !== 'international_u20' && type !== 'international_regional')
      || comp?.format === 'u20_qualifier'
      || comp?.format === 'international_friendly'
    ) continue;
    const fixtures = tournamentFixtures.get(competitionId) ?? [];
    if (fixtures.length === 0 || fixtures.some((fixture) => fixture.status !== 'completed')) continue;
    const participants = new Set(fixtures.flatMap((fixture) => [fixture.homeClubId, fixture.awayClubId]));
    const isNonWcSeniorCup =
      type === 'international_regional'
      || (type === 'international_tournament' && competitionId !== 'competition:fifa-world-cup');

    for (const teamId of [...participants].sort()) {
      // Head coach did not lead an assistant-managed regional alternate-squad cup or a cup overlapping the World Cup.
      if (isAssistantLedRegional(type, teamId)) continue;
      if (isNonWcSeniorCup && wcParticipants.has(teamId)) continue;
      const team = state.nationalTeams[teamId];
      if (!team) continue;
      const honor = team.honors.find((entry) => entry.seasonId === season.id && entry.competitionId === competitionId);
      const reachedKnockout = fixtures.some((fixture) =>
        (fixture.homeClubId === teamId || fixture.awayClubId === teamId)
        && fixture.stage !== null && fixture.stage !== 'group_stage',
      );
      const probability = honor?.placement === 'winner' ? 0.05
        : honor ? 0.1
          : reachedKnockout ? 0.25
            : team.strengthTier === 'strong' ? 0.65 : 0.45;
      reviewTeam(teamId, probability);
    }

    reviewed.add(competitionId);
    season.nationalCoachReviewedTournaments = [...reviewed];
  }

  if (!season.nationalCoachReviewedWindows?.includes(window)) {
    for (const teamId of Object.keys(state.nationalTeams).sort()) {
      if (!tournamentParticipants.has(teamId)) reviewTeam(teamId, 0.2);
    }
    season.nationalCoachReviewedWindows = [...(season.nationalCoachReviewedWindows ?? []), window];
  }

  if (departing.size > 0) {
    const clubOrigins = new Map(Object.values(state.staff).map((member) => [member.id, member.clubId]));
    ensureNationalTeamStaff(state, rng, season.year, excluded);
    for (const [teamId, previous] of departing) {
      const replacement = state.staff[state.nationalTeams[teamId].headCoachId!];
      changes.push({ teamId, previous, replacement, fromClubId: clubOrigins.get(replacement.id) ?? null });
    }
  }
  return changes;
}
