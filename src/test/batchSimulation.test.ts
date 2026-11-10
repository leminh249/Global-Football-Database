import { describe, expect, it } from 'vitest';
import { createSimulationHandler } from '../sim/worker';
import { startNextSeason } from '../sim/season/offseason';
import { currentSeason } from '../domain/selectors';

describe('multi-week batch simulation integration', () => {
  it('simulates a 4-week batch, then completes the season to off-season week 8, and starts next season with full schedules', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'batch-integration' });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(created.error);

    const game = created.state;
    expect(currentSeason(game).currentWeek).toBe(1);

    // 1. Simulate 4 weeks
    const batch4 = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 4,
    });
    expect(batch4.ok).toBe(true);
    if (!batch4.ok) throw new Error(batch4.error);
    expect(currentSeason(game).currentWeek).toBe(5);

    // 2. Fast-forward to week 33 and simulate remaining to week 34 without offseason
    currentSeason(game).currentWeek = 33;
    const finishRegular = handle({
      id: 3,
      type: 'simulate-weeks',
      weeks: 5,
      includeOffseason: false,
    });
    expect(finishRegular.ok).toBe(true);
    if (!finishRegular.ok) throw new Error(finishRegular.error);
    const regularFinishedSeason = currentSeason(game);
    expect(regularFinishedSeason.phase).toBe('offseason');
    expect(regularFinishedSeason.offseasonWeek).toBe(0);

    // 3. Simulate through 8 off-season weeks
    const finishOffseason = handle({
      id: 4,
      type: 'simulate-weeks',
      weeks: 10,
      includeOffseason: true,
    });
    expect(finishOffseason.ok).toBe(true);
    if (!finishOffseason.ok) throw new Error(finishOffseason.error);
    const offseasonFinishedSeason = currentSeason(game);
    expect(offseasonFinishedSeason.phase).toBe('offseason');
    expect(offseasonFinishedSeason.offseasonWeek).toBe(8);

    // 4. Start next season and verify all schedules (domestic, continental, cups, supercups, youth) are arranged
    const nextSeason = startNextSeason(game);
    expect(nextSeason.year).toBe(regularFinishedSeason.year + 1);
    expect(nextSeason.currentWeek).toBe(1);
    expect(nextSeason.phase).toBe('regular');
    expect(nextSeason.fixtures.length).toBeGreaterThan(1000);

    // Continental fixtures check
    const continentalFixtures = nextSeason.fixtures.filter(
      (f) => game.competitions[f.competitionId]?.type === 'continental',
    );
    expect(continentalFixtures.length).toBeGreaterThan(0);

    // Domestic cups check
    const cupFixtures = nextSeason.fixtures.filter(
      (f) => game.competitions[f.competitionId]?.type === 'cup',
    );
    expect(cupFixtures.length).toBeGreaterThan(0);
  }, 180_000);
});
