import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import type { GameState } from '../domain/types';
import { createSimulationHandler } from '../sim/worker';
import type { SimulationRequest } from '../sim/workerProtocol';

type Handle = ReturnType<typeof createSimulationHandler>;
type CommandWithoutState =
  | { type: 'new-game'; seed: string }
  | { type: 'advance-week' }
  | { type: 'advance-offseason' }
  | { type: 'start-season' }
  | { type: 'simulate-weeks'; weeks: number; includeOffseason?: boolean };

function run(handle: Handle, id: number, command: CommandWithoutState): GameState {
  const response = handle({ id, ...command } as SimulationRequest);
  if (!response.ok) throw new Error(response.error);
  return response.state;
}

function seniorKeeperClubs(state: GameState): Set<string> {
  const withKeeper = new Set<string>();
  for (const player of Object.values(state.players)) {
    if (player.retired || player.clubId === null || player.position !== 'GK') continue;
    if ((player.squad ?? 'senior') === 'senior') withKeeper.add(player.clubId);
  }
  return withKeeper;
}

// Opt-in: ~4 minutes. Run with RUN_SOAK=1 npx vitest run src/test/fourYearSoak.test.ts
describe.skipIf(!process.env.RUN_SOAK)('four-year soak', () => {
  it('simulates four seasons through mid-season, off-season and rollover without crashing', () => {
    const handle = createSimulationHandler();
    let state = run(handle, 1, { type: 'new-game', seed: 'soak-four-years' });
    let id = 2;

    for (let year = 1; year <= 4; year += 1) {
      const yearStart = Date.now();
      state = run(handle, id++, { type: 'simulate-weeks', weeks: 17 });
      let season = currentSeason(state);
      expect(season.phase, `year ${year}: mid-season phase`).toBe('midseason');
      const toMid = Date.now();
      const keepersAfter = seniorKeeperClubs(state);
      const clubsWithoutKeeper = Object.keys(state.clubs).filter((clubId) => !keepersAfter.has(clubId)).length;

      const toRegular = Date.now();
      state = run(handle, id++, { type: 'simulate-weeks', weeks: 4 });
      season = currentSeason(state);
      expect(season.phase, `year ${year}: back to regular`).toBe('regular');
      expect(season.currentWeek, `year ${year}: week after window`).toBe(18);
      expect(season.transfers.some((transfer) => transfer.window === 'midseason'), `year ${year}: mid-season moves`).toBe(true);

      const toOff = Date.now();
      state = run(handle, id++, { type: 'simulate-weeks', weeks: 17 });
      season = currentSeason(state);
      expect(season.phase, `year ${year}: off-season phase`).toBe('offseason');

      const offEnd = Date.now();
      state = run(handle, id++, { type: 'simulate-weeks', weeks: 8, includeOffseason: true });
      season = currentSeason(state);
      expect(season.offseasonWeek, `year ${year}: off-season complete`).toBe(8);

      const rollover = Date.now();
      state = run(handle, id++, { type: 'start-season' });
      expect(currentSeason(state).year).toBe(season.year + 1);

      const now = Date.now();
      console.info(
        `soak year ${year}: regular→mid ${toMid - yearStart}ms`
        + ` mid→regular ${toRegular - toMid}ms`
        + ` regular→off ${toOff - toRegular}ms`
        + ` off ${offEnd - toOff}ms`
        + ` rollover ${now - rollover}ms`
        + ` | players ${Object.keys(state.players).length}`
        + ` seasons ${state.seasons.length}`
        + ` clubsWithoutKeeper ${clubsWithoutKeeper}`
        + ` midTransfers ${season.transfers.filter((transfer) => transfer.window === 'midseason').length}`,
      );
    }

    expect(currentSeason(state).year).toBe(2029);
    expect(state.seasons).toHaveLength(5);
  }, 1_200_000);
});
