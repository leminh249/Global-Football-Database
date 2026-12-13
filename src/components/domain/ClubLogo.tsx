import { useState } from 'react';
import type { Club } from '../../domain/types';
import { cn, getInitials } from '../../domain/format';
import { getClubLogoSrc, isWhiteSilhouetteLogo } from '../../lib/assets';

export interface ClubLogoProps {
  club: Pick<Club, 'name' | 'shortName' | 'logo' | 'colors'>;
  size?: number;
  className?: string;
}

const SIZE_CLASS_RE = /(?:^|\s)(?:[a-z0-9-]+:)*(?:w|h|size)-/;

export function ClubLogo({ club, size = 24, className }: ClubLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = getClubLogoSrc(club);
  const failed = src !== null && failedSrc === src;
  const name = club.shortName || club.name;
  const hasSizeClass = Boolean(className && SIZE_CLASS_RE.test(className));

  if (!src || failed) {
    return (
      <span
        aria-label={`${club.name} badge`}
        title={club.name}
        style={{
          ...(hasSizeClass ? undefined : { width: size, height: size }),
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
      onError={() => setFailedSrc(src)}
      // Override Tailwind preflight's `img { height: auto }` so crests of any aspect ratio share an equal bounding box.
      style={{
        ...(hasSizeClass ? undefined : { width: size, height: size }),
        ...(isWhiteSilhouetteLogo(src) ? { filter: 'brightness(0) invert(1)' } : undefined),
      }}
      className={cn('shrink-0 rounded-md object-contain', className)}
    />
  );
}
