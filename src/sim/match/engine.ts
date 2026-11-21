import { POSITION_GROUP } from '../../domain/constants';
import { calculateMatchPlayerRating, getOverallRating } from '../../domain/ratings';
import type {
  Club,
  Fixture,
  Lineup,
  Match,
  MatchEvent,
  MatchStats,
  Player,
  PlayerId,
  Position,
  Referee,
  Staff,
} from '../../domain/types';
import { weightedPick, type Rng } from '../rng';
import { selectLineup } from './lineup';
import { calculateTeamStrength } from './strength';
import {
  shouldPlayExtraTime,
  simulatePenaltyShootout,
  type KnockoutContext,
} from './knockout';

export interface MatchTeamInput {
  club: Club;
  players: Player[];
  youthPlayers?: Player[];
  staff: Staff[];
}

export interface MatchSimulationInput {
  fixture: Fixture;
  home: MatchTeamInput;
  away: MatchTeamInput;
  referee: Referee;
  rng: Rng;
  knockout?: KnockoutContext;
}

export interface MatchSimulationResult {
  match: Match;
  playerUpdates: Record<PlayerId, Player>;
  refereeUpdate: Referee;
}

interface SideState {
  club: Club;
  lineup: Lineup;
  active: Player[];
  activeMins: number[];
  activeDrain: number[];
  bench: Player[];
  substitutions: number;
  goals: number;
  stats: MatchStats;
  possessionMinutes: number;
  enteredAsSub: Set<PlayerId>;
  injured: Set<PlayerId>;
  emergencyKeeperId: PlayerId | null;
}

const POSITION_SHOT_WEIGHT: Record<Position, number> = {
  GK: 0.02,
  CB: 0.4,
  LB: 0.4,
  RB: 0.4,
  DM: 0.4,
  CM: 1,
  AM: 2,
  LW: 3,
  RW: 3,
  ST: 5,
};

const INJURY_TYPES = ['Hamstring', 'Ankle', 'Knee', 'Groin', 'Calf', 'Shoulder'];
const MAX_SUBSTITUTIONS = 5;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function emptyStats(): MatchStats {
  return {
    possession: 0,
    shots: 0,
    shotsOnTarget: 0,
    corners: 0,
    fouls: 0,
    offsides: 0,
    yellowCards: 0,
    redCards: 0,
    xg: 0,
  };
}

function clonePlayer(player: Player): Player {
  return {
    ...player,
    seasonStats: { ...player.seasonStats },
    injury: player.injury ? { ...player.injury } : null,
  };
}

function startSide(club: Club, lineup: Lineup, players: Record<PlayerId, Player>): SideState {
  const active = lineup.starters
    .map((id) => players[id])
    .filter((candidate): candidate is Player => candidate !== undefined);
  return {
    club,
    lineup,
    active,
    activeMins: active.map(() => 0),
    activeDrain: active.map(() => 0.25),
    bench: lineup.bench.map((id) => players[id]).filter((candidate): candidate is Player => candidate !== undefined),
    substitutions: 0,
    goals: 0,
    stats: emptyStats(),
    possessionMinutes: 0,
    enteredAsSub: new Set(),
    injured: new Set(),
    emergencyKeeperId: null,
  };
}

export function simulateMatch(input: MatchSimulationInput): MatchSimulationResult {
  const { fixture, rng } = input;
  const homeLineup = selectLineup({
    club: input.home.club,
    players: input.home.players,
    youthPlayers: input.home.youthPlayers,
    staff: input.home.staff,
    rng,
  });
  const awayLineup = selectLineup({
    club: input.away.club,
    players: input.away.players,
    youthPlayers: input.away.youthPlayers,
    staff: input.away.staff,
    rng,
  });

  const homeCoach = input.home.staff.find((member) => member.role === 'head_coach');
  const awayCoach = input.away.staff.find((member) => member.role === 'head_coach');
  if (!homeCoach) throw new Error(`No head coach for ${input.home.club.id}`);
  if (!awayCoach) throw new Error(`No head coach for ${input.away.club.id}`);

  // Only matchday players can accumulate events or fatigue. Deep-cloning the
  // whole senior and youth squad for every match was a large share of the
  // weekly simulation cost once the world grew to hundreds of clubs.
  const lineupPlayerIds = new Set<PlayerId>([
    ...homeLineup.starters,
    ...homeLineup.bench,
    ...awayLineup.starters,
    ...awayLineup.bench,
  ]);
  const playerUpdates: Record<PlayerId, Player> = {};
  for (const team of [input.home, input.away]) {
    for (const player of team.players) {
      if (lineupPlayerIds.has(player.id) && !playerUpdates[player.id]) {
        playerUpdates[player.id] = clonePlayer(player);
      }
    }
    for (const player of team.youthPlayers ?? []) {
      if (lineupPlayerIds.has(player.id) && !playerUpdates[player.id]) {
        playerUpdates[player.id] = clonePlayer(player);
      }
    }
  }

  const homeStrength = calculateTeamStrength({
    lineup: homeLineup,
    players: playerUpdates,
    staff: input.home.staff,
    isHome: true,
  });
  const awayStrength = calculateTeamStrength({
    lineup: awayLineup,
    players: playerUpdates,
    staff: input.away.staff,
    isHome: false,
  });

  const home = startSide(input.home.club, homeLineup, playerUpdates);
  const away = startSide(input.away.club, awayLineup, playerUpdates);
  const sides = [home, away];

  const events: MatchEvent[] = [];
  let eventSequence = 0;
  const pushEvent = (event: Omit<MatchEvent, 'id'>): void => {
    events.push({
      id: `event:${fixture.id}:${String(eventSequence).padStart(4, '0')}`,
      ...event,
    });
    eventSequence += 1;
  };

  const minutesByPlayer = new Map<PlayerId, number>();
  const matchGoals = new Map<PlayerId, number>();
  const matchAssists = new Map<PlayerId, number>();
  const matchPenaltyMisses = new Map<PlayerId, number>();
  const matchYellowCards = new Map<PlayerId, number>();
  const matchRedCards = new Map<PlayerId, number>();
  let penaltiesAwarded = 0;

  const player = (id: PlayerId): Player | null => playerUpdates[id] ?? null;
  const scoreAfter = (): { home: number; away: number } => ({ home: home.goals, away: away.goals });
  const activeGoalkeeper = (side: SideState): Player | null => side.active
    .find((candidate) => candidate.position === 'GK') ?? null;
  const bestGoalkeeper = (side: SideState): Player | null => {
    if (side.active.length === 0) return null;
    let best = side.active[0];
    for (let i = 1; i < side.active.length; i += 1) {
      const candidate = side.active[i];
      if (candidate.attributes.goalkeeping > best.attributes.goalkeeping) {
        best = candidate;
      }
    }
    return best;
  };

  const handleKeeperLoss = (side: SideState, minute: number): void => {
    if (activeGoalkeeper(side)) {
      side.emergencyKeeperId = null;
      return;
    }
    if (side.emergencyKeeperId && side.active.some((candidate) => candidate.id === side.emergencyKeeperId)) return;
    const emergency = bestGoalkeeper(side);
    if (!emergency) {
      side.emergencyKeeperId = null;
      return;
    }
    side.emergencyKeeperId = emergency.id;
    pushEvent({
      minute,
      type: 'note',
      clubId: side.club.id,
      playerId: emergency.id,
      detail: 'Outfield player in goal',
    });
  };

  const keeperOf = (side: SideState): Player | null => {
    const activeKeeper = activeGoalkeeper(side);
    if (activeKeeper) return activeKeeper;
    if (side.emergencyKeeperId) {
      const emergency = player(side.emergencyKeeperId);
      if (emergency && side.active.some((candidate) => candidate.id === emergency.id)) return emergency;
    }
    return bestGoalkeeper(side);
  };

  const removeFromActive = (side: SideState, playerId: PlayerId, minute: number): void => {
    const idx = side.active.findIndex((candidate) => candidate.id === playerId);
    const removed = idx >= 0 ? side.active[idx] : player(playerId);
    if (idx >= 0) {
      minutesByPlayer.set(playerId, (minutesByPlayer.get(playerId) ?? 0) + side.activeMins[idx]);
      side.active.splice(idx, 1);
      side.activeMins.splice(idx, 1);
      side.activeDrain.splice(idx, 1);
    }
    side.injured.delete(playerId);
    if (removed?.position === 'GK' || side.emergencyKeeperId === playerId) {
      handleKeeperLoss(side, minute);
    }
  };

  const pickShooter = (side: SideState): Player => weightedPick(
    rng,
    side.active,
    (candidate) => POSITION_SHOT_WEIGHT[candidate.position],
  );

  const pickAssister = (side: SideState, scorerId: PlayerId): Player | null => {
    let hasOtherCandidate = false;
    for (const candidate of side.active) {
      if (candidate.id !== scorerId) {
        hasOtherCandidate = true;
        break;
      }
    }
    if (!hasOtherCandidate) return null;
    return weightedPick(
      rng,
      side.active,
      (candidate) => (candidate.id === scorerId ? 0 : candidate.attributes.passing + candidate.attributes.dribbling + 10),
    );
  };

  const recordGoal = (
    side: SideState,
    scorer: Player,
    assister: Player | null,
    penalty: boolean,
    minute: number,
  ): void => {
    side.goals += 1;
    scorer.seasonStats.goals += 1;
    matchGoals.set(scorer.id, (matchGoals.get(scorer.id) ?? 0) + 1);
    if (assister) {
      assister.seasonStats.assists += 1;
      matchAssists.set(assister.id, (matchAssists.get(assister.id) ?? 0) + 1);
    }
    pushEvent({
      minute,
      type: penalty ? 'penalty_goal' : 'goal',
      clubId: side.club.id,
      playerId: scorer.id,
      ...(assister ? { relatedPlayerId: assister.id } : {}),
      scoreAfter: scoreAfter(),
    });
  };

  const takePenalty = (attacking: SideState, defending: SideState, minute: number): void => {
    if (attacking.active.length === 0) return;
    penaltiesAwarded += 1;
    attacking.stats.shots += 1;
    attacking.stats.xg += 0.76;
    const taker = pickShooter(attacking);
    const keeper = keeperOf(defending);
    const keeperSkill = keeper?.attributes.goalkeeping ?? 30;
    const scored = rng.chance(clamp(0.78 + (taker.attributes.shooting - keeperSkill) / 1000, 0.6, 0.95));
    if (scored) {
      attacking.stats.shotsOnTarget += 1;
      recordGoal(attacking, taker, null, true, minute);
      return;
    }
    matchPenaltyMisses.set(taker.id, (matchPenaltyMisses.get(taker.id) ?? 0) + 1);
    pushEvent({
      minute,
      type: 'penalty_miss',
      clubId: attacking.club.id,
      playerId: taker.id,
    });
  };

  const takeShot = (attacking: SideState, defending: SideState, minute: number): void => {
    if (attacking.active.length === 0) return;
    attacking.stats.shots += 1;
    const shooter = pickShooter(attacking);
    const keeper = keeperOf(defending);
    const keeperSkill = keeper?.attributes.goalkeeping ?? 30;
    attacking.stats.xg += 0.05 + shooter.attributes.shooting / 600;

    if (!rng.chance(0.32 + shooter.attributes.shooting / 400)) {
      if (rng.chance(0.3)) attacking.stats.corners += 1;
      return;
    }
    attacking.stats.shotsOnTarget += 1;

    const goalChance = clamp(0.10 + (shooter.attributes.shooting - keeperSkill) / 450, 0.03, 0.55);
    if (!rng.chance(goalChance)) {
      if (rng.chance(0.3)) attacking.stats.corners += 1;
      return;
    }

    const assister = pickAssister(attacking, shooter.id);
    recordGoal(attacking, shooter, assister, false, minute);
  };

  const sendOff = (side: SideState, offender: Player, minute: number): void => {
    side.stats.redCards += 1;
    offender.seasonStats.redCards += 1;
    offender.suspensionMatches = 1;
    matchRedCards.set(offender.id, (matchRedCards.get(offender.id) ?? 0) + 1);
    removeFromActive(side, offender.id, minute);
    pushEvent({
      minute,
      type: 'red_card',
      clubId: side.club.id,
      playerId: offender.id,
    });
  };

  const bookPlayer = (side: SideState, offender: Player, minute: number): void => {
    const yellows = (matchYellowCards.get(offender.id) ?? 0) + 1;
    matchYellowCards.set(offender.id, yellows);
    offender.seasonStats.yellowCards += 1;
    side.stats.yellowCards += 1;

    if (yellows >= 2) {
      side.stats.redCards += 1;
      offender.seasonStats.redCards += 1;
      offender.suspensionMatches = 1;
      matchRedCards.set(offender.id, (matchRedCards.get(offender.id) ?? 0) + 1);
      removeFromActive(side, offender.id, minute);
      pushEvent({
        minute,
        type: 'second_yellow',
        clubId: side.club.id,
        playerId: offender.id,
      });
      return;
    }

    if (offender.seasonStats.yellowCards % 5 === 0) {
      offender.suspensionMatches = Math.max(offender.suspensionMatches, 1);
    }

    pushEvent({
      minute,
      type: 'yellow_card',
      clubId: side.club.id,
      playerId: offender.id,
    });
  };

  const commitFoul = (defending: SideState, attacking: SideState, minute: number): void => {
    defending.stats.fouls += 1;
    if (defending.active.length === 0) return;
    const offender = weightedPick(
      rng,
      defending.active,
      (candidate) => 1 + (100 - candidate.discipline) / 50,
    );
    const strictness = input.referee.strictness / 60;
    const yellow = rng.chance(0.12 * strictness);
    const red = rng.chance(0.008 * strictness);
    if (yellow) bookPlayer(defending, offender, minute);
    if (red && defending.active.some((candidate) => candidate.id === offender.id)) sendOff(defending, offender, minute);
    if (rng.chance(0.1) && attacking.active.length > 0) {
      takePenalty(attacking, defending, minute);
    }
  };

  const bestBenchFor = (side: SideState, group: 'GK' | 'DEF' | 'MID' | 'FWD'): Player | null => {
    let best: Player | null = null;
    let bestScore = -Infinity;
    for (const reserve of side.bench) {
      if (POSITION_GROUP[reserve.position] !== group) continue;
      const score = getOverallRating(reserve);
      if (score > bestScore) {
        bestScore = score;
        best = reserve;
      }
    }
    return best;
  };

  const replacePlayer = (
    side: SideState,
    offId: PlayerId,
    onId: PlayerId,
    minute: number,
  ): boolean => {
    const benchIdx = side.bench.findIndex((candidate) => candidate.id === onId);
    const activeIdx = side.active.findIndex((candidate) => candidate.id === offId);
    if (benchIdx < 0 || activeIdx < 0) return false;
    const incoming = side.bench[benchIdx];

    minutesByPlayer.set(offId, (minutesByPlayer.get(offId) ?? 0) + side.activeMins[activeIdx]);
    side.active[activeIdx] = incoming;
    side.activeMins[activeIdx] = 0;
    side.activeDrain[activeIdx] = 0.15;
    side.bench.splice(benchIdx, 1);
    side.substitutions += 1;
    side.enteredAsSub.add(onId);
    side.injured.delete(offId);
    if (incoming.position === 'GK') side.emergencyKeeperId = null;
    pushEvent({
      minute,
      type: 'substitution',
      clubId: side.club.id,
      playerId: offId,
      relatedPlayerId: onId,
    });
    return true;
  };

  const injurePlayer = (side: SideState, minute: number): void => {
    let victim: Player | null = null;
    if (side.injured.size === 0) {
      const len = side.active.length;
      if (len === 0) return;
      victim = side.active[Math.floor(rng.next() * len)];
    } else {
      let eligibleCount = 0;
      for (const candidate of side.active) {
        if (!side.injured.has(candidate.id)) eligibleCount += 1;
      }
      if (eligibleCount === 0) return;

      const roll = rng.next();
      const targetIndex = Math.floor(roll * eligibleCount);
      let currentIndex = 0;
      for (const candidate of side.active) {
        if (!side.injured.has(candidate.id)) {
          if (currentIndex === targetIndex) {
            victim = candidate;
            break;
          }
          currentIndex += 1;
        }
      }
    }
    if (!victim) return;

    if (!rng.chance(0.004 * victim.injuryProneness / 50)) return;
    const injury = {
      type: rng.pick(INJURY_TYPES),
      weeksOut: rng.int(1, 8),
      occurredWeek: fixture.week,
    };
    victim.injury = injury;
    victim.injuryHistory = [...victim.injuryHistory, injury];
    side.injured.add(victim.id);
    pushEvent({
      minute,
      type: 'injury',
      clubId: side.club.id,
      playerId: victim.id,
      detail: injury.type,
    });

    const replacement = bestBenchFor(side, POSITION_GROUP[victim.position]);
    if (replacement && side.substitutions < MAX_SUBSTITUTIONS) {
      replacePlayer(side, victim.id, replacement.id, minute);
      return;
    }
    removeFromActive(side, victim.id, minute);
  };

  const substitute = (side: SideState, minute: number): void => {
    if (side.substitutions >= MAX_SUBSTITUTIONS || side.bench.length === 0) return;
    const active = side.active;
    if (active.length === 0) return;

    if (!activeGoalkeeper(side)) {
      const benchKeeper = bestBenchFor(side, 'GK');
      let off: Player | null = null;
      let minFitness = Infinity;
      for (const candidate of active) {
        if (candidate.position === 'GK') continue;
        if (candidate.fitness < minFitness) {
          minFitness = candidate.fitness;
          off = candidate;
        }
      }
      if (benchKeeper && off) {
        replacePlayer(side, off.id, benchKeeper.id, minute);
        return;
      }
    }

    let off: Player | null = null;
    let minFitness = Infinity;
    for (const candidate of active) {
      if (candidate.position === 'GK') continue;
      if (bestBenchFor(side, POSITION_GROUP[candidate.position]) === null) continue;
      if (candidate.fitness < minFitness) {
        minFitness = candidate.fitness;
        off = candidate;
      }
    }
    if (!off) return;
    const on = bestBenchFor(side, POSITION_GROUP[off.position]);
    if (!on) return;
    replacePlayer(side, off.id, on.id, minute);
  };

  const simulateMinute = (minute: number): void => {
    for (let s = 0; s < 2; s += 1) {
      const side = sides[s];
      const active = side.active;
      const mins = side.activeMins;
      const drain = side.activeDrain;
      for (let i = 0, len = active.length; i < len; i += 1) {
        mins[i] += 1;
        const nextFit = active[i].fitness - drain[i];
        active[i].fitness = nextFit > 0 ? nextFit : 0;
      }
    }

    const homeChance = clamp(0.5 + (homeStrength.midfield - awayStrength.midfield) / 200, 0.25, 0.75);
    const homeAttacks = rng.chance(homeChance);
    const attacking = homeAttacks ? home : away;
    const defending = homeAttacks ? away : home;
    if (homeAttacks) {
      home.possessionMinutes += 1;
    } else {
      away.possessionMinutes += 1;
    }

    for (const side of sides) {
      if (rng.chance(0.02)) side.stats.offsides += 1;
    }

    const attackingStrength = homeAttacks ? homeStrength : awayStrength;
    const defendingStrength = homeAttacks ? awayStrength : homeStrength;
    const shotChance = clamp(
      0.14 + (attackingStrength.attack - defendingStrength.defense) / 700,
      0.06,
      0.26,
    );
    if (rng.chance(shotChance)) takeShot(attacking, defending, minute);

    const foulChance = 0.22 * (input.referee.strictness / 60);
    if (rng.chance(foulChance)) commitFoul(defending, attacking, minute);

    injurePlayer(home, minute);
    injurePlayer(away, minute);
  };

  for (let minute = 1; minute <= 90; minute += 1) {
    simulateMinute(minute);
    if (minute === 45) {
      pushEvent({ minute, type: 'half_time', scoreAfter: scoreAfter() });
    }
    if (minute === 60 || minute === 70 || minute === 80 || minute === 85) {
      substitute(home, minute);
      substitute(away, minute);
    }
  }

  let duration: 90 | 120 = 90;
  let homePenaltyScore: number | null = null;
  let awayPenaltyScore: number | null = null;
  const knockout = input.knockout;

  if (knockout?.mustProduceWinner) {
    const aggregateAfterNinety = {
      home: knockout.aggregateBefore.home + home.goals,
      away: knockout.aggregateBefore.away + away.goals,
    };
    if (shouldPlayExtraTime(aggregateAfterNinety)) {
      duration = 120;
      pushEvent({ minute: 90, type: 'note', detail: 'End of 90 minutes' });
      pushEvent({ minute: 90, type: 'extra_time_start' });
      for (let minute = 91; minute <= 120; minute += 1) simulateMinute(minute);
      pushEvent({ minute: 120, type: 'extra_time_end', scoreAfter: scoreAfter() });

      const aggregateAfterExtraTime = {
        home: knockout.aggregateBefore.home + home.goals,
        away: knockout.aggregateBefore.away + away.goals,
      };
      if (shouldPlayExtraTime(aggregateAfterExtraTime)) {
        const shootout = simulatePenaltyShootout({
          homeClubId: fixture.homeClubId,
          awayClubId: fixture.awayClubId,
          homePlayers: home.active,
          awayPlayers: away.active,
          rng,
          minute: 120,
        });
        events.push(...shootout.events);
        homePenaltyScore = shootout.homeScore;
        awayPenaltyScore = shootout.awayScore;
      }
    }
  }

  pushEvent({ minute: duration, type: 'full_time', scoreAfter: scoreAfter() });

  const totalPossession = home.possessionMinutes + away.possessionMinutes;
  const homePossession = totalPossession === 0
    ? 50
    : Math.round((home.possessionMinutes / totalPossession) * 100);
  home.stats.possession = homePossession;
  away.stats.possession = 100 - homePossession;
  home.stats.xg = Math.round(home.stats.xg * 100) / 100;
  away.stats.xg = Math.round(away.stats.xg * 100) / 100;

  for (const side of sides) {
    for (let i = 0; i < side.active.length; i += 1) {
      const id = side.active[i].id;
      minutesByPlayer.set(id, (minutesByPlayer.get(id) ?? 0) + side.activeMins[i]);
    }
  }

  const playerRatings: Record<PlayerId, number> = {};
  for (const side of sides) {
    const opponent = side === home ? away : home;
    for (const id of [...side.lineup.starters, ...side.lineup.bench]) {
      const minutesPlayed = minutesByPlayer.get(id) ?? 0;
      const current = player(id);
      if (!current || minutesPlayed <= 0) continue;
      const goals = matchGoals.get(id) ?? 0;
      const assists = matchAssists.get(id) ?? 0;
      const penaltyMisses = matchPenaltyMisses.get(id) ?? 0;
      const yellows = matchYellowCards.get(id) ?? 0;
      const reds = matchRedCards.get(id) ?? 0;
      const rating = calculateMatchPlayerRating({
        player: current,
        minutesPlayed,
        duration,
        goals,
        assists,
        penaltyMisses,
        yellowCards: yellows,
        redCards: reds,
        teamGoals: side.goals,
        opponentGoals: opponent.goals,
        teamPossession: side.stats.possession,
        teamXg: side.stats.xg,
        opponentShotsOnTarget: opponent.stats.shotsOnTarget,
        rngRoll: rng.next(),
        isKeeperInMatch: current.position === 'GK' || side.emergencyKeeperId === id,
      });
      playerRatings[id] = rating;
      current.seasonStats.appearances += 1;
      current.seasonStats.minutes += minutesPlayed;
      current.seasonStats.ratingSum += rating;
    }
  }

  const refereeUpdate: Referee = {
    ...input.referee,
    matches: input.referee.matches + 1,
    yellowCards: input.referee.yellowCards + home.stats.yellowCards + away.stats.yellowCards,
    redCards: input.referee.redCards + home.stats.redCards + away.stats.redCards,
    penalties: input.referee.penalties + penaltiesAwarded,
  };

  const match: Match = {
    id: `match:${fixture.id}`,
    fixtureId: fixture.id,
    competitionId: fixture.competitionId,
    week: fixture.week,
    date: fixture.date,
    homeClubId: fixture.homeClubId,
    awayClubId: fixture.awayClubId,
    homeScore: home.goals,
    awayScore: away.goals,
    homePenaltyScore,
    awayPenaltyScore,
    duration,
    status: 'completed',
    homeLineup,
    awayLineup,
    homeCoachId: homeCoach.id,
    awayCoachId: awayCoach.id,
    refereeId: input.referee.id,
    events: [...events].sort((a, b) => a.minute - b.minute),
    stats: { home: home.stats, away: away.stats },
    playerRatings,
  };

  return { match, playerUpdates, refereeUpdate };
}
