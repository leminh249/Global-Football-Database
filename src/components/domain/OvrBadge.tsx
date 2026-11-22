import { cn } from '../../domain/format';

/**
 * Square OVR badge with high-contrast background and black/white numerals:
 * - 90+   : Dark blue   (#1d4ed8) + white text
 * - 80-89 : Light blue  (#38bdf8) + dark text
 * - 70-79 : Dark green  (#15803d) + white text
 * - 65-69 : Yellow      (#facc15) + dark text
 * - 60-64 : Orange      (#f97316) + dark text
 * - 1-59  : Red         (#dc2626) + white text
 */
export function getOvrToneClasses(value: number): string {
  const ovr = Math.round(value);
  if (ovr >= 90) return 'bg-[#1d4ed8] text-white ring-white/15';
  if (ovr >= 80) return 'bg-[#38bdf8] text-[#04111a] ring-black/15';
  if (ovr >= 70) return 'bg-[#15803d] text-white ring-white/15';
  if (ovr >= 65) return 'bg-[#facc15] text-[#09090b] ring-black/15';
  if (ovr >= 60) return 'bg-[#f97316] text-[#09090b] ring-black/15';
  return 'bg-[#dc2626] text-white ring-white/15';
}

export interface OvrBadgeProps {
  value: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OvrBadgeProps['size']>, string> = {
  sm: 'h-7 w-7 text-xs',
  md: 'h-8 w-8 text-sm',
  lg: 'h-10 w-10 text-base',
};

export function OvrBadge({ value, size = 'sm', className }: OvrBadgeProps) {
  const ovr = Math.round(value);
  return (
    <span
      aria-label={`OVR ${ovr}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[5px] font-bold tabular-nums leading-none ring-1 ring-inset',
        SIZE_CLASSES[size],
        getOvrToneClasses(ovr),
        className,
      )}
    >
      {ovr}
    </span>
  );
}
