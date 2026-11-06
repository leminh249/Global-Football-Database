import { useState } from 'react';
import type { Country } from '../../domain/types';
import { getFlagUrl } from '../../lib/assets';
import { cn } from '../../domain/format';

export interface FlagProps {
  country: Pick<Country, 'name' | 'flagCode'>;
  width?: 20 | 40 | 80;
  className?: string;
}

export function Flag({ country, width = 80, className }: FlagProps) {
  const [failed, setFailed] = useState(false);

  if (!country.flagCode || failed) {
    return (
      <span
        title={country.name}
        className={cn(
          'inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--muted)]',
          className,
        )}
      >
        {country.flagCode ? country.flagCode.toUpperCase() : country.name}
      </span>
    );
  }

  return (
    <img
      src={getFlagUrl(country.flagCode, width)}
      alt={country.name}
      width={width}
      height={Math.round(width * 0.7)}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('inline-block rounded-sm object-cover ring-1 ring-white/10', className)}
    />
  );
}
