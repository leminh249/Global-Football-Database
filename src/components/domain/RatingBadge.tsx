import { cn, formatRating } from '../../domain/format';

function toneFor(rating: number): string {
  if (rating >= 8.0) return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
  if (rating >= 7.0) return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  if (rating >= 6.5) return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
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
