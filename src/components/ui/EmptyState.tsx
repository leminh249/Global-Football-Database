import CircleDot from 'lucide-react/icons/circle-dot';
import type { ReactNode } from 'react';
import { cn } from '../../domain/format';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]/60 px-6 py-16 text-center',
        className,
      )}
    >
      <div
        className="mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent)]"
        aria-hidden="true"
      >
        {icon ?? <CircleDot className="h-5 w-5" />}
      </div>
      <h2 className="text-lg font-semibold tracking-tight text-[var(--text)]">{title}</h2>
      {description ? (
        <p className="mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
