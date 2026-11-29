import { describe, expect, it } from 'vitest';
import type { Match, Player, Season, Staff } from '../../domain/types';
import { makeGameState, makeMatch, makePlayer, makeSeason } from '../../test/fixtures';
import { computeSeasonAwards } from './awards';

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
});
