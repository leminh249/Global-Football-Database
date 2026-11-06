import { cn } from '../../domain/format';

export interface PositionBadgeProps {
  position: string;
  className?: string;
}

export function PositionBadge({ position, className }: PositionBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-8 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--muted)]',
        className,
      )}
    >
      {position}
    </span>
  );
}
