import { useState } from 'react';
import type { Competition } from '../../domain/types';
import { cn, getInitials } from '../../domain/format';
import { getCompetitionLogoSrc, isWhiteSilhouetteLogo } from '../../lib/assets';

export interface CompetitionLogoProps {
  competition: Pick<Competition, 'name' | 'shortName' | 'logo'> & Partial<Pick<Competition, 'id'>>;
  size?: number;
  className?: string;
}

export function CompetitionLogo({ competition, size = 28, className }: CompetitionLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = getCompetitionLogoSrc(competition);
  const failed = src !== null && failedSrc === src;
  const name = competition.shortName || competition.name;

  if (!src || failed) {
    return (
      <span
        aria-label={`${competition.name} badge`}
        title={competition.name}
        style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.3)) }}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] font-bold leading-none text-[var(--accent)]',
          className,
        )}
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={`${competition.name} logo`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      style={isWhiteSilhouetteLogo(src) ? { filter: 'brightness(0) invert(1)' } : undefined}
      className={cn(
        'shrink-0 rounded-md object-contain',
        (src === '/assets/competitions/fifa-world-cup.png' || src === '/assets/competitions/fifa-club-world-cup.svg') && 'bg-white p-0.5',
        className,
      )}
    />
  );
}
