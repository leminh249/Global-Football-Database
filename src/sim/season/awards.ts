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

function compareRanked(a: Ranked, b: Ranked): number {
  return b.score - a.score || compareDesc(b.tie, a.tie) || a.personId.localeCompare(b.personId);
}

function finalize(rows: Ranked[], limit = 10): AwardEntry[] {
  if (!Number.isFinite(limit) || rows.length <= limit) {
    return rows
      .sort(compareRanked)
      .slice(0, limit)
      .map(({ personId, score, detail }) => ({ personId, score, detail }));
  }
  const top: Ranked[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const candidate = rows[i];
    if (top.length === limit && compareRanked(candidate, top[limit - 1]) >= 0) continue;
    let pos = top.length;
    while (pos > 0 && compareRanked(candidate, top[pos - 1]) < 0) pos -= 1;
    top.splice(pos, 0, candidate);
    if (top.length > limit) top.pop();
  }
  return top.map(({ personId, score, detail }) => ({ personId, score, detail }));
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

interface AwardsTallyCache {
  seenMatches: Map<string, Season['matches'][string]>;
  playerTallies: Map<string, PlayerTally>;
  coachTallies: Map<string, CoachTally>;
}

const awardsTallyCache = new WeakMap<Season, AwardsTallyCache>();

export function clearAwardsTallyCache(season: Season): void {
  awardsTallyCache.delete(season);
}

function tallyMatch(
  match: Season['matches'][string],
  playerTallies: Map<string, PlayerTally>,
  coachTallies: Map<string, CoachTally>,
): void {
  for (const playerId in match.playerRatings) {
    const tally = playerTally(playerTallies, playerId);
    tally.apps += 1;
    tally.ratingSum += match.playerRatings[playerId];
  }
  for (const event of match.events) {
    if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
    if (event.playerId) playerTally(playerTallies, event.playerId).goals += 1;
    if (event.relatedPlayerId) playerTally(playerTallies, event.relatedPlayerId).assists += 1;
  }
  const homeCoachId = match.homeCoachId;
  if (homeCoachId) {
    let tally = coachTallies.get(homeCoachId);
    if (!tally) {
      tally = { matches: 0, wins: 0, draws: 0 };
      coachTallies.set(homeCoachId, tally);
    }
    tally.matches += 1;
    const result = matchOutcome(match, 'home');
    if (result === 'W') tally.wins += 1;
    else if (result === 'D') tally.draws += 1;
  }
  const awayCoachId = match.awayCoachId;
  if (awayCoachId) {
    let tally = coachTallies.get(awayCoachId);
    if (!tally) {
      tally = { matches: 0, wins: 0, draws: 0 };
      coachTallies.set(awayCoachId, tally);
    }
    tally.matches += 1;
    const result = matchOutcome(match, 'away');
    if (result === 'W') tally.wins += 1;
    else if (result === 'D') tally.draws += 1;
  }
}

export function computeSeasonAwards(state: GameState, season: Season): SeasonAwards {
  let cache = awardsTallyCache.get(season);
  if (cache) {
    const prevSize = cache.seenMatches.size;
    let reused = 0;
    const newlyAdded: Array<[string, Season['matches'][string]]> = [];
    for (const matchId in season.matches) {
      const match = season.matches[matchId];
      if (cache.seenMatches.get(matchId) === match) {
        reused += 1;
      } else {
        newlyAdded.push([matchId, match]);
      }
    }
    if (reused === prevSize) {
      for (let i = 0; i < newlyAdded.length; i += 1) {
        const [matchId, match] = newlyAdded[i];
        tallyMatch(match, cache.playerTallies, cache.coachTallies);
        cache.seenMatches.set(matchId, match);
      }
    } else {
      cache = undefined;
    }
  }
  if (!cache) {
    const seenMatches = new Map<string, Season['matches'][string]>();
    const playerTallies = new Map<string, PlayerTally>();
    const coachTallies = new Map<string, CoachTally>();
    for (const matchId in season.matches) {
      const match = season.matches[matchId];
      tallyMatch(match, playerTallies, coachTallies);
      seenMatches.set(matchId, match);
    }
    cache = { seenMatches, playerTallies, coachTallies };
    awardsTallyCache.set(season, cache);
  }
  const { playerTallies, coachTallies } = cache;

  const eligible: Array<{ personId: string; tally: PlayerTally }> = [];
  for (const [personId, tally] of playerTallies) {
    if (tally.apps >= AWARD_MIN_APPEARANCES && state.players[personId]) {
      eligible.push({ personId, tally });
    }
  }

  const topRatingAwards = (rows: typeof eligible): AwardEntry[] => {
    const top: Array<{ personId: string; score: number; tally: PlayerTally }> = [];
    const cmp = (
      a: { personId: string; score: number; tally: PlayerTally },
      b: { personId: string; score: number; tally: PlayerTally },
    ) => (
      b.score - a.score
      || b.tally.goals - a.tally.goals
      || b.tally.assists - a.tally.assists
      || a.personId.localeCompare(b.personId)
    );
    for (let i = 0; i < rows.length; i += 1) {
      const { personId, tally } = rows[i];
      const score = averageRating(tally);
      if (top.length === 10) {
        const worst = top[9];
        if (score < worst.score) continue;
        if (score === worst.score && tally.goals < worst.tally.goals) continue;
        if (score === worst.score && tally.goals === worst.tally.goals && tally.assists < worst.tally.assists) continue;
      }
      const entry = { personId, score, tally };
      let pos = top.length;
      while (pos > 0 && cmp(entry, top[pos - 1]) < 0) pos -= 1;
      if (pos < 10) {
        top.splice(pos, 0, entry);
        if (top.length > 10) top.pop();
      }
    }
    return top.map(({ personId, score, tally }) => ({
      personId,
      score,
      detail: `${score.toFixed(2)} avg rating · ${tally.goals} goals · ${tally.assists} assists`,
    }));
  };

  interface CareerRow {
    personId: string;
    score: number;
    clubGoals: number;
    clubApps: number;
    intlCaps: number;
    intlGoals: number;
  }
  const qualified: CareerRow[] = [];
  const topContenders: CareerRow[] = [];
  const compareCareer = (a: CareerRow, b: CareerRow) => b.score - a.score || a.personId.localeCompare(b.personId);

  for (const id in state.players) {
    const player = state.players[id];
    let clubGoals = player.seasonStats.goals;
    let clubApps = player.seasonStats.appearances;
    for (let i = 0; i < player.clubHistory.length; i += 1) {
      clubGoals += player.clubHistory[i].goals;
      clubApps += player.clubHistory[i].appearances;
    }
    const intlCaps = player.internationalCaps ?? 0;
    const intlGoals = player.internationalGoals ?? 0;
    if (clubApps === 0 && intlCaps === 0) continue;
    const score = clubGoals + intlGoals;
    if (
      clubGoals >= LEGEND_MIN_CLUB_GOALS
      && clubApps >= LEGEND_MIN_CLUB_APPS
      && intlCaps >= LEGEND_MIN_INTL_CAPS
      && intlGoals >= LEGEND_MIN_INTL_GOALS
    ) {
      qualified.push({ personId: player.id, score, clubGoals, clubApps, intlCaps, intlGoals });
    } else if (qualified.length === 0) {
      if (topContenders.length === 10 && score < topContenders[9].score) continue;
      const row: CareerRow = { personId: player.id, score, clubGoals, clubApps, intlCaps, intlGoals };
      let pos = topContenders.length;
      while (pos > 0 && compareCareer(row, topContenders[pos - 1]) < 0) pos -= 1;
      if (pos < 10) {
        topContenders.splice(pos, 0, row);
        if (topContenders.length > 10) topContenders.pop();
      }
    }
  }
  const contenders = qualified.length === 0;
  const legendSource = contenders ? topContenders : qualified.sort(compareCareer);
  const legends: AwardEntry[] = legendSource.map((row) => ({
    personId: row.personId,
    score: row.score,
    detail: `${contenders ? 'Contender · ' : ''}${row.clubApps} club apps · ${row.clubGoals} club goals · ${row.intlCaps} caps · ${row.intlGoals} goals`,
  }));

  const youngDate = `${season.year}-01-01`;
  const youngEligible: typeof eligible = [];
  const gkEligible: typeof eligible = [];
  const topBoot: Array<{ personId: string; tally: PlayerTally }> = [];
  const cmpBoot = (
    a: { personId: string; tally: PlayerTally },
    b: { personId: string; tally: PlayerTally },
  ) => b.tally.goals - a.tally.goals || b.tally.assists - a.tally.assists || a.personId.localeCompare(b.personId);

  for (let i = 0; i < eligible.length; i += 1) {
    const entry = eligible[i];
    const player = state.players[entry.personId];
    if (player.position === 'GK') gkEligible.push(entry);
    if (getAge(player.birthDate, youngDate) <= 21) youngEligible.push(entry);
    if (topBoot.length < 10 || entry.tally.goals >= topBoot[9].tally.goals) {
      let pos = topBoot.length;
      while (pos > 0 && cmpBoot(entry, topBoot[pos - 1]) < 0) pos -= 1;
      if (pos < 10) {
        topBoot.splice(pos, 0, entry);
        if (topBoot.length > 10) topBoot.pop();
      }
    }
  }

  return {
    seasonId: season.id,
    year: season.year,
    ballonDor: topRatingAwards(eligible),
    goldenBoot: topBoot.map(({ personId, tally }) => ({
      personId,
      score: tally.goals,
      detail: `${tally.goals} goals · ${tally.assists} assists`,
    })),
    youngPlayer: topRatingAwards(youngEligible),
    bestGoalkeeper: topRatingAwards(gkEligible),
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
