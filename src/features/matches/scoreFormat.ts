import type { ClubId, Fixture, Match } from '../../domain/types';

export interface FormattedScore {
  score: string;
  suffix: string | null;
  display: string;
}

/**
 * Formats a match or fixture score, appending `AET` for extra-time finishes
 * and `(home–away pens)` when decided by a penalty shootout.
 */
export function formatMatchScore(
  match: Match | null | undefined,
  fixture?: Pick<Fixture, 'status' | 'homeScore' | 'awayScore'>,
): FormattedScore {
  const homeScore = match?.homeScore ?? fixture?.homeScore ?? null;
  const awayScore = match?.awayScore ?? fixture?.awayScore ?? null;
  const completed = Boolean(match) || fixture?.status === 'completed';

  if (!completed || homeScore === null || awayScore === null) {
    return { score: 'vs', suffix: null, display: 'vs' };
  }

  const score = `${homeScore}–${awayScore}`;

  if (match && match.homePenaltyScore !== null && match.awayPenaltyScore !== null) {
    const suffix = `${match.homePenaltyScore}–${match.awayPenaltyScore} pens`;
    return { score, suffix, display: `${score} (${suffix})` };
  }

  if (match && match.duration === 120) {
    return { score, suffix: 'AET', display: `${score} AET` };
  }

  return { score, suffix: null, display: score };
}

export type ClubFixtureOutcome = 'win' | 'draw' | 'loss';

/**
 * Determines a club's outcome (win/draw/loss) for a completed fixture,
 * accounting for penalty shootouts in knockout matches.
 */
export function getClubFixtureOutcome(
  clubId: ClubId,
  fixture: Pick<Fixture, 'status' | 'homeClubId' | 'awayClubId' | 'homeScore' | 'awayScore'>,
  match?: Match | null,
): ClubFixtureOutcome | null {
  const homeScore = match?.homeScore ?? fixture.homeScore;
  const awayScore = match?.awayScore ?? fixture.awayScore;
  if (fixture.status !== 'completed' || homeScore === null || awayScore === null) {
    return null;
  }

  const isHome = fixture.homeClubId === clubId;
  const clubGoals = isHome ? homeScore : awayScore;
  const opponentGoals = isHome ? awayScore : homeScore;

  if (clubGoals > opponentGoals) return 'win';
  if (clubGoals < opponentGoals) return 'loss';

  if (match && match.homePenaltyScore !== null && match.awayPenaltyScore !== null) {
    const clubPens = isHome ? match.homePenaltyScore : match.awayPenaltyScore;
    const oppPens = isHome ? match.awayPenaltyScore : match.homePenaltyScore;
    if (clubPens > oppPens) return 'win';
    if (clubPens < oppPens) return 'loss';
  }

  return 'draw';
}

export function getClubScoreBadgeClasses(outcome: ClubFixtureOutcome): string {
  switch (outcome) {
    case 'win':
      return 'bg-[#15803d] text-white ring-white/15';
    case 'draw':
      return 'bg-[#facc15] text-[#09090b] ring-black/15';
    case 'loss':
      return 'bg-[#dc2626] text-white ring-white/15';
  }
}
