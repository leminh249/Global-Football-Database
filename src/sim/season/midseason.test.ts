import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { advanceMidseasonWeek } from './midseason';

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
