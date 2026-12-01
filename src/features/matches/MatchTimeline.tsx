import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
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
import type { GameState, Match, MatchEvent, PlayerId } from '../../domain/types';
import { isVarEventType } from '../../domain/var';
import { getClubDisplay } from '../display';
import { getMatchEventLabel } from '../queries';

const NEUTRAL_EVENTS = new Set<MatchEvent['type']>([
  'half_time',
  'full_time',
  'extra_time_start',
  'extra_time_end',
  'penalty_shootout_end',
]);

const SHOOTOUT_KICK_EVENTS = new Set<MatchEvent['type']>([
  'penalty_shootout_goal',
  'penalty_shootout_miss',
]);

const PERIOD_END_EVENTS = new Set<MatchEvent['type']>([
  'half_time',
  'extra_time_start',
  'extra_time_end',
  'penalty_shootout_end',
  'full_time',
  ...SHOOTOUT_KICK_EVENTS,
]);

const SCORE_EVENTS = new Set<MatchEvent['type']>(['goal', 'penalty_goal', 'own_goal']);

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

function getNeutralShortLabel(type: MatchEvent['type'], fallback: string): string {
  switch (type) {
    case 'half_time':
      return 'HT';
    case 'full_time':
      return 'FT';
    case 'extra_time_start':
      return 'ET';
    case 'extra_time_end':
      return 'AET';
    case 'penalty_shootout_end':
      return 'PEN';
    default:
      return fallback;
  }
}

function eventOrderBucket(event: MatchEvent): number {
  if (PERIOD_END_EVENTS.has(event.type)) return 2;
  if (event.type === 'note' && event.detail === 'End of 90 minutes') return 2;
  if (event.stoppageMinute !== undefined) return 1;
  return 0;
}

// Within a period boundary:
// - at 90': End of 90 minutes, then ET1 start
// - at 120': AET, then the PEN divider, then the kicks, then FT.
function periodEndOrder(event: MatchEvent): number {
  if (event.type === 'extra_time_start') return 1;
  if (event.type === 'penalty_shootout_end') return 1;
  if (SHOOTOUT_KICK_EVENTS.has(event.type)) return 2;
  if (event.type === 'full_time') return 3;
  return 0;
}

interface ScoreSnapshot {
  home: number;
  away: number;
}

type TimelineItem =
  | { kind: 'event'; event: MatchEvent }
  | { kind: 'additional_time'; id: string; minutes: number }
  | { kind: 'period_header'; id: string; label: string }
  | { kind: 'divider'; id: string; label: string; tag?: string; score?: ScoreSnapshot };

function buildChronologicalItems(match: Match): TimelineItem[] {
  const sorted = match.events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => (
      a.event.minute - b.event.minute
      || eventOrderBucket(a.event) - eventOrderBucket(b.event)
      || periodEndOrder(a.event) - periodEndOrder(b.event)
      || (a.event.stoppageMinute ?? 0) - (b.event.stoppageMinute ?? 0)
      || a.index - b.index
    ))
    .map(({ event }) => event);

  const addedByBoundary = new Map<number, number>();
  if (match.addedTime) {
    if (match.addedTime.firstHalf > 0) addedByBoundary.set(45, match.addedTime.firstHalf);
    if (match.addedTime.secondHalf > 0) addedByBoundary.set(90, match.addedTime.secondHalf);
    if (match.addedTime.extraFirstHalf && match.addedTime.extraFirstHalf > 0) {
      addedByBoundary.set(105, match.addedTime.extraFirstHalf);
    }
    if (match.addedTime.extraSecondHalf && match.addedTime.extraSecondHalf > 0) {
      addedByBoundary.set(120, match.addedTime.extraSecondHalf);
    }
  }

  const hasShootout = sorted.some(
    (event) => event.type === 'penalty_shootout_end' || SHOOTOUT_KICK_EVENTS.has(event.type),
  );
  const hasExtraTimeEnd = sorted.some((event) => event.type === 'extra_time_end');
  const hasFullTime = sorted.some((event) => event.type === 'full_time');
  const mergeAetIntoFullTime = hasExtraTimeEnd && hasFullTime && !hasShootout;

  const emittedBoundaries = new Set<number>();
  const items: TimelineItem[] = [];
  let runningScore: ScoreSnapshot = { home: 0, away: 0 };
  let inExtraTime = false;
  let emittedEtHalfTime = false;

  const maybeEmitBoundary = (boundary: number) => {
    if (emittedBoundaries.has(boundary)) return;
    const minutes = addedByBoundary.get(boundary);
    if (minutes === undefined) return;
    emittedBoundaries.add(boundary);
    items.push({ kind: 'additional_time', id: `added-${boundary}`, minutes });
  };

  const maybeEmitEtHalfTime = () => {
    if (!inExtraTime || emittedEtHalfTime) return;
    emittedEtHalfTime = true;
    maybeEmitBoundary(105);
    items.push({
      kind: 'divider',
      id: 'et-half-time',
      label: 'End of ET1',
      score: { ...runningScore },
    });
    items.push({
      kind: 'period_header',
      id: 'et-2-start',
      label: 'ET2',
    });
  };

  for (const event of sorted) {
    // Emit earlier boundaries if we've moved past them without a period marker (e.g., 105' in ET)
    for (const boundary of [45, 90, 105, 120]) {
      if (event.minute > boundary && !emittedBoundaries.has(boundary)) {
        if (boundary === 120) maybeEmitEtHalfTime();
        maybeEmitBoundary(boundary);
        if (boundary === 105) maybeEmitEtHalfTime();
      }
    }

    if (event.minute > 105) {
      maybeEmitEtHalfTime();
    }

    // Emit boundary pill right before the first stoppage event at that boundary
    if (event.stoppageMinute !== undefined && addedByBoundary.has(event.minute)) {
      maybeEmitBoundary(event.minute);
    }

    // Emit boundary pill right before a period-ending whistle at that boundary (even with 0 stoppage events)
    if (eventOrderBucket(event) === 2 && addedByBoundary.has(event.minute)) {
      maybeEmitBoundary(event.minute);
    }

    if (event.scoreAfter) {
      runningScore = event.scoreAfter;
    }

    if (event.type === 'note' && event.detail === 'End of 90 minutes') {
      items.push({
        kind: 'divider',
        id: event.id,
        label: 'End of 90 minutes',
        score: event.scoreAfter ?? { ...runningScore },
      });
      continue;
    }

    if (event.type === 'extra_time_start') {
      inExtraTime = true;
      items.push({
        kind: 'period_header',
        id: event.id,
        label: 'ET1',
      });
      continue;
    }

    if (event.type === 'extra_time_end' && mergeAetIntoFullTime) {
      continue;
    }

    if (event.type === 'full_time' && mergeAetIntoFullTime) {
      items.push({
        kind: 'divider',
        id: event.id,
        label: 'FT',
        tag: 'AET',
        score: event.scoreAfter ?? { ...runningScore },
      });
      continue;
    }

    items.push({ kind: 'event', event });
  }

  return items;
}

function PlayerNameLink({ state, playerId, muted = false }: { state: GameState; playerId: PlayerId; muted?: boolean }) {
  const player = state.players[playerId];
  if (!player) {
    return <span className={muted ? 'text-[var(--muted)]' : 'font-medium text-[var(--text)]'}>Unknown</span>;
  }
  return (
    <Link
      to={`/players/${player.id}`}
      className={cn(
        'truncate transition-colors hover:text-[var(--accent)]',
        muted ? 'text-[var(--muted)]' : 'font-medium text-[var(--text)]',
      )}
    >
      {player.displayName}
    </Link>
  );
}

function formatVarCompactText(event: MatchEvent, state: GameState): { primary: string; secondary?: string } {
  const clubName = event.clubId ? getClubDisplay(state, event.clubId).name : undefined;
  switch (event.type) {
    case 'var_goal_disallowed':
      return { primary: 'Goal disallowed', secondary: event.detail };
    case 'var_goal_awarded':
      return { primary: 'Goal stands', secondary: event.detail };
    case 'var_penalty_awarded':
      return { primary: clubName ? `Penalty (${clubName})` : 'Penalty awarded', secondary: event.detail };
    case 'var_penalty_cancelled':
      return { primary: 'Penalty cancelled', secondary: event.detail };
    case 'var_red_card':
      return { primary: 'Red card', secondary: event.detail };
    case 'var_card_overturned':
      return { primary: 'Card overturned', secondary: event.detail };
    default:
      return { primary: getMatchEventLabel(event, state) };
  }
}

function EventMinute({ event }: { event: MatchEvent }) {
  return (
    <span className="inline-flex min-w-11 shrink-0 items-baseline justify-center text-xs font-semibold tabular-nums text-[var(--muted)]">
      <span>{event.minute}&apos;</span>
      {event.stoppageMinute !== undefined ? (
        <span className="ml-0.5 text-[10px] font-semibold text-[var(--text)]/80">
          +{event.stoppageMinute}
        </span>
      ) : null}
    </span>
  );
}

function EventRowContent({
  event,
  state,
  isAway,
}: {
  event: MatchEvent;
  state: GameState;
  isAway: boolean;
}) {
  const isVar = isVarEventType(event.type);
  const score = event.scoreAfter;
  const showScorePill = SCORE_EVENTS.has(event.type) && score !== undefined;

  const scorePill = showScorePill ? (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums',
        event.type === 'own_goal'
          ? 'border-rose-400/35 bg-rose-400/12 text-rose-300'
          : 'border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent)]',
      )}
    >
      {score.home} - {score.away}
    </span>
  ) : null;

  if (isVar) {
    const varText = formatVarCompactText(event, state);
    return (
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm',
          isAway ? 'flex-row-reverse text-right' : 'text-left',
        )}
      >
        <span
          className={cn(
            'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]',
            getVarBadgeTone(event.type),
          )}
        >
          VAR
        </span>
        {event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null}
        <span className="font-medium text-[var(--text)]/90">{varText.primary}</span>
        {varText.secondary ? (
          <span className="text-xs text-[var(--muted)]">{varText.secondary}</span>
        ) : null}
      </div>
    );
  }

  let primaryNode: React.ReactNode;
  let secondaryNode: React.ReactNode = null;

  switch (event.type) {
    case 'goal':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = event.relatedPlayerId ? (
        <PlayerNameLink state={state} playerId={event.relatedPlayerId} muted />
      ) : null;
      break;
    case 'penalty_goal':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = <span className="text-xs text-[var(--muted)]">Penalty</span>;
      break;
    case 'own_goal':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = <span className="text-xs text-rose-300/80">Own goal</span>;
      break;
    case 'penalty_miss':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = <span className="text-xs text-[var(--muted)]">Penalty missed</span>;
      break;
    case 'penalty_shootout_goal':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = (
        <span className="text-xs text-[var(--muted)]">
          {event.shootoutKick ? `Pen #${event.shootoutKick}` : 'Pen scored'}
        </span>
      );
      break;
    case 'penalty_shootout_miss':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = (
        <span className="text-xs text-[var(--muted)]">
          {event.shootoutKick ? `Pen #${event.shootoutKick} missed` : 'Pen missed'}
        </span>
      );
      break;
    case 'substitution':
      primaryNode = event.relatedPlayerId ? (
        <PlayerNameLink state={state} playerId={event.relatedPlayerId} />
      ) : null;
      secondaryNode = event.playerId ? (
        <PlayerNameLink state={state} playerId={event.playerId} muted />
      ) : null;
      break;
    case 'yellow_card':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = event.detail ? (
        <span className="text-xs text-[var(--muted)]">{event.detail}</span>
      ) : null;
      break;
    case 'second_yellow':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = <span className="text-xs text-[var(--muted)]">{event.detail ?? '2nd yellow'}</span>;
      break;
    case 'red_card':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = <span className="text-xs text-[var(--muted)]">{event.detail ?? 'Red card'}</span>;
      break;
    case 'injury':
      primaryNode = event.playerId ? <PlayerNameLink state={state} playerId={event.playerId} /> : null;
      secondaryNode = <span className="text-xs text-[var(--muted)]">{event.detail ?? 'Injured'}</span>;
      break;
    default:
      primaryNode = <span className="text-sm text-[var(--text)]">{getMatchEventLabel(event, state)}</span>;
      break;
  }

  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm',
        isAway ? 'flex-row-reverse text-right' : 'text-left',
      )}
    >
      {scorePill}
      {primaryNode}
      {secondaryNode}
    </div>
  );
}

function TimelineDivider({
  label,
  tag,
  score,
}: {
  label: string;
  tag?: string;
  score?: ScoreSnapshot;
}) {
  return (
    <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
      <span className="flex flex-1 items-center" aria-hidden="true">
        <span className="h-2 w-px bg-[var(--border)]" />
        <span className="h-px flex-1 bg-[var(--border)]" />
      </span>
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <span>{label}</span>
        {tag ? (
          <span className="rounded border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.08em] text-[var(--accent)]">
            {tag}
          </span>
        ) : null}
        {score ? (
          <span className="tabular-nums text-[var(--text)]">
            {score.home} - {score.away}
          </span>
        ) : null}
      </span>
      <span className="flex flex-1 items-center" aria-hidden="true">
        <span className="h-px flex-1 bg-[var(--border)]" />
        <span className="h-2 w-px bg-[var(--border)]" />
      </span>
    </div>
  );
}

export interface MatchTimelineProps {
  match: Match;
  state: GameState;
}

export function MatchTimeline({ match, state }: MatchTimelineProps) {
  const items = buildChronologicalItems(match);

  if (items.length === 0) {
    return <EmptyState title="No events recorded." />;
  }

  return (
    <ol aria-label="Match timeline" className="space-y-1.5">
      {items.map((item) => {
        if (item.kind === 'additional_time') {
          return (
            <li key={item.id} className="flex justify-center py-1.5">
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)]/80 px-3 py-0.5 text-[11px] font-medium tabular-nums text-[var(--muted)]">
                Additional time {item.minutes}
              </span>
            </li>
          );
        }

        if (item.kind === 'period_header') {
          return (
            <li key={item.id} className="flex justify-center pt-0.5 pb-1">
              <span className="inline-flex items-center rounded-md border border-[var(--accent)]/25 bg-[var(--accent)]/[0.08] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                {item.label}
              </span>
            </li>
          );
        }

        if (item.kind === 'divider') {
          return (
            <li key={item.id} className="py-2.5">
              <TimelineDivider label={item.label} tag={item.tag} score={item.score} />
            </li>
          );
        }

        const { event } = item;

        if (NEUTRAL_EVENTS.has(event.type) || (!event.clubId && event.type === 'note')) {
          const shortLabel = getNeutralShortLabel(event.type, getMatchEventLabel(event, state));
          const dividerScore = event.type === 'penalty_shootout_end'
            && match.homePenaltyScore !== null && match.awayPenaltyScore !== null
            ? { home: match.homePenaltyScore, away: match.awayPenaltyScore }
            : event.scoreAfter;
          return (
            <li key={event.id} className="py-2.5">
              <TimelineDivider label={shortLabel} score={dividerScore} />
            </li>
          );
        }

        const isAway = event.clubId === match.awayClubId;
        const side: 'home' | 'away' = isAway ? 'away' : 'home';
        const { Icon, className } = getEventIcon(event.type);
        const isVar = isVarEventType(event.type);

        return (
          <li
            key={event.id}
            data-side={side}
            className="grid grid-cols-1 sm:grid-cols-2"
          >
            <div
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-[var(--surface-2)]/40',
                isAway
                  ? 'flex-row-reverse justify-start sm:col-start-2 sm:pl-4'
                  : 'justify-start sm:col-start-1 sm:pr-4',
                isVar && 'border border-sky-400/20 bg-sky-400/[0.05] px-2.5',
              )}
            >
              <EventMinute event={event} />
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
                <Icon className={cn('h-[18px] w-[18px]', className)} aria-hidden="true" />
              </span>
              <EventRowContent event={event} state={state} isAway={isAway} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
