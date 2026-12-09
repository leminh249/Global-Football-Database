import { cn } from '../../domain/format';
import { getOvrToneClasses } from './ovrToneClasses';

export interface OvrBadgeProps {
  value: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OvrBadgeProps['size']>, string> = {
  sm: 'h-7 w-7 text-xs',
  md: 'h-8 w-8 text-sm',
  lg: 'h-10 w-10 text-base',
};

export function OvrBadge({ value, size = 'sm', className }: OvrBadgeProps) {
  const ovr = Math.round(value);
  return (
    <span
      aria-label={`OVR ${ovr}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[5px] font-bold tabular-nums leading-none ring-1 ring-inset',
        SIZE_CLASSES[size],
        getOvrToneClasses(ovr),
        className,
      )}
    >
      {ovr}
    </span>
  );
}
