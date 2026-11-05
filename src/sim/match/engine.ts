import { POSITION_GROUP } from '../../domain/constants';
import { getOverallRating } from '../../domain/ratings';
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
import type { Rng } from '../rng';
import { selectLineup } from './lineup';
import { calculateTeamStrength } from './strength';

export interface MatchTeamInput {
  club: Club;
  players: Player[];
  staff: Staff[];
}

export interface MatchSimulationInput {
  fixture: Fixture;
  home: MatchTeamInput;
  away: MatchTeamInput;
  referee: Referee;
  rng: Rng;
}

export interface MatchSimulationResult {
  match: Match;
  playerUpdates: Record<PlayerId, Player>;
  refereeUpdate: Referee;
}

interface SideState {
  club: Club;
  lineup: Lineup;
  active: PlayerId[];
  bench: PlayerId[];
  substitutions: number;
  goals: number;
  stats: MatchStats;
  possessionMinutes: number;
  enteredAsSub: Set<PlayerId>;
  injured: Set<PlayerId>;
  booked: Set<PlayerId>;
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
    secondaryPositions: [...player.secondaryPositions],
    attributes: { ...player.attributes },
    injury: player.injury ? { ...player.injury } : null,
    injuryHistory: player.injuryHistory.map((injury) => ({ ...injury })),
    seasonStats: { ...player.seasonStats },
    clubHistory: player.clubHistory.map((entry) => ({ ...entry })),
    transferHistory: player.transferHistory.map((entry) => ({ ...entry })),
  };
}

function startSide(club: Club, lineup: Lineup): SideState {
  return {
    club,
    lineup,
    active: [...lineup.starters],
    bench: [...lineup.bench],
    substitutions: 0,
    goals: 0,
    stats: emptyStats(),
    possessionMinutes: 0,
    enteredAsSub: new Set(),
    injured: new Set(),
    booked: new Set(),
  };
}

export function simulateMatch(input: MatchSimulationInput): MatchSimulationResult {
  const { fixture, rng } = input;
  const homeLineup = selectLineup({
    club: input.home.club,
    players: input.home.players,
    staff: input.home.staff,
    rng,
  });
  const awayLineup = selectLineup({
    club: input.away.club,
    players: input.away.players,
    staff: input.away.staff,
    rng,
  });

  const homeCoach = input.home.staff.find((member) => member.role === 'head_coach');
  const awayCoach = input.away.staff.find((member) => member.role === 'head_coach');
  if (!homeCoach) throw new Error(`No head coach for ${input.home.club.id}`);
  if (!awayCoach) throw new Error(`No head coach for ${input.away.club.id}`);

  const playerUpdates: Record<PlayerId, Player> = {};
  for (const team of [input.home, input.away]) {
    for (const player of team.players) {
      if (!playerUpdates[player.id]) playerUpdates[player.id] = clonePlayer(player);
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

  const home = startSide(input.home.club, homeLineup);
  const away = startSide(input.away.club, awayLineup);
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
  const matchYellowCards = new Map<PlayerId, number>();
  const matchRedCards = new Map<PlayerId, number>();
  let penaltiesAwarded = 0;

  const player = (id: PlayerId): Player | null => playerUpdates[id] ?? null;
  const activePlayers = (side: SideState): Player[] => side.active
    .map((id) => player(id))
    .filter((candidate): candidate is Player => candidate !== null);
  const scoreAfter = (): { home: number; away: number } => ({ home: home.goals, away: away.goals });
  const keeperOf = (side: SideState): Player | null => activePlayers(side)
    .find((candidate) => candidate.position === 'GK') ?? null;

  const pickShooter = (side: SideState): Player => rng.weighted(
    activePlayers(side).map((candidate) => ({
      value: candidate,
      weight: POSITION_SHOT_WEIGHT[candidate.position],
    })),
  );

  const pickAssister = (side: SideState, scorerId: PlayerId): Player | null => {
    const candidates = activePlayers(side).filter((candidate) => candidate.id !== scorerId);
    if (candidates.length === 0) return null;
    return rng.weighted(candidates.map((candidate) => ({
      value: candidate,
      weight: candidate.attributes.passing + candidate.attributes.dribbling + 10,
    })));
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
    pushEvent({
      minute,
      type: 'penalty_miss',
      clubId: attacking.club.id,
      playerId: taker.id,
    });
  };

  const takeShot = (attacking: SideState, defending: SideState, minute: number): void => {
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
    side.active = side.active.filter((id) => id !== offender.id);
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
    side.booked.add(offender.id);

    if (yellows >= 2) {
      side.stats.redCards += 1;
      offender.seasonStats.redCards += 1;
      offender.suspensionMatches = 1;
      matchRedCards.set(offender.id, (matchRedCards.get(offender.id) ?? 0) + 1);
      side.active = side.active.filter((id) => id !== offender.id);
      pushEvent({
        minute,
        type: 'second_yellow',
        clubId: side.club.id,
        playerId: offender.id,
      });
      return;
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
    const candidates = activePlayers(defending);
    if (candidates.length === 0) return;
    const offender = rng.weighted(candidates.map((candidate) => ({
      value: candidate,
      weight: 1 + (100 - candidate.discipline) / 50,
    })));
    const strictness = input.referee.strictness / 60;
    if (rng.chance(0.008 * strictness)) {
      sendOff(defending, offender, minute);
    } else if (rng.chance(0.12 * strictness)) {
      bookPlayer(defending, offender, minute);
    }
    if (rng.chance(0.1)) takePenalty(attacking, defending, minute);
  };

  const injurePlayer = (side: SideState, minute: number): void => {
    const candidates = activePlayers(side).filter((candidate) => !side.injured.has(candidate.id));
    if (candidates.length === 0) return;
    const victim = rng.pick(candidates);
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
  };

  const substitute = (side: SideState, minute: number): void => {
    if (side.substitutions >= 5 || side.bench.length === 0) return;

    // An injured player with nobody in their position group on the bench
    // leaves the pitch; the side continues with ten players.
    for (const injuredId of [...side.injured]) {
      const injuredPlayer = player(injuredId);
      if (!injuredPlayer) continue;
      const group = POSITION_GROUP[injuredPlayer.position];
      const hasReplacement = side.bench.some((id) => {
        const candidate = player(id);
        return candidate !== null && POSITION_GROUP[candidate.position] === group;
      });
      if (!hasReplacement) {
        side.active = side.active.filter((id) => id !== injuredId);
        side.injured.delete(injuredId);
      }
    }

    const benchFor = (candidate: Player): Player[] => side.bench
      .map((id) => player(id))
      .filter((reserve): reserve is Player => (
        reserve !== null && POSITION_GROUP[reserve.position] === POSITION_GROUP[candidate.position]
      ));

    const active = activePlayers(side);
    if (active.length === 0) return;
    const injuredActive = active.filter((candidate) => side.injured.has(candidate.id));
    const outfield = active.filter((candidate) => candidate.position !== 'GK');
    const candidatesOff = injuredActive.length > 0
      ? injuredActive
      : (outfield.length > 0 ? outfield : active);
    const off = [...candidatesOff].sort((a, b) => a.fitness - b.fitness)[0];
    const reserves = benchFor(off).sort((a, b) => getOverallRating(b) - getOverallRating(a));
    const on = reserves[0];
    if (!on) return;

    side.active = side.active.map((id) => (id === off.id ? on.id : id));
    side.bench = side.bench.filter((id) => id !== on.id);
    side.substitutions += 1;
    side.enteredAsSub.add(on.id);
    side.injured.delete(off.id);
    pushEvent({
      minute,
      type: 'substitution',
      clubId: side.club.id,
      playerId: off.id,
      relatedPlayerId: on.id,
    });
  };

  for (let minute = 1; minute <= 90; minute += 1) {
    for (const side of sides) {
      for (const id of side.active) {
        const current = player(id);
        if (!current) continue;
        minutesByPlayer.set(id, (minutesByPlayer.get(id) ?? 0) + 1);
        const drain = side.enteredAsSub.has(id) ? 0.15 : 0.25;
        current.fitness = Math.max(0, current.fitness - drain);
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

    if (minute === 45) {
      pushEvent({ minute, type: 'half_time', scoreAfter: scoreAfter() });
    }
    if (minute === 60 || minute === 70 || minute === 80 || minute === 85) {
      substitute(home, minute);
      substitute(away, minute);
    }
  }

  pushEvent({ minute: 90, type: 'full_time', scoreAfter: scoreAfter() });

  const totalPossession = home.possessionMinutes + away.possessionMinutes;
  const homePossession = totalPossession === 0
    ? 50
    : Math.round((home.possessionMinutes / totalPossession) * 100);
  home.stats.possession = homePossession;
  away.stats.possession = 100 - homePossession;
  home.stats.xg = Math.round(home.stats.xg * 100) / 100;
  away.stats.xg = Math.round(away.stats.xg * 100) / 100;

  const playerRatings: Record<PlayerId, number> = {};
  for (const side of sides) {
    const opponent = side === home ? away : home;
    const resultBonus = side.goals > opponent.goals ? 0.4 : side.goals === opponent.goals ? 0.1 : -0.2;
    for (const id of [...side.lineup.starters, ...side.lineup.bench]) {
      const minutesPlayed = minutesByPlayer.get(id) ?? 0;
      const current = player(id);
      if (!current || minutesPlayed <= 0) continue;
      const goals = matchGoals.get(id) ?? 0;
      const assists = matchAssists.get(id) ?? 0;
      const yellows = matchYellowCards.get(id) ?? 0;
      const reds = matchRedCards.get(id) ?? 0;
      const raw = 6
        + goals * 0.7
        + assists * 0.4
        + resultBonus
        - yellows * 0.2
        - reds * 0.8
        + (rng.next() - 0.5);
      const rating = Math.round(clamp(raw, 3, 10) * 10) / 10;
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
    homePenaltyScore: null,
    awayPenaltyScore: null,
    duration: 90,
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
