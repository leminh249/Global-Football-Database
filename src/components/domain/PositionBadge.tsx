import { POSITION_GROUP } from '../../domain/constants';
import { cn } from '../../domain/format';
import type { Position } from '../../domain/types';

export interface PositionBadgeProps {
  position: string;
  className?: string;
}

const GROUP_STYLES: Partial<Record<string, string>> = {
  GK: 'border-sky-200 bg-sky-200 text-black',
  DEF: 'border-green-200 bg-green-200 text-black',
  MID: 'border-yellow-300 bg-yellow-300 text-black',
  FWD: 'border-red-500 bg-red-500 text-white',
};

const NEUTRAL_STYLE = 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]';

export function PositionBadge({ position, className }: PositionBadgeProps) {
  const group = POSITION_GROUP[position as Position];
  return (
    <span
      className={cn(
        'inline-flex min-w-8 items-center justify-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide',
        GROUP_STYLES[group] ?? NEUTRAL_STYLE,
        className,
      )}
    >
      {position}
    </span>
  );
}
