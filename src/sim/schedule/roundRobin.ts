import type { ClubId } from '../../domain/types';
import type { Rng } from '../rng';

export interface RoundPair {
  homeClubId: ClubId;
  awayClubId: ClubId;
}

export type Round = RoundPair[];

export function generateRoundRobin(clubIds: ClubId[], rng: Rng): Round[] {
  if (clubIds.length < 2) {
    throw new Error('Round robin requires at least 2 clubs');
  }
  const shuffled = rng.shuffle(clubIds);
  let rotation: Array<ClubId | null> = shuffled.length % 2 === 0 ? shuffled : [...shuffled, null];
  const n = rotation.length;
  const firstHalf: Round[] = [];

  for (let round = 0; round < n - 1; round += 1) {
    const pairs: Round = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      if (a === null || b === null) continue;
      pairs.push((round + i) % 2 === 0
        ? { homeClubId: a, awayClubId: b }
        : { homeClubId: b, awayClubId: a });
    }
    firstHalf.push(pairs);
    rotation = [rotation[0], rotation[n - 1], ...rotation.slice(1, n - 1)];
  }

  const secondHalf = firstHalf.map((round) => round.map((pair) => ({
    homeClubId: pair.awayClubId,
    awayClubId: pair.homeClubId,
  })));

  return [...firstHalf, ...secondHalf];
}
