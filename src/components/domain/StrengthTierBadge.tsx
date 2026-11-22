import { cn } from '../../domain/format';
import type { NationalTeamStrengthTier } from '../../domain/types';

export interface StrengthTierBadgeProps {
  tier: NationalTeamStrengthTier;
  className?: string;
}

const STYLES: Record<NationalTeamStrengthTier, { label: string; classes: string }> = {
  strong: {
    label: 'Strong',
    classes: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  average: {
    label: 'Average',
    classes: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  weak: {
    label: 'Weak',
    classes: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-300',
  },
};

export function StrengthTierBadge({ tier, className }: StrengthTierBadgeProps) {
  const meta = STYLES[tier];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wide',
        meta.classes,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
