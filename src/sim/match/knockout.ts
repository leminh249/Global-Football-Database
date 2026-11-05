import type { ClubId, Match, MatchEvent, Player } from '../../domain/types';
import type { Rng } from '../rng';

export interface KnockoutContext {
  aggregateBefore: { home: number; away: number };
  mustProduceWinner: boolean;
}

export interface PenaltyShootoutInput {
  homeClubId: ClubId;
  awayClubId: ClubId;
  homePlayers: Player[];
  awayPlayers: Player[];
  rng: Rng;
  minute?: number;
}

export interface PenaltyShootoutResult {
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  winnerClubId: ClubId;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function clubDisplayName(clubId: ClubId): string {
  return clubId
    .replace(/^club:/, '')
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function orderedTakers(players: Player[]): Player[] {
  const byShooting = (a: Player, b: Player): number => (
    b.attributes.shooting - a.attributes.shooting
    || b.morale - a.morale
    || a.id.localeCompare(b.id)
  );
  return [
    ...players.filter((player) => player.position !== 'GK').sort(byShooting),
    ...players.filter((player) => player.position === 'GK').sort(byShooting),
  ];
}

function goalkeeperSkill(players: Player[]): number {
  const keepers = players
    .filter((player) => player.position === 'GK')
    .sort((a, b) => b.attributes.goalkeeping - a.attributes.goalkeeping);
  if (keepers.length > 0) return keepers[0].attributes.goalkeeping;
  if (players.length === 0) return 30;
  return Math.max(...players.map((player) => player.attributes.goalkeeping));
}

export function aggregateBeforeSecondLeg(
  firstLeg: Match,
  secondLegHomeClubId: ClubId,
): { home: number; away: number } {
  if (firstLeg.homeClubId === secondLegHomeClubId) {
    return { home: firstLeg.homeScore, away: firstLeg.awayScore };
  }
  return { home: firstLeg.awayScore, away: firstLeg.homeScore };
}

export function shouldPlayExtraTime(aggregate: { home: number; away: number }): boolean {
  return aggregate.home === aggregate.away;
}

export function getMatchWinner(match: Match): ClubId | null {
  if (
    match.homePenaltyScore !== null
    && match.awayPenaltyScore !== null
    && match.homePenaltyScore !== match.awayPenaltyScore
  ) {
    return match.homePenaltyScore > match.awayPenaltyScore ? match.homeClubId : match.awayClubId;
  }
  if (match.homeScore === match.awayScore) return null;
  return match.homeScore > match.awayScore ? match.homeClubId : match.awayClubId;
}

export function simulatePenaltyShootout(input: PenaltyShootoutInput): PenaltyShootoutResult {
  const minute = input.minute ?? 120;
  const homeTakers = orderedTakers(input.homePlayers);
  const awayTakers = orderedTakers(input.awayPlayers);
  const events: MatchEvent[] = [];
  let sequence = 0;
  let kickNumber = 0;
  let homeKicks = 0;
  let awayKicks = 0;
  let homeScore = 0;
  let awayScore = 0;

  const pushEvent = (event: Omit<MatchEvent, 'id'>): void => {
    events.push({
      id: `event:shootout:${input.homeClubId}:${input.awayClubId}:${String(sequence).padStart(4, '0')}`,
      ...event,
    });
    sequence += 1;
  };

  const finish = (): PenaltyShootoutResult => {
    const winnerClubId = homeScore > awayScore ? input.homeClubId : input.awayClubId;
    pushEvent({
      minute,
      type: 'penalty_shootout_end',
      clubId: winnerClubId,
      detail: `${clubDisplayName(winnerClubId)} win ${homeScore}-${awayScore} on penalties`,
      shootoutKick: kickNumber,
    });
    return { homeScore, awayScore, events, winnerClubId };
  };

  // A side with nobody left to kick is a pathological edge case; resolve it
  // with a seeded coin toss rather than throwing away the tie.
  if (homeTakers.length === 0 || awayTakers.length === 0) {
    if (input.rng.chance(0.5)) {
      homeScore = 1;
    } else {
      awayScore = 1;
    }
    return finish();
  }

  const takeKick = (side: 'home' | 'away'): void => {
    const takers = side === 'home' ? homeTakers : awayTakers;
    const kicksTaken = side === 'home' ? homeKicks : awayKicks;
    const taker = takers[kicksTaken % takers.length];
    const opponents = side === 'home' ? input.awayPlayers : input.homePlayers;
    const probability = clamp(
      0.55
        + taker.attributes.shooting / 500
        - goalkeeperSkill(opponents) / 600
        + taker.morale / 1200,
      0.35,
      0.92,
    );
    const scored = input.rng.chance(probability);
    if (scored) {
      if (side === 'home') homeScore += 1;
      else awayScore += 1;
    }
    if (side === 'home') homeKicks += 1;
    else awayKicks += 1;
    kickNumber += 1;
    pushEvent({
      minute,
      type: scored ? 'penalty_shootout_goal' : 'penalty_shootout_miss',
      clubId: side === 'home' ? input.homeClubId : input.awayClubId,
      playerId: taker.id,
      detail: scored ? 'Scored' : 'Missed',
      shootoutKick: kickNumber,
    });
  };

  while (true) {
    if (homeKicks < 5 || awayKicks < 5) {
      if (homeKicks <= awayKicks) takeKick('home');
      else takeKick('away');

      const homeRemaining = Math.max(0, 5 - homeKicks);
      const awayRemaining = Math.max(0, 5 - awayKicks);
      if (homeScore > awayScore + awayRemaining) return finish();
      if (awayScore > homeScore + homeRemaining) return finish();
      continue;
    }

    // Sudden death: one kick each per round; both must kick before the round
    // can be decided.
    takeKick('home');
    takeKick('away');
    if (homeScore !== awayScore) return finish();
  }
}
