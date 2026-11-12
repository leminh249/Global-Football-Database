import { FORMATION_SLOTS, POSITION_GROUP } from '../../domain/constants';
import { getOverallRating, getPositionRating } from '../../domain/ratings';
import type { Club, Formation, Lineup, Player, Staff } from '../../domain/types';
import type { Rng } from '../rng';

export interface LineupSelectionInput {
  club: Club;
  players: Player[];
  youthPlayers?: Player[];
  staff: Staff[];
  formation?: Formation;
  rng: Rng;
}

const BENCH_GROUPS = ['GK', 'DEF', 'MID', 'FWD'] as const;

function pickFormation(staff: Staff[], rng: Rng): Formation {
  const coach = staff.find((member) => member.role === 'head_coach');
  if (coach && rng.chance(0.75)) return coach.preferredFormation;
  const formations = Object.keys(FORMATION_SLOTS) as Formation[];
  return rng.pick(formations);
}

function starterScore(player: Player, slot: Player['position'], overall?: number): number {
  return getPositionRating(player, slot, overall)
    * (0.7 + player.form / 200)
    * (0.75 + player.fitness / 400)
    * (0.9 + player.morale / 1000);
}

function bestBy<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  if (items.length === 0) return undefined;
  let bestItem = items[0];
  let bestScore = score(bestItem);
  for (let i = 1; i < items.length; i += 1) {
    const item = items[i];
    const s = score(item);
    if (s > bestScore) {
      bestScore = s;
      bestItem = item;
    }
  }
  return bestItem;
}

export function selectLineup(input: LineupSelectionInput): Lineup {
  const formation = input.formation ?? pickFormation(input.staff, input.rng);
  const slots = FORMATION_SLOTS[formation];

  const overallCache = new WeakMap<Player, number>();
  const overallOf = (player: Player): number => {
    let rating = overallCache.get(player);
    if (rating === undefined) {
      rating = getOverallRating(player);
      overallCache.set(player, rating);
    }
    return rating;
  };

  const available: Player[] = [];
  const seniorUnavailable: Player[] = [];
  let hasAvailableGoalkeeper = false;
  let hasSeniorGoalkeeper = false;

  for (const player of input.players) {
    if (player.clubId !== input.club.id || player.retired) continue;
    if (player.position === 'GK') hasSeniorGoalkeeper = true;

    if (player.injury === null && player.suspensionMatches === 0 && player.fitness >= 25) {
      available.push(player);
      if (player.position === 'GK') hasAvailableGoalkeeper = true;
    } else {
      seniorUnavailable.push(player);
    }
  }

  if (available.length < 11) throw new Error(`Not enough available players for ${input.club.id}`);
  if (!hasAvailableGoalkeeper && !hasSeniorGoalkeeper) {
    throw new Error(`No available goalkeeper for ${input.club.id}`);
  }

  const eligibleYouth = (input.youthPlayers ?? []).filter((yp) => (
    !yp.retired
    && yp.clubId === input.club.id
    && yp.injury === null
    && yp.suspensionMatches === 0
    && yp.fitness >= 50
  ));

  const calledUpYouth: Player[] = [];
  if (seniorUnavailable.length > 0 && eligibleYouth.length > 0) {
    for (const unavailable of seniorUnavailable) {
      if (input.rng.chance(0.65)) {
        const group = POSITION_GROUP[unavailable.position];
        const candidates = eligibleYouth.filter(
          (yp) => POSITION_GROUP[yp.position] === group && !calledUpYouth.some((c) => c.id === yp.id),
        );
        const candidate = bestBy(candidates, (yp) => overallOf(yp));
        if (candidate) {
          calledUpYouth.push(candidate);
        }
      }
    }
    if (available.length + calledUpYouth.length < 18) {
      const remainingYouth = eligibleYouth
        .filter((yp) => !calledUpYouth.some((c) => c.id === yp.id))
        .sort((a, b) => overallOf(b) - overallOf(a));
      for (const y of remainingYouth) {
        if (available.length + calledUpYouth.length >= 18) break;
        calledUpYouth.push(y);
      }
    }
  }

  const pool = [...available, ...calledUpYouth];
  const starters: Player[] = [];
  for (const slot of slots) {
    const chosen = bestBy(pool, (player) => starterScore(player, slot, overallOf(player))) ?? pool[0];
    starters.push(chosen);
    pool.splice(pool.indexOf(chosen), 1);
  }

  const bench: Player[] = [];
  for (const group of BENCH_GROUPS) {
    const candidates = pool.filter((player) => POSITION_GROUP[player.position] === group);
    const candidate = bestBy(candidates, (player) => overallOf(player));
    if (candidate) {
      bench.push(candidate);
      pool.splice(pool.indexOf(candidate), 1);
    }
  }
  while (bench.length < 7 && pool.length > 0) {
    const candidate = bestBy(pool, (player) => overallOf(player))!;
    bench.push(candidate);
    pool.splice(pool.indexOf(candidate), 1);
  }

  const captain = bestBy(starters, (player) => (
    overallOf(player) + (2025 - Number(player.birthDate.slice(0, 4))) * 0.1
  ))!;

  return {
    formation,
    starters: starters.map((player) => player.id),
    bench: bench.map((player) => player.id),
    captainId: captain.id,
  };
}
