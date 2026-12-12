import type { ReactNode } from 'react';
import { cn } from '../../domain/format';

export interface CardProps {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, actions, children, className }: CardProps) {
  return (
    <section className={cn('ui-card rounded-xl border border-[var(--border)] bg-[var(--surface)]', className)}>
      {title || actions ? (
        <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          {title ? <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2> : <span />}
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className="ui-card-body p-5">{children}</div>
    </section>
  );
}
