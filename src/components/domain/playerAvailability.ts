import type { Player } from '../../domain/types';

export type AvailabilityScope = 'all' | 'club' | 'international';

export type PlayerAvailabilitySlice = Pick<
  Player,
  'injury' | 'suspensionMatches' | 'internationalSuspensionMatches' | 'loan'
>;

export function hasPlayerAvailabilityIssue(
  player: PlayerAvailabilitySlice,
  scope: AvailabilityScope = 'all',
): boolean {
  if (player.injury !== null) return true;
  if (scope !== 'international' && player.suspensionMatches > 0) return true;
  if (scope !== 'club' && (player.internationalSuspensionMatches ?? 0) > 0) return true;
  return false;
}
