import { cn } from '../../domain/format';

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  label?: string;
  className?: string;
}

const BUTTON =
  'inline-flex h-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)]/60 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]';

export function Pagination({
  page,
  pageCount,
  onPageChange,
  label = 'Pagination',
  className,
}: PaginationProps) {
  const safePageCount = Math.max(1, pageCount);
  const safePage = Math.min(safePageCount, Math.max(1, page));

  return (
    <nav
      aria-label={label}
      className={cn('flex flex-wrap items-center justify-between gap-3', className)}
    >
      <button
        type="button"
        onClick={() => onPageChange(safePage - 1)}
        disabled={safePage <= 1}
        className={BUTTON}
      >
        Previous
      </button>
      <span className="text-xs tabular-nums text-[var(--muted)]">
        Page {safePage} of {safePageCount}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(safePage + 1)}
        disabled={safePage >= safePageCount}
        className={BUTTON}
      >
        Next
      </button>
    </nav>
  );
}
