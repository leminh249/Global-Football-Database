import { MIDSEASON_WINDOW_WEEKS } from '../../domain/constants';
import { currentSeason, getClubPlayers, getClubStaff } from '../../domain/selectors';
import type { ClubId, Fixture, GameState, PlayerId } from '../../domain/types';
import { simulateMatch, type MatchSimulationResult } from '../match/engine';
import { aggregateBeforeSecondLeg, type KnockoutContext } from '../match/knockout';
import { selectReferee } from '../match/referee';
import { createRng, type Rng } from '../rng';
import { runStaffMarket, runTransferWeek } from '../transfers/ai';
import { applyMatchResult } from './apply';
import { advanceContinentalStages } from './continentalProgression';

function knockoutContext(state: GameState, fixture: Fixture): KnockoutContext | undefined {
  if (fixture.stage === null || fixture.stage === 'league_phase') return undefined;
  if (fixture.leg === null) {
    return { aggregateBefore: { home: 0, away: 0 }, mustProduceWinner: true };
  }
  if (fixture.leg !== 2) return undefined;

  const season = currentSeason(state);
  const firstLeg = season.fixtures.find((candidate) => (
    candidate.competitionId === fixture.competitionId
    && candidate.stage === fixture.stage
    && candidate.round === fixture.round
    && candidate.leg === 1
  ));
  if (!firstLeg?.matchId) {
    throw new Error(`Missing first leg for ${fixture.id}`);
  }
  const firstMatch = season.matches[firstLeg.matchId];
  if (!firstMatch) {
    throw new Error(`Missing first-leg match ${firstLeg.matchId} for ${fixture.id}`);
  }
  return {
    aggregateBefore: aggregateBeforeSecondLeg(firstMatch, fixture.homeClubId),
    mustProduceWinner: true,
  };
}

export function simulateFixture(
  state: GameState,
  fixture: Fixture,
  rng: Rng,
): MatchSimulationResult {
  const homeClub = state.clubs[fixture.homeClubId];
  const awayClub = state.clubs[fixture.awayClubId];
  if (!homeClub) throw new Error(`Unknown home club ${fixture.homeClubId}`);
  if (!awayClub) throw new Error(`Unknown away club ${fixture.awayClubId}`);

  const referee = selectReferee(Object.values(state.referees), rng);
  const knockout = knockoutContext(state, fixture);
  return simulateMatch({
    fixture,
    home: {
      club: homeClub,
      players: getClubPlayers(state.players, homeClub.id),
      staff: getClubStaff(state.staff, homeClub.id),
    },
    away: {
      club: awayClub,
      players: getClubPlayers(state.players, awayClub.id),
      staff: getClubStaff(state.staff, awayClub.id),
    },
    referee,
    rng,
    ...(knockout ? { knockout } : {}),
  });
}

function recoverPlayers(
  state: GameState,
  week: number,
  playedPlayerIds: Set<PlayerId>,
  clubsWithFixture: Set<ClubId>,
): void {
  for (const player of Object.values(state.players)) {
    if (player.retired) continue;

    if (player.injury && player.injury.occurredWeek < week) {
      const weeksOut = player.injury.weeksOut - 1;
      player.injury = weeksOut > 0 ? { ...player.injury, weeksOut } : null;
    }

    // Match fatigue is recovered at the start of the next week. Without this
    // appearance recovery, a club playing a league and a UEFA match in the
    // same week has too few players above the fitness threshold for the
    // second match. Players who did not feature keep the brief's +8.
    const recovery = playedPlayerIds.has(player.id) ? 30 : 8;
    player.fitness = Math.min(100, player.fitness + recovery);

    if (
      player.suspensionMatches > 0
      && !playedPlayerIds.has(player.id)
      && player.clubId !== null
      && clubsWithFixture.has(player.clubId)
    ) {
      player.suspensionMatches -= 1;
    }

    // Form is on a 0-10 scale (see the design appendix); morale is 0-100.
    const formTarget = 5;
    const moraleTarget = 50;
    player.form = Math.round((player.form + (formTarget - player.form) * 0.1) * 10) / 10;
    player.morale = Math.round(player.morale + (moraleTarget - player.morale) * 0.1);
  }
}

export function advanceWeek(state: GameState): void {
  const season = currentSeason(state);
  if (season.phase !== 'regular' || season.currentWeek < 1 || season.currentWeek > 34) return;

  const week = season.currentWeek;
  const fixtures = season.fixtures
    .filter((fixture) => fixture.week === week && fixture.status === 'scheduled')
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const playedPlayerIds = new Set<PlayerId>();
  for (const fixture of fixtures) {
    const result = simulateFixture(state, fixture, createRng(`${state.seed}:${fixture.id}`));
    applyMatchResult(state, fixture, result);
    for (const playerId of Object.keys(result.match.playerRatings)) {
      playedPlayerIds.add(playerId);
    }
  }

  const clubsWithFixture = new Set<ClubId>();
  for (const fixture of season.fixtures) {
    if (fixture.week !== week) continue;
    clubsWithFixture.add(fixture.homeClubId);
    clubsWithFixture.add(fixture.awayClubId);
  }
  recoverPlayers(state, week, playedPlayerIds, clubsWithFixture);

  if (MIDSEASON_WINDOW_WEEKS.some((windowWeek) => windowWeek === week)) {
    runTransferWeek({
      state,
      window: 'midseason',
      week,
      rng: createRng(`${state.seed}:transfers:${week}`),
    });
    runStaffMarket(state, createRng(`${state.seed}:staff-market:${week}`), 'midseason');
  }

  advanceContinentalStages(state, createRng(`${state.seed}:continental:${week}`));

  if (week === 34) {
    season.phase = 'offseason';
    season.offseasonWeek = 0;
  } else {
    season.currentWeek = week + 1;
  }
  state.updatedAt = new Date().toISOString();
}
