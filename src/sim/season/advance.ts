import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import { getAge } from '../../domain/format';
import { currentSeason, getClubPlayers, getClubYouthPlayers, getClubStaff } from '../../domain/selectors';
import { isNationalTeamId } from '../../domain/teams';
import type { ClubId, Fixture, GameState, Match, NationalTeamId, Player, PlayerId, Season, Staff } from '../../domain/types';
import { isVarCompetition } from '../../domain/var';
import {
  advanceMidseasonTournamentStages,
  advanceNationsLeagueStages,
  advanceU20Qualifiers,
  advanceWorldCupQualifiers,
  buildNationalTeamClubAdapter,
  computeCallUpScore,
  ensureNationalTeamStaff,
  getMidseasonTournamentsForYear,
  initializeMidseasonTournaments,
  isPlayerEligibleForNationalTeam,
  recordIntercontinentalPlayoffWinners,
  refreshNationalTeamSquads,
  revealSummerTournamentDraws,
  scheduleFriendliesForBreakWeek,
  scheduleIntercontinentalPlayoffs,
  scheduleU20FriendliesForBreakWeek,
  syncQualifierStandingsToCycle,
} from '../international';
import { getInternationalBreakDate } from '../schedule/calendar';
import { simulateMatch, type MatchSimulationResult } from '../match/engine';
import { aggregateBeforeSecondLeg, type KnockoutContext } from '../match/knockout';
import { selectFixtureReferee } from '../match/referee';
import { createRng, type Rng } from '../rng';
import { advanceDomesticCups } from '../schedule/cup';
import { advanceSuperCups } from '../schedule/supercup';
import { ALL_YOUTH_LEAGUES, advanceYouthLeague } from '../schedule/youth';
import { applyMatchResult } from './apply';
import { advanceContinentalStages } from './continentalProgression';
import { computeSeasonAwards } from './awards';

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
  calledUpIds?: Set<PlayerId>;
  wcLineupsByTeam?: Map<NationalTeamId, Set<PlayerId>>;
}

function recordWorldCupMatchLineups(
  index: Map<NationalTeamId, Set<PlayerId>>,
  match: Match,
): void {
  if (match.competitionId !== 'competition:fifa-world-cup') return;
  let homeSet = index.get(match.homeClubId);
  if (!homeSet) {
    homeSet = new Set<PlayerId>();
    index.set(match.homeClubId, homeSet);
  }
  for (const pid of match.homeLineup.starters) homeSet.add(pid);
  for (const pid of match.homeLineup.bench) homeSet.add(pid);

  let awaySet = index.get(match.awayClubId);
  if (!awaySet) {
    awaySet = new Set<PlayerId>();
    index.set(match.awayClubId, awaySet);
  }
  for (const pid of match.awayLineup.starters) awaySet.add(pid);
  for (const pid of match.awayLineup.bench) awaySet.add(pid);
}

function getWorldCupLineupsByTeam(
  season: Season,
  buckets?: ClubRosterBuckets,
): Map<NationalTeamId, Set<PlayerId>> {
  if (buckets?.wcLineupsByTeam) return buckets.wcLineupsByTeam;
  const index = new Map<NationalTeamId, Set<PlayerId>>();
  for (const matchId in season.matches) {
    recordWorldCupMatchLineups(index, season.matches[matchId]);
  }
  if (buckets) buckets.wcLineupsByTeam = index;
  return index;
}

export function buildClubRosterBuckets(state: GameState, includeCalledUp = false): ClubRosterBuckets {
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

  let calledUpIds: Set<PlayerId> | undefined;
  if (includeCalledUp && state.nationalTeams) {
    calledUpIds = new Set<PlayerId>();
    for (const id in state.nationalTeams) {
      const nt = state.nationalTeams[id];
      if (!nt.active) continue;
      for (let i = 0; i < nt.squadPlayerIds.length; i += 1) {
        calledUpIds.add(nt.squadPlayerIds[i]);
      }
    }
  }

  return {
    senior,
    youth,
    staff,
    referees: Object.values(state.referees),
    ...(calledUpIds ? { calledUpIds } : {}),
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

  const knockout = knockoutContext(state, fixture);

  const comp = state.competitions[fixture.competitionId];
  const referee = selectFixtureReferee(
    buckets?.referees ?? Object.values(state.referees), rng, comp, state.countries,
    homeNt.countryId, awayNt.countryId, true,
  );
  const fixtureSeason = state.seasons.find((s) => s.id === fixture.seasonId);
  const isRegionalComp = comp?.type === 'international_regional';
  const isNonWorldCupSeniorCup =
    isRegionalComp
    || (comp?.type === 'international_tournament' && comp.id !== 'competition:fifa-world-cup');
  const wcParticipants = fixtureSeason?.competitionClubs['competition:fifa-world-cup'];
  const isWorldCupMatch = comp?.id === 'competition:fifa-world-cup';

  const midseasonCompIds = fixtureSeason
    ? new Set(getMidseasonTournamentsForYear(fixtureSeason.year).map((s) => s.competitionId))
    : new Set<string>();

  const hasOverlappingRegionalCup = (ntId: NationalTeamId): boolean => {
    if (!fixtureSeason) return false;
    for (const [compId, participants] of Object.entries(fixtureSeason.competitionClubs)) {
      if (midseasonCompIds.has(compId)) continue;
      const otherComp = state.competitions[compId];
      if (
        (otherComp?.type === 'international_regional'
          || (otherComp?.type === 'international_tournament' && compId !== 'competition:fifa-world-cup'))
        && participants.includes(ntId)
      ) {
        return true;
      }
    }
    return false;
  };

  const resolveNtPlayers = (nt: typeof homeNt): Player[] => {
    const isFit = (p: Player) =>
      p.injury === null
      && (p.internationalSuspensionMatches ?? 0) === 0
      && p.fitness >= 25;

    const isWorldCupOverlap = Boolean(isRegionalComp && wcParticipants?.includes(nt.id));
    const lockedWorldCupIds = new Set<PlayerId>();
    if (isWorldCupOverlap) {
      // Lock out the entire finalized World Cup squad (starters, bench, and reserves).
      for (const pid of nt.squadPlayerIds) lockedWorldCupIds.add(pid);
      if (fixtureSeason) {
        const wcLineups = getWorldCupLineupsByTeam(fixtureSeason, buckets).get(nt.id);
        if (wcLineups) {
          for (const pid of wcLineups) lockedWorldCupIds.add(pid);
        }
      }
    }

    const altSquadIds = isRegionalComp ? fixtureSeason?.regionalAlternateSquads?.[nt.id] : undefined;
    const usingAltSquad = isWorldCupOverlap || Boolean(altSquadIds && altSquadIds.length > 0);
    const activeSquadIds = usingAltSquad
      ? (altSquadIds ?? []).filter((id) => !lockedWorldCupIds.has(id))
      : nt.squadPlayerIds;

    const called = activeSquadIds
      .map((id) => state.players[id])
      .filter((p): p is Player => Boolean(p && !p.retired));
    let fitCount = called.filter(isFit).length;
    const hasFitGk = called.some((p) => isFit(p) && p.position === 'GK');
    if (fitCount >= 11 && hasFitGk) return called;

    // Emergency backfill if injuries/suspensions depleted fit players in the called-up squad.
    const seen = new Set(called.map((p) => p.id));
    const claimedByOtherNt = new Set<PlayerId>(lockedWorldCupIds);
    if (usingAltSquad) {
      // Never backfill World Cup squad players (starters or reserves) into an overlapping regional cup match.
      for (const pid of nt.squadPlayerIds) claimedByOtherNt.add(pid);
    }
    if (state.nationalTeams) {
      for (const other of Object.values(state.nationalTeams)) {
        if (other.id === nt.id || !other.active) continue;
        if (usingAltSquad && other.countryId === nt.countryId) continue;
        for (const pid of other.squadPlayerIds) claimedByOtherNt.add(pid);
      }
    }

    const backfillU20EditionYear =
      nt.tier === 'u20'
        && comp?.type === 'international_u20'
        && comp.id !== 'competition:fifa-u20-world-cup'
        && fixtureSeason
        ? ((fixtureSeason.year + 1) % 2 === 0 ? fixtureSeason.year + 2 : fixtureSeason.year + 1)
        : undefined;

    const candidates = Object.values(state.players)
      .filter((p) => (
        !seen.has(p.id)
        && !claimedByOtherNt.has(p.id)
        && isFit(p)
        && isPlayerEligibleForNationalTeam(p, nt.tier, nt.countryId, fixture.date, backfillU20EditionYear)
      ))
      .sort((a, b) => computeCallUpScore(b) - computeCallUpScore(a) || a.id.localeCompare(b.id));

    if (!hasFitGk) {
      const gk = candidates.find((p) => p.position === 'GK');
      if (gk) {
        called.push(gk);
        seen.add(gk.id);
        fitCount += 1;
      }
    }

    for (const p of candidates) {
      if (fitCount >= 18) break;
      if (seen.has(p.id)) continue;
      called.push(p);
      seen.add(p.id);
      fitCount += 1;
    }

    // Last-resort fallback for small/sparse nations during non-World-Cup-overlap regional cups:
    // if non-primary reserves cannot supply 11 fit players + a fit GK, relax primary exclusion so matches stay playable.
    const stillNeedsGk = !called.some((p) => isFit(p) && p.position === 'GK');
    if (usingAltSquad && !isWorldCupOverlap && (fitCount < 11 || stillNeedsGk)) {
      const primaryFallbacks = nt.squadPlayerIds
        .map((id) => state.players[id])
        .filter((p): p is Player => Boolean(p && !p.retired && !seen.has(p.id) && isFit(p)))
        .sort((a, b) => computeCallUpScore(b) - computeCallUpScore(a) || a.id.localeCompare(b.id));
      if (stillNeedsGk) {
        const gk = primaryFallbacks.find((p) => p.position === 'GK');
        if (gk) {
          called.push(gk);
          seen.add(gk.id);
          fitCount += 1;
        }
      }
      for (const p of primaryFallbacks) {
        if (fitCount >= 11) break;
        if (seen.has(p.id)) continue;
        called.push(p);
        seen.add(p.id);
        fitCount += 1;
      }
    }

    return called;
  };

  const resolveNtStaff = (nt: typeof homeNt): Staff[] => {
    const headCoach = nt.headCoachId ? state.staff[nt.headCoachId] : undefined;
    const assistant = nt.assistantCoachId ? state.staff[nt.assistantCoachId] : undefined;
    const isDualTournamentOverlap = Boolean(
      isNonWorldCupSeniorCup
      && !midseasonCompIds.has(fixture.competitionId)
      && wcParticipants?.includes(nt.id),
    );
    const isRegionalAltLed = Boolean(
      isRegionalComp && (fixtureSeason?.regionalAlternateSquads?.[nt.id]?.length ?? 0) > 0,
    );

    // When a national team plays a regional alternate-squad cup or an overlapping summer cup,
    // the assistant manager takes charge while the head coach stays focused on the first team.
    if ((isDualTournamentOverlap || isRegionalAltLed) && assistant && !assistant.retired) {
      return [{ ...assistant, role: 'head_coach' }];
    }

    const staff: Staff[] = [];
    if (headCoach) staff.push(headCoach);
    if (assistant && !(isWorldCupMatch && hasOverlappingRegionalCup(nt.id))) {
      staff.push(assistant);
    }
    return staff;
  };

  const result = simulateMatch({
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
  if (buckets?.wcLineupsByTeam) {
    recordWorldCupMatchLineups(buckets.wcLineupsByTeam, result.match);
  }
  return result;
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

  const knockout = knockoutContext(state, fixture);
  const competition = state.competitions[fixture.competitionId];
  const referee = selectFixtureReferee(
    buckets?.referees ?? Object.values(state.referees), rng, competition, state.countries,
    homeClub.countryId, awayClub.countryId, false,
  );
  const competitionCountry = competition?.countryId ? state.countries[competition.countryId] : null;
  const isYouth =
    competition?.type === 'youth'
    || ALL_YOUTH_LEAGUES.includes(fixture.competitionId);
  const varEnabled = isVarCompetition(competition, competitionCountry);

  const isBreakWeek = (INTERNATIONAL_BREAK_WEEKS as readonly number[]).includes(fixture.week);
  let calledUpIds: Set<PlayerId> | null = null;
  if (isBreakWeek && state.nationalTeams) {
    if (buckets?.calledUpIds) {
      calledUpIds = buckets.calledUpIds;
    } else {
      calledUpIds = new Set<PlayerId>();
      for (const nt of Object.values(state.nationalTeams)) {
        if (!nt.active) continue;
        for (const pid of nt.squadPlayerIds) calledUpIds.add(pid);
      }
    }
  }

  const filterCalledUp = (roster: Player[]): Player[] => {
    if (!calledUpIds || calledUpIds.size === 0) return roster;
    const isClubFit = (p: Player) =>
      p.injury === null && p.suspensionMatches === 0 && p.fitness >= 25;
    const remaining = roster.filter((p) => !calledUpIds.has(p.id));
    const remainingFit = remaining.filter(isClubFit);
    const hasFitGk = remainingFit.some((p) => p.position === 'GK');
    return remainingFit.length >= 11 && hasFitGk ? remaining : roster;
  };

  const homeSenior = filterCalledUp(
    buckets ? (buckets.senior.get(homeClub.id) ?? []) : getClubPlayers(state.players, homeClub.id),
  );
  const homeYouthRaw = buckets
    ? (buckets.youth.get(homeClub.id) ?? []).filter((p) => getAge(p.birthDate, fixture.date) <= 19)
    : getClubYouthPlayers(state.players, homeClub.id, fixture.date);
  const homeYouth = filterCalledUp(homeYouthRaw);
  const homeStaff = buckets ? (buckets.staff.get(homeClub.id) ?? []) : getClubStaff(state.staff, homeClub.id);

  const awaySenior = filterCalledUp(
    buckets ? (buckets.senior.get(awayClub.id) ?? []) : getClubPlayers(state.players, awayClub.id),
  );
  const awayYouthRaw = buckets
    ? (buckets.youth.get(awayClub.id) ?? []).filter((p) => getAge(p.birthDate, fixture.date) <= 19)
    : getClubYouthPlayers(state.players, awayClub.id, fixture.date);
  const awayYouth = filterCalledUp(awayYouthRaw);
  const awayStaff = buckets ? (buckets.staff.get(awayClub.id) ?? []) : getClubStaff(state.staff, awayClub.id);

  function matchStaff(staff: Staff[], clubId: ClubId): Staff[] {
    if (!isYouth) return staff;
    const assistant = staff.find((member) => member.role === 'assistant' && !member.retired);
    if (!assistant) throw new Error(`No assistant for Youth League club ${clubId}`);
    return [{ ...assistant, role: 'head_coach' }];
  }

  return simulateMatch({
    fixture,
    home: {
      club: homeClub,
      players: isYouth ? homeYouth : homeSenior,
      youthPlayers: isYouth ? [] : homeYouth,
      staff: matchStaff(homeStaff, homeClub.id),
    },
    away: {
      club: awayClub,
      players: isYouth ? awayYouth : awaySenior,
      youthPlayers: isYouth ? [] : awayYouth,
      staff: matchStaff(awayStaff, awayClub.id),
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
  const playersInPlayingNationalTeams = new Set<PlayerId>();
  if (state.nationalTeams) {
    for (const teamId of clubsWithFixture) {
      if (!isNationalTeamId(teamId)) continue;
      const nt = state.nationalTeams[teamId];
      if (!nt) continue;
      for (const pid of nt.squadPlayerIds) {
        playersInPlayingNationalTeams.add(pid);
      }
    }
  }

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

    if (
      (player.internationalSuspensionMatches ?? 0) > 0
      && !playedPlayerIds.has(player.id)
      && playersInPlayingNationalTeams.has(player.id)
    ) {
      player.internationalSuspensionMatches = Math.max(
        0,
        (player.internationalSuspensionMatches ?? 0) - 1,
      );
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
  if (state.nationalTeams) {
    initializeMidseasonTournaments(
      state,
      season,
      week,
      createRng(`${state.seed}:${season.id}:midseason-tournaments:w${week}`),
    );
  }
  const isBreakWeek = (INTERNATIONAL_BREAK_WEEKS as readonly number[]).includes(week);
  const scheduledNonBreakIntl = !isBreakWeek
    ? season.fixtures.filter((f) => f.week === week && f.status === 'scheduled' && f.isInternational)
    : [];
  const hasScheduledIntl = scheduledNonBreakIntl.length > 0;
  const hasScheduledWcq =
    hasScheduledIntl
    && scheduledNonBreakIntl.some(
      (f) => state.competitions[f.competitionId]?.type === 'international_qualifier',
    );
  // Refresh call-ups at the start of each 2-match Nations League window (group windows, QF/PO Leg 1, Finals SF)
  // or a non-break WCQ pre-playoff window (e.g. Week 23), while keeping the same window call-up across Leg 2
  // or Final/3rd-place and never mutating primary squads during mid-season regional alternate-squad cups.
  const startsNewIntlWindow =
    hasScheduledWcq
    || (
      hasScheduledIntl
      && scheduledNonBreakIntl.some(
        (f) =>
          state.competitions[f.competitionId]?.type === 'international_nations_league'
          && (f.stage === 'group_stage' || f.leg === 1 || f.stage === 'semi_final'),
      )
    );
  if (isBreakWeek && state.nationalTeams) {
    const breakDate = getInternationalBreakDate(season.year, week, 1);
    const summerYear = season.year + 1;
    const u20EditionYear = summerYear % 2 === 0 ? summerYear + 1 : summerYear;
    refreshNationalTeamSquads(state, breakDate, undefined, u20EditionYear);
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
    scheduleU20FriendliesForBreakWeek(
      state,
      season,
      week,
      createRng(`${state.seed}:${season.id}:u20-friendlies:w${week}`),
    );
  } else if (startsNewIntlWindow && state.nationalTeams) {
    const intlDate = getInternationalBreakDate(season.year, week, 1);
    const summerYear = season.year + 1;
    const u20EditionYear = summerYear % 2 === 0 ? summerYear + 1 : summerYear;
    refreshNationalTeamSquads(state, intlDate, undefined, u20EditionYear);
    ensureNationalTeamStaff(state, createRng(`${state.seed}:${season.id}:nt-staff:w${week}`), season.year);
  }

  const fixtures: Fixture[] = [];
  const clubsWithFixture = new Set<ClubId>();
  for (const fixture of season.fixtures) {
    if (fixture.week !== week) continue;
    clubsWithFixture.add(fixture.homeClubId);
    clubsWithFixture.add(fixture.awayClubId);
    if (fixture.status === 'scheduled') fixtures.push(fixture);
  }
  fixtures.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const playedPlayerIds = new Set<PlayerId>();
  const buckets = buildClubRosterBuckets(state, isBreakWeek);
  for (const fixture of fixtures) {
    const result = simulateFixture(state, fixture, createRng(`${state.seed}:${fixture.id}`), buckets);
    applyMatchResult(state, fixture, result);
    for (const playerId in result.match.playerRatings) {
      playedPlayerIds.add(playerId);
    }
  }

  if ((isBreakWeek || hasScheduledWcq) && state.nationalTeams) {
    syncQualifierStandingsToCycle(state, season);
    advanceWorldCupQualifiers(
      state,
      season,
      week,
      createRng(`${state.seed}:${season.id}:wcq-advance:w${week}`),
    );
    if (isBreakWeek) {
      advanceU20Qualifiers(state, season, week);
    }
  }

  if ((isBreakWeek || hasScheduledIntl) && state.nationalTeams) {
    advanceNationsLeagueStages(
      state,
      season,
      week,
      createRng(`${state.seed}:${season.id}:nl-advance:w${week}`),
    );
    advanceMidseasonTournamentStages(
      state,
      season,
      week,
      createRng(`${state.seed}:${season.id}:midseason-stage:w${week}`),
    );
  }

  if (week === 25 && state.nationalTeams) {
    // March qualifiers & play-offs are complete: record play-off winners and reveal summer draws.
    recordIntercontinentalPlayoffWinners(state, season);
    revealSummerTournamentDraws(state, season, createRng(`${state.seed}:${season.id}:summer-draws`));
  }

  recoverPlayers(state, week, playedPlayerIds, clubsWithFixture);

  advanceContinentalStages(state, createRng(`${state.seed}:continental:${week}`));
  advanceDomesticCups(state, createRng(`${state.seed}:cups:${week}`));
  advanceSuperCups(state);
  advanceYouthLeague(state, createRng(`${state.seed}:youth-league:${week}`));

  if (week === 34) {
    season.phase = 'offseason';
    season.offseasonWeek = 0;
    state.awards ??= {};
    state.awards[season.id] = computeSeasonAwards(state, season);
  } else if (week === 17) {
    season.phase = 'midseason';
    season.midseasonWeek = 0;
  } else {
    season.currentWeek = week + 1;
  }
  state.updatedAt = new Date().toISOString();
}
