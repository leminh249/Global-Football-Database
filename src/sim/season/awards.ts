import { getAge } from '../../domain/format';
import type { AwardEntry, GameState, Season, SeasonAwards } from '../../domain/types';

export const AWARD_MIN_APPEARANCES = 10;
export const LEGEND_MIN_CLUB_GOALS = 100;
export const LEGEND_MIN_CLUB_APPS = 200;
export const LEGEND_MIN_INTL_CAPS = 20;
export const LEGEND_MIN_INTL_GOALS = 10;

interface PlayerTally {
  apps: number;
  ratingSum: number;
  goals: number;
  assists: number;
}

interface Ranked {
  personId: string;
  score: number;
  detail: string;
  tie: number[];
}

function playerTally(map: Map<string, PlayerTally>, id: string): PlayerTally {
  let entry = map.get(id);
  if (!entry) {
    entry = { apps: 0, ratingSum: 0, goals: 0, assists: 0 };
    map.set(id, entry);
  }
  return entry;
}

function compareDesc(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return a.length - b.length;
}

function finalize(rows: Ranked[], limit = 10): AwardEntry[] {
  return rows
    .sort((a, b) => b.score - a.score || compareDesc(b.tie, a.tie) || a.personId.localeCompare(b.personId))
    .slice(0, limit)
    .map(({ personId, score, detail }) => ({ personId, score, detail }));
}

function averageRating(tally: PlayerTally): number {
  return Math.round((tally.ratingSum / tally.apps) * 100) / 100;
}

export function computeSeasonAwards(state: GameState, season: Season): SeasonAwards {
  const playerTallies = new Map<string, PlayerTally>();

  for (const match of Object.values(season.matches)) {
    for (const [playerId, rating] of Object.entries(match.playerRatings)) {
      const tally = playerTally(playerTallies, playerId);
      tally.apps += 1;
      tally.ratingSum += rating;
    }
    for (const event of match.events) {
      if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
      if (event.playerId) playerTally(playerTallies, event.playerId).goals += 1;
      if (event.relatedPlayerId) playerTally(playerTallies, event.relatedPlayerId).assists += 1;
    }
  }

  const eligible = [...playerTallies.entries()]
    .filter(([personId, tally]) => tally.apps >= AWARD_MIN_APPEARANCES && Boolean(state.players[personId]))
    .map(([personId, tally]) => ({ personId, tally }));

  const ratingRows = (rows: typeof eligible): Ranked[] => rows.map(({ personId, tally }) => {
    const score = averageRating(tally);
    return {
      personId,
      score,
      detail: `${score.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
      tie: [tally.goals, tally.assists],
    };
  });

  return {
    seasonId: season.id,
    year: season.year,
    ballonDor: finalize(ratingRows(eligible)),
    goldenBoot: finalize(eligible.map(({ personId, tally }) => ({
      personId,
      score: tally.goals,
      detail: `${tally.goals} goals · ${tally.assists} assists`,
      tie: [tally.assists],
    }))),
    youngPlayer: finalize(ratingRows(eligible.filter(({ personId }) => (
      getAge(state.players[personId].birthDate, `${season.year}-01-01`) <= 21
    )))),
    bestGoalkeeper: finalize(ratingRows(eligible.filter(({ personId }) => (
      state.players[personId].position === 'GK'
    )))),
    managerOfYear: [],
    legends: [],
    legendTopScorer: [],
  };
}
