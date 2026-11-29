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

interface CoachTally {
  matches: number;
  wins: number;
  draws: number;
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

function matchOutcome(match: Season['matches'][string], side: 'home' | 'away'): 'W' | 'D' | 'L' {
  if (match.homeScore !== match.awayScore) {
    const sideWon = side === 'home' ? match.homeScore > match.awayScore : match.awayScore > match.homeScore;
    return sideWon ? 'W' : 'L';
  }
  if (match.homePenaltyScore !== null && match.awayPenaltyScore !== null
    && match.homePenaltyScore !== match.awayPenaltyScore) {
    const sideWon = side === 'home'
      ? match.homePenaltyScore > match.awayPenaltyScore
      : match.awayPenaltyScore > match.homePenaltyScore;
    return sideWon ? 'W' : 'L';
  }
  return 'D';
}

export function computeSeasonAwards(state: GameState, season: Season): SeasonAwards {
  const playerTallies = new Map<string, PlayerTally>();
  const coachTallies = new Map<string, CoachTally>();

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
    for (const [coachId, side] of [[match.homeCoachId, 'home'], [match.awayCoachId, 'away']] as const) {
      if (!coachId) continue;
      let tally = coachTallies.get(coachId);
      if (!tally) {
        tally = { matches: 0, wins: 0, draws: 0 };
        coachTallies.set(coachId, tally);
      }
      tally.matches += 1;
      const result = matchOutcome(match, side);
      if (result === 'W') tally.wins += 1;
      else if (result === 'D') tally.draws += 1;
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

  const careerRows = Object.values(state.players)
    .map((player) => {
      const clubGoals = player.clubHistory.reduce((sum, row) => sum + row.goals, 0) + player.seasonStats.goals;
      const clubApps = player.clubHistory.reduce((sum, row) => sum + row.appearances, 0) + player.seasonStats.appearances;
      const intlCaps = player.internationalCaps ?? 0;
      const intlGoals = player.internationalGoals ?? 0;
      return { personId: player.id, clubGoals, clubApps, intlCaps, intlGoals };
    });
  const qualified = careerRows.filter((row) => row.clubGoals >= LEGEND_MIN_CLUB_GOALS
      && row.clubApps >= LEGEND_MIN_CLUB_APPS
      && row.intlCaps >= LEGEND_MIN_INTL_CAPS
      && row.intlGoals >= LEGEND_MIN_INTL_GOALS);
  const contenders = qualified.length === 0;
  const legends = finalize((contenders ? careerRows.filter((row) => row.clubApps > 0 || row.intlCaps > 0) : qualified)
    .map((row) => ({
      personId: row.personId,
      score: row.clubGoals + row.intlGoals,
      detail: `${contenders ? 'Contender · ' : ''}${row.clubApps} club apps · ${row.clubGoals} club goals · ${row.intlCaps} caps · ${row.intlGoals} goals`,
      tie: [],
    })), contenders ? 10 : Number.POSITIVE_INFINITY);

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
    managerOfYear: finalize([...coachTallies.entries()]
      .filter(([personId, tally]) => tally.matches >= AWARD_MIN_APPEARANCES && Boolean(state.staff[personId]))
      .map(([personId, tally]) => ({
        personId,
        score: tally.wins * 3 + tally.draws,
        detail: `${tally.wins} wins · ${tally.draws} draws · ${tally.matches} matches`,
        tie: [tally.wins / tally.matches],
      }))),
    legends: legends,
    legendTopScorer: legends.slice(0, 10),
  };
}
