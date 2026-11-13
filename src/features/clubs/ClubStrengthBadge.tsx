import { Badge, type BadgeTone } from '../../components/ui';
import { getClubStrength } from '../../domain/clubs';
import type { Club, ClubStrength } from '../../domain/types';

const STRENGTH_TONE: Record<ClubStrength, BadgeTone> = {
  strong: 'success',
  average: 'info',
  weak: 'neutral',
};

const STRENGTH_LABEL: Record<ClubStrength, string> = {
  strong: 'Strong',
  average: 'Average',
  weak: 'Weak',
};

export function ClubStrengthBadge({ club }: { club: Pick<Club, 'strength' | 'reputation'> }) {
  const strength = getClubStrength(club);
  return <Badge tone={STRENGTH_TONE[strength]}>{STRENGTH_LABEL[strength]}</Badge>;
}
