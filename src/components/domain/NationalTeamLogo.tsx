import { useState } from 'react';
import { cn } from '../../domain/format';
import type { Country, NationalTeamTier } from '../../domain/types';
import { getFlagUrl } from '../../lib/assets';

export interface NationalTeamLogoProps {
  country?: Pick<Country, 'name' | 'flagCode' | 'code'>;
  tier?: NationalTeamTier;
  size?: 20 | 24 | 28 | 36 | 40 | 48 | 56 | 64;
  className?: string;
}

function flagWidthForSize(size: number): 40 | 80 | 160 {
  if (size <= 24) return 40;
  if (size <= 48) return 80;
  return 160;
}

export function NationalTeamLogo({
  country,
  tier = 'senior',
  size = 28,
  className,
}: NationalTeamLogoProps) {
  const [failed, setFailed] = useState(false);
  const label = country ? (tier === 'u20' ? `${country.name} U20` : country.name) : 'National Team';
  const code = (country?.flagCode || country?.code || 'NT').toUpperCase();
  const width = flagWidthForSize(size);
  const height = Math.round(size * 0.72);

  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height }}
      title={label}
    >
      {country?.flagCode && !failed ? (
        <img
          src={getFlagUrl(country.flagCode, width)}
          alt={label}
          width={size}
          height={height}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full rounded-[4px] object-cover ring-1 ring-white/15 shadow-xs"
        />
      ) : (
        <span className="inline-flex h-full w-full items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface-2)] text-[9px] font-bold tracking-wider text-[var(--muted)]">
          {code.slice(0, 3)}
        </span>
      )}
      {tier === 'u20' ? (
        <span className="absolute -bottom-1 -right-1 rounded bg-[var(--accent)] px-1 py-[1px] text-[8px] font-bold leading-none text-white shadow">
          U20
        </span>
      ) : null}
    </span>
  );
}
