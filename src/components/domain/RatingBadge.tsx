import { cn, formatRating } from '../../domain/format';

/**
 * High-contrast match rating badge modeled after OvrBadge on the [3.0, 10.0] scale:
 * - 9.0–10.0 : Royal blue (#1d4ed8) + white text  (Perfect rating)
 * - 8.0–8.9  : Cyan       (#06b6d4) + dark text
 * - 7.0–7.9  : Green      (#15803d) + white text
 * - 6.5–6.9  : Yellow     (#facc15) + dark text   (Starting rating)
 * - 6.0–6.4  : Orange     (#f97316) + dark text
 * - 3.0–5.9  : Red        (#dc2626) + white text  (Minimal rating 3.0)
 */
function toneFor(rating: number): string {
  const normalized = Math.round(rating * 10) / 10;
  if (normalized >= 9.0) return 'bg-[#1d4ed8] text-white ring-white/15';
  if (normalized >= 8.0) return 'bg-[#06b6d4] text-[#04111a] ring-black/15';
  if (normalized >= 7.0) return 'bg-[#15803d] text-white ring-white/15';
  if (normalized >= 6.5) return 'bg-[#facc15] text-[#09090b] ring-black/15';
  if (normalized >= 6.0) return 'bg-[#f97316] text-[#09090b] ring-black/15';
  return 'bg-[#dc2626] text-white ring-white/15';
}

export interface RatingBadgeProps {
  rating: number;
  size?: 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<RatingBadgeProps['size']>, string> = {
  sm: 'h-6 min-w-10 px-1.5 text-xs',
  md: 'h-7 min-w-11 px-2 text-sm',
};

export function RatingBadge({ rating, size = 'sm', className }: RatingBadgeProps) {
  const formatted = formatRating(rating);
  return (
    <span
      aria-label={`Rating ${formatted}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[5px] font-bold tabular-nums leading-none ring-1 ring-inset',
        SIZE_CLASSES[size],
        toneFor(rating),
        className,
      )}
    >
      {formatted}
    </span>
  );
}
