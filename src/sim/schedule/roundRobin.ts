import type { ClubId } from '../../domain/types';
import type { Rng } from '../rng';

export interface RoundPair {
  homeClubId: ClubId;
  awayClubId: ClubId;
}

export type Round = RoundPair[];

export function generateRoundRobin(clubIds: ClubId[], rng: Rng): Round[] {
  if (clubIds.length < 2 || clubIds.length % 2 !== 0) {
    throw new Error('Round robin requires an even number of clubs');
  }
  const n = clubIds.length;
  let rotation = rng.shuffle(clubIds);
  const firstHalf: Round[] = [];

  for (let round = 0; round < n - 1; round += 1) {
    const pairs: Round = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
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
