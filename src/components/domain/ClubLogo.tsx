import { useState } from 'react';
import type { Club } from '../../domain/types';
import { cn, getInitials } from '../../domain/format';
import { getClubLogoSrc } from '../../lib/assets';

export interface ClubLogoProps {
  club: Pick<Club, 'name' | 'shortName' | 'logo' | 'colors'>;
  size?: number;
  className?: string;
}

export function ClubLogo({ club, size = 24, className }: ClubLogoProps) {
  const [failed, setFailed] = useState(false);
  const src = getClubLogoSrc(club);
  const name = club.shortName || club.name;

  if (!src || failed) {
    return (
      <span
        aria-label={`${club.name} badge`}
        title={club.name}
        style={{
          width: size,
          height: size,
          backgroundColor: club.colors.primary,
          color: club.colors.secondary,
          fontSize: Math.max(9, Math.round(size * 0.34)),
        }}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-md font-bold leading-none',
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
      alt={`${club.name} logo`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('shrink-0 rounded-md object-contain', className)}
    />
  );
}
