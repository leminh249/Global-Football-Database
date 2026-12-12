import { cn } from '../../domain/format';

export interface ProjectLogoProps {
  size?: number | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'vector' | 'raster' | 'crest';
  showText?: boolean;
  className?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg' | 'xl', number> = {
  sm: 24,
  md: 36,
  lg: 48,
  xl: 72,
};

export function ProjectLogo({
  size = 'md',
  variant = 'vector',
  showText = false,
  className,
}: ProjectLogoProps) {
  const pixelSize = typeof size === 'number' ? size : SIZE_MAP[size];

  const getSource = () => {
    switch (variant) {
      case 'raster':
        return '/assets/brand/logo-ball-circle.png';
      case 'crest':
        return '/assets/brand/logo-crest-rounded.png';
      case 'vector':
      default:
        return '/assets/brand/logo.svg';
    }
  };

  const imageElement = (
    <div
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-xl overflow-hidden shadow-md shadow-emerald-950/40 ring-1 ring-emerald-500/30 transition-transform',
        className,
      )}
      style={{ width: pixelSize, height: pixelSize }}
    >
      <img
        src={getSource()}
        alt="Global Football Database Logo"
        width={pixelSize}
        height={pixelSize}
        className="h-full w-full object-contain"
        loading="eager"
        decoding="async"
      />
    </div>
  );

  if (!showText) {
    return imageElement;
  }

  return (
    <div className="flex items-center gap-3">
      {imageElement}
      <div className="project-logo-text min-w-0">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
          Global
        </span>
        <span className="block truncate text-sm font-semibold text-[var(--text)]">
          Football Database
        </span>
      </div>
    </div>
  );
}
