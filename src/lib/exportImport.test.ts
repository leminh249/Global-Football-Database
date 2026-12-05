import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { gunzipSync, gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createExportEnvelope } from '../domain/schema';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeReferee, makeSeason, makeStaff,
} from '../test/fixtures';
import {
  estimateExportBytes, estimateExportBytesAsync, exportCareer, exportFileName, parseExportFile, serializeExport,
} from './exportImport';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: vi.fn(() => false) },
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: vi.fn(), appendFile: vi.fn() },
}));

vi.mock('@capacitor/share', () => ({
  Share: { share: vi.fn() },
}));

const isNativePlatform = vi.mocked(Capacitor.isNativePlatform);
const writeFile = vi.mocked(Filesystem.writeFile);
const appendFile = vi.mocked(Filesystem.appendFile);
const share = vi.mocked(Share.share);

function makeIntegrityValidState(playerCount = 1) {
  const country = makeCountry({ id: 'country:eng', name: 'England', flagCode: 'gb-eng' });
  const competition = makeCompetition({
    id: 'competition:mini',
    name: 'Mini League',
    shortName: 'Mini',
    countryId: country.id,
    teamCount: 1,
    tier: 1,
    type: 'league',
  });
  const club = makeClub({
    id: 'club:a',
    competitionId: competition.id,
    countryId: country.id,
    tier: 1,
  });
  const players = Object.fromEntries(Array.from({ length: playerCount }, (_, index) => {
    const player = makePlayer({
      id: `player:${index}`,
      clubId: club.id,
      nationalityId: country.id,
      birthCountryId: country.id,
      displayName: `Player "${index}" \\ O'Connor`,
    });
    return [player.id, player];
  }));
  const head = makeStaff({ id: 'staff:a', clubId: club.id, role: 'head_coach', nationalityId: country.id });
  const assistant = makeStaff({ id: 'staff:b', clubId: club.id, role: 'assistant', nationalityId: country.id });
  const referee = makeReferee({ id: 'referee:a', nationalityId: country.id });
  const season = makeSeason({
    id: 'season:2025-26',
    competitionClubs: { [competition.id]: [club.id] },
    fixtures: [],
    standings: { [competition.id]: [] },
  });
  return makeGameState({
    seed: 'valid-seed',
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players,
    staff: { [head.id]: head, [assistant.id]: assistant },
    referees: { [referee.id]: referee },
    seasons: [season],
    currentSeasonId: season.id,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  isNativePlatform.mockReturnValue(false);
  writeFile.mockResolvedValue({ uri: 'file:///cache/exports/world.json' });
  appendFile.mockResolvedValue();
  share.mockResolvedValue({});
});

describe('export helpers', () => {
  it('builds a dated filename and serializes a round-trippable envelope', () => {
    const state = makeGameState({ seed: 'abc123' });
    const envelope = createExportEnvelope(state, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportFileName('abc123', new Date('2026-10-29T12:00:00.000Z'))).toBe('gfd-career-abc123-20261029.json.gz');
    expect(exportFileName('abc123', new Date('2026-10-29T12:00:00.000Z'), false)).toBe('gfd-career-abc123-20261029.json');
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

  it('estimates the compressed export size in slices', async () => {
    const state = makeGameState({
      players: Object.fromEntries(Array.from({ length: 300 }, (_, index) => {
        const player = makePlayer({ id: `player:${index}` });
        return [player.id, player];
      })),
    });
    const raw = estimateExportBytes(state, '0.1.0');
    const compressed = await estimateExportBytesAsync(state, '0.1.0');

    expect(compressed).toBeGreaterThan(0);
    expect(compressed).toBeLessThan(raw);
  });

  it('writes the export to cache and opens the native share sheet on a device', async () => {
    isNativePlatform.mockReturnValue(true);
    const state = makeGameState({ seed: 'phone-seed' });

    const result = await exportCareer(state, 'Phone World');

    expect(result.method).toBe('share');
    expect(result.filename).toMatch(/^gfd-career-phone-seed-\d{8}\.json\.gz$/);
    expect(result.bytes).toBeGreaterThan(0);
    expect(writeFile).toHaveBeenCalledWith(expect.objectContaining({
      path: `exports/${result.filename}`,
      directory: Directory.Cache,
    }));
    expect(writeFile.mock.calls[0][0].encoding).toBeUndefined();
    const written = writeFile.mock.calls[0][0].data;
    expect(typeof written).toBe('string');
    const json = JSON.parse(gunzipSync(Buffer.from(written as string, 'base64')).toString('utf8'));
    expect(json.career.seed).toBe('phone-seed');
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

  it('downloads the export file in a browser and defers revoking the blob URL', async () => {
    vi.useFakeTimers();
    let capturedBlob: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:test';
    });
    const revokeObjectURL = vi.fn();
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      const state = makeIntegrityValidState(80);
      const exportPromise = exportCareer(state, 'Web World');
      await vi.runAllTimersAsync();
      const result = await exportPromise;

      expect(result.method).toBe('download');
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
      expect(capturedBlob).not.toBeNull();
      expect(capturedBlob!.size).toBe(result.bytes);
      expect(writeFile).not.toHaveBeenCalled();
      expect(share).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      vi.useRealTimers();
    }
  });

  it('does not revoke the blob URL synchronously during anchor click', async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => 'blob:deferred');
    const revokeObjectURL = vi.fn();
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL;
    let revokedDuringClick = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      revokedDuringClick = revokeObjectURL.mock.calls.length > 0;
    });

    try {
      const pending = exportCareer(makeGameState({ seed: 'defer-seed' }), 'Defer World');
      // Advance just enough for async chunk slicing, not the URL cleanup delay.
      await vi.advanceTimersByTimeAsync(1_000);
      await pending;

      expect(click).toHaveBeenCalledTimes(1);
      expect(revokedDuringClick).toBe(false);
      expect(revokeObjectURL).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:deferred');
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      vi.useRealTimers();
    }
  });

  it('streams large native exports as bounded base64 gzip slices', async () => {
    isNativePlatform.mockReturnValue(true);
    const state = makeIntegrityValidState(20_000);

    const result = await exportCareer(state, 'Large Phone World');

    expect(result.method).toBe('share');
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(appendFile.mock.calls.length).toBeGreaterThan(0);

    const chunks = [
      writeFile.mock.calls[0][0].data as string,
      ...appendFile.mock.calls.map((call) => call[0].data),
    ];
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(400_000);
    }
    const gz = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, 'base64')));
    expect(gz.byteLength).toBe(result.bytes);
    const json = JSON.parse(gunzipSync(gz).toString('utf8'));
    expect(json.career.players['player:19999'].displayName).toBe('Player "19999" \\ O\'Connor');
  });

  it('round-trips a multi-megabyte export Blob through parseExportFile across slice boundaries without file.text()', async () => {
    let capturedBlob: Blob | null = null;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:large';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      // ~6,000 players > 5 MiB raw so decompression crosses 4 MiB slice boundaries.
      const state = makeIntegrityValidState(6000);
      expect(estimateExportBytes(state)).toBeGreaterThan(4 * 1024 * 1024);
      const exportResult = await exportCareer(state, 'Multi-MB World');
      expect(capturedBlob).not.toBeNull();
      expect(capturedBlob!.type).toBe('application/gzip');
      expect(exportResult.bytes).toBeGreaterThan(0);
      expect(exportResult.bytes).toBeLessThan(4 * 1024 * 1024);

      const textSpy = vi.spyOn(capturedBlob!, 'text').mockRejectedValue(
        new RangeError('Invalid string length'),
      );
      const preview = await parseExportFile(capturedBlob!);
      expect(textSpy).not.toHaveBeenCalled();
      expect(preview.summary.players).toBe(6000);
      expect(preview.summary.bytes).toBe(exportResult.bytes);
      expect(preview.envelope.career.players['player:5999'].displayName).toBe('Player "5999" \\ O\'Connor');
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('rejects malformed, truncated, or trailing-comma files in parseExportFile', async () => {
    await expect(parseExportFile(new File(['{not json'], 'bad.json'))).rejects.toThrow(/valid JSON/i);
    await expect(parseExportFile(new File(['{"schemaVersion":1,'], 'trunc.json'))).rejects.toThrow(/valid JSON/i);
    await expect(parseExportFile(new File(['{"schemaVersion":1,}'], 'comma.json'))).rejects.toThrow(/valid JSON/i);
    await expect(parseExportFile(new File(['{"schemaVersion":1} extra'], 'extra.json'))).rejects.toThrow(/valid JSON/i);
  });

  it('imports gzip exports and legacy plain JSON exports', async () => {
    const state = makeIntegrityValidState(80);
    const envelope = createExportEnvelope(state, '0.1.0', '2026-10-29T12:00:00.000Z');
    const json = serializeExport(envelope);
    const gzipFile = new File([gzipSync(json)], 'career.json.gz', { type: 'application/gzip' });
    const legacyFile = new File([json], 'career.json', { type: 'application/json' });

    const fromGzip = await parseExportFile(gzipFile);
    const fromLegacy = await parseExportFile(legacyFile);

    expect(fromGzip.summary.players).toBe(80);
    expect(fromGzip.summary.bytes).toBe(gzipFile.size);
    expect(fromGzip.envelope.career.seed).toBe(state.seed);
    expect(fromLegacy.summary.players).toBe(80);
    expect(fromLegacy.summary.bytes).toBe(legacyFile.size);
  });

  it('rejects a corrupt gzip file with a clear message', async () => {
    const file = new File([new Uint8Array([0x1f, 0x8b, 1, 2, 3, 4])], 'broken.json.gz');
    await expect(parseExportFile(file)).rejects.toThrow(/not valid JSON or is corrupt/i);
  });

  it('chunks deep season containers during export and size estimation so multi-season careers never stringify whole seasons at once', async () => {
    const base = makeIntegrityValidState(80);
    const pastSeason = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: { 'competition:mini': ['club:a'] },
      fixtures: Array.from({ length: 80 }, (_, idx) => ({
        id: `fixture:past:${idx}`,
        seasonId: 'season:2024-25',
        competitionId: 'competition:mini',
        week: (idx % 34) + 1,
        round: idx + 1,
        date: '2024-09-01',
        homeClubId: 'club:a',
        awayClubId: 'club:b',
        status: 'scheduled' as const,
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: null,
        leg: null,
      })),
      standings: { 'competition:mini': [] },
    });
    const clubB = makeClub({
      id: 'club:b',
      competitionId: 'competition:mini',
      countryId: 'country:eng',
      tier: 1,
    });
    const state = {
      ...base,
      clubs: { ...base.clubs, [clubB.id]: clubB },
      seasons: [pastSeason, base.seasons[0]],
    };
    const expectedBytes = estimateExportBytes(state, '0.1.0');

    const realStringify = JSON.stringify;
    // Simulate V8's string limit tripping if anyone tries to stringify the whole envelope or whole seasons array.
    const stringifySpy = vi.spyOn(JSON, 'stringify').mockImplementation(((value: unknown, ...rest: unknown[]) => {
      if (
        value &&
        typeof value === 'object' &&
        ('career' in value || 'seasons' in value || (Array.isArray(value) && value === state.seasons))
      ) {
        throw new RangeError('Invalid string length');
      }
      return realStringify(value, ...(rest as [never, never]));
    }) as typeof JSON.stringify);

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    let exportedBlob: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      exportedBlob = blob;
      return 'blob:chunked';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      const asyncEstimate = await estimateExportBytesAsync(state, '0.1.0');
      expect(asyncEstimate).toBeGreaterThan(0);
      expect(asyncEstimate).toBeLessThan(expectedBytes);

      const exported = await exportCareer(state, 'Multi-Season');
      expect(exported.bytes).toBeGreaterThan(0);
      expect(exported.bytes).toBeLessThan(expectedBytes);
      expect(exportedBlob).not.toBeNull();

      stringifySpy.mockRestore();
      const preview = await parseExportFile(exportedBlob!);
      expect(preview.envelope.career.seasons).toHaveLength(2);
      expect(preview.envelope.career.seasons[0].fixtures).toHaveLength(80);
    } finally {
      stringifySpy.mockRestore();
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('opens showSaveFilePicker immediately and streams valid gzip JSON directly to disk', async () => {
    const written: Uint8Array[] = [];
    const close = vi.fn().mockResolvedValue(undefined);
    const abort = vi.fn().mockResolvedValue(undefined);
    const createWritable = vi.fn().mockResolvedValue({
      write: vi.fn(async (chunk: BufferSource) => {
        const bytes = chunk instanceof Uint8Array
          ? new Uint8Array(chunk)
          : new Uint8Array(ArrayBuffer.isView(chunk) ? chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) : chunk);
        written.push(bytes);
      }),
      close,
      abort,
    });
    const showSaveFilePicker = vi.fn().mockResolvedValue({
      name: 'picked-world.json.gz',
      createWritable,
    });
    const originalPicker = (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    const originalCreateObjectURL = URL.createObjectURL;
    const createObjectURL = vi.fn(() => 'blob:unused');
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: showSaveFilePicker,
      configurable: true,
      writable: true,
    });
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;

    try {
      const state = makeIntegrityValidState(120);
      const exportPromise = exportCareer(state, 'Picker World');
      // Must be invoked synchronously on click before any async work drops user activation.
      expect(showSaveFilePicker).toHaveBeenCalledTimes(1);
      expect(showSaveFilePicker).toHaveBeenCalledWith(expect.objectContaining({
        suggestedName: expect.stringMatching(/^gfd-career-valid-seed-\d{8}\.json\.gz$/),
        types: [expect.objectContaining({
          accept: { 'application/gzip': ['.gz'] },
        })],
      }));

      const result = await exportPromise;
      expect(result.method).toBe('picker');
      expect(result.filename).toBe('picked-world.json.gz');
      expect(close).toHaveBeenCalledTimes(1);
      expect(abort).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();

      const gz = Buffer.concat(written);
      expect(gz.byteLength).toBe(result.bytes);
      const json = JSON.parse(gunzipSync(gz).toString('utf8'));
      expect(json.career.seed).toBe('valid-seed');
      expect(Object.keys(json.career.players)).toHaveLength(120);
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      if (originalPicker === undefined) {
        delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
      } else {
        Object.defineProperty(window, 'showSaveFilePicker', {
          value: originalPicker,
          configurable: true,
          writable: true,
        });
      }
    }
  });

  it('returns canceled without compressing or downloading when showSaveFilePicker is dismissed', async () => {
    const showSaveFilePicker = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    const originalPicker = (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    const originalCreateObjectURL = URL.createObjectURL;
    const createObjectURL = vi.fn(() => 'blob:unused');
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: showSaveFilePicker,
      configurable: true,
      writable: true,
    });
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;

    try {
      const result = await exportCareer(makeGameState({ seed: 'abort-seed' }), 'Abort World');
      expect(result.method).toBe('canceled');
      expect(result.bytes).toBe(0);
      expect(createObjectURL).not.toHaveBeenCalled();
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      if (originalPicker === undefined) {
        delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
      } else {
        Object.defineProperty(window, 'showSaveFilePicker', {
          value: originalPicker,
          configurable: true,
          writable: true,
        });
      }
    }
  });

  it('falls back to blob download if showSaveFilePicker fails with a security error', async () => {
    const showSaveFilePicker = vi.fn().mockRejectedValue(new DOMException('Blocked', 'SecurityError'));
    const originalPicker = (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const createObjectURL = vi.fn(() => 'blob:fallback');
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: showSaveFilePicker,
      configurable: true,
      writable: true,
    });
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      const result = await exportCareer(makeIntegrityValidState(20), 'Fallback World');
      expect(showSaveFilePicker).toHaveBeenCalledTimes(1);
      expect(result.method).toBe('download');
      expect(result.bytes).toBeGreaterThan(0);
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      if (originalPicker === undefined) {
        delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
      } else {
        Object.defineProperty(window, 'showSaveFilePicker', {
          value: originalPicker,
          configurable: true,
          writable: true,
        });
      }
    }
  });

  it('estimates large worlds via sampling without stringifying every player record', async () => {
    const state = makeGameState({
      players: Object.fromEntries(Array.from({ length: 2000 }, (_, index) => {
        const player = makePlayer({ id: `player:${index}` });
        return [player.id, player];
      })),
    });
    const raw = estimateExportBytes(state, '0.1.0');
    const stringifySpy = vi.spyOn(JSON, 'stringify');
    try {
      const estimated = await estimateExportBytesAsync(state, '0.1.0');
      expect(estimated).toBeGreaterThan(0);
      expect(estimated).toBeLessThan(raw);
      // Sampled estimate should do far fewer JSON.stringify calls than 2,000 individual player serializations.
      expect(stringifySpy.mock.calls.length).toBeLessThan(200);
    } finally {
      stringifySpy.mockRestore();
    }
  });
});
