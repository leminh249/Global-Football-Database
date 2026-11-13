import { describe, expect, it } from 'vitest';
import {
  allowedStrengths,
  applyStrengthChoice,
  defaultReputationForStrength,
  downgradeStrengthForTier,
  getClubStrength,
  getProjectedCompetitionId,
  legalStrengthsForMove,
  strengthReputationRange,
} from './clubs';
import type { Club } from './types';

describe('clubs domain helpers', () => {
  describe('getClubStrength', () => {
    it('returns explicit strength when present', () => {
      expect(getClubStrength({ strength: 'strong', reputation: 40 })).toBe('strong');
      expect(getClubStrength({ strength: 'average', reputation: 90 })).toBe('average');
      expect(getClubStrength({ strength: 'weak', reputation: 85 })).toBe('weak');
    });

    it('derives strength from reputation when explicit strength is absent', () => {
      expect(getClubStrength({ reputation: 99 })).toBe('strong');
      expect(getClubStrength({ reputation: 80 })).toBe('strong');
      expect(getClubStrength({ reputation: 79 })).toBe('average');
      expect(getClubStrength({ reputation: 65 })).toBe('average');
      expect(getClubStrength({ reputation: 55 })).toBe('average');
      expect(getClubStrength({ reputation: 54 })).toBe('weak');
      expect(getClubStrength({ reputation: 45 })).toBe('weak');
      expect(getClubStrength({ reputation: 0 })).toBe('weak');
    });
  });

  describe('allowedStrengths', () => {
    it('returns allowed strengths for tier 1', () => {
      expect(allowedStrengths(1)).toEqual(['strong', 'average', 'weak']);
    });

    it('returns allowed strengths for tier 2', () => {
      expect(allowedStrengths(2)).toEqual(['average', 'weak']);
    });

    it('returns allowed strengths for tier 3', () => {
      expect(allowedStrengths(3)).toEqual(['weak']);
    });
  });

  describe('strengthReputationRange', () => {
    it('returns bounds for each strength', () => {
      expect(strengthReputationRange('strong')).toEqual([80, 99]);
      expect(strengthReputationRange('average')).toEqual([55, 79]);
      expect(strengthReputationRange('weak')).toEqual([0, 54]);
    });
  });

  describe('defaultReputationForStrength', () => {
    it('returns default reputations', () => {
      expect(defaultReputationForStrength('strong')).toBe(85);
      expect(defaultReputationForStrength('average')).toBe(65);
      expect(defaultReputationForStrength('weak')).toBe(45);
    });
  });

  describe('applyStrengthChoice', () => {
    it('sets strength and clamps reputation into range', () => {
      const club: Pick<Club, 'strength' | 'reputation'> = { reputation: 90 };
      applyStrengthChoice(club, 'average');
      expect(club.strength).toBe('average');
      expect(club.reputation).toBe(79);

      applyStrengthChoice(club, 'weak');
      expect(club.strength).toBe('weak');
      expect(club.reputation).toBe(54);

      applyStrengthChoice(club, 'strong');
      expect(club.strength).toBe('strong');
      expect(club.reputation).toBe(80);

      const midClub: Pick<Club, 'strength' | 'reputation'> = { reputation: 65 };
      applyStrengthChoice(midClub, 'average');
      expect(midClub.strength).toBe('average');
      expect(midClub.reputation).toBe(65);
    });
  });

  describe('downgradeStrengthForTier', () => {
    it('returns false and does not modify club when strength is already allowed', () => {
      const tier1Club: Pick<Club, 'strength' | 'reputation'> = { strength: 'strong', reputation: 85 };
      expect(downgradeStrengthForTier(tier1Club, 1)).toBe(false);
      expect(tier1Club.strength).toBe('strong');
      expect(tier1Club.reputation).toBe(85);

      const weakInTier2: Pick<Club, 'strength' | 'reputation'> = { strength: 'weak', reputation: 45 };
      expect(downgradeStrengthForTier(weakInTier2, 2)).toBe(false);
      expect(weakInTier2.strength).toBe('weak');
      expect(weakInTier2.reputation).toBe(45);

      const weakInTier1: Pick<Club, 'strength' | 'reputation'> = { strength: 'weak', reputation: 45 };
      expect(downgradeStrengthForTier(weakInTier1, 1)).toBe(false);
      expect(weakInTier1.strength).toBe('weak');
      expect(weakInTier1.reputation).toBe(45);
    });

    it('downgrades strong club to average in tier 2 and clamps reputation', () => {
      const club: Pick<Club, 'strength' | 'reputation'> = { strength: 'strong', reputation: 92 };
      expect(downgradeStrengthForTier(club, 2)).toBe(true);
      expect(club.strength).toBe('average');
      expect(club.reputation).toBe(79);
    });

    it('downgrades derived strong club (no explicit strength) to average in tier 2', () => {
      const club: Pick<Club, 'strength' | 'reputation'> = { reputation: 88 };
      expect(downgradeStrengthForTier(club, 2)).toBe(true);
      expect(club.strength).toBe('average');
      expect(club.reputation).toBe(79);
    });

    it('only caps reputation when downgrading, never raises it', () => {
      const club: Pick<Club, 'strength' | 'reputation'> = { strength: 'strong', reputation: 40 };
      expect(downgradeStrengthForTier(club, 2)).toBe(true);
      expect(club.strength).toBe('average');
      expect(club.reputation).toBe(40);
    });

    it('downgrades strong or average club to weak in tier 3', () => {
      const strongClub: Pick<Club, 'strength' | 'reputation'> = { strength: 'strong', reputation: 90 };
      expect(downgradeStrengthForTier(strongClub, 3)).toBe(true);
      expect(strongClub.strength).toBe('weak');
      expect(strongClub.reputation).toBe(54);

      const avgClub: Pick<Club, 'strength' | 'reputation'> = { strength: 'average', reputation: 68 };
      expect(downgradeStrengthForTier(avgClub, 3)).toBe(true);
      expect(avgClub.strength).toBe('weak');
      expect(avgClub.reputation).toBe(54);
    });
  });

  describe('legalStrengthsForMove', () => {
    it('returns intersection of allowed strengths', () => {
      expect(legalStrengthsForMove(1, 1)).toEqual(['strong', 'average', 'weak']);
      expect(legalStrengthsForMove(1, 2)).toEqual(['average', 'weak']);
      expect(legalStrengthsForMove(2, 1)).toEqual(['average', 'weak']);
      expect(legalStrengthsForMove(1, 3)).toEqual(['weak']);
      expect(legalStrengthsForMove(3, 1)).toEqual(['weak']);
      expect(legalStrengthsForMove(2, 3)).toEqual(['weak']);
      expect(legalStrengthsForMove(3, 2)).toEqual(['weak']);
      expect(legalStrengthsForMove(3, 3)).toEqual(['weak']);
    });

  });

  describe('getProjectedCompetitionId', () => {
    it('returns nextCompetitionId if present, otherwise competitionId', () => {
      expect(getProjectedCompetitionId({ competitionId: 'comp:a', nextCompetitionId: 'comp:b' })).toBe('comp:b');
      expect(getProjectedCompetitionId({ competitionId: 'comp:a' })).toBe('comp:a');
      expect(getProjectedCompetitionId({ competitionId: 'comp:a', nextCompetitionId: undefined })).toBe('comp:a');
    });
  });
});
