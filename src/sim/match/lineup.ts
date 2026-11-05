import { FORMATION_SLOTS, POSITION_GROUP } from '../../domain/constants';
import { getOverallRating, getPositionRating } from '../../domain/ratings';
import type { Club, Formation, Lineup, Player, Staff } from '../../domain/types';
import type { Rng } from '../rng';

export interface LineupSelectionInput {
  club: Club;
  players: Player[];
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

function starterScore(player: Player, slot: Player['position']): number {
  return getPositionRating(player, slot)
    * (0.7 + player.form / 200)
    * (0.75 + player.fitness / 400)
    * (0.9 + player.morale / 1000);
}

export function selectLineup(input: LineupSelectionInput): Lineup {
  const formation = input.formation ?? pickFormation(input.staff, input.rng);
  const slots = FORMATION_SLOTS[formation];
  const available = input.players.filter((player) => (
    !player.retired
    && player.clubId === input.club.id
    && player.injury === null
    && player.suspensionMatches === 0
    && player.fitness >= 25
  ));
  if (available.length < 11) throw new Error(`Not enough available players for ${input.club.id}`);
  if (!available.some((player) => player.position === 'GK')) {
    const squadHasGoalkeeper = input.players.some((player) => (
      player.clubId === input.club.id && !player.retired && player.position === 'GK'
    ));
    if (!squadHasGoalkeeper) throw new Error(`No available goalkeeper for ${input.club.id}`);
  }

  const pool = [...available];
  const starters: Player[] = [];
  for (const slot of slots) {
    const candidates = pool
      .map((player) => ({ player, score: starterScore(player, slot) }))
      .sort((a, b) => b.score - a.score);
    const chosen = candidates[0]?.player ?? pool[0];
    starters.push(chosen);
    pool.splice(pool.indexOf(chosen), 1);
  }

  const bench: Player[] = [];
  for (const group of BENCH_GROUPS) {
    const candidate = pool
      .filter((player) => POSITION_GROUP[player.position] === group)
      .sort((a, b) => getOverallRating(b) - getOverallRating(a))[0];
    if (candidate) {
      bench.push(candidate);
      pool.splice(pool.indexOf(candidate), 1);
    }
  }
  while (bench.length < 7 && pool.length > 0) {
    const candidate = pool.sort((a, b) => getOverallRating(b) - getOverallRating(a))[0];
    bench.push(candidate);
    pool.splice(pool.indexOf(candidate), 1);
  }

  const captain = [...starters].sort((a, b) => (
    getOverallRating(b) + (2025 - Number(b.birthDate.slice(0, 4))) * 0.1
  ) - (getOverallRating(a) + (2025 - Number(a.birthDate.slice(0, 4))) * 0.1))[0];

  return {
    formation,
    starters: starters.map((player) => player.id),
    bench: bench.map((player) => player.id),
    captainId: captain.id,
  };
}
