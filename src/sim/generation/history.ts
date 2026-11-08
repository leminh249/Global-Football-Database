import { POSITION_GROUP } from '../../domain/constants';
import { seasonIdFor } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import type { Club, Player, PlayerClubHistory, Position } from '../../domain/types';
import type { Rng } from '../rng';

const MIN_HISTORY_AGE = 24;
const MAX_HISTORY_ENTRIES = 3;

export function seedPreCareerHistory(
  player: Player,
  clubs: Club[],
  rng: Rng,
  currentSeasonYear: number,
): Player {
  if (clubs.length === 0) {
    return { ...player, clubHistory: [] };
  }

  const age = currentSeasonYear - Number(player.birthDate.slice(0, 4));
  if (!Number.isFinite(age) || age < MIN_HISTORY_AGE) {
    return { ...player, clubHistory: [] };
  }

  const seasonCount = rng.int(0, MAX_HISTORY_ENTRIES);
  const history: PlayerClubHistory[] = [];
  let remainingEntries = MAX_HISTORY_ENTRIES;

  // Allocate from the most recent prior season backwards so the newest season
  // is never dropped. A season may contain two clubs (a mid-season move), but
  // the total stays within the three-entry contract. The result is reversed
  // before returning so the history reads chronologically.
  for (let offset = 1; offset <= seasonCount && remainingEntries > 0; offset += 1) {
    const seasonYear = currentSeasonYear - offset;
    const seasonId = seasonIdFor(seasonYear);
    const clubCount = Math.min(remainingEntries, rng.int(1, 2));
    const seasonClubs = rng.shuffle(clubs).slice(0, clubCount);

    for (const club of seasonClubs) {
      const appearances = rng.int(0, 34);
      const { goals, assists } = statLine(player.position, appearances, rng);
      const avgRating = appearances === 0
        ? 0
        : Math.min(
          8.8,
          Math.max(
            6.1,
            6.6
              + (getOverallRating(player) - 65) * 0.015
              + (goals * 0.35 + assists * 0.25) / appearances,
          ),
        );
      const ratingSum = Math.round(appearances * avgRating * 10) / 10;
      history.push({ seasonId, clubId: club.id, appearances, goals, assists, ratingSum });
    }

    remainingEntries -= clubCount;
  }

  history.reverse();
  return { ...player, clubHistory: history };
}

function statLine(
  position: Position,
  appearances: number,
  rng: Rng,
): { goals: number; assists: number } {
  const group = POSITION_GROUP[position];
  if (group === 'GK') {
    return { goals: 0, assists: rng.int(0, Math.min(2, appearances)) };
  }

  const goalCeiling = group === 'DEF' ? 4 : group === 'MID' ? 12 : 24;
  const assistCeiling = group === 'DEF' ? 6 : group === 'MID' ? 14 : 14;
  return {
    goals: rng.int(0, Math.min(goalCeiling, appearances)),
    assists: rng.int(0, Math.min(assistCeiling, appearances)),
  };
}
