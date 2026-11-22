import { getOverallRating } from '../../domain/ratings';
import type {
  Lineup,
  NationalTeamStrengthTier,
  Player,
  PlayerId,
  Staff,
  TeamStrength,
} from '../../domain/types';

export interface InternationalStrengthContext {
  strengthTier: NationalTeamStrengthTier;
  isNeutralVenue: boolean;
  isVenueHost?: boolean;
}

export interface TeamStrengthInput {
  lineup: Lineup;
  players: Record<PlayerId, Player>;
  staff: Staff[];
  isHome: boolean;
  internationalContext?: InternationalStrengthContext;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

function effectivePlayerRating(player: Player): number {
  const base = getOverallRating(player);
  const fitnessFactor = 0.78 + 0.22 * (Math.min(100, Math.max(0, player.fitness)) / 100);
  const formFactor = 0.95 + (Math.min(10, Math.max(0, player.form)) - 5) * 0.014;
  const moraleFactor = 0.97 + (Math.min(100, Math.max(0, player.morale)) - 50) * 0.0006;
  return base * fitnessFactor * formFactor * moraleFactor;
}

export function calculateTeamStrength(input: TeamStrengthInput): TeamStrength {
  const starters = input.lineup.starters
    .map((id) => input.players[id])
    .filter((player): player is Player => Boolean(player));
  const defenders = starters.filter((p) => ['CB', 'LB', 'RB'].includes(p.position));
  const midfielders = starters.filter((p) => ['DM', 'CM', 'AM', 'LW', 'RW'].includes(p.position));
  const attackers = starters.filter((p) => ['LW', 'RW', 'ST'].includes(p.position));
  const keeper = starters.find((p) => p.position === 'GK');

  const rawDefense = average([
    ...defenders.map(effectivePlayerRating),
    ...(keeper ? [effectivePlayerRating(keeper)] : []),
  ]);
  const rawMidfield = average(midfielders.map(effectivePlayerRating));
  const rawAttack = average(attackers.map(effectivePlayerRating));

  const head = input.staff.find((member) => member.role === 'head_coach');
  const assistant = input.staff.find((member) => member.role === 'assistant');
  const coachBonus = head
    ? ((head.attributes.tactics - 60) * 0.12)
      + ((head.attributes.motivation - 60) * 0.06)
      + (assistant ? (assistant.attributes.tactics - 60) * 0.03 : 0)
    : 0;

  const styleAttack = head?.style === 'attacking' ? 2.0 : head?.style === 'defensive' ? -1.5 : 0;
  const styleMidfield = head?.style === 'attacking' ? 0.5 : head?.style === 'defensive' ? -0.5 : 0;
  const styleDefense = head?.style === 'attacking' ? -1.5 : head?.style === 'defensive' ? 2.2 : 0;

  const intl = input.internationalContext;
  const tierBonus = intl
    ? intl.strengthTier === 'strong'
      ? 2.5
      : intl.strengthTier === 'weak'
        ? -2.5
        : 0
    : 0;

  const homeMultiplier = (input.isHome && !intl?.isNeutralVenue) || intl?.isVenueHost ? 1.035 : 1;
  const attack = (rawAttack + coachBonus + styleAttack + tierBonus) * homeMultiplier;
  const midfield = (rawMidfield + coachBonus + styleMidfield + tierBonus) * homeMultiplier;
  const defense = (rawDefense + coachBonus + styleDefense + tierBonus) * homeMultiplier;
  const overall = attack * 0.35 + midfield * 0.35 + defense * 0.3;

  return {
    attack: Math.round(attack * 100) / 100,
    midfield: Math.round(midfield * 100) / 100,
    defense: Math.round(defense * 100) / 100,
    overall: Math.round(overall * 100) / 100,
  };
}
