import { describe, expect, it } from 'vitest';
import { makeCompetition, makeFixture, makeGameState, makeSeason } from '../test/fixtures';
import { createSimulationHandler, createWorkerWireHandler, handleSimulationRequest, trimWorkerSeasons } from './worker';
import { applySimulationDelta } from './delta';

describe('simulation worker protocol', () => {
  it('creates a complete new game', () => {
    const progress: unknown[] = [];
    const handle = createSimulationHandler((message) => {
      progress.push(message);
    });
    const response = handle({ id: 1, type: 'new-game', seed: 'worker-world' });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(Object.keys(response.state.players)).toHaveLength(160279);
    expect(Object.values(response.state.staff).filter((s) => s.clubId !== null)).toHaveLength(6542);
    expect(response.state.seasons[0].fixtures.filter((f) => !f.isInternational)).toHaveLength(35494);
    expect(progress.length).toBeGreaterThan(100);
    expect(progress[0]).toMatchObject({ id: 1, type: 'progress', currentStep: 0 });
    expect(progress.at(-1)).toMatchObject({ id: 1, type: 'progress', label: 'World created' });
  }, 60_000);

  it('advances one week and returns the updated career snapshot', () => {
    const created = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-week' });
    if (!created.ok) throw new Error(created.error);
    const response = handleSimulationRequest({ id: 2, type: 'advance-week', state: created.state });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.currentWeek).toBe(2);
    expect(Object.keys(season.matches).length).toBeGreaterThan(0);
  }, 60_000);

  it('keeps simulating when a club has no goalkeeper at all', () => {
    const created = handleSimulationRequest({ id: 1, type: 'new-game', seed: 'worker-keeperless-club' });
    if (!created.ok) throw new Error(created.error);

    const clubId = 'club:bah-dynamos-fc-bah';
    for (const player of Object.values(created.state.players)) {
      if (player.clubId === clubId && player.position === 'GK') player.retired = true;
    }

    const response = handleSimulationRequest({ id: 2, type: 'advance-week', state: created.state });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(2);
  }, 60_000);

  it('reuses the state it already holds instead of receiving it again', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-held-state' });
    if (!created.ok) throw new Error(created.error);

    const response = handle({ id: 2, type: 'advance-week' });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(2);
    expect(response.state).toBe(created.state);
  }, 60_000);

  it('accepts an explicit state to recover after a failed command', () => {
    const handle = createSimulationHandler();
    expect(handle({ id: 1, type: 'advance-week' }).ok).toBe(false);

    const created = handle({ id: 2, type: 'new-game', seed: 'worker-recover' });
    if (!created.ok) throw new Error(created.error);
    const response = handle({ id: 3, type: 'advance-week', state: created.state });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(2);
  }, 60_000);

  it('returns a readable error instead of throwing', () => {
    const handle = createSimulationHandler();
    const response = handle({
      id: 3,
      type: 'advance-week',
      state: {} as never,
    });
    expect(response).toMatchObject({ id: 3, ok: false });
    if (!response.ok) expect(response.error).toMatch(/season|not found|undefined/i);
  });

  it('advances multiple weeks in a batch and emits progress messages', () => {
    const progressList: unknown[] = [];
    const handle = createSimulationHandler((msg) => progressList.push(msg));
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-batch' });
    if (!created.ok) throw new Error(created.error);
    progressList.length = 0;

    const response = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 3,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    expect(response.state.seasons[0].currentWeek).toBe(4);
    expect(progressList.length).toBe(3);
    expect(progressList[0]).toMatchObject({
      id: 2,
      type: 'progress',
      currentStep: 1,
      totalSteps: 3,
    });
  }, 120_000);

  it('advances the mid-season window with advance-week without moving the league week', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-midseason-advance' });
    if (!created.ok) throw new Error(created.error);
    const season = created.state.seasons[0];
    season.currentWeek = 17;
    season.phase = 'midseason';
    season.midseasonWeek = 0;

    const response = handle({ id: 2, type: 'advance-week' });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const advanced = response.state.seasons[0];
    expect(advanced.phase).toBe('midseason');
    expect(advanced.midseasonWeek).toBe(1);
    expect(advanced.currentWeek).toBe(17);
  }, 60_000);

  it('stops a batch at the mid-season window instead of carrying through to week 18', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-midseason-batch' });
    if (!created.ok) throw new Error(created.error);
    created.state.seasons[0].currentWeek = 17;

    const response = handle({ id: 2, type: 'simulate-weeks', weeks: 18 });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.phase).toBe('midseason');
    expect(season.midseasonWeek).toBe(0);
    expect(season.currentWeek).toBe(17);
    expect(season.transfers.some((transfer) => transfer.window === 'midseason')).toBe(false);
  }, 300_000);

  it('stops at the mid-season window when the batch budget ends at week 17', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-midseason-budget' });
    if (!created.ok) throw new Error(created.error);

    const response = handle({ id: 2, type: 'simulate-weeks', weeks: 17 });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.phase).toBe('midseason');
    expect(season.midseasonWeek).toBe(0);
    expect(season.currentWeek).toBe(17);
  }, 300_000);

  it('stops at week 34 when includeOffseason is false', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-stop-34' });
    if (!created.ok) throw new Error(created.error);

    // Fast-forward season to week 33
    created.state.seasons[0].currentWeek = 33;

    const response = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 5,
      includeOffseason: false,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.phase).toBe('offseason');
    expect(season.offseasonWeek).toBe(0);
  }, 120_000);

  it('simulates into off-season and stops at off-season week 8 when includeOffseason is true', () => {
    const handle = createSimulationHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'worker-stop-offseason-8' });
    if (!created.ok) throw new Error(created.error);

    // Fast-forward season to week 34
    created.state.seasons[0].currentWeek = 34;

    const response = handle({
      id: 2,
      type: 'simulate-weeks',
      weeks: 15,
      includeOffseason: true,
    });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error(response.error);
    const season = response.state.seasons[0];
    expect(season.phase).toBe('offseason');
    expect(season.offseasonWeek).toBe(8);
  }, 120_000);

  it('emits a compact transferable delta on the wire for simulate-weeks instead of the full state', () => {
    const handleWire = createWorkerWireHandler();
    const created = handleWire({ id: 1, type: 'new-game', seed: 'wire-delta-test' });
    expect(created.message.ok).toBe(true);
    if (!created.message.ok || !('state' in created.message)) {
      throw new Error('Expected full state from new-game');
    }
    const clientState = structuredClone(created.message.state);

    const weekResult = handleWire({ id: 2, type: 'simulate-weeks', weeks: 1 });
    expect(weekResult.message.ok).toBe(true);
    if (!weekResult.message.ok || !('delta' in weekResult.message) || 'state' in weekResult.message) {
      throw new Error('Expected compact delta wire response without full state');
    }
    expect(weekResult.transfer).toHaveLength(2);

    const transferredDelta = structuredClone(weekResult.message.delta, {
      transfer: weekResult.transfer,
    });
    const reconstructed = applySimulationDelta(clientState, transferredDelta);
    expect(reconstructed.seasons[0].currentWeek).toBe(2);
    expect(Object.keys(reconstructed.seasons[0].matches).length).toBeGreaterThan(0);
  }, 120_000);

  it('trims worker seasons older than the lookback windows', () => {
    const league = makeCompetition({ id: 'competition:league', type: 'league' });
    const continental = makeCompetition({
      id: 'competition:continental',
      type: 'continental',
      format: 'continental_league_phase',
    });
    const pastFixtures = [
      makeFixture({ id: 'fixture:past-league', competitionId: league.id }),
      makeFixture({ id: 'fixture:past-cont', competitionId: continental.id }),
      makeFixture({ id: 'fixture:past-intl', competitionId: league.id, isInternational: true }),
      makeFixture({ id: 'fixture:past-final', competitionId: league.id, stage: 'final' }),
    ];
    const transfer = (id: string, seasonId: string) => ({
      id, seasonId, type: 'player' as const, window: 'offseason' as const, week: 1,
      fromClubId: null, toClubId: null, fee: 0, salary: 0,
    });
    const seasons = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year) => makeSeason({
      id: `season:${year}-${year + 1}`,
      year,
      fixtures: year === 2020
        ? pastFixtures
        : year === 2026
          ? [makeFixture({ id: 'fixture:current-league', competitionId: league.id })]
          : [],
      transfers: year === 2020
        ? [transfer('transfer:past', `season:${year}-${year + 1}`)]
        : year === 2026
          ? [transfer('transfer:current', `season:${year}-${year + 1}`)]
          : [],
    }));
    const game = makeGameState({
      competitions: { [league.id]: league, [continental.id]: continental },
      seasons,
      currentSeasonId: seasons[seasons.length - 1].id,
    });
    trimWorkerSeasons(game);
    expect(game.seasons.map((season) => season.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    const past = game.seasons.find((season) => season.year === 2020)!;
    expect(past.fixtures.map((fixture) => fixture.id)).toEqual([
      'fixture:past-cont',
      'fixture:past-intl',
      'fixture:past-final',
    ]);
    expect(past.transfers).toEqual([]);
    const current = game.seasons[game.seasons.length - 1];
    expect(current.fixtures.map((fixture) => fixture.id)).toEqual(['fixture:current-league']);
    expect(current.transfers).toHaveLength(1);
  });
});
