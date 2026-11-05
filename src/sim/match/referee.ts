import type { Referee } from '../../domain/types';
import type { Rng } from '../rng';

export function selectReferee(referees: Referee[], rng: Rng): Referee {
  if (referees.length === 0) throw new Error('No referees available');
  return rng.weighted(referees.map((referee) => ({
    value: referee,
    weight: 1 + (referee.consistency - 40) / 55,
  })));
}
