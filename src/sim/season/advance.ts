import { INTERNATIONAL_BREAK_WEEKS, MIDSEASON_WINDOW_WEEKS } from '../../domain/constants';
import { currentSeason, getClubPlayers, getClubYouthPlayers, getClubStaff } from '../../domain/selectors';
import { isNationalTeamId } from '../../domain/teams';
import type { ClubId, Fixture, GameState, Player, PlayerId, Staff } from '../../domain/types';
import { isVarCompetition } from '../../domain/var';
import {
  buildNationalTeamClubAdapter,
  ensureNationalTeamStaff,
  refreshNationalTeamSquads,
  revealSummerTournamentDraws,
  scheduleFriendliesForBreakWeek,
  scheduleIntercontinentalPlayoffs,
} from '../international';
import { getInternationalBreakDate } from '../schedule/calendar';
import { simulateMatch, type MatchSimulationResult } from '../match/engine';
import { aggregateBeforeSecondLeg, type KnockoutContext } from '../match/knockout';
import { selectReferee } from '../match/referee';
import { createRng, type Rng } from '../rng';
import { advanceDomesticCups } from '../schedule/cup';
import { advanceSuperCups } from '../schedule/supercup';
import { ALL_YOUTH_LEAGUES, advanceYouthLeague } from '../schedule/youth';
import { runStaffMarket, runTransferWeek } from '../transfers/ai';
import { applyMatchResult } from './apply';
import { advanceContinentalStages } from './continentalProgression';

function knockoutContext(state: GameState, fixture: Fixture): KnockoutContext | undefined {
  if (fixture.stage === null || fixture.stage === 'league_phase' || fixture.stage === 'group_stage') return undefined;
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

export interface ClubRosterBuckets {
  senior: Map<ClubId, ReturnType<typeof getClubPlayers>>;
  youth: Map<ClubId, ReturnType<typeof getClubYouthPlayers>>;
  staff: Map<ClubId, ReturnType<typeof getClubStaff>>;
  referees: ReturnType<typeof Object.values<GameState['referees'][string]>>;
}

export function buildClubRosterBuckets(state: GameState): ClubRosterBuckets {
  const senior = new Map<ClubId, ReturnType<typeof getClubPlayers>>();
  const youth = new Map<ClubId, ReturnType<typeof getClubYouthPlayers>>();
  const staff = new Map<ClubId, ReturnType<typeof getClubStaff>>();

  for (const id in state.players) {
    const player = state.players[id];
    if (!player.clubId || player.retired) continue;
    if (player.squad === 'u19') {
      const list = youth.get(player.clubId);
      if (list) list.push(player);
      else youth.set(player.clubId, [player]);
    } else {
      const list = senior.get(player.clubId);
      if (list) list.push(player);
      else senior.set(player.clubId, [player]);
    }
  }

  for (const id in state.staff) {
    const member = state.staff[id];
    if (!member.clubId || member.retired) continue;
    const list = staff.get(member.clubId);
    if (list) list.push(member);
    else staff.set(member.clubId, [member]);
  }

  return {
    senior,
    youth,
    staff,
    referees: Object.values(state.referees),
  };
}

function simulateInternationalFixture(
  state: GameState,
  fixture: Fixture,
  rng: Rng,
  buckets?: ClubRosterBuckets,
): MatchSimulationResult {
  const homeNt = state.nationalTeams?.[fixture.homeClubId];
  const awayNt = state.nationalTeams?.[fixture.awayClubId];
  if (!homeNt) throw new Error(`Unknown home national team ${fixture.homeClubId}`);
  if (!awayNt) throw new Error(`Unknown away national team ${fixture.awayClubId}`);

  const referee = selectReferee(buckets ? buckets.referees : Object.values(state.referees), rng);
  const knockout = knockoutContext(state, fixture);

  const resolveNtPlayers = (nt: typeof homeNt): Player[] => {
    const called = nt.squadPlayerIds
      .map((id) => state.players[id])
      .filter((p): p is Player => Boolean(p && !p.retired));
    const healthyCount = called.filter(
      (p) => p.injury === null && (p.internationalSuspensionMatches ?? 0) === 0 && p.fitness >= 25,
    ).length;
    if (healthyCount >= 11) return called;
    // Emergency backfill if injuries/suspensions depleted the called-up squad
    const seen = new Set(called.map((p) => p.id));
    for (const p of Object.values(state.players)) {
      if (p.retired || seen.has(p.id)) continue;
      if (p.nationalityId !== nt.countryId && p.secondNationalityId !== nt.countryId) continue;
      if (p.injury !== null || (p.internationalSuspensionMatches ?? 0) > 0) continue;
      called.push(p);
      seen.add(p.id);
      if (called.length >= 23) break;
    }
    return called;
  };

  const resolveNtStaff = (nt: typeof homeNt): Staff[] => {
    const staff: Staff[] = [];
    if (nt.headCoachId && state.staff[nt.headCoachId]) staff.push(state.staff[nt.headCoachId]);
    if (nt.assistantCoachId && state.staff[nt.assistantCoachId]) staff.push(state.staff[nt.assistantCoachId]);
    return staff;
  };

  return simulateMatch({
    fixture,
    home: {
      club: buildNationalTeamClubAdapter(state, homeNt),
      players: resolveNtPlayers(homeNt),
      staff: resolveNtStaff(homeNt),
      internationalContext: {
        strengthTier: homeNt.strengthTier,
        isNeutralVenue: Boolean(fixture.isNeutralVenue),
        isVenueHost: fixture.venueHostId === homeNt.id,
      },
    },
    away: {
      club: buildNationalTeamClubAdapter(state, awayNt),
      players: resolveNtPlayers(awayNt),
      staff: resolveNtStaff(awayNt),
      internationalContext: {
        strengthTier: awayNt.strengthTier,
        isNeutralVenue: Boolean(fixture.isNeutralVenue),
        isVenueHost: fixture.venueHostId === awayNt.id,
      },
    },
    referee,
    rng,
    countries: state.countries,
    ...(knockout ? { knockout } : {}),
    varEnabled: true,
    isInternational: true,
  });
}

export function simulateFixture(
  state: GameState,
  fixture: Fixture,
  rng: Rng,
  buckets?: ClubRosterBuckets,
): MatchSimulationResult {
  if (fixture.isInternational || isNationalTeamId(fixture.homeClubId)) {
    return simulateInternationalFixture(state, fixture, rng, buckets);
  }

  const homeClub = state.clubs[fixture.homeClubId];
  const awayClub = state.clubs[fixture.awayClubId];
  if (!homeClub) throw new Error(`Unknown home club ${fixture.homeClubId}`);
  if (!awayClub) throw new Error(`Unknown away club ${fixture.awayClubId}`);

  const referee = selectReferee(buckets ? buckets.referees : Object.values(state.referees), rng);
  const knockout = knockoutContext(state, fixture);
  const competition = state.competitions[fixture.competitionId];
  const competitionCountry = competition?.countryId ? state.countries[competition.countryId] : null;
  const isYouth =
    competition?.type === 'youth'
    || ALL_YOUTH_LEAGUES.includes(fixture.competitionId);
  const varEnabled = isVarCompetition(competition, competitionCountry);

  const homeSenior = buckets ? (buckets.senior.get(homeClub.id) ?? []) : getClubPlayers(state.players, homeClub.id);
  const homeYouth = buckets ? (buckets.youth.get(homeClub.id) ?? []) : getClubYouthPlayers(state.players, homeClub.id);
  const homeStaff = buckets ? (buckets.staff.get(homeClub.id) ?? []) : getClubStaff(state.staff, homeClub.id);

  const awaySenior = buckets ? (buckets.senior.get(awayClub.id) ?? []) : getClubPlayers(state.players, awayClub.id);
  const awayYouth = buckets ? (buckets.youth.get(awayClub.id) ?? []) : getClubYouthPlayers(state.players, awayClub.id);
  const awayStaff = buckets ? (buckets.staff.get(awayClub.id) ?? []) : getClubStaff(state.staff, awayClub.id);

  return simulateMatch({
    fixture,
    home: {
      club: homeClub,
      players: isYouth ? homeYouth : homeSenior,
      youthPlayers: isYouth ? [] : homeYouth,
      staff: homeStaff,
    },
    away: {
      club: awayClub,
      players: isYouth ? awayYouth : awaySenior,
      youthPlayers: isYouth ? [] : awayYouth,
      staff: awayStaff,
    },
    referee,
    rng,
    countries: state.countries,
    ...(knockout ? { knockout } : {}),
    varEnabled,
  });
}

function recoverPlayers(
  state: GameState,
  week: number,
  playedPlayerIds: Set<PlayerId>,
  clubsWithFixture: Set<ClubId>,
): void {
  for (const id in state.players) {
    const player = state.players[id];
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
  const isBreakWeek = (INTERNATIONAL_BREAK_WEEKS as readonly number[]).includes(week);
  if (isBreakWeek && state.nationalTeams) {
    const breakDate = getInternationalBreakDate(season.year, week, 1);
    refreshNationalTeamSquads(state, breakDate);
    ensureNationalTeamStaff(state, createRng(`${state.seed}:${season.id}:nt-staff:w${week}`), season.year);
    if (week === 25) {
      scheduleIntercontinentalPlayoffs(
        state,
        season,
        week,
        createRng(`${state.seed}:${season.id}:wcq-playoff`),
      );
    }
    scheduleFriendliesForBreakWeek(
      state,
      season,
      week,
      createRng(`${state.seed}:${season.id}:friendlies:w${week}`),
    );
  }

  const fixtures: Fixture[] = [];
  const clubsWithFixture = new Set<ClubId>();
  for (const fixture of season.fixtures) {
    if (fixture.week !== week) continue;
    clubsWithFixture.add(fixture.homeClubId);
    clubsWithFixture.add(fixture.awayClubId);
    if (fixture.status === 'scheduled') fixtures.push(fixture);
  }
  fixtures.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const playedPlayerIds = new Set<PlayerId>();
  const buckets = buildClubRosterBuckets(state);
  for (const fixture of fixtures) {
    const result = simulateFixture(state, fixture, createRng(`${state.seed}:${fixture.id}`), buckets);
    applyMatchResult(state, fixture, result);
    for (const playerId in result.match.playerRatings) {
      playedPlayerIds.add(playerId);
    }
  }

  if (week === 25 && state.nationalTeams) {
    // March qualifiers are complete: reveal this summer's draw before the off-season.
    revealSummerTournamentDraws(state, season, createRng(`${state.seed}:${season.id}:summer-draws`));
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
  advanceDomesticCups(state, createRng(`${state.seed}:cups:${week}`));
  advanceSuperCups(state);
  advanceYouthLeague(state, createRng(`${state.seed}:youth-league:${week}`));

  if (week === 34) {
    season.phase = 'offseason';
    season.offseasonWeek = 0;
  } else {
    season.currentWeek = week + 1;
  }
  state.updatedAt = new Date().toISOString();
}
