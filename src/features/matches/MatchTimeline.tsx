import { ArrowLeftRight, Goal, HeartPulse, Square, StickyNote } from 'lucide-react';
import type { ComponentType } from 'react';
import { EmptyState } from '../../components/ui';
import type { GameState, Match, MatchEvent } from '../../domain/types';
import { cn } from '../../domain/format';
import { getMatchEventLabel } from '../queries';

const NEUTRAL_EVENTS = new Set<MatchEvent['type']>([
  'half_time',
  'full_time',
  'extra_time_start',
  'extra_time_end',
  'penalty_shootout_end',
]);

interface EventIcon {
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  className: string;
}

function getEventIcon(type: MatchEvent['type']): EventIcon {
  switch (type) {
    case 'goal':
    case 'own_goal':
    case 'penalty_goal':
    case 'penalty_shootout_goal':
      return { Icon: Goal, className: 'text-[var(--accent)]' };
    case 'yellow_card':
      return { Icon: Square, className: 'fill-amber-400 text-amber-400' };
    case 'second_yellow':
    case 'red_card':
      return { Icon: Square, className: 'fill-red-500 text-red-500' };
    case 'substitution':
      return { Icon: ArrowLeftRight, className: 'text-sky-400' };
    case 'injury':
      return { Icon: HeartPulse, className: 'text-rose-400' };
    default:
      return { Icon: StickyNote, className: 'text-[var(--muted)]' };
  }
}

export interface MatchTimelineProps {
  match: Match;
  state: GameState;
}

export function MatchTimeline({ match, state }: MatchTimelineProps) {
  const events = match.events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => a.event.minute - b.event.minute || a.index - b.index)
    .map(({ event }) => event);

  if (events.length === 0) {
    return <EmptyState title="No events recorded." />;
  }

  return (
    <ol role="list" aria-label="Match timeline" className="space-y-1">
      {events.map((event) => {
        const label = getMatchEventLabel(event, state);

        if (NEUTRAL_EVENTS.has(event.type)) {
          return (
            <li key={event.id} role="listitem" className="py-3">
              <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
                <span>{label}</span>
                {event.scoreAfter ? (
                  <span className="tabular-nums text-[var(--text)]">
                    {event.scoreAfter.home}–{event.scoreAfter.away}
                  </span>
                ) : null}
                <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
              </div>
            </li>
          );
        }

        const { Icon, className } = getEventIcon(event.type);
        return (
          <li key={event.id} role="listitem" className="flex items-start gap-3 py-2.5">
            <span className="mt-0.5 inline-flex w-9 shrink-0 justify-center rounded bg-[var(--surface-2)] px-1 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--muted)]">
              {event.minute}&apos;
            </span>
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', className)} aria-hidden="true" />
            <span className="min-w-0 flex-1 text-sm leading-6 text-[var(--text)]">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
