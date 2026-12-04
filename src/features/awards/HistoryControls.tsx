import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { cn } from '../../domain/format';

export interface FilterOption {
  value: string;
  label: string;
}

interface HistoryFilterBarProps {
  seasonValue: string;
  onSeasonChange: (value: string) => void;
  seasonOptions: readonly FilterOption[];
  seasonAllLabel?: string;
  seasonAriaLabel: string;
  competitionValue: string;
  onCompetitionChange: (value: string) => void;
  competitionOptions: readonly FilterOption[];
  competitionAllLabel?: string;
  competitionAriaLabel: string;
  onReset?: () => void;
  className?: string;
}

const COMPACT_SELECT_CLASS =
  'h-8 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs text-[var(--text)] transition-colors hover:border-[var(--accent)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]';

export function HistoryFilterBar({
  seasonValue,
  onSeasonChange,
  seasonOptions,
  seasonAllLabel = 'All seasons',
  seasonAriaLabel,
  competitionValue,
  onCompetitionChange,
  competitionOptions,
  competitionAllLabel = 'All competitions',
  competitionAriaLabel,
  onReset,
  className,
}: HistoryFilterBarProps) {
  const hasActiveFilter = seasonValue !== 'all' || competitionValue !== 'all';
  if (!hasActiveFilter && seasonOptions.length <= 1 && competitionOptions.length <= 1) {
    return null;
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <select
        aria-label={seasonAriaLabel}
        value={seasonValue}
        onChange={(event) => onSeasonChange(event.target.value)}
        className={cn(COMPACT_SELECT_CLASS, 'min-w-[8.5rem] tabular-nums')}
      >
        <option value="all">{seasonAllLabel}</option>
        {seasonOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <select
        aria-label={competitionAriaLabel}
        value={competitionValue}
        onChange={(event) => onCompetitionChange(event.target.value)}
        className={cn(COMPACT_SELECT_CLASS, 'min-w-[10.5rem] max-w-full sm:max-w-60')}
      >
        <option value="all">{competitionAllLabel}</option>
        {competitionOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      {hasActiveFilter && onReset ? (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-2.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </button>
      ) : null}
    </div>
  );
}

interface ShowMoreFooterProps {
  total: number;
  visible: number;
  defaultLimit: number;
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}

export function ShowMoreFooter({
  total,
  visible,
  defaultLimit,
  expanded,
  onToggle,
  className,
}: ShowMoreFooterProps) {
  if (total <= defaultLimit) return null;

  return (
    <div
      className={cn(
        'mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-3',
        className,
      )}
    >
      <span className="text-xs tabular-nums text-[var(--muted)]">
        {expanded ? `Showing all ${total}` : `Showing latest ${visible} of ${total}`}
      </span>
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        {expanded ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            Show recent
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            Show all ({total})
          </>
        )}
      </button>
    </div>
  );
}
