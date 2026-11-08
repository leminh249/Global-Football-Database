import { describe, expect, it } from 'vitest';
import { createExportEnvelope } from '../domain/schema';
import { makeGameState, makePlayer } from '../test/fixtures';
import { estimateExportBytes, exportFileName, serializeExport } from './exportImport';

describe('export helpers', () => {
  it('builds a dated filename and serializes a round-trippable envelope', () => {
    const state = makeGameState({ seed: 'abc123' });
    const envelope = createExportEnvelope(state, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportFileName('abc123', new Date('2026-10-29T12:00:00.000Z'))).toBe('gfd-career-abc123-20261029.json');
    const text = serializeExport(envelope);
    expect(JSON.parse(text)).toEqual(envelope);
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(0);
  });

  it('estimates a positive export size that grows with the career', () => {
    const state = makeGameState();
    const extra = makePlayer({ id: 'player:extra', displayName: 'Extra Player' });
    const larger = {
      ...state,
      players: { ...state.players, [extra.id]: extra },
    };

    const baseBytes = estimateExportBytes(state);
    expect(baseBytes).toBeGreaterThan(0);
    expect(estimateExportBytes(larger)).toBeGreaterThan(baseBytes);
  });
});
