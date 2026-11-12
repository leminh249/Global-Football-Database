import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { makeFixture } from '../../test/fixtures';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { simulateMatch } from './engine';
import { getMatchWinner } from './knockout';

const clubs = loadClubs();
const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
const chelsea = clubs.find((c) => c.id === 'club:eng-chelsea')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();
const referees = generateReferees(60, { countries, namePools, rng: createRng('refs-engine') });

function input(seed: string) {
  const homePlayers = generateSquad({ club: arsenal, countries, namePools, rng: createRng(`${seed}:home`), seasonYear: 2025 });
  const awayPlayers = generateSquad({ club: chelsea, countries, namePools, rng: createRng(`${seed}:away`), seasonYear: 2025 });
  const homeStaff = generateClubStaff({ club: arsenal, countries, namePools, rng: createRng(`${seed}:home-staff`), seasonYear: 2025 });
  const awayStaff = generateClubStaff({ club: chelsea, countries, namePools, rng: createRng(`${seed}:away-staff`), seasonYear: 2025 });
  return {
    fixture: makeFixture({ id: `fixture:${seed}`, competitionId: 'competition:eng-premier-league', homeClubId: arsenal.id, awayClubId: chelsea.id }),
    home: { club: arsenal, players: homePlayers, staff: homeStaff },
    away: { club: chelsea, players: awayPlayers, staff: awayStaff },
    referee: referees[0],
    rng: createRng(seed),
  };
}

describe('simulateMatch', () => {
  it('records a complete 90-minute league match', () => {
    const result = simulateMatch(input('engine-1'));
    const { match } = result;
    expect(match.status).toBe('completed');
    expect(match.duration).toBe(90);
    expect(match.homeLineup.starters).toHaveLength(11);
    expect(match.homeLineup.bench).toHaveLength(7);
    expect(match.awayLineup.starters).toHaveLength(11);
    expect(match.awayLineup.bench).toHaveLength(7);
    expect(match.events.some((event) => event.type === 'half_time')).toBe(true);
    expect(match.events.some((event) => event.type === 'full_time')).toBe(true);
    expect(match.stats.home.possession + match.stats.away.possession).toBe(100);
    expect(match.stats.home.shots).toBeGreaterThanOrEqual(match.stats.home.shotsOnTarget);
    expect(match.stats.away.shots).toBeGreaterThanOrEqual(match.stats.away.shotsOnTarget);
    expect(Object.keys(match.playerRatings).length).toBeGreaterThanOrEqual(22);
    expect(Object.values(match.playerRatings).every((rating) => rating >= 3 && rating <= 10)).toBe(true);
  });

  it('only clones players who are in either matchday lineup', () => {
    const result = simulateMatch(input('engine-lineup-only'));
    const lineupIds = new Set([
      ...result.match.homeLineup.starters,
      ...result.match.homeLineup.bench,
      ...result.match.awayLineup.starters,
      ...result.match.awayLineup.bench,
    ]);
    expect(new Set(Object.keys(result.playerUpdates))).toEqual(lineupIds);
  });

  it('does not mutate the input squad while simulating', () => {
    const base = input('engine-input-immutability');
    const before = structuredClone(base.home.players);

    simulateMatch(base);

    expect(base.home.players).toEqual(before);
  });

  it('keeps goal events consistent with the final score', () => {
    const { match } = simulateMatch(input('engine-2'));
    const homeGoals = match.events.filter((event) => event.clubId === match.homeClubId && ['goal', 'penalty_goal'].includes(event.type)).length;
    const awayGoals = match.events.filter((event) => event.clubId === match.awayClubId && ['goal', 'penalty_goal'].includes(event.type)).length;
    expect(homeGoals).toBe(match.homeScore);
    expect(awayGoals).toBe(match.awayScore);
    for (const goal of match.events.filter((event) => ['goal', 'penalty_goal'].includes(event.type))) {
      expect(goal.scoreAfter).toBeDefined();
      expect(goal.playerId).toBeDefined();
    }
  });

  it('is deterministic for the same seed and rewards a stronger side over many matches', () => {
    const a = simulateMatch(input('same-match'));
    const b = simulateMatch(input('same-match'));
    expect(a.match).toEqual(b.match);

    let homeWins = 0;
    let awayWins = 0;
    for (let i = 0; i < 120; i += 1) {
      const base = input(`strength-${i}`);
      const boosted = {
        ...base,
        home: {
          ...base.home,
          players: base.home.players.map((player) => ({
            ...player,
            attributes: Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => [key, key === 'potential' ? value : Math.min(95, value + 20)])) as typeof player.attributes,
          })),
        },
        away: {
          ...base.away,
          players: base.away.players.map((player) => ({
            ...player,
            attributes: Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => [key, key === 'potential' ? value : Math.max(30, value - 15)])) as typeof player.attributes,
          })),
        },
      };
      const result = simulateMatch(boosted);
      if (result.match.homeScore > result.match.awayScore) homeWins += 1;
      if (result.match.awayScore > result.match.homeScore) awayWins += 1;
    }
    expect(homeWins).toBeGreaterThan(awayWins * 2);
  });

  it('always produces a winner in knockout matches', () => {
    for (let i = 0; i < 40; i += 1) {
      const base = input(`knockout-${i}`);
      const result = simulateMatch({
        ...base,
        knockout: { aggregateBefore: { home: 0, away: 0 }, mustProduceWinner: true },
      });
      expect(getMatchWinner(result.match)).toMatch(/^club:/);
      expect(result.match.duration === 90 || result.match.duration === 120).toBe(true);
      if (result.match.homePenaltyScore !== null) {
        expect(result.match.homePenaltyScore).not.toBe(result.match.awayPenaltyScore);
      }
    }
  });

  it('suspends a player for one match when reaching five season yellow cards', () => {
    let bookedFiveYellows: { yellowCards: number; suspensionMatches: number } | null = null;
    for (let i = 0; i < 30 && !bookedFiveYellows; i += 1) {
      const base = input(`five-yellows-${i}`);
      const result = simulateMatch({
        ...base,
        home: {
          ...base.home,
          players: base.home.players.map((player) => ({
            ...player,
            seasonStats: { ...player.seasonStats, yellowCards: 4 },
          })),
        },
      });
      const singleYellowPlayerIds = new Set(
        result.match.events
          .filter((event) => event.clubId === arsenal.id && event.type === 'yellow_card' && event.playerId)
          .map((event) => event.playerId!),
      );
      for (const sentOff of result.match.events.filter((event) => event.type === 'second_yellow' || event.type === 'red_card')) {
        if (sentOff.playerId) singleYellowPlayerIds.delete(sentOff.playerId);
      }
      const targetId = [...singleYellowPlayerIds][0];
      if (targetId) {
        const updated = result.playerUpdates[targetId]!;
        bookedFiveYellows = {
          yellowCards: updated.seasonStats.yellowCards,
          suspensionMatches: updated.suspensionMatches,
        };
      }
    }
    expect(bookedFiveYellows).toEqual({ yellowCards: 5, suspensionMatches: 1 });
  });
});
