import { POSITION_GROUP } from './constants';
import type { Player, PlayerAttributes, PlayerSeasonStats, Position, Referee, Staff } from './types';

type AttributeKey = keyof Omit<PlayerAttributes, 'potential'>;
type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';

export const OVERALL_WEIGHTS: Record<PositionGroup, Partial<Record<AttributeKey, number>>> = {
  GK: { goalkeeping: 0.75, physical: 0.15, passing: 0.10 },
  DEF: { defending: 0.45, physical: 0.25, pace: 0.15, passing: 0.15 },
  MID: { passing: 0.30, dribbling: 0.25, defending: 0.15, physical: 0.15, shooting: 0.10, pace: 0.05 },
  FWD: { shooting: 0.35, pace: 0.25, dribbling: 0.25, physical: 0.10, passing: 0.05 },
};

/** Maps club reputation (25..99) to EA FC-calibrated 26-man squad average OVR (~35..85). */
export function clubBaseOverall(reputation: number): number {
  return 18 + reputation * 0.68;
}

/** Inverse of clubBaseOverall: maps an individual OVR to the equivalent club reputation level. */
export function expectedReputationForOverall(overall: number): number {
  return (overall - 18) / 0.68;
}

export function getOverallRating(player: Player): number {
  const attr = player.attributes;
  switch (POSITION_GROUP[player.position]) {
    case 'GK':
      return Math.round(
        attr.passing * 0.10 + attr.physical * 0.15 + attr.goalkeeping * 0.75,
      );
    case 'DEF':
      return Math.round(
        attr.pace * 0.15 + attr.passing * 0.15 + attr.defending * 0.45 + attr.physical * 0.25,
      );
    case 'MID':
      return Math.round(
        attr.pace * 0.05
        + attr.shooting * 0.10
        + attr.passing * 0.30
        + attr.dribbling * 0.25
        + attr.defending * 0.15
        + attr.physical * 0.15,
      );
    case 'FWD':
      return Math.round(
        attr.pace * 0.25
        + attr.shooting * 0.35
        + attr.passing * 0.05
        + attr.dribbling * 0.25
        + attr.physical * 0.10,
      );
  }
}

export function getPositionRating(player: Player, position: Position, overall?: number): number {
  const playerOverall = overall ?? getOverallRating(player);
  if (player.position === position) return playerOverall;
  const playerGroup = POSITION_GROUP[player.position];
  const targetGroup = POSITION_GROUP[position];
  const adjacent = (playerGroup === 'DEF' && targetGroup === 'MID')
    || (playerGroup === 'MID' && (targetGroup === 'DEF' || targetGroup === 'FWD'))
    || (playerGroup === 'FWD' && targetGroup === 'MID');
  if (player.secondaryPositions.includes(position)) return Math.round(playerOverall * 0.95);
  if (playerGroup === targetGroup) return Math.round(playerOverall * 0.9);
  if (adjacent) return Math.round(playerOverall * 0.75);
  return Math.round(playerOverall * 0.3);
}

export function getAverageRating(stats: PlayerSeasonStats): number {
  if (stats.appearances === 0) return 0;
  return Math.round((stats.ratingSum / stats.appearances) * 10) / 10;
}

export function getStaffOverallRating(staff: Staff): number {
  const { tactics, motivation, youth, negotiation } = staff.attributes;
  const raw = staff.role === 'head_coach'
    ? tactics * 0.4 + motivation * 0.3 + youth * 0.15 + negotiation * 0.15
    : tactics * 0.3 + motivation * 0.35 + youth * 0.25 + negotiation * 0.1;
  return Math.round(clampRating(raw, 1, 99));
}

export function getRefereeOverallRating(referee: Referee): number {
  const balanceScore = clampRating(100 - Math.abs(referee.strictness - 55) * 1.1, 30, 99);
  const raw = referee.consistency * 0.78 + balanceScore * 0.22;
  return Math.round(clampRating(raw, 1, 99));
}

export interface MatchPlayerRatingInput {
  player: Player;
  minutesPlayed: number;
  duration: number;
  goals: number;
  assists: number;
  penaltyMisses: number;
  yellowCards: number;
  redCards: number;
  teamGoals: number;
  opponentGoals: number;
  teamPossession: number;
  teamXg: number;
  opponentShotsOnTarget: number;
  rngRoll: number;
  isKeeperInMatch?: boolean;
}

const GOAL_WEIGHT_BY_GROUP: Record<PositionGroup, number> = {
  GK: 1.2,
  DEF: 1.15,
  MID: 1.0,
  FWD: 0.85,
};

function clampRating(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Computes a Sofascore-inspired match rating on a [3.0, 10.0] scale.
 * Baseline rating is 6.5 when stepping onto the pitch, adjusted by position-weighted
 * attacking, creative, defensive/goalkeeping, and disciplinary contributions.
 */
export function calculateMatchPlayerRating(input: MatchPlayerRatingInput): number {
  const {
    player,
    minutesPlayed,
    duration,
    goals,
    assists,
    penaltyMisses,
    yellowCards,
    redCards,
    teamGoals,
    opponentGoals,
    teamPossession,
    teamXg,
    opponentShotsOnTarget,
    rngRoll,
    isKeeperInMatch,
  } = input;

  const group: PositionGroup = isKeeperInMatch ? 'GK' : POSITION_GROUP[player.position];
  const fullShare = clampRating(minutesPlayed / Math.max(90, duration), 0.1, 1);
  const involvementScale = clampRating(minutesPlayed / 45, 0.25, 1);

  const goalContribution = goals * GOAL_WEIGHT_BY_GROUP[group];
  const assistContribution = assists * 0.55;
  const penaltyMissDeduction = penaltyMisses * 0.6;

  let defensiveContribution = 0;
  if (group === 'GK' || group === 'DEF') {
    if (minutesPlayed >= 60 && opponentGoals === 0) {
      defensiveContribution += 0.45;
    }
    if (opponentGoals >= 2) {
      defensiveContribution -= (opponentGoals - 1) * 0.18 * fullShare;
    }
  } else if (group === 'MID' && minutesPlayed >= 60 && opponentGoals === 0) {
    defensiveContribution += 0.15;
  }

  let keeperSavesBonus = 0;
  if (group === 'GK') {
    const saves = Math.max(0, opponentShotsOnTarget - opponentGoals);
    keeperSavesBonus = saves * 0.12 * fullShare;
  }

  let playmakingContribution = 0;
  if (group === 'MID' || group === 'FWD') {
    const possessionDelta = (teamPossession - 50) * 0.003;
    const xgBonus = Math.min(teamXg, 3.5) * 0.06;
    playmakingContribution = (possessionDelta + xgBonus) * fullShare;
  }

  const resultBonus = (
    teamGoals > opponentGoals ? 0.25 : teamGoals === opponentGoals ? 0.05 : -0.15
  ) * involvementScale;

  const attributeEdge = (getOverallRating(player) - 68) * 0.006 * involvementScale;
  const formVariance = (rngRoll - 0.5) * 0.65 * clampRating(minutesPlayed / 30, 0.35, 1);

  const effectiveYellows = redCards > 0 ? Math.max(0, yellowCards - 1) : yellowCards;
  const cardDeduction = effectiveYellows * 0.25 + redCards * 1.2;

  const raw = 6.5
    + goalContribution
    + assistContribution
    + defensiveContribution
    + keeperSavesBonus
    + playmakingContribution
    + resultBonus
    + attributeEdge
    + formVariance
    - penaltyMissDeduction
    - cardDeduction;

  return Math.round(clampRating(raw, 3.0, 10.0) * 10) / 10;
}
