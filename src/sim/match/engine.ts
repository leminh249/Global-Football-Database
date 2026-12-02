import { POSITION_GROUP } from '../../domain/constants';
import { calculateMatchPlayerRating, getOverallRating } from '../../domain/ratings';
import type {
  Club,
  Country,
  CountryId,
  Fixture,
  Lineup,
  Match,
  MatchAddedTime,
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
import {
  computeSideDuelAverage,
  getDuelBiasFromAverages,
  getPlayerStaminaDrain,
  getTeamPlaystyleProfile,
  type PlaystyleProfile,
} from './profiles';
import { calculateTeamStrength, type InternationalStrengthContext } from './strength';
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
  internationalContext?: InternationalStrengthContext;
}

export interface MatchSimulationInput {
  fixture: Fixture;
  home: MatchTeamInput;
  away: MatchTeamInput;
  referee: Referee;
  rng: Rng;
  countries?: Record<CountryId, Country>;
  knockout?: KnockoutContext;
  varEnabled?: boolean;
  isInternational?: boolean;
}

export interface MatchSimulationResult {
  match: Match;
  playerUpdates: Record<PlayerId, Player>;
  refereeUpdate: Referee;
}

interface SideState {
  club: Club;
  lineup: Lineup;
  coachStyle: Staff['style'];
  profile: PlaystyleProfile;
  duelAverage: number | undefined;
  initialAvgFitness: number;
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
  GK: 0.002,
  CB: 0.45,
  LB: 0.35,
  RB: 0.35,
  DM: 0.55,
  CM: 1.15,
  AM: 2.4,
  LW: 3.2,
  RW: 3.2,
  ST: 5.5,
};

const POSITION_ASSIST_WEIGHT: Record<Position, number> = {
  GK: 0.05,
  CB: 0.25,
  DM: 0.9,
  LB: 1.6,
  RB: 1.6,
  ST: 1.8,
  CM: 2.2,
  LW: 3.2,
  RW: 3.2,
  AM: 3.8,
};

const UNASSISTED_GOAL_CHANCE = 0.2;
const OWN_GOAL_CHANCE = 0.03;

const INJURY_TYPES = ['Hamstring', 'Ankle', 'Knee', 'Groin', 'Calf', 'Shoulder'];
const MAX_SUBSTITUTIONS = 5;
const VAR_DISALLOW_REASONS = ['Offside', 'Foul in build-up', 'Handball'];
const VAR_GOAL_CONFIRM_REASONS = ['Offside check — goal stands', 'Build-up check — goal stands'];
const VAR_PENALTY_CANCEL_REASONS = ['No foul', 'Simulation', 'Offside in build-up'];
const VAR_PENALTY_AWARD_REASONS = ['Foul in the box', 'Handball in the box'];
const VAR_RED_UPGRADE_REASONS = ['Serious foul play', 'Reckless challenge'];
const VAR_RED_VIOLENT_REASONS = ['Violent conduct', 'Serious foul play'];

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

function averageFitness(players: readonly Player[]): number {
  if (players.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < players.length; i += 1) sum += players[i].fitness;
  return sum / players.length;
}

function startSide(
  club: Club,
  lineup: Lineup,
  players: Record<PlayerId, Player>,
  coachStyle: Staff['style'],
  countries?: Record<CountryId, Country>,
): SideState {
  const active = lineup.starters
    .map((id) => players[id])
    .filter((candidate): candidate is Player => candidate !== undefined);
  return {
    club,
    lineup,
    coachStyle,
    profile: getTeamPlaystyleProfile(club, active, countries),
    duelAverage: computeSideDuelAverage(active),
    initialAvgFitness: Math.max(25, averageFitness(active)),
    active,
    activeMins: active.map(() => 0),
    activeDrain: active.map((candidate) => getPlayerStaminaDrain(candidate, countries, coachStyle, false)),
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
  const isInternational = Boolean(input.isInternational || fixture.isInternational);
  const varEnabled = input.varEnabled ?? false;
  const homeLineup = selectLineup({
    club: input.home.club,
    players: input.home.players,
    youthPlayers: input.home.youthPlayers,
    staff: input.home.staff,
    rng,
    isInternational,
  });
  const awayLineup = selectLineup({
    club: input.away.club,
    players: input.away.players,
    youthPlayers: input.away.youthPlayers,
    staff: input.away.staff,
    rng,
    isInternational,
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
    internationalContext: input.home.internationalContext,
  });
  const awayStrength = calculateTeamStrength({
    lineup: awayLineup,
    players: playerUpdates,
    staff: input.away.staff,
    isHome: false,
    internationalContext: input.away.internationalContext,
  });

  const home = startSide(input.home.club, homeLineup, playerUpdates, homeCoach.style, input.countries);
  const away = startSide(input.away.club, awayLineup, playerUpdates, awayCoach.style, input.countries);
  const sides = [home, away];

  const events: MatchEvent[] = [];
  let eventSequence = 0;
  let currentStoppageMinute: number | undefined;
  let halfStoppageScore = 0;

  const pushEvent = (event: Omit<MatchEvent, 'id'>): void => {
    const withStoppage: Omit<MatchEvent, 'id'> =
      currentStoppageMinute !== undefined && event.stoppageMinute === undefined
        ? { ...event, stoppageMinute: currentStoppageMinute }
        : event;
    events.push({
      id: `event:${fixture.id}:${String(eventSequence).padStart(4, '0')}`,
      ...withStoppage,
    });
    eventSequence += 1;

    if (currentStoppageMinute === undefined) {
      switch (event.type) {
        case 'goal':
        case 'penalty_goal':
        case 'own_goal':
        case 'substitution':
          halfStoppageScore += 0.5;
          break;
        case 'red_card':
        case 'second_yellow':
          halfStoppageScore += 1;
          break;
        case 'injury':
          halfStoppageScore += 1.5;
          break;
        case 'var_goal_disallowed':
        case 'var_goal_awarded':
        case 'var_penalty_awarded':
        case 'var_penalty_cancelled':
        case 'var_red_card':
        case 'var_card_overturned':
          halfStoppageScore += 2;
          break;
        default:
          break;
      }
    }
  };

  const computeAddedTime = (half: 'h1' | 'h2' | 'et1' | 'et2'): number => {
    const base = half === 'h2'
      ? rng.int(2, 5) + Math.round(halfStoppageScore * 0.7)
      : half === 'h1'
        ? rng.int(1, 3) + Math.round(halfStoppageScore * 0.6)
        : rng.int(1, 3) + Math.round(halfStoppageScore * 0.6);
    const spikeChance = half === 'h2' ? 0.08 : half === 'h1' ? 0.05 : 0.04;
    const spike = rng.chance(spikeChance) ? rng.int(2, 7) : 0;
    return clamp(base + spike, 1, 15);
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
    side.profile = getTeamPlaystyleProfile(side.club, side.active, input.countries);
    side.duelAverage = computeSideDuelAverage(side.active);
    if (removed?.position === 'GK' || side.emergencyKeeperId === playerId) {
      handleKeeperLoss(side, minute);
    }
  };

  const pickShooter = (side: SideState): Player => weightedPick(
    rng,
    side.active,
    (candidate) => POSITION_SHOT_WEIGHT[candidate.position] * (0.6 + candidate.attributes.shooting / 125),
  );

  const pickAssister = (side: SideState, scorerId: PlayerId): Player | null => {
    if (rng.chance(UNASSISTED_GOAL_CHANCE)) return null;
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
      (candidate) => (
        candidate.id === scorerId
          ? 0
          : POSITION_ASSIST_WEIGHT[candidate.position]
            * (0.5 + (candidate.attributes.passing + candidate.attributes.dribbling) / 160)
      ),
    );
  };

  const pickPenaltyTaker = (side: SideState): Player => {
    let bestOutfield: Player | null = null;
    let bestOutfieldScore = -Infinity;
    let fallback: Player = side.active[0];
    let fallbackScore = -Infinity;

    for (const candidate of side.active) {
      const group = POSITION_GROUP[candidate.position];
      const score = candidate.attributes.shooting + (group === 'FWD' ? 12 : group === 'MID' ? 6 : 0);
      if (score > fallbackScore) {
        fallbackScore = score;
        fallback = candidate;
      }
      if (candidate.position !== 'GK' && score > bestOutfieldScore) {
        bestOutfieldScore = score;
        bestOutfield = candidate;
      }
    }
    return bestOutfield ?? fallback;
  };

  const recordGoal = (
    side: SideState,
    scorer: Player,
    assister: Player | null,
    penalty: boolean,
    minute: number,
  ): void => {
    side.goals += 1;
    if (!isInternational) {
      scorer.seasonStats.goals += 1;
    }
    matchGoals.set(scorer.id, (matchGoals.get(scorer.id) ?? 0) + 1);
    if (assister) {
      if (!isInternational) {
        assister.seasonStats.assists += 1;
      }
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

  const recordOwnGoal = (attacking: SideState, defending: SideState, minute: number): void => {
    const outfield = defending.active.filter((candidate) => candidate.position !== 'GK');
    const scorer = rng.pick(outfield.length > 0 ? outfield : defending.active);
    attacking.goals += 1;
    pushEvent({
      minute,
      type: 'own_goal',
      clubId: defending.club.id,
      playerId: scorer.id,
      scoreAfter: scoreAfter(),
    });
  };

  const takePenalty = (attacking: SideState, defending: SideState, minute: number): void => {
    if (attacking.active.length === 0) return;
    penaltiesAwarded += 1;
    attacking.stats.shots += 1;
    attacking.stats.xg += 0.76;
    const taker = pickPenaltyTaker(attacking);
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

  const takeShot = (attacking: SideState, defending: SideState, minute: number, attDefDiff: number): void => {
    if (attacking.active.length === 0) return;
    attacking.stats.shots += 1;
    const shooter = pickShooter(attacking);
    const keeper = keeperOf(defending);
    const keeperSkill = keeper?.attributes.goalkeeping ?? 30;
    const onTargetChance = clamp(0.32 + shooter.attributes.shooting / 320 + attacking.profile.finishingBias, 0.22, 0.72);
    const goalChance = clamp(
      0.21 + (shooter.attributes.shooting - keeperSkill) / 280 + attDefDiff / 400 + attacking.profile.finishingBias,
      0.05,
      0.60,
    );
    attacking.stats.xg += onTargetChance * goalChance;

    if (!rng.chance(onTargetChance)) {
      if (rng.chance(0.3)) attacking.stats.corners += 1;
      return;
    }
    attacking.stats.shotsOnTarget += 1;

    if (!rng.chance(goalChance)) {
      if (rng.chance(0.3)) attacking.stats.corners += 1;
      return;
    }

    if (defending.active.length > 0 && rng.chance(OWN_GOAL_CHANCE)) {
      recordOwnGoal(attacking, defending, minute);
      return;
    }

    if (varEnabled && rng.chance(0.07)) {
      if (rng.chance(0.6)) {
        const reason = rng.pick(VAR_DISALLOW_REASONS);
        if (reason === 'Offside') attacking.stats.offsides += 1;
        pushEvent({
          minute,
          type: 'var_goal_disallowed',
          clubId: attacking.club.id,
          playerId: shooter.id,
          detail: reason,
          scoreAfter: scoreAfter(),
        });
        return;
      }
      const assister = pickAssister(attacking, shooter.id);
      recordGoal(attacking, shooter, assister, false, minute);
      pushEvent({
        minute,
        type: 'var_goal_awarded',
        clubId: attacking.club.id,
        playerId: shooter.id,
        detail: rng.pick(VAR_GOAL_CONFIRM_REASONS),
        scoreAfter: scoreAfter(),
      });
      return;
    }

    const assister = pickAssister(attacking, shooter.id);
    recordGoal(attacking, shooter, assister, false, minute);
  };

  const sendOff = (side: SideState, offender: Player, minute: number): void => {
    side.stats.redCards += 1;
    if (isInternational) {
      offender.internationalSuspensionMatches = 1;
    } else {
      offender.seasonStats.redCards += 1;
      offender.suspensionMatches = 1;
    }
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
    if (!isInternational) {
      offender.seasonStats.yellowCards += 1;
    }
    side.stats.yellowCards += 1;

    if (yellows >= 2) {
      side.stats.redCards += 1;
      if (isInternational) {
        offender.internationalSuspensionMatches = 1;
      } else {
        offender.seasonStats.redCards += 1;
        offender.suspensionMatches = 1;
      }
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

    if (!isInternational && offender.seasonStats.yellowCards % 5 === 0) {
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

    if (varEnabled && red) {
      if (rng.chance(0.18)) {
        pushEvent({
          minute,
          type: 'var_card_overturned',
          clubId: defending.club.id,
          playerId: offender.id,
          detail: 'Red card downgraded to yellow',
        });
        bookPlayer(defending, offender, minute);
      } else {
        if (yellow) bookPlayer(defending, offender, minute);
        if (defending.active.some((candidate) => candidate.id === offender.id)) {
          sendOff(defending, offender, minute);
        }
      }
    } else if (varEnabled && yellow) {
      if (rng.chance(0.015)) {
        pushEvent({
          minute,
          type: 'var_red_card',
          clubId: defending.club.id,
          playerId: offender.id,
          detail: `Yellow upgraded to red — ${rng.pick(VAR_RED_UPGRADE_REASONS)}`,
        });
        sendOff(defending, offender, minute);
      } else {
        bookPlayer(defending, offender, minute);
      }
    } else if (varEnabled && !yellow && !red) {
      if (rng.chance(0.0015)) {
        pushEvent({
          minute,
          type: 'var_red_card',
          clubId: defending.club.id,
          playerId: offender.id,
          detail: rng.pick(VAR_RED_VIOLENT_REASONS),
        });
        sendOff(defending, offender, minute);
      }
    } else {
      if (yellow) bookPlayer(defending, offender, minute);
      if (red && defending.active.some((candidate) => candidate.id === offender.id)) sendOff(defending, offender, minute);
    }

    if (rng.chance(0.013) && attacking.active.length > 0) {
      if (varEnabled && rng.chance(0.24)) {
        if (rng.chance(0.5)) {
          pushEvent({
            minute,
            type: 'var_penalty_cancelled',
            clubId: attacking.club.id,
            detail: rng.pick(VAR_PENALTY_CANCEL_REASONS),
          });
        } else {
          pushEvent({
            minute,
            type: 'var_penalty_awarded',
            clubId: attacking.club.id,
            detail: 'Penalty confirmed',
          });
          takePenalty(attacking, defending, minute);
        }
      } else {
        takePenalty(attacking, defending, minute);
      }
    } else if (varEnabled && attacking.active.length > 0 && rng.chance(0.0025)) {
      pushEvent({
        minute,
        type: 'var_penalty_awarded',
        clubId: attacking.club.id,
        detail: rng.pick(VAR_PENALTY_AWARD_REASONS),
      });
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
    side.activeDrain[activeIdx] = getPlayerStaminaDrain(incoming, input.countries, side.coachStyle, true);
    side.bench.splice(benchIdx, 1);
    side.substitutions += 1;
    side.enteredAsSub.add(onId);
    side.injured.delete(offId);
    side.profile = getTeamPlaystyleProfile(side.club, side.active, input.countries);
    side.duelAverage = computeSideDuelAverage(side.active);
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

  const liveEffectiveness = (side: SideState, fitnessSum: number): number => {
    const currentAvgFit = fitnessSum / side.active.length;
    const fatigueFactor = clamp(0.86 + 0.14 * (currentAvgFit / side.initialAvgFitness), 0.84, 1.03);
    const missingPlayers = Math.max(0, 11 - side.active.length);
    const manpowerFactor = Math.max(0.55, 1 - missingPlayers * 0.085);
    return fatigueFactor * manpowerFactor;
  };

  const simulateMinute = (minute: number): void => {
    let homeFitnessSum = 0;
    let awayFitnessSum = 0;
    for (let s = 0; s < 2; s += 1) {
      const side = sides[s];
      const active = side.active;
      const mins = side.activeMins;
      const drain = side.activeDrain;
      let fitnessSum = 0;
      for (let i = 0, len = active.length; i < len; i += 1) {
        mins[i] += 1;
        const nextFit = active[i].fitness - drain[i];
        active[i].fitness = nextFit > 0 ? nextFit : 0;
        fitnessSum += active[i].fitness;
      }
      if (s === 0) homeFitnessSum = fitnessSum;
      else awayFitnessSum = fitnessSum;
    }

    const homeLive = liveEffectiveness(home, homeFitnessSum);
    const awayLive = liveEffectiveness(away, awayFitnessSum);
    const effHomeMid = homeStrength.midfield * homeLive;
    const effAwayMid = awayStrength.midfield * awayLive;
    const homeChance = clamp(
      0.5 + (effHomeMid - effAwayMid) / 95 + (home.profile.possessionBias - away.profile.possessionBias),
      0.22,
      0.78,
    );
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
    const effAtt = attackingStrength.attack * (homeAttacks ? homeLive : awayLive);
    const effDef = defendingStrength.defense * (homeAttacks ? awayLive : homeLive);
    const attDefDiff = effAtt - effDef;
    const shotChance = clamp(
      0.22 + attDefDiff / 250 + attacking.profile.shotTempoBias - defending.profile.defensiveStructureBias
        + getDuelBiasFromAverages(attacking.duelAverage, defending.duelAverage),
      0.05,
      0.42,
    );
    if (rng.chance(shotChance)) takeShot(attacking, defending, minute, attDefDiff);

    const foulChance = 0.21 * (input.referee.strictness / 60) * defending.profile.foulIntensity;
    if (rng.chance(foulChance)) commitFoul(defending, attacking, minute);

    injurePlayer(home, minute);
    injurePlayer(away, minute);
  };

  const runStoppageTime = (baseMinute: number, addedMinutes: number): void => {
    for (let s = 1; s <= addedMinutes; s += 1) {
      currentStoppageMinute = s;
      simulateMinute(baseMinute);
    }
    currentStoppageMinute = undefined;
  };

  for (let minute = 1; minute <= 45; minute += 1) {
    simulateMinute(minute);
  }
  const firstHalfAdded = computeAddedTime('h1');
  runStoppageTime(45, firstHalfAdded);
  pushEvent({ minute: 45, type: 'half_time', scoreAfter: scoreAfter() });
  halfStoppageScore = 0;

  for (let minute = 46; minute <= 90; minute += 1) {
    simulateMinute(minute);
    if (minute === 60 || minute === 70 || minute === 80 || minute === 85) {
      substitute(home, minute);
      substitute(away, minute);
    }
  }
  const secondHalfAdded = computeAddedTime('h2');
  runStoppageTime(90, secondHalfAdded);
  halfStoppageScore = 0;

  const addedTime: MatchAddedTime = {
    firstHalf: firstHalfAdded,
    secondHalf: secondHalfAdded,
  };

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
      halfStoppageScore = 0;
      for (let minute = 91; minute <= 105; minute += 1) simulateMinute(minute);
      const extraFirstHalfAdded = computeAddedTime('et1');
      runStoppageTime(105, extraFirstHalfAdded);
      addedTime.extraFirstHalf = extraFirstHalfAdded;

      halfStoppageScore = 0;
      for (let minute = 106; minute <= 120; minute += 1) simulateMinute(minute);
      const extraSecondHalfAdded = computeAddedTime('et2');
      runStoppageTime(120, extraSecondHalfAdded);
      addedTime.extraSecondHalf = extraSecondHalfAdded;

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
      if (!isInternational) {
        current.seasonStats.appearances += 1;
        current.seasonStats.minutes += minutesPlayed;
        current.seasonStats.ratingSum += rating;
      }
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
    ...(isInternational ? {
      homeAssistantCoachId: input.home.staff.find((member) => member.role === 'assistant' && !member.retired)?.id,
      awayAssistantCoachId: input.away.staff.find((member) => member.role === 'assistant' && !member.retired)?.id,
    } : {}),
    refereeId: input.referee.id,
    events: [...events],
    stats: { home: home.stats, away: away.stats },
    playerRatings,
    addedTime,
  };

  return { match, playerUpdates, refereeUpdate };
}
