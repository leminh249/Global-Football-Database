import type { Club, ClubStrength, CompetitionId, CompetitionTier } from './types';

const TIER_ALLOWED_STRENGTHS: Record<CompetitionTier, readonly ClubStrength[]> = {
  1: ['strong', 'average', 'weak'],
  2: ['average', 'weak'],
  3: ['weak'],
};

const STRENGTH_RANGES: Record<ClubStrength, readonly [number, number]> = {
  strong: [80, 99],
  average: [55, 79],
  weak: [0, 54],
};

const STRENGTH_DEFAULTS: Record<ClubStrength, number> = {
  strong: 85,
  average: 65,
  weak: 45,
};

export function getClubStrength(club: Pick<Club, 'strength' | 'reputation'>): ClubStrength {
  if (club.strength) {
    return club.strength;
  }
  if (club.reputation >= 80) {
    return 'strong';
  }
  if (club.reputation >= 55) {
    return 'average';
  }
  return 'weak';
}

export function allowedStrengths(tier: CompetitionTier): readonly ClubStrength[] {
  return TIER_ALLOWED_STRENGTHS[tier];
}

export function strengthReputationRange(strength: ClubStrength): readonly [number, number] {
  return STRENGTH_RANGES[strength];
}

export function defaultReputationForStrength(strength: ClubStrength): number {
  return STRENGTH_DEFAULTS[strength];
}

export function applyStrengthChoice(
  club: Pick<Club, 'strength' | 'reputation'>,
  strength: ClubStrength,
): void {
  club.strength = strength;
  const [min, max] = strengthReputationRange(strength);
  club.reputation = Math.max(min, Math.min(max, club.reputation));
}

export function downgradeStrengthForTier(
  club: Pick<Club, 'strength' | 'reputation'>,
  tier: CompetitionTier,
): boolean {
  const current = getClubStrength(club);
  const allowed = allowedStrengths(tier);
  if (allowed.includes(current)) {
    return false;
  }
  const strongestAllowed = allowed[0];
  club.strength = strongestAllowed;
  const [, max] = strengthReputationRange(strongestAllowed);
  club.reputation = Math.min(max, club.reputation);
  return true;
}

export function legalStrengthsForMove(
  currentTier: CompetitionTier,
  targetTier: CompetitionTier,
): readonly ClubStrength[] {
  const currentAllowed = allowedStrengths(currentTier);
  return allowedStrengths(targetTier).filter((s) => currentAllowed.includes(s));
}

export function getProjectedCompetitionId(
  club: Pick<Club, 'competitionId' | 'nextCompetitionId'>,
): CompetitionId {
  return club.nextCompetitionId ?? club.competitionId;
}
