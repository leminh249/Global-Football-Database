import { formatSeasonLabel } from '../../domain/format';
import type { Player } from '../../domain/types';
import { InjuryCrossIcon, RedCardIcon } from './MatchEventIcons';

export type AvailabilityScope = 'all' | 'club' | 'international';

type PlayerAvailabilitySlice = Pick<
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

export interface PlayerAvailabilityBadgesProps {
  player: PlayerAvailabilitySlice;
  scope?: AvailabilityScope;
  compact?: boolean;
}

export function PlayerAvailabilityBadges({
  player,
  scope = 'all',
  compact = false,
}: PlayerAvailabilityBadgesProps) {
  const showClubBan = scope !== 'international' && player.suspensionMatches > 0;
  const intlBan = player.internationalSuspensionMatches ?? 0;
  const showIntlBan = scope !== 'club' && intlBan > 0;

  if (!player.injury && !showClubBan && !showIntlBan && !player.loan) {
    return null;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {player.loan ? (
        <span
          title={`On loan until ${formatSeasonLabel(player.loan.untilSeason)}`}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300"
        >
          <span>{compact ? 'Loan' : 'On loan'}</span>
        </span>
      ) : null}

      {player.injury ? (
        <span
          title={`Injured: ${player.injury.type} (${player.injury.weeksOut} ${player.injury.weeksOut === 1 ? 'week' : 'weeks'} out) — unavailable to play`}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300"
        >
          <InjuryCrossIcon className="h-3 w-3 shrink-0 text-rose-400" aria-hidden="true" />
          <span>
            {compact
              ? `Injured (${player.injury.weeksOut}w)`
              : `Injured · ${player.injury.type} (${player.injury.weeksOut}w)`}
          </span>
        </span>
      ) : null}

      {showClubBan ? (
        <span
          title={`Suspended for ${player.suspensionMatches} club ${player.suspensionMatches === 1 ? 'match' : 'matches'} — unavailable to play`}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300"
        >
          <RedCardIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Suspended ({player.suspensionMatches}m)</span>
        </span>
      ) : null}

      {showIntlBan ? (
        <span
          title={`Suspended for ${intlBan} international ${intlBan === 1 ? 'match' : 'matches'} — unavailable to play`}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300"
        >
          <RedCardIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Intl ban ({intlBan}m)</span>
        </span>
      ) : null}
    </span>
  );
}
