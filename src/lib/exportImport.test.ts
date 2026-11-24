import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createExportEnvelope } from '../domain/schema';
import { makeGameState, makePlayer } from '../test/fixtures';
import { estimateExportBytes, exportCareer, exportFileName, serializeExport } from './exportImport';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: vi.fn(() => false) },
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: vi.fn() },
}));

vi.mock('@capacitor/share', () => ({
  Share: { share: vi.fn() },
}));

const isNativePlatform = vi.mocked(Capacitor.isNativePlatform);
const writeFile = vi.mocked(Filesystem.writeFile);
const share = vi.mocked(Share.share);

beforeEach(() => {
  vi.clearAllMocks();
  isNativePlatform.mockReturnValue(false);
  writeFile.mockResolvedValue({ uri: 'file:///cache/exports/world.json' });
  share.mockResolvedValue({});
});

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

  it('writes the export to cache and opens the native share sheet on a device', async () => {
    isNativePlatform.mockReturnValue(true);
    const state = makeGameState({ seed: 'phone-seed' });

    const result = await exportCareer(state, 'Phone World');

    expect(result.method).toBe('share');
    expect(result.filename).toMatch(/^gfd-career-phone-seed-\d{8}\.json$/);
    expect(result.bytes).toBeGreaterThan(0);
    expect(writeFile).toHaveBeenCalledWith(expect.objectContaining({
      path: `exports/${result.filename}`,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    }));
    const written = writeFile.mock.calls[0][0].data;
    expect(typeof written).toBe('string');
    expect(JSON.parse(written as string).career.seed).toBe('phone-seed');
    expect(share).toHaveBeenCalledWith({
      title: 'Phone World',
      url: 'file:///cache/exports/world.json',
      dialogTitle: 'Export world',
    });
  });

  it('treats a dismissed share sheet as a completed export', async () => {
    isNativePlatform.mockReturnValue(true);
    share.mockRejectedValueOnce(new Error('Share canceled'));

    const result = await exportCareer(makeGameState({ seed: 'cancel-seed' }));

    expect(result.method).toBe('share');
    expect(writeFile).toHaveBeenCalledTimes(1);
  });

  it('downloads the export file in a browser instead of opening the share sheet', async () => {
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      const result = await exportCareer(makeGameState({ seed: 'web-seed' }), 'Web World');

      expect(result.method).toBe('download');
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
      expect(writeFile).not.toHaveBeenCalled();
      expect(share).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });
});
