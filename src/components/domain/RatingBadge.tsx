import { cn, formatRating } from '../../domain/format';

function toneFor(rating: number): string {
  if (rating >= 7.5) return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  if (rating >= 6.5) return 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]';
  return 'border-red-500/30 bg-red-500/10 text-red-300';
}

export interface RatingBadgeProps {
  rating: number;
  className?: string;
}

export function RatingBadge({ rating, className }: RatingBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-10 items-center justify-center rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
        toneFor(rating),
        className,
      )}
    >
      {formatRating(rating)}
    </span>
  );
}
