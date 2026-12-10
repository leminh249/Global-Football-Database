import { describe, expect, it } from 'vitest';
import type { Match, Player, Season, Staff } from '../../domain/types';
import { makeGameState, makeMatch, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { clearAwardsTallyCache, computeSeasonAwards } from './awards';
import { advanceOffseasonWeek } from './offseason';

function seasonWith(matches: Match[]): Season {
  return makeSeason({
    id: 'season:2025-26',
    year: 2025,
    matches: Object.fromEntries(matches.map((match) => [match.id, match])),
  });
}

function matchAt(index: number, ratings: Record<string, number>, events: Match['events'] = []): Match {
  return makeMatch({ id: `match:${index}`, playerRatings: ratings, events });
}

function gameFor(players: Player[], season: Season, staff: Staff[] = []) {
  return makeGameState({
    players: Object.fromEntries(players.map((player) => [player.id, player])),
    staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function goalBy(id: string): Match['events'][number] {
  return { id: `event:${id}`, minute: 12, type: 'goal', playerId: id };
}

describe('computeSeasonAwards', () => {
  it('returns seven empty lists for a season with no matches', () => {
    const season = seasonWith([]);
    expect(computeSeasonAwards(gameFor([], season), season)).toEqual({
      seasonId: season.id,
      year: 2025,
      ballonDor: [],
      goldenBoot: [],
      youngPlayer: [],
      bestGoalkeeper: [],
      managerOfYear: [],
      legends: [],
      legendTopScorer: [],
    });
  });

  it('ranks by average rating, enforces the 10-match floor, and breaks ties by goals', () => {
    const a = makePlayer({ id: 'player:a', displayName: 'Alpha', birthDate: '1995-01-01', position: 'ST' });
    const b = makePlayer({ id: 'player:b', displayName: 'Bravo', birthDate: '1995-01-01', position: 'ST' });
    const oneMatch = makePlayer({ id: 'player:c', displayName: 'Charlie', birthDate: '2004-01-01', position: 'ST' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { 'player:a': 8, 'player:b': 8 }, i < 3 ? [goalBy(a.id)] : []));
    matches.push(matchAt(99, { 'player:a': 8, 'player:c': 10 }));
    const season = seasonWith(matches);

    const awards = computeSeasonAwards(gameFor([a, b, oneMatch], season), season);
    expect(awards.ballonDor[0].personId).toBe(a.id);
    expect(awards.ballonDor[0].score).toBe(8);
    expect(awards.ballonDor.map((entry) => entry.personId)).not.toContain(oneMatch.id);
    expect(awards.goldenBoot[0].personId).toBe(a.id);
  });

  it('counts only goal and penalty_goal events for the Golden Boot', () => {
    const striker = makePlayer({ id: 'player:striker', birthDate: '1995-01-01' });
    const other = makePlayer({ id: 'player:other', birthDate: '1995-01-01' });
    const events: Match['events'] = [
      { id: 'e1', minute: 10, type: 'own_goal', playerId: striker.id },
      { id: 'e2', minute: 20, type: 'penalty_shootout_goal', playerId: striker.id },
      goalBy(other.id),
    ];
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [striker.id]: 7, [other.id]: 7 }, events));
    const season = seasonWith(matches);
    const awards = computeSeasonAwards(gameFor([striker, other], season), season);
    expect(awards.goldenBoot[0].personId).toBe(other.id);
    expect(awards.goldenBoot[0].score).toBe(10);
  });

  it('limits Young Player to players aged 21 or under on January 1', () => {
    const veteran = makePlayer({ id: 'player:old', birthDate: '1995-01-01' });
    const youngster = makePlayer({ id: 'player:young', birthDate: '2004-01-01' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [veteran.id]: 7, [youngster.id]: 9 }));
    const season = seasonWith(matches);
    const awards = computeSeasonAwards(gameFor([veteran, youngster], season), season);
    expect(awards.youngPlayer.map((entry) => entry.personId)).toEqual([youngster.id]);
  });

  it('restricts Best Goalkeeper to GK players', () => {
    const keeper = makePlayer({ id: 'player:gk', birthDate: '1995-01-01', position: 'GK' });
    const striker = makePlayer({ id: 'player:st', birthDate: '1995-01-01', position: 'ST' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [keeper.id]: 8, [striker.id]: 9 }));
    const season = seasonWith(matches);
    const awards = computeSeasonAwards(gameFor([keeper, striker], season), season);
    expect(awards.bestGoalkeeper.map((entry) => entry.personId)).toEqual([keeper.id]);
  });

  it('ranks managers by points with shootouts resolved and a 10-match floor', () => {
    const coach = makeStaff({ id: 'staff:a', role: 'head_coach' });
    const rival = makeStaff({ id: 'staff:b', role: 'head_coach' });
    const bench = makeStaff({ id: 'staff:bench', role: 'assistant' });
    const matches = Array.from({ length: 10 }, (_, i) => (i === 9
      ? makeMatch({
        id: `match:${i}`,
        homeCoachId: coach.id,
        awayCoachId: rival.id,
        homeScore: 1,
        awayScore: 1,
        homePenaltyScore: 5,
        awayPenaltyScore: 4,
      })
      : makeMatch({
        id: `match:${i}`,
        homeCoachId: coach.id,
        awayCoachId: rival.id,
        homeScore: 2,
        awayScore: 0,
      })));
    matches.push(makeMatch({ id: 'match:bench', homeCoachId: bench.id, awayCoachId: rival.id }));
    const season = seasonWith(matches);

    const awards = computeSeasonAwards(gameFor([], season, [coach, rival, bench]), season);
    expect(awards.managerOfYear[0].personId).toBe(coach.id);
    expect(awards.managerOfYear[0].score).toBe(30);
    expect(awards.managerOfYear.map((entry) => entry.personId)).not.toContain(bench.id);
  });

  it('awards Legendary only to players meeting all four lifetime thresholds', () => {
    const legend = makePlayer({
      id: 'player:legend',
      birthDate: '1985-01-01',
      clubHistory: [{ seasonId: 'season:2024-25', clubId: 'club:eng-arsenal', appearances: 200, goals: 100, assists: 0 }],
      internationalCaps: 20,
      internationalGoals: 10,
    });
    const nearly = makePlayer({
      id: 'player:nearly',
      birthDate: '1985-01-01',
      clubHistory: [{ seasonId: 'season:2024-25', clubId: 'club:eng-arsenal', appearances: 200, goals: 99, assists: 0 }],
      internationalCaps: 20,
      internationalGoals: 10,
    });
    const season = seasonWith([]);
    const awards = computeSeasonAwards(gameFor([legend, nearly], season), season);

    expect(awards.legends.map((entry) => entry.personId)).toEqual([legend.id]);
    expect(awards.legendTopScorer[0].personId).toBe(legend.id);
    expect(awards.legendTopScorer[0].score).toBe(110);
  });

  it('produces identical results for repeated calls with the same state', () => {
    const player = makePlayer({ id: 'player:a', birthDate: '1995-01-01' });
    const season = seasonWith([matchAt(0, { [player.id]: 8 })]);
    const game = gameFor([player], season);
    expect(computeSeasonAwards(game, season)).toEqual(computeSeasonAwards(game, season));
  });

  it('shows first-season career contenders when nobody qualifies as a legend yet', () => {
    const a = makePlayer({ id: 'player:a' });
    const b = makePlayer({ id: 'player:b' });
    a.seasonStats = { ...a.seasonStats, appearances: 34, goals: 25 };
    b.seasonStats = { ...b.seasonStats, appearances: 30, goals: 18 };
    const season = seasonWith([]);
    const awards = computeSeasonAwards(gameFor([a, b], season), season);
    expect(awards.legends.map((entry) => entry.personId)).toEqual([a.id, b.id]);
    expect(awards.legendTopScorer.map((entry) => entry.personId)).toEqual([a.id, b.id]);
    expect(awards.legends[0].detail).toContain('Contender');
    expect(awards.legends[0].detail).toContain('34 club apps');
    expect(awards.legends[0].score).toBe(25);
  });

  it('includes unarchived club totals and keeps totals stable after archiving', () => {
    const player = makePlayer({
      id: 'player:threshold', internationalCaps: 20, internationalGoals: 10,
      clubHistory: [{ seasonId: 'season:2024-25', clubId: 'club:eng-arsenal', appearances: 190, goals: 90, assists: 0 }],
    });
    player.seasonStats = { ...player.seasonStats, appearances: 10, goals: 10 };
    const season = seasonWith([]);
    const game = gameFor([player], season);
    const before = computeSeasonAwards(game, season);
    expect(before.legends[0].score).toBe(110);
    expect(before.legends[0].detail).not.toContain('Contender');
    player.clubHistory.push({ seasonId: season.id, clubId: player.clubId!, appearances: 10, goals: 10, assists: 0 });
    player.seasonStats = { ...player.seasonStats, appearances: 0, goals: 0 };
    expect(computeSeasonAwards(game, season)).toEqual(before);
  });

  it('lists multiple legendary top scorers in career-goal order', () => {
    const players = [110, 150].map((goals, index) => makePlayer({
      id: `player:legend-${index}`, internationalCaps: 20, internationalGoals: 10,
      clubHistory: [{ seasonId: 'season:2024-25', clubId: 'club:eng-arsenal', appearances: 200, goals, assists: 0 }],
    }));
    const season = seasonWith([]);
    const awards = computeSeasonAwards(gameFor(players, season), season);
    expect(awards.legendTopScorer.map((entry) => entry.score)).toEqual([160, 120]);
  });

  it('refreshes published awards with summer results during the off-season', () => {
    const player = makePlayer({ id: 'player:summer' });
    const season = seasonWith(Array.from({ length: 10 }, (_, index) => matchAt(index, { [player.id]: 8 }, [goalBy(player.id)])));
    season.phase = 'offseason';
    season.offseasonWeek = 1;
    const game = gameFor([player], season);
    game.clubs = {};
    game.awards = { [season.id]: computeSeasonAwards(game, season) };
    season.matches['match:summer'] = matchAt(11, { [player.id]: 9 }, [goalBy(player.id)]);
    advanceOffseasonWeek(game);
    expect(game.awards[season.id].goldenBoot[0].score).toBe(11);
    expect(game.currentSeasonId).toBe(season.id);
  });

  it('counts penalty goals and their assister, and caps the Golden Boot at ten players', () => {
    const players = Array.from({ length: 11 }, (_, i) => makePlayer({ id: `player:p${i}`, birthDate: '1995-01-01' }));
    const [scorer, assister] = players;
    const ratings = Object.fromEntries(players.map((player) => [player.id, 7]));
    const events: Match['events'] = [{
      id: 'event:pen', minute: 50, type: 'penalty_goal', playerId: scorer.id, relatedPlayerId: assister.id,
    }];
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, ratings, events));
    const season = seasonWith(matches);

    const awards = computeSeasonAwards(gameFor(players, season), season);
    expect(awards.goldenBoot).toHaveLength(10);
    expect(awards.goldenBoot[0]).toMatchObject({ personId: scorer.id, score: 10 });
    expect(awards.goldenBoot[1]).toMatchObject({ personId: assister.id, detail: '0 goals · 10 assists' });
  });

  it('drops cached match tallies when clearAwardsTallyCache is called for an archived season', () => {
    const player = makePlayer({ id: 'player:cached', birthDate: '1995-01-01' });
    const matches = Array.from({ length: 10 }, (_, i) => matchAt(i, { [player.id]: 8 }, [goalBy(player.id)]));
    const season = seasonWith(matches);
    const game = gameFor([player], season);

    const before = computeSeasonAwards(game, season);
    expect(before.goldenBoot).toHaveLength(1);
    expect(before.goldenBoot[0].score).toBe(10);

    // Clear the cache and drop the matches, mimicking season rollover archiving.
    clearAwardsTallyCache(season);
    season.matches = {};

    const after = computeSeasonAwards(game, season);
    expect(after.goldenBoot).toEqual([]);
  });
});
