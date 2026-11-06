import { cn } from '../../domain/format';

export interface ProgressBarProps {
  value: number;
  min?: number;
  max?: number;
  label: string;
  className?: string;
}

export function ProgressBar({ value, min = 0, max = 100, label, className }: ProgressBarProps) {
  const safeMax = max > min ? max : min + 1;
  const clamped = Math.min(safeMax, Math.max(min, value));
  const percent = ((clamped - min) / (safeMax - min)) * 100;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
      aria-valuetext={`${Math.round(percent)}%`}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]', className)}
    >
      <div
        className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
