import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { makeClub, makeCompetition, makeFixture, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { generateClubStaff } from '../generation/staff';
import { createRng } from '../rng';
import { getWeekDate } from '../schedule/calendar';
import { createSimulationHandler } from '../worker';
import { advanceMidseasonWeek } from './midseason';
import { createStandings } from './standings';

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const clubA = makeClub({
  id: 'club:a', name: 'A', competitionId: competition.id,
  transferBudget: 10_000_000, wageBudget: 10_000_000,
});
const clubB = makeClub({
  id: 'club:b', name: 'B', competitionId: competition.id,
  transferBudget: 10_000_000, wageBudget: 10_000_000,
});

function makeWindowGame() {
  const roster = (clubId: string | null, count: number, prefix: string) =>
    Array.from({ length: count }, (_, index) => makePlayer({
      id: `player:${prefix}-${index}`,
      clubId,
      birthDate: '1998-04-18',
      value: 1_000_000,
      salary: 100_000,
      contractUntilSeason: 2028,
    }));
  const a = roster(clubA.id, 18, 'a');
  const b = roster(clubB.id, 22, 'b');
  const free = roster(null, 4, 'free');
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 17,
    phase: 'midseason',
    midseasonWeek: 0,
    competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
    freeAgentPlayerIds: free.map((player) => player.id),
  });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [clubA.id]: structuredClone(clubA), [clubB.id]: structuredClone(clubB) },
    players: Object.fromEntries([...a, ...b, ...free].map((player) => [player.id, player])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('advanceMidseasonWeek', () => {
  it('runs four automatic market weeks from 18 to 21 then resumes the league at week 18', () => {
    const game = makeWindowGame();
    const season = game.seasons[0];
    const transferWeeks: number[] = [];

    for (let step = 1; step <= 4; step += 1) {
      const transfers = advanceMidseasonWeek(game);
      transferWeeks.push(...transfers.map((transfer) => transfer.week));
      expect(season.phase).toBe(step === 4 ? 'regular' : 'midseason');
      expect(season.midseasonWeek).toBe(step === 4 ? 0 : step);
    }

    expect(season.phase).toBe('regular');
    expect(season.currentWeek).toBe(18);
    expect(season.midseasonWeek).toBe(0);
    expect([...new Set(transferWeeks)].sort()).toEqual([18, 19, 20, 21]);
    expect(season.transfers.every((transfer) => transfer.window === 'midseason')).toBe(true);
  });

  it('throws when called outside the mid-season phase', () => {
    const game = makeWindowGame();
    game.seasons[0].phase = 'regular';
    expect(() => advanceMidseasonWeek(game)).toThrow();
  });
});

// Minimal playable league (same builder pattern as advance.test) so the
// worker batch path can be exercised without building a full world.
const miniClubs = loadClubs().slice(0, 4);
const miniCountries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const miniNamePools = loadNamePools();

function makeLeagueGame(overrides?: { phase?: 'regular' | 'midseason'; currentWeek?: number; midseasonWeek?: number }) {
  const players = Object.fromEntries(miniClubs.flatMap((club) => generateSquad({
    club,
    countries: miniCountries,
    namePools: miniNamePools,
    rng: createRng(`midseason-gate:${club.id}`),
    seasonYear: 2025,
  }).map((player) => [player.id, player])));
  const staff = Object.fromEntries(miniClubs.flatMap((club) => generateClubStaff({
    club,
    countries: miniCountries,
    namePools: miniNamePools,
    rng: createRng(`midseason-gate-staff:${club.id}`),
    seasonYear: 2025,
  }).map((member) => [member.id, member])));
  const referees = Object.fromEntries(
    generateReferees(60, { countries: miniCountries, namePools: miniNamePools, rng: createRng('midseason-gate-refs') })
      .map((referee) => [referee.id, referee]),
  );
  const comp = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 4, tier: 1, type: 'league' });
  const clubIds = miniClubs.map((club) => club.id);
  const fixtures = [17, 18].map((week) => makeFixture({
    id: `fixture:midseason-gate:${week}`,
    seasonId: 'season:2025-26',
    competitionId: comp.id,
    week,
    round: week,
    date: getWeekDate(2025, week, 'weekend'),
    homeClubId: clubIds[0],
    awayClubId: clubIds[1],
  }));
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: overrides?.currentWeek ?? 17,
    phase: overrides?.phase ?? 'regular',
    midseasonWeek: overrides?.midseasonWeek ?? 0,
    competitionClubs: { [comp.id]: clubIds },
    fixtures,
    standings: { [comp.id]: createStandings(comp.id, clubIds) },
  });
  return makeGameState({
    competitions: { [comp.id]: comp },
    clubs: Object.fromEntries(miniClubs.map((club) => [club.id, { ...club, competitionId: comp.id }])),
    players,
    staff,
    referees,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('mid-season gate before week 18', () => {
  it('batch simulation stops at the mid-season window instead of carrying through to week 18', () => {
    const game = makeLeagueGame({ phase: 'regular', currentWeek: 17 });
    const handle = createSimulationHandler();

    const response = handle({ id: 1, type: 'simulate-weeks', weeks: 2, state: game });

    expect(response.ok).toBe(true);
    const season = game.seasons[0];
    expect(season.phase).toBe('midseason');
    expect(season.midseasonWeek).toBe(0);
    expect(season.currentWeek).toBe(17);
    expect(season.fixtures.find((f) => f.week === 18)?.status).toBe('scheduled');
  });

  it('crossMidseason batch from week 17 runs the window and plays week 18 (Full season)', () => {
    const game = makeLeagueGame({ phase: 'regular', currentWeek: 17 });
    const handle = createSimulationHandler();

    const response = handle({ id: 1, type: 'simulate-weeks', weeks: 2, includeOffseason: false, crossMidseason: true, state: game });

    expect(response.ok).toBe(true);
    const season = game.seasons[0];
    expect(season.fixtures.find((f) => f.week === 17)?.status).toBe('completed');
    expect(season.fixtures.find((f) => f.week === 18)?.status).toBe('completed');
    expect(season.phase).toBe('regular');
    expect(season.currentWeek).toBe(19);
  });

  it('crossMidseason batch starting in the window finishes it and plays regular weeks', () => {
    const game = makeLeagueGame({ phase: 'midseason', currentWeek: 17, midseasonWeek: 0 });
    const handle = createSimulationHandler();

    const response = handle({ id: 1, type: 'simulate-weeks', weeks: 1, includeOffseason: false, crossMidseason: true, state: game });

    expect(response.ok).toBe(true);
    const season = game.seasons[0];
    expect(season.fixtures.find((f) => f.week === 18)?.status).toBe('completed');
    expect(season.phase).toBe('regular');
    expect(season.currentWeek).toBe(19);
  });

  it('exact budget to week 17 stops at the mid-season window (simulate into mid-season)', () => {
    const game = makeLeagueGame({ phase: 'regular', currentWeek: 17 });
    const handle = createSimulationHandler();

    const response = handle({ id: 1, type: 'simulate-weeks', weeks: 1, state: game });

    expect(response.ok).toBe(true);
    const season = game.seasons[0];
    expect(season.phase).toBe('midseason');
    expect(season.midseasonWeek).toBe(0);
    expect(season.currentWeek).toBe(17);
    expect(season.fixtures.find((f) => f.week === 18)?.status).toBe('scheduled');
  });

  it('explicit mid-season simulation finishes the window but does not play week 18 in the same batch', () => {
    const game = makeLeagueGame({ phase: 'midseason', currentWeek: 17, midseasonWeek: 0 });
    const handle = createSimulationHandler();

    const response = handle({ id: 1, type: 'simulate-weeks', weeks: 4, state: game });

    expect(response.ok).toBe(true);
    const season = game.seasons[0];
    expect(season.phase).toBe('regular');
    expect(season.currentWeek).toBe(18);
    expect(season.fixtures.find((f) => f.week === 18)?.status).toBe('scheduled');

    const next = handle({ id: 2, type: 'advance-week' });
    expect(next.ok).toBe(true);
    expect(season.fixtures.find((f) => f.week === 18)?.status).toBe('completed');
  });
});
