import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import type { GameState } from '../domain/types';
import { deleteCareerDatabase, loadWorld, saveWorld } from '../lib/storage';
import { applySimulationDelta } from './delta';
import { createNewGame } from './generation/world';
import { startNextSeason } from './season/offseason';
import { makePlayer } from '../test/fixtures';
import { createWorkerWireHandler } from './worker';

function atRollover(seed: string): GameState {
  const game = createNewGame(seed);
  const season = currentSeason(game);
  season.phase = 'offseason';
  season.offseasonWeek = 8;
  return game;
}

function rolloverSignature(game: GameState): string {
  const season = currentSeason(game);
  return JSON.stringify({
    currentSeasonId: game.currentSeasonId,
    seasonIds: game.seasons.map((s) => s.id),
    fixtures: season.fixtures.length,
    standings: season.standings,
    players: Object.keys(game.players).sort().map((id) => {
      const p = game.players[id];
      return [p.id, p.clubId, p.fitness, p.form, p.seasonStats.goals, p.injury?.weeksOut ?? null];
    }),
    clubs: Object.keys(game.clubs).sort().map((id) => [
      id,
      game.clubs[id].competitionId,
      game.clubs[id].transferBudget,
    ]),
  });
}

function addLegend(game: GameState): void {
  game.players['player:test-legend'] = makePlayer({
    id: 'player:test-legend',
    birthDate: '1985-01-01',
    clubId: null,
    clubHistory: [
      { seasonId: 'season:prior', clubId: 'club:eng-arsenal', appearances: 250, goals: 150, assists: 0 },
    ],
    internationalCaps: 30,
    internationalGoals: 15,
  });
}

describe('season rollover delta', () => {
  it('transfers a rollover as a compact delta that reproduces a local rollover', () => {
    const expected = atRollover('rollover-delta');
    addLegend(expected);
    const oldSeasonId = currentSeason(expected).id;
    startNextSeason(expected);

    const handle = createWorkerWireHandler();
    const created = handle({ id: 1, type: 'new-game', seed: 'rollover-delta' });
    if (!created.message.ok || !('state' in created.message)) throw new Error('create failed');
    const base = structuredClone(created.message.state);
    addLegend(base);
    const baseSeason = currentSeason(base);
    baseSeason.phase = 'offseason';
    baseSeason.offseasonWeek = 8;
    const result = handle({ id: 2, type: 'start-season', state: structuredClone(base) });
    if (!result.message.ok || !('delta' in result.message) || !result.message.delta) {
      throw new Error('expected rollover delta');
    }
    const delta = structuredClone(result.message.delta, { transfer: result.transfer });
    const actual = applySimulationDelta(base, delta);
    expect(rolloverSignature(actual)).toBe(rolloverSignature(expected));
    expect(actual.awards).toEqual(expected.awards);
    expect(actual.awards?.[oldSeasonId]).toBeDefined();
    expect(actual.awards?.[oldSeasonId]?.legends).toHaveLength(1);
    expect(actual.teamOfTournament).toEqual(expected.teamOfTournament);
    expect(actual.teamOfTournament?.[oldSeasonId]).toBeDefined();
  }, 300_000);

  it('persists a rollover delta and restores the new season on load', async () => {
    await deleteCareerDatabase();
    const base = atRollover('rollover-save');
    await saveWorld('rollover-save', 'Rollover', base);
    const next = structuredClone(base);
    startNextSeason(next);
    const season = currentSeason(base);
    season.phase = 'offseason';
    season.offseasonWeek = 8;
    const direct = createWorkerWireHandler();
    const created = direct({ id: 1, type: 'new-game', seed: 'rollover-save' });
    if (!created.message.ok || !('state' in created.message)) throw new Error('create failed');
    const workerBase = structuredClone(created.message.state);
    const workerSeason = currentSeason(workerBase);
    workerSeason.phase = 'offseason';
    workerSeason.offseasonWeek = 8;
    const result = direct({ id: 2, type: 'start-season', state: structuredClone(workerBase) });
    if (!result.message.ok || !('delta' in result.message) || !result.message.delta) {
      throw new Error('expected rollover delta');
    }
    const delta = structuredClone(result.message.delta);
    const rolled = applySimulationDelta(base, delta);
    await saveWorld('rollover-save', 'Rollover', rolled, delta);

    const loaded = await loadWorld('rollover-save');
    expect(loaded?.record.state.currentSeasonId).toBe(next.currentSeasonId);
    expect(Object.keys(loaded?.record.state.players ?? {}).length).toBe(
      Object.keys(next.players).length,
    );
    expect(loaded?.record.state.seasons).toHaveLength(2);
  }, 300_000);
});
