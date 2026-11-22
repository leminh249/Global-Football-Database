import type { ComponentType } from 'react';
import {
  InjuryCrossIcon,
  OwnGoalIcon,
  PenaltyGoalIcon,
  PenaltyMissIcon,
  RedCardIcon,
  SecondYellowCardIcon,
  SoccerBallIcon,
  SubstitutionIcon,
  VarMonitorIcon,
  WhistleIcon,
  YellowCardIcon,
} from '../../components/domain';
import { EmptyState } from '../../components/ui';
import { cn } from '../../domain/format';
import type { GameState, Match, MatchEvent } from '../../domain/types';
import { isVarEventType } from '../../domain/var';
import { getMatchEventLabel } from '../queries';

const NEUTRAL_EVENTS = new Set<MatchEvent['type']>([
  'half_time',
  'full_time',
  'extra_time_start',
  'extra_time_end',
  'penalty_shootout_end',
]);

interface EventIconConfig {
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  className: string;
}

function getEventIcon(type: MatchEvent['type']): EventIconConfig {
  switch (type) {
    case 'goal':
      return { Icon: SoccerBallIcon, className: 'text-[var(--accent)]' };
    case 'own_goal':
      return { Icon: OwnGoalIcon, className: 'text-rose-400' };
    case 'penalty_goal':
    case 'penalty_shootout_goal':
      return { Icon: PenaltyGoalIcon, className: 'text-[var(--accent)]' };
    case 'penalty_miss':
    case 'penalty_shootout_miss':
      return { Icon: PenaltyMissIcon, className: 'text-rose-400' };
    case 'yellow_card':
      return { Icon: YellowCardIcon, className: '' };
    case 'second_yellow':
      return { Icon: SecondYellowCardIcon, className: '' };
    case 'red_card':
      return { Icon: RedCardIcon, className: '' };
    case 'substitution':
      return { Icon: SubstitutionIcon, className: '' };
    case 'injury':
      return { Icon: InjuryCrossIcon, className: 'text-rose-400' };
    case 'var_goal_awarded':
    case 'var_penalty_awarded':
      return { Icon: VarMonitorIcon, className: 'text-emerald-400' };
    case 'var_goal_disallowed':
    case 'var_red_card':
      return { Icon: VarMonitorIcon, className: 'text-rose-400' };
    case 'var_penalty_cancelled':
    case 'var_card_overturned':
      return { Icon: VarMonitorIcon, className: 'text-amber-400' };
    default:
      return { Icon: WhistleIcon, className: 'text-[var(--muted)]' };
  }
}

function getVarBadgeTone(type: MatchEvent['type']): string {
  switch (type) {
    case 'var_goal_awarded':
    case 'var_penalty_awarded':
      return 'bg-emerald-400/15 text-emerald-300 border-emerald-400/25';
    case 'var_goal_disallowed':
    case 'var_red_card':
      return 'bg-rose-400/15 text-rose-300 border-rose-400/25';
    default:
      return 'bg-amber-400/15 text-amber-300 border-amber-400/25';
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
    <ol aria-label="Match timeline" className="space-y-1.5">
      {events.map((event) => {
        const label = getMatchEventLabel(event, state);

        if (NEUTRAL_EVENTS.has(event.type)) {
          return (
            <li key={event.id} className="py-3">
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
        const isVar = isVarEventType(event.type);
        const displayLabel = isVar && label.startsWith('VAR: ') ? label.slice(5) : label;

        return (
          <li
            key={event.id}
            className={cn(
              'flex items-start gap-3 rounded-lg px-2 py-2',
              isVar && 'border border-sky-400/20 bg-sky-400/[0.05] px-2.5',
            )}
          >
            <span className="mt-0.5 inline-flex w-9 shrink-0 justify-center rounded bg-[var(--surface-2)] px-1 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--muted)]">
              {event.minute}&apos;
            </span>
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center">
              <Icon className={cn('h-[18px] w-[18px]', className)} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 text-sm leading-6 text-[var(--text)]">
              {isVar ? (
                <span
                  className={cn(
                    'mr-2 inline-flex items-center rounded border px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-[0.08em]',
                    getVarBadgeTone(event.type),
                  )}
                >
                  VAR
                </span>
              ) : null}
              <span>{displayLabel}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
