import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import type { Match, MatchEvent } from '../../domain/types';
import { makeFixture } from '../../test/fixtures';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { simulateMatch } from './engine';
import { getMatchWinner } from './knockout';
import { isVarEventType } from '../../domain/var';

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

function goalsFor(match: Match, clubId: string): number {
  return match.events.filter((event) => (
    event.type === 'own_goal'
      ? event.clubId !== clubId
      : event.clubId === clubId && (event.type === 'goal' || event.type === 'penalty_goal')
  )).length;
}

describe('simulateMatch', () => {
  it('lets physique change shots and occasional club match scores', () => {
    let changedScores = 0;
    let changedShots = 0;
    for (let i = 0; i < 80; i += 1) {
      const base = input(`physique-club-${i}`);
      const run = (heightCm: number, weightKg: number) => simulateMatch({
        ...base, countries, rng: createRng(`physique-${i}`),
        home: { ...base.home, players: base.home.players.map((p) => ({ ...p, heightCm, weightKg })) },
      }).match;
      const small = run(170, 65);
      const tall = run(190, 85);
      if (small.homeScore !== tall.homeScore || small.awayScore !== tall.awayScore) changedScores += 1;
      if (small.stats.home.shots !== tall.stats.home.shots) changedShots += 1;
    }
    expect(changedScores).toBeGreaterThan(0);
    expect(changedShots).toBeGreaterThan(0);
    expect(changedScores).toBeLessThan(70);
  });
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
    expect(goalsFor(match, match.homeClubId)).toBe(match.homeScore);
    expect(goalsFor(match, match.awayClubId)).toBe(match.awayScore);
    for (const goal of match.events.filter((event) => ['goal', 'penalty_goal', 'own_goal'].includes(event.type))) {
      expect(goal.scoreAfter).toBeDefined();
      expect(goal.playerId).toBeDefined();
    }
  });

  it('records rare own goals for the opponent without crediting the scorer', () => {
    let found: {
      base: ReturnType<typeof input>;
      result: ReturnType<typeof simulateMatch>;
      event: MatchEvent;
    } | null = null;
    for (let i = 0; i < 300 && !found; i += 1) {
      const base = input(`own-goal-${i}`);
      const result = simulateMatch(base);
      const event = result.match.events.find((candidate) => candidate.type === 'own_goal');
      if (event) found = { base, result, event };
    }

    expect(found).not.toBeNull();
    const { base, result, event } = found!;
    const { match, playerUpdates } = result;
    const scorerId = event.playerId!;
    const original = [...base.home.players, ...base.away.players].find((player) => player.id === scorerId)!;

    expect(original.clubId).toBe(event.clubId);
    // The own-goal scorer may also have scored a regular goal earlier in the same match.
    const regularGoals = match.events.filter((candidate) => (
      candidate.playerId === scorerId && (candidate.type === 'goal' || candidate.type === 'penalty_goal')
    )).length;
    expect(playerUpdates[scorerId].seasonStats.goals).toBe(original.seasonStats.goals + regularGoals);

    const beneficiary = event.clubId === match.homeClubId ? match.awayClubId : match.homeClubId;
    expect(goalsFor(match, beneficiary)).toBe(
      beneficiary === match.homeClubId ? match.homeScore : match.awayScore,
    );
  });

  it('is deterministic for the same seed and rewards a stronger side over many matches', () => {
    const a = simulateMatch(input('same-match'));
    const b = simulateMatch(input('same-match'));
    expect(a.match).toEqual(b.match);

    let homeWins = 0;
    let awayWins = 0;
    const regionalCountries = ['country:ger', 'country:bra', 'country:usa', 'country:nga', 'country:jpn', 'country:nzl'];
    for (let i = 0; i < 120; i += 1) {
      const base = input(`strength-${i}`);
      const homeCountry = regionalCountries[i % regionalCountries.length];
      const awayCountry = regionalCountries[(i + 3) % regionalCountries.length];
      const boosted = {
        ...base,
        countries,
        home: {
          ...base.home,
          club: { ...base.home.club, countryId: homeCountry },
          players: base.home.players.map((player) => ({
            ...player,
            nationalityId: homeCountry,
            heightCm: 170,
            weightKg: 65,
            attributes: Object.fromEntries(Object.entries(player.attributes).map(([key, value]) => [key, key === 'potential' ? value : Math.min(95, value + 20)])) as typeof player.attributes,
          })),
        },
        away: {
          ...base.away,
          club: { ...base.away.club, countryId: awayCountry },
          players: base.away.players.map((player) => ({
            ...player,
            nationalityId: awayCountry,
            heightCm: 190,
            weightKg: 85,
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

  it('never emits VAR events when varEnabled is false and emits consistent VAR reviews when enabled', () => {
    const withoutVar = simulateMatch({ ...input('var-off'), varEnabled: false });
    expect(withoutVar.match.events.some((event) => isVarEventType(event.type))).toBe(false);

    const seenTypes = new Set<string>();
    for (let i = 0; i < 160; i += 1) {
      const { match } = simulateMatch({ ...input(`var-sim-${i}`), varEnabled: true });
      expect(goalsFor(match, match.homeClubId)).toBe(match.homeScore);
      expect(goalsFor(match, match.awayClubId)).toBe(match.awayScore);

      for (const event of match.events) {
        if (isVarEventType(event.type)) {
          seenTypes.add(event.type);
        }
      }
    }

    expect(seenTypes.has('var_goal_disallowed')).toBe(true);
    expect(seenTypes.has('var_goal_awarded')).toBe(true);
    expect(seenTypes.has('var_penalty_awarded')).toBe(true);
    expect(seenTypes.has('var_penalty_cancelled')).toBe(true);
    expect(seenTypes.has('var_red_card')).toBe(true);
    expect(seenTypes.has('var_card_overturned')).toBe(true);
  });

  it('produces realistic penalty rates, open-play goal dominance, and strong-team consistency', () => {
    const barca = clubs.find((c) => c.id === 'club:esp-barcelona')!;
    const weak = clubs.find((c) => c.reputation >= 65 && c.reputation <= 70 && c.tier === 1)!;

    let barcaWins = 0;
    let totalGoals = 0;
    let penaltyGoals = 0;
    let totalPenalties = 0;
    const matches = 100;

    for (let i = 0; i < matches; i += 1) {
      const homePlayers = generateSquad({ club: barca, countries, namePools, rng: createRng(`barca-${i}`), seasonYear: 2025 });
      const awayPlayers = generateSquad({ club: weak, countries, namePools, rng: createRng(`weak-${i}`), seasonYear: 2025 });
      const homeStaff = generateClubStaff({ club: barca, countries, namePools, rng: createRng(`barca-s-${i}`), seasonYear: 2025 });
      const awayStaff = generateClubStaff({ club: weak, countries, namePools, rng: createRng(`weak-s-${i}`), seasonYear: 2025 });

      const result = simulateMatch({
        fixture: makeFixture({ id: `barca-weak-${i}`, competitionId: 'competition:uefa-champions-league', homeClubId: barca.id, awayClubId: weak.id }),
        home: { club: barca, players: homePlayers, staff: homeStaff },
        away: { club: weak, players: awayPlayers, staff: awayStaff },
        referee: referees[i % referees.length],
        rng: createRng(`bw-match-${i}`),
        countries,
        varEnabled: true,
      });
      if (result.match.homeScore > result.match.awayScore) barcaWins += 1;
      totalGoals += result.match.homeScore + result.match.awayScore;
      for (const e of result.match.events) {
        if (e.type === 'penalty_goal') {
          penaltyGoals += 1;
          totalPenalties += 1;
        } else if (e.type === 'penalty_miss') {
          totalPenalties += 1;
        }
      }
    }

    expect(totalPenalties / matches).toBeLessThan(0.6);
    expect(penaltyGoals / Math.max(1, totalGoals)).toBeLessThan(0.25);
    expect(barcaWins).toBeGreaterThanOrEqual(70);
  });

  it('applies continental stamina profiles during matches', () => {
    const base = input('continental-stamina');
    const cafHome = {
      ...base.home,
      players: base.home.players.map((p) => ({
        ...p,
        nationalityId: 'country:sen',
        fitness: 100,
        attributes: { ...p.attributes, physical: 75 },
      })),
    };
    const ofcAway = {
      ...base.away,
      players: base.away.players.map((p) => ({
        ...p,
        nationalityId: 'country:nzl',
        fitness: 100,
        attributes: { ...p.attributes, physical: 75 },
      })),
    };

    const result = simulateMatch({
      ...base,
      home: cafHome,
      away: ofcAway,
      countries,
    });

    const cafStarterFit = result.match.homeLineup.starters
      .map((id) => result.playerUpdates[id]!.fitness)
      .reduce((a, b) => a + b, 0) / 11;
    const ofcStarterFit = result.match.awayLineup.starters
      .map((id) => result.playerUpdates[id]!.fitness)
      .reduce((a, b) => a + b, 0) / 11;

    expect(cafStarterFit).toBeGreaterThan(ofcStarterFit);
  });

  it('simulates stoppage time up to 15 minutes with events before half-time and full-time whistles', () => {
    let sawFirstHalfStoppageEvent = false;
    let sawSecondHalfStoppageEvent = false;
    let sawStoppageGoalOrCard = false;

    for (let i = 0; i < 60; i += 1) {
      const { match } = simulateMatch({ ...input(`stoppage-sim-${i}`), varEnabled: true });
      expect(match.addedTime).toBeDefined();
      expect(match.addedTime!.firstHalf).toBeGreaterThanOrEqual(1);
      expect(match.addedTime!.firstHalf).toBeLessThanOrEqual(15);
      expect(match.addedTime!.secondHalf).toBeGreaterThanOrEqual(1);
      expect(match.addedTime!.secondHalf).toBeLessThanOrEqual(15);

      const htIndex = match.events.findIndex((e) => e.type === 'half_time');
      const ftIndex = match.events.findIndex((e) => e.type === 'full_time');
      expect(htIndex).toBeGreaterThanOrEqual(0);
      expect(ftIndex).toBeGreaterThan(htIndex);

      match.events.forEach((ev, idx) => {
        if (ev.stoppageMinute !== undefined) {
          expect(ev.stoppageMinute).toBeGreaterThanOrEqual(1);
          expect(ev.stoppageMinute).toBeLessThanOrEqual(15);
          if (ev.minute === 45) {
            sawFirstHalfStoppageEvent = true;
            expect(idx).toBeLessThan(htIndex);
          }
          if (ev.minute === 90) {
            sawSecondHalfStoppageEvent = true;
            expect(idx).toBeGreaterThan(htIndex);
            expect(idx).toBeLessThan(ftIndex);
          }
          if (['goal', 'penalty_goal', 'yellow_card', 'red_card', 'second_yellow'].includes(ev.type)) {
            sawStoppageGoalOrCard = true;
          }
        }
      });
    }

    expect(sawFirstHalfStoppageEvent).toBe(true);
    expect(sawSecondHalfStoppageEvent).toBe(true);
    expect(sawStoppageGoalOrCard).toBe(true);
  });

  it('simulates stoppage time during both extra-time halves (105+ and 120+) with VAR enabled', () => {
    let sawExtraTime = false;
    for (let i = 0; i < 40; i += 1) {
      const { match } = simulateMatch({
        ...input(`stoppage-et-${i}`),
        varEnabled: true,
        knockout: { mustProduceWinner: true, aggregateBefore: { home: 0, away: 0 } },
      });
      if (match.duration !== 120) continue;
      sawExtraTime = true;
      expect(match.addedTime?.extraFirstHalf).toBeGreaterThanOrEqual(1);
      expect(match.addedTime?.extraFirstHalf).toBeLessThanOrEqual(15);
      expect(match.addedTime?.extraSecondHalf).toBeGreaterThanOrEqual(1);
      expect(match.addedTime?.extraSecondHalf).toBeLessThanOrEqual(15);

      const etEndIdx = match.events.findIndex((e) => e.type === 'extra_time_end');
      const ftIdx = match.events.findIndex((e) => e.type === 'full_time');
      match.events.forEach((ev, idx) => {
        if (ev.minute === 120 && ev.stoppageMinute !== undefined) {
          expect(idx).toBeLessThan(etEndIdx);
          expect(idx).toBeLessThan(ftIdx);
        }
      });
      break;
    }
    expect(sawExtraTime).toBe(true);
  });

  it('weights goals and assists by position, allows unassisted goals, and picks outfield penalty takers', () => {
    let openPlayGoals = 0;
    let assistedOpenPlayGoals = 0;
    let gkOpenPlayGoals = 0;
    let gkAssists = 0;
    let cbAssists = 0;
    let creativeAssists = 0;
    let penalties = 0;
    let gkPenalties = 0;
    let fwdOrMidPenalties = 0;

    for (let i = 0; i < 240; i += 1) {
      const result = simulateMatch(input(`pos-weights-${i}`));
      for (const event of result.match.events) {
        if (event.type === 'goal') {
          openPlayGoals += 1;
          const scorer = event.playerId ? result.playerUpdates[event.playerId] : undefined;
          if (scorer?.position === 'GK') gkOpenPlayGoals += 1;

          if (event.relatedPlayerId) {
            expect(event.relatedPlayerId).not.toBe(event.playerId);
            assistedOpenPlayGoals += 1;
            const assister = result.playerUpdates[event.relatedPlayerId];
            if (assister?.position === 'GK') gkAssists += 1;
            else if (assister?.position === 'CB') cbAssists += 1;
            else if (assister && ['AM', 'LW', 'RW', 'CM', 'LB', 'RB'].includes(assister.position)) {
              creativeAssists += 1;
            }
          }
        } else if (event.type === 'penalty_goal' || event.type === 'penalty_miss') {
          if (event.type === 'penalty_goal') {
            expect(event.relatedPlayerId).toBeUndefined();
          }
          penalties += 1;
          const taker = event.playerId ? result.playerUpdates[event.playerId] : undefined;
          if (taker?.position === 'GK') gkPenalties += 1;
          if (taker && ['ST', 'LW', 'RW', 'AM', 'CM', 'DM'].includes(taker.position)) {
            fwdOrMidPenalties += 1;
          }
        }
      }
    }

    expect(openPlayGoals).toBeGreaterThan(200);
    const unassistedRatio = (openPlayGoals - assistedOpenPlayGoals) / openPlayGoals;
    expect(unassistedRatio).toBeGreaterThan(0.10);
    expect(unassistedRatio).toBeLessThan(0.32);

    expect(gkOpenPlayGoals / openPlayGoals).toBeLessThan(0.01);
    expect(gkAssists / Math.max(1, assistedOpenPlayGoals)).toBeLessThan(0.015);
    expect(creativeAssists).toBeGreaterThan((cbAssists + gkAssists) * 4);

    expect(penalties).toBeGreaterThan(10);
    expect(gkPenalties).toBe(0);
    expect(fwdOrMidPenalties / penalties).toBeGreaterThan(0.8);
  });
});
