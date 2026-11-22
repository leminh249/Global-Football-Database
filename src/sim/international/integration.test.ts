import { describe, expect, it } from 'vitest';
import { SEASON_WEEKS } from '../../domain/constants';
import { createNewGame } from '../generation/world';
import { advanceWeek } from '../season/advance';
import { advanceOffseasonWeek, startNextSeason } from '../season/offseason';
import { ensureInternationalState } from './index';

describe('sim/international end-to-end integration', () => {
  it('bootstraps national teams, coaches, and WC qualifiers in createNewGame', () => {
    const state = createNewGame('intl-world-1');
    expect(state.nationalTeams).toBeDefined();

    const seniorTeams = Object.values(state.nationalTeams!).filter((t) => t.tier === 'senior');
    const activeSenior = seniorTeams.filter((t) => t.active);
    const inactiveSenior = seniorTeams.filter((t) => !t.active);

    expect(seniorTeams.length).toBe(211);
    expect(activeSenior.length).toBeGreaterThanOrEqual(40);
    expect(inactiveSenior.length).toBeGreaterThan(0);

    for (const team of activeSenior) {
      expect(team.squadPlayerIds.length).toBeGreaterThanOrEqual(21);
      expect(team.squadPlayerIds.length).toBeLessThanOrEqual(26);
      expect(team.headCoachId).toBeTruthy();
      expect(team.assistantCoachId).toBeTruthy();
    }

    expect(state.competitions['competition:fifa-world-cup']).toBeDefined();
    expect(state.competitions['competition:fifa-u20-world-cup']).toBeDefined();
    expect(state.competitions['competition:aff-championship']).toBeDefined();
  }, 20000);

  it('simulates FIFA Days, updates live FIFA Rankings, and completes 2026 World Cup in offseason', () => {
    const state = createNewGame('intl-season-1');
    const initialPoints = Object.fromEntries(
      Object.values(state.nationalTeams!)
        .filter((t) => t.tier === 'senior' && t.active)
        .map((t) => [t.id, t.fifaPoints]),
    );

    // Advance all 34 regular weeks
    for (let w = 1; w <= SEASON_WEEKS; w += 1) {
      advanceWeek(state);
    }

    const season = state.seasons[0];
    const completedIntl = season.fixtures.filter((f) => f.isInternational && f.status === 'completed');
    expect(completedIntl.length).toBeGreaterThan(50);

    // At least several active senior nations changed FIFA points
    const changedPoints = Object.values(state.nationalTeams!).filter(
      (t) => t.tier === 'senior' && t.active && t.fifaPoints !== initialPoints[t.id],
    );
    expect(changedPoints.length).toBeGreaterThan(10);

    // Advance all 8 offseason weeks (runs 2026 World Cup & Regional Cups)
    for (let ow = 1; ow <= 8; ow += 1) {
      advanceOffseasonWeek(state);
    }

    const wcFinal = season.fixtures.find(
      (f) => f.competitionId === 'competition:fifa-world-cup' && f.stage === 'final',
    );
    expect(wcFinal).toBeDefined();
    expect(wcFinal?.status).toBe('completed');

    const wcWinners = Object.values(state.nationalTeams!).filter((t) =>
      t.honors.some((h) => h.competitionId === 'competition:fifa-world-cup' && h.placement === 'winner'),
    );
    expect(wcWinners).toHaveLength(1);

    // Rollover into 2026/27 cleanly
    const nextSeason = startNextSeason(state);
    expect(nextSeason.year).toBe(2026);
  }, 150000);

  it('migrates a legacy GameState missing nationalTeams cleanly via ensureInternationalState', () => {
    const state = createNewGame('intl-legacy');
    delete state.nationalTeams;
    delete state.internationalCycle;
    delete state.competitions['competition:fifa-world-cup'];

    ensureInternationalState(state);

    expect(state.nationalTeams).toBeDefined();
    expect(Object.keys(state.nationalTeams!).length).toBe(422);
    expect(state.competitions['competition:fifa-world-cup']).toBeDefined();
  }, 20000);
});
