import { cn } from '../../domain/format';

export type FormResult = 'W' | 'D' | 'L';

const TONES: Record<FormResult, string> = {
  W: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  D: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]',
  L: 'border-red-500/30 bg-red-500/10 text-red-300',
};

const LABELS: Record<FormResult, string> = {
  W: 'Win',
  D: 'Draw',
  L: 'Loss',
};

export interface FormBadgeProps {
  result: FormResult;
  className?: string;
}

export function FormBadge({ result, className }: FormBadgeProps) {
  return (
    <span
      aria-label={LABELS[result]}
      className={cn(
        'inline-flex h-6 min-w-6 items-center justify-center rounded border px-1.5 text-[11px] font-bold leading-none',
        TONES[result],
        className,
      )}
    >
      {result}
    </span>
  );
}
