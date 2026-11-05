import { POSITION_GROUP } from './constants';
import type { Player, PlayerAttributes, PlayerSeasonStats, Position } from './types';

type AttributeKey = keyof Omit<PlayerAttributes, 'potential'>;
type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';

export const OVERALL_WEIGHTS: Record<PositionGroup, Partial<Record<AttributeKey, number>>> = {
  GK: { goalkeeping: 0.75, physical: 0.15, passing: 0.10 },
  DEF: { defending: 0.45, physical: 0.25, pace: 0.15, passing: 0.15 },
  MID: { passing: 0.30, dribbling: 0.25, defending: 0.15, physical: 0.15, shooting: 0.10, pace: 0.05 },
  FWD: { shooting: 0.35, pace: 0.25, dribbling: 0.25, physical: 0.10, passing: 0.05 },
};

const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'pace', 'shooting', 'passing', 'dribbling', 'defending', 'physical', 'goalkeeping',
];

export function getOverallRating(player: Player): number {
  const weights = OVERALL_WEIGHTS[POSITION_GROUP[player.position]];
  let total = 0;
  for (const key of ATTRIBUTE_KEYS) {
    total += player.attributes[key] * (weights[key] ?? 0);
  }
  return Math.round(total);
}

export function getPositionRating(player: Player, position: Position): number {
  if (player.position === position) return getOverallRating(player);
  const overall = getOverallRating(player);
  const playerGroup = POSITION_GROUP[player.position];
  const targetGroup = POSITION_GROUP[position];
  const adjacent = (playerGroup === 'DEF' && targetGroup === 'MID')
    || (playerGroup === 'MID' && (targetGroup === 'DEF' || targetGroup === 'FWD'))
    || (playerGroup === 'FWD' && targetGroup === 'MID');
  if (player.secondaryPositions.includes(position)) return Math.round(overall * 0.95);
  if (playerGroup === targetGroup) return Math.round(overall * 0.9);
  if (adjacent) return Math.round(overall * 0.75);
  return Math.round(overall * 0.3);
}

export function getAverageRating(stats: PlayerSeasonStats): number {
  if (stats.appearances === 0) return 0;
  return Math.round((stats.ratingSum / stats.appearances) * 10) / 10;
}
