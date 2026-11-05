import { getOverallRating } from '../../domain/ratings';
import type { Lineup, Player, PlayerId, Staff, TeamStrength } from '../../domain/types';

export interface TeamStrengthInput {
  lineup: Lineup;
  players: Record<PlayerId, Player>;
  staff: Staff[];
  isHome: boolean;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

export function calculateTeamStrength(input: TeamStrengthInput): TeamStrength {
  const starters = input.lineup.starters
    .map((id) => input.players[id])
    .filter((player): player is Player => Boolean(player));
  const defenders = starters.filter((p) => ['CB', 'LB', 'RB'].includes(p.position));
  const midfielders = starters.filter((p) => ['DM', 'CM', 'AM', 'LW', 'RW'].includes(p.position));
  const attackers = starters.filter((p) => ['LW', 'RW', 'ST'].includes(p.position));
  const keeper = starters.find((p) => p.position === 'GK');

  const defense = average([
    ...defenders.map((p) => getOverallRating(p)),
    ...(keeper ? [getOverallRating(keeper)] : []),
  ]);
  const midfield = average(midfielders.map((p) => getOverallRating(p)));
  const attack = average(attackers.map((p) => getOverallRating(p)));

  const head = input.staff.find((member) => member.role === 'head_coach');
  const assistant = input.staff.find((member) => member.role === 'assistant');
  const coachBonus = head
    ? ((head.attributes.tactics - 60) * 0.12)
      + ((head.attributes.motivation - 60) * 0.06)
      + (assistant ? (assistant.attributes.tactics - 60) * 0.03 : 0)
    : 0;
  const homeMultiplier = input.isHome ? 1.03 : 1;
  const overall = ((attack * 0.35 + midfield * 0.35 + defense * 0.3) + coachBonus) * homeMultiplier;

  return {
    attack: Math.round(attack * 100) / 100,
    midfield: Math.round(midfield * 100) / 100,
    defense: Math.round(defense * 100) / 100,
    overall: Math.round(overall * 100) / 100,
  };
}
