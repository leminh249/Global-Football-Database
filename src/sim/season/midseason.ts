import { currentSeason } from '../../domain/selectors';
import type { GameState, Transfer } from '../../domain/types';
import { createRng } from '../rng';
import { runStaffMarket, runTransferWeek } from '../transfers/ai';

const MIDSEASON_WEEKS = 4;

export function advanceMidseasonWeek(state: GameState): Transfer[] {
  const season = currentSeason(state);
  if (season.phase !== 'midseason') {
    throw new Error('Cannot advance the mid-season window outside the mid-season phase');
  }
  if (season.midseasonWeek >= MIDSEASON_WEEKS) {
    throw new Error('Mid-season window complete');
  }

  const step = season.midseasonWeek + 1;
  season.midseasonWeek = step;
  const marketWeek = 17 + step;
  const rng = createRng(`${state.seed}:${season.id}:midseason:${marketWeek}`);
  const transfers = [
    ...runTransferWeek({ state, window: 'midseason', week: marketWeek, rng }),
    ...runStaffMarket(state, rng, 'midseason', marketWeek),
  ];

  if (step === MIDSEASON_WEEKS) {
    season.phase = 'regular';
    season.currentWeek = 18;
    season.midseasonWeek = 0;
  }

  state.updatedAt = new Date().toISOString();
  return transfers;
}
