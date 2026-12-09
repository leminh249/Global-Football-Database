import ChevronDown from 'lucide-react/icons/chevron-down';
import ChevronUp from 'lucide-react/icons/chevron-up';
import RotateCcw from 'lucide-react/icons/rotate-ccw';
import { useMemo } from 'react';
import { Combobox, type ComboboxOption } from '../../components/ui';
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

function seasonKeywordsFor(label: string): string[] {
  const match = /^(\d{4})\/(\d{2})$/.exec(label);
  if (!match) return [];
  const start = Number(match[1]);
  return [String(start), String(start + 1)];
}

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

  const seasonComboboxOptions: ComboboxOption[] = useMemo(
    () => seasonOptions.map((opt) => ({
      value: opt.value,
      label: opt.label,
      keywords: seasonKeywordsFor(opt.label),
    })),
    [seasonOptions],
  );

  const competitionComboboxOptions: ComboboxOption[] = useMemo(
    () => competitionOptions.map((opt) => ({
      value: opt.value,
      label: opt.label,
    })),
    [competitionOptions],
  );

  if (!hasActiveFilter && seasonOptions.length <= 1 && competitionOptions.length <= 1) {
    return null;
  }

  const seasonPlaceholder = seasonAllLabel === 'All years' ? 'Search year...' : 'Search season...';

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <div className="w-40">
        <Combobox
          label={seasonAriaLabel}
          hideLabel
          value={seasonValue}
          onChange={onSeasonChange}
          options={seasonComboboxOptions}
          allOptionLabel={seasonAllLabel}
          allOptionValue="all"
          placeholder={seasonPlaceholder}
          className="h-8 text-xs tabular-nums"
        />
      </div>

      <div className="w-52 sm:w-56">
        <Combobox
          label={competitionAriaLabel}
          hideLabel
          value={competitionValue}
          onChange={onCompetitionChange}
          options={competitionComboboxOptions}
          allOptionLabel={competitionAllLabel}
          allOptionValue="all"
          placeholder="Search competition..."
          className="h-8 text-xs"
        />
      </div>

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
