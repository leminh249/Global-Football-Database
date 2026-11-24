import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CloudWorldSummary,
  DownloadedCloudWorld,
  UploadCloudWorldInput,
} from '../lib/cloudApi';
import {
  makeClub,
  makeCompetition,
  makeCountry,
  makeGameState,
  makePlayer,
  makeSeason,
} from '../test/fixtures';

// Capture a real macrotask before fake timers replace setTimeout. fake-indexeddb
// schedules its work on real setImmediate, so draining needs a real task queue.
const realSetTimeout = globalThis.setTimeout;
async function drain(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise<void>((resolve) => realSetTimeout(resolve, 0));
  }
}

const mocks = vi.hoisted(() => ({
  uploadCloudWorld: vi.fn(),
  listCloudWorlds: vi.fn(),
  encodeWorldState: vi.fn(),
  downloadCloudWorld: vi.fn(),
  deleteCloudWorld: vi.fn(),
}));

vi.mock('../lib/cloudApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/cloudApi')>();
  return {
    ...actual,
    listCloudWorlds: (...args: unknown[]) => mocks.listCloudWorlds(...args),
    uploadCloudWorld: (...args: unknown[]) => mocks.uploadCloudWorld(...args),
    downloadCloudWorld: (...args: unknown[]) => mocks.downloadCloudWorld(...args),
    deleteCloudWorld: (...args: unknown[]) => mocks.deleteCloudWorld(...args),
  };
});

vi.mock('../lib/syncEncoder', () => ({
  sha256Hex: vi.fn(async () => 'hash'),
  encodeWorldStateInMemory: vi.fn(),
  encodeWorldState: (...args: unknown[]) => mocks.encodeWorldState(...args),
}));

type CloudStoreModule = typeof import('./cloudStore');
type AuthStoreModule = typeof import('./authStore');
type StorageModule = typeof import('../lib/storage');
type ApiModule = typeof import('../lib/cloudApi');
type Summary = CloudWorldSummary;
type UploadInput = UploadCloudWorldInput;

function makeSummary(id: string, revision: number): Summary {
  return {
    id,
    name: `Cloud ${id}`,
    seed: 'seed',
    seasonYear: 2025,
    currentWeek: 1,
    clubCount: 1,
    revision,
    sizeBytes: 3,
    updatedAt: '2026-11-20T00:00:00.000Z',
  };
}

let cloud: CloudStoreModule;
let auth: AuthStoreModule;
let storage: StorageModule;
let ApiError: ApiModule['CloudApiError'];

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-11-20T00:00:00.000Z'));

  mocks.uploadCloudWorld.mockReset();
  mocks.listCloudWorlds.mockReset();
  mocks.encodeWorldState.mockReset();
  mocks.downloadCloudWorld.mockReset();
  mocks.deleteCloudWorld.mockReset();
  mocks.encodeWorldState.mockImplementation(async () => ({
    body: new Uint8Array([1, 2, 3]),
    encoding: 'identity',
    contentSha256: 'content',
    stateSha256: 'state',
    sizeBytes: 3,
  }));
  mocks.uploadCloudWorld.mockImplementation(async (input: UploadInput) => makeSummary(input.id, 1));
  mocks.listCloudWorlds.mockResolvedValue([]);
  mocks.downloadCloudWorld.mockImplementation(async (id: string) => ({
    summary: makeSummary(id, 7),
    state: validCloudState('cloud-seed'),
    isPrevious: false,
  }));
  mocks.deleteCloudWorld.mockResolvedValue(undefined);

  cloud = await import('./cloudStore');
  auth = await import('./authStore');
  storage = await import('../lib/storage');
  ApiError = (await import('../lib/cloudApi')).CloudApiError;
  await storage.deleteCareerDatabase();
  auth.useAuthStore.setState({ user: { id: 'user-1', email: 'manager@example.com' }, status: 'signed-in' });
});

afterEach(async () => {
  vi.clearAllTimers();
  if (storage) await storage.deleteCareerDatabase();
  vi.useRealTimers();
});

async function seedLinkedWorld(id: string, saves = 1, cloudRevision = 5): Promise<void> {
  for (let i = 0; i < saves; i += 1) {
    await storage.saveWorld(id, `World ${i}`, makeGameState({ seed: `seed-${i}` }));
  }
  // A stale local revision attaches cloud identity/revision but leaves the
  // world dirty (no cloudSyncedLocalRevision) — the normal "saved, not yet
  // synced" state these queue tests start from.
  await storage.markWorldCloudSynced(id, cloudRevision, 0, 'user-1');
}

async function seedCleanWorld(id: string, cloudRevision = 5): Promise<void> {
  await storage.saveWorld(id, 'Local', makeGameState({ seed: 'local-seed' }));
  const record = (await storage.getWorldRecord(id))!;
  await storage.markWorldCloudSynced(id, cloudRevision, record.localRevision!, 'user-1');
}

// makeGameState() defaults reference a club absent from its club map, so it
// fails validateCareer. Build the minimal referentially valid career instead.
function validCloudState(seed: string): DownloadedCloudWorld['state'] {
  const country = makeCountry();
  const competition = makeCompetition({
    id: 'competition:mini',
    teamCount: 1,
    tier: 1,
    type: 'league',
  });
  const club = makeClub({
    id: 'club:a',
    competitionId: competition.id,
    countryId: country.id,
  });
  const player = makePlayer({
    id: `player:${seed}`,
    clubId: club.id,
    nationalityId: country.id,
    birthCountryId: country.id,
  });
  const season = makeSeason({
    competitionClubs: { [competition.id]: [club.id] },
    fixtures: [],
    standings: { [competition.id]: [] },
  });
  return makeGameState({
    seed,
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: {},
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function invalidCloudState(): DownloadedCloudWorld['state'] {
  return {} as DownloadedCloudWorld['state'];
}

describe('useCloudStore — debounced single-flight sync', () => {
  it('coalesces ten saves inside the debounce window into one upload of the latest state', async () => {
    const id = 'world:coalesce';
    await seedLinkedWorld(id);
    const latest = makeGameState({ seed: 'latest' });
    for (let i = 0; i < 9; i += 1) {
      await storage.saveWorld(id, 'World', makeGameState({ seed: `save-${i}` }));
      await cloud.useCloudStore.getState().enqueueWorldSync(id);
    }
    await storage.saveWorld(id, 'World', latest);
    await cloud.useCloudStore.getState().enqueueWorldSync(id);

    await vi.advanceTimersByTimeAsync(1999);
    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await drain();

    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    expect(mocks.encodeWorldState).toHaveBeenCalledTimes(1);
    expect(mocks.encodeWorldState.mock.calls[0][0].seed).toBe('latest');
  });

  it('uploads at the 10000 ms max wait even with continuous saves', async () => {
    const id = 'world:maxwait';
    await seedLinkedWorld(id);
    for (let i = 0; i < 10; i += 1) {
      await storage.saveWorld(id, 'World', makeGameState({ seed: `save-${i}` }));
      await cloud.useCloudStore.getState().enqueueWorldSync(id);
      if (i < 9) await vi.advanceTimersByTimeAsync(1000);
    }
    await vi.advanceTimersByTimeAsync(999);
    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await drain();

    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
  });

  it('re-uploads once after a save during an in-flight upload and ends synced at the newer revision', async () => {
    const id = 'world:inflight';
    await seedLinkedWorld(id);
    let resolveUpload!: (summary: Summary) => void;
    mocks.uploadCloudWorld.mockImplementationOnce(
      () => new Promise<Summary>((resolve) => { resolveUpload = resolve; }),
    );

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('syncing');

    await storage.saveWorld(id, 'World', makeGameState({ seed: 'newer' }));
    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('syncing');

    resolveUpload(makeSummary(id, 6));
    await drain();

    const afterFirst = await storage.getWorldRecord(id);
    expect(afterFirst!.cloudSyncedLocalRevision).toBeUndefined();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('pending');

    await vi.advanceTimersByTimeAsync(1999);
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(2);

    const final = await storage.getWorldRecord(id);
    expect(final!.cloudSyncedLocalRevision).toBe(2);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('synced');
  });

  it('treats a network failure as offline without marking synced, and a later enqueue retries', async () => {
    const id = 'world:network';
    await seedLinkedWorld(id);
    mocks.uploadCloudWorld.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('offline');
    const failed = await storage.getWorldRecord(id);
    expect(failed!.cloudSyncedLocalRevision).toBeUndefined();

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(2);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('synced');
  });

  it('maps a 409 to conflict with the returned summary and stops automatic retries', async () => {
    const id = 'world:conflict';
    await seedLinkedWorld(id);
    const cloudSummary = makeSummary(id, 9);
    mocks.uploadCloudWorld.mockRejectedValueOnce(
      new ApiError(409, 'conflict', 'conflict', cloudSummary),
    );

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('conflict');
    expect(cloud.useCloudStore.getState().conflict).toEqual({ worldId: id, cloud: cloudSummary });

    await storage.saveWorld(id, 'World', makeGameState({ seed: 'after-conflict' }));
    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(10000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
  });

  it('does not auto-retry a 409 even when a save landed during the in-flight upload', async () => {
    const id = 'world:conflict-rerun';
    await seedLinkedWorld(id);
    const cloudSummary = makeSummary(id, 9);
    let rejectUpload!: (error: unknown) => void;
    mocks.uploadCloudWorld.mockImplementationOnce(
      () => new Promise<Summary>((_resolve, reject) => { rejectUpload = reject; }),
    );

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();

    await storage.saveWorld(id, 'World', makeGameState({ seed: 'during' }));
    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    rejectUpload(new ApiError(409, 'conflict', 'conflict', cloudSummary));
    await drain();

    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('conflict');
    await vi.advanceTimersByTimeAsync(10000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
  });

  it('clears auth and goes offline on 401 without touching local data', async () => {
    const id = 'world:401';
    await seedLinkedWorld(id);
    const before = await storage.getWorldRecord(id);
    mocks.uploadCloudWorld.mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'Unauthorized'));

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();

    expect(auth.useAuthStore.getState().user).toBeNull();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('offline');
    expect(await storage.getWorldRecord(id)).toEqual(before);
  });

  it('blocks a world owned by another account without uploading', async () => {
    const id = 'world:cross';
    await storage.saveWorld(id, 'World', makeGameState());
    await storage.markWorldCloudSynced(id, 3, 1, 'other');

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(10000);
    await drain();

    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('blocked-account');
  });

  it('syncWorld with allowUnlinked uploads an unlinked world without a base revision', async () => {
    const id = 'world:unlinked';
    await storage.saveWorld(id, 'World', makeGameState());

    await cloud.useCloudStore.getState().syncWorld(id, { allowUnlinked: true });
    await drain();

    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    const input = mocks.uploadCloudWorld.mock.calls[0][0] as UploadInput;
    expect(input.id).toBe(id);
    expect(input.baseRevision).toBeUndefined();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('synced');
  });

  it('runs a flushWorldSync requested during an in-flight upload immediately', async () => {
    const id = 'world:flush-inflight';
    await seedLinkedWorld(id);
    let resolveUpload!: (summary: Summary) => void;
    mocks.uploadCloudWorld.mockImplementationOnce(
      () => new Promise<Summary>((resolve) => { resolveUpload = resolve; }),
    );

    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('syncing');

    await cloud.useCloudStore.getState().flushWorldSync(id);
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);

    resolveUpload(makeSummary(id, 6));
    await drain();

    // No timer advance: the explicit request runs as soon as the first upload ends.
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(2);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('synced');
  });

  it('preserves syncWorld options for an explicit request made during an in-flight upload', async () => {
    const id = 'world:explicit-inflight';
    await storage.saveWorld(id, 'World', makeGameState());
    let rejectUpload!: (error: unknown) => void;
    mocks.uploadCloudWorld.mockImplementationOnce(
      () => new Promise<Summary>((_resolve, reject) => { rejectUpload = reject; }),
    );

    void cloud.useCloudStore.getState().syncWorld(id, { allowUnlinked: true });
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    const firstInput = mocks.uploadCloudWorld.mock.calls[0][0] as UploadInput;
    expect(firstInput.id).toBe(id);
    expect(firstInput.baseRevision).toBeUndefined();

    // The follow-up must keep allowUnlinked: true. A network error leaves the
    // record unlinked, so a lost option would skip the upload entirely.
    await cloud.useCloudStore.getState().syncWorld(id, { allowUnlinked: true });
    rejectUpload(new ApiError(0, 'network', 'offline'));
    await drain();

    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(2);
    const followUp = mocks.uploadCloudWorld.mock.calls[1][0] as UploadInput;
    expect(followUp.id).toBe(id);
    expect(followUp.baseRevision).toBeUndefined();
    expect(followUp.encoding).toBe('identity');
  });

  it('leaves no retry after early exits for missing, cross-account, and unlinked worlds', async () => {
    const missing = 'world:missing';
    const cross = 'world:cross-exit';
    const unlinked = 'world:unlinked-exit';
    await storage.saveWorld(cross, 'C', makeGameState());
    await storage.markWorldCloudSynced(cross, 3, 1, 'other');
    await storage.saveWorld(unlinked, 'U', makeGameState());

    await cloud.useCloudStore.getState().syncWorld(missing, { allowUnlinked: true });
    await cloud.useCloudStore.getState().syncWorld(cross, { allowUnlinked: true });
    await cloud.useCloudStore.getState().syncWorld(unlinked);

    await vi.advanceTimersByTimeAsync(10000);
    await drain();
    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();
    expect(cloud.useCloudStore.getState().statusByWorld[cross]).toBe('blocked-account');
    expect(cloud.useCloudStore.getState().statusByWorld[unlinked]).toBe('pending');
  });

  it('syncAllLocalWorlds uploads local worlds sequentially and isolates a failure', async () => {
    const a = 'world:a';
    const b = 'world:b';
    vi.setSystemTime(new Date('2026-11-20T00:00:00.000Z'));
    await storage.saveWorld(a, 'A', makeGameState());
    vi.setSystemTime(new Date('2026-11-20T00:00:01.000Z'));
    await storage.saveWorld(b, 'B', makeGameState());

    const order: string[] = [];
    let active = false;
    mocks.uploadCloudWorld.mockImplementation(async (input: UploadInput) => {
      expect(active).toBe(false);
      active = true;
      order.push(input.id);
      await drain();
      active = false;
      if (input.id === a) throw new ApiError(500, 'server', 'boom');
      return makeSummary(input.id, 1);
    });

    await cloud.useCloudStore.getState().syncAllLocalWorlds();
    await drain();

    expect(order).toEqual([b, a]);
    expect(cloud.useCloudStore.getState().statusByWorld[a]).toBe('error');
    expect(cloud.useCloudStore.getState().statusByWorld[b]).toBe('synced');
    expect(cloud.useCloudStore.getState().preparing).toBe(false);
  });

  it('flushWorldSync bypasses the remaining debounce without leaving a duplicate timer', async () => {
    const id = 'world:flush';
    await seedLinkedWorld(id);
    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();

    await cloud.useCloudStore.getState().flushWorldSync(id);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
  });

  it('unlinkCloudWorld clears cloud metadata, cancels the timer, and never uploads', async () => {
    const id = 'world:unlink';
    await seedLinkedWorld(id);
    await cloud.useCloudStore.getState().enqueueWorldSync(id);
    await cloud.useCloudStore.getState().unlinkCloudWorld(id);

    const record = await storage.getWorldRecord(id);
    expect(record!.cloudRevision).toBeUndefined();
    expect(record!.cloudUserId).toBeUndefined();
    expect(record!.cloudSyncedLocalRevision).toBeUndefined();
    expect(record!.state.seed).toBeTruthy();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('pending');

    await vi.advanceTimersByTimeAsync(10000);
    await drain();
    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();
  });

  it('refreshWorlds list failure preserves conflict and blocked-account statuses', async () => {
    const conflictId = 'world:conflict-state';
    const blockedId = 'world:blocked-state';
    const syncedId = 'world:synced-state';
    const conflict = { worldId: conflictId, cloud: makeSummary(conflictId, 4) };
    cloud.useCloudStore.setState({
      statusByWorld: {
        [conflictId]: 'conflict',
        [blockedId]: 'blocked-account',
        [syncedId]: 'synced',
      },
      conflict,
    });
    mocks.listCloudWorlds.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));

    await cloud.useCloudStore.getState().refreshWorlds();

    expect(cloud.useCloudStore.getState().statusByWorld).toMatchObject({
      [conflictId]: 'conflict',
      [blockedId]: 'blocked-account',
      [syncedId]: 'offline',
    });
    expect(cloud.useCloudStore.getState().conflict).toEqual(conflict);
    expect(auth.useAuthStore.getState().user).not.toBeNull();
  });

  it('refreshWorlds lists cloud worlds and clears auth on 401; init enqueues only dirty linked worlds', async () => {
    const listed = [makeSummary('cloud-a', 1)];
    mocks.listCloudWorlds.mockResolvedValueOnce(listed);
    await cloud.useCloudStore.getState().refreshWorlds();
    expect(cloud.useCloudStore.getState().worlds).toEqual(listed);

    const linked = 'world:linked';
    const unlinked = 'world:unlinked';
    await storage.saveWorld(linked, 'L', makeGameState());
    await storage.markWorldCloudSynced(linked, 2, 1, 'user-1');
    await storage.saveWorld(linked, 'L', makeGameState());
    await storage.saveWorld(unlinked, 'U', makeGameState());
    mocks.listCloudWorlds.mockResolvedValue([]);

    await cloud.useCloudStore.getState().init();
    await vi.advanceTimersByTimeAsync(2000);
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    expect((mocks.uploadCloudWorld.mock.calls[0][0] as UploadInput).id).toBe(linked);

    mocks.listCloudWorlds.mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'Unauthorized'));
    await cloud.useCloudStore.getState().refreshWorlds();
    expect(auth.useAuthStore.getState().user).toBeNull();
  });
});

describe('useCloudStore — download, conflict, recovery, and cloud delete', () => {
  it('downloads with no local copy under the same ID, marks it synced, and does not change the active world', async () => {
    await storage.saveWorld('active:world', 'Active', makeGameState({ seed: 'active-seed' }));
    expect(await storage.getActiveWorldId()).toBe('active:world');

    const id = 'world:download-new';
    await cloud.useCloudStore.getState().downloadCloudWorld(id);

    const record = (await storage.getWorldRecord(id))!;
    expect(record.state.seed).toBe('cloud-seed');
    expect(record.localRevision).toBe(1);
    expect(record.cloudRevision).toBe(7);
    expect(record.cloudUserId).toBe('user-1');
    expect(record.cloudSyncedLocalRevision).toBe(1);
    expect(await storage.getActiveWorldId()).toBe('active:world');
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('synced');
  });

  it('writes nothing for network/5xx/401 download failures and leaves the existing world untouched', async () => {
    const id = 'world:download-fail';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    const count = (await storage.listSavedWorlds()).length;

    mocks.downloadCloudWorld.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await cloud.useCloudStore.getState().downloadCloudWorld(id);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('offline');
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect((await storage.listSavedWorlds()).length).toBe(count);

    mocks.downloadCloudWorld.mockRejectedValueOnce(new ApiError(500, 'server', 'boom'));
    await cloud.useCloudStore.getState().downloadCloudWorld(id);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('error');
    expect(await storage.getWorldRecord(id)).toEqual(before);

    mocks.downloadCloudWorld.mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'Unauthorized'));
    await cloud.useCloudStore.getState().downloadCloudWorld(id);
    expect(auth.useAuthStore.getState().user).toBeNull();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('offline');
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect((await storage.listSavedWorlds()).length).toBe(count);
  });

  it('replaces a clean local world in place without creating a fork', async () => {
    const id = 'world:download-clean';
    await seedCleanWorld(id);

    await cloud.useCloudStore.getState().downloadCloudWorld(id);

    const record = (await storage.getWorldRecord(id))!;
    expect(record.state.seed).toBe('cloud-seed');
    expect(record.name).toBe(`Cloud ${id}`);
    expect(record.localRevision).toBe(2);
    expect(record.cloudRevision).toBe(7);
    expect(record.cloudSyncedLocalRevision).toBe(2);
    expect(await storage.getWorldRecord(`${id}:cloud:7`)).toBeNull();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('synced');
  });

  it('leaves a dirty local world untouched and saves a deterministic cloud fork', async () => {
    const id = 'world:download-dirty';
    await seedLinkedWorld(id);
    const before = (await storage.getWorldRecord(id))!;

    await cloud.useCloudStore.getState().downloadCloudWorld(id);

    expect(await storage.getWorldRecord(id)).toEqual(before);
    const forkId = `${id}:cloud:7`;
    const fork = (await storage.getWorldRecord(forkId))!;
    expect(fork.state.seed).toBe('cloud-seed');
    expect(fork.name).toBe(`Cloud ${id} (cloud r7)`);
    expect(fork.cloudRevision).toBeUndefined();
    expect(fork.cloudUserId).toBeUndefined();
    expect(fork.cloudSyncedLocalRevision).toBeUndefined();
    expect(fork.createdByUserId).toBeUndefined();
    expect(cloud.useCloudStore.getState().statusByWorld[forkId]).toBe('pending');
  });

  it('forks a clean local world owned by another account without re-linking it', async () => {
    const id = 'world:download-account-mismatch';
    await seedCleanWorld(id);
    // Keep the record clean (cloudSyncedLocalRevision === localRevision) but
    // owned by a different account: downloading must fork, never re-link it.
    await storage.markWorldCloudSynced(id, 5, 1, 'other-user');
    const before = (await storage.getWorldRecord(id))!;
    expect(before.cloudUserId).toBe('other-user');

    await cloud.useCloudStore.getState().downloadCloudWorld(id);

    expect(await storage.getWorldRecord(id)).toEqual(before);
    const fork = (await storage.getWorldRecord(`${id}:cloud:7`))!;
    expect(fork.state.seed).toBe('cloud-seed');
    expect(fork.cloudRevision).toBeUndefined();
    expect(fork.cloudUserId).toBeUndefined();
    expect(fork.cloudSyncedLocalRevision).toBeUndefined();
    expect(fork.createdByUserId).toBeUndefined();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).not.toBe('synced');
  });

  it('sets validationFailure and writes nothing when the cloud state fails validation', async () => {
    const id = 'world:download-invalid';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    mocks.downloadCloudWorld.mockResolvedValueOnce({
      summary: makeSummary(id, 8),
      state: invalidCloudState(),
      isPrevious: false,
    });

    await cloud.useCloudStore.getState().downloadCloudWorld(id);

    expect(cloud.useCloudStore.getState().validationFailure?.message).toBe(
      'Cloud snapshot failed validation',
    );
    expect(cloud.useCloudStore.getState().validationFailure?.worldId).toBe(id);
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect(await storage.getWorldRecord(`${id}:cloud:8`)).toBeNull();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).not.toBe('synced');
  });

  it('downloadPreviousSnapshot saves a recovery fork with no cloud metadata', async () => {
    const id = 'world:previous';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    cloud.useCloudStore.setState({ validationFailure: { message: 'prior failure' } });
    mocks.downloadCloudWorld.mockResolvedValueOnce({
      summary: makeSummary(id, 4),
      state: validCloudState('previous-seed'),
      isPrevious: true,
    });

    await cloud.useCloudStore.getState().downloadPreviousSnapshot(id);

    expect(mocks.downloadCloudWorld).toHaveBeenCalledWith(id, { previous: true });
    const forkId = `${id}:recovered:4`;
    const fork = (await storage.getWorldRecord(forkId))!;
    expect(fork.state.seed).toBe('previous-seed');
    expect(fork.name).toBe(`Cloud ${id} (recovered r4)`);
    expect(fork.cloudRevision).toBeUndefined();
    expect(fork.cloudUserId).toBeUndefined();
    expect(fork.cloudSyncedLocalRevision).toBeUndefined();
    expect(fork.createdByUserId).toBeUndefined();
    expect(cloud.useCloudStore.getState().statusByWorld[forkId]).toBe('pending');
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect(cloud.useCloudStore.getState().validationFailure).toBeNull();
  });

  it('sets validationFailure and writes nothing when the previous snapshot is invalid or fails', async () => {
    const id = 'world:previous-fail';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;

    mocks.downloadCloudWorld.mockResolvedValueOnce({
      summary: makeSummary(id, 4),
      state: invalidCloudState(),
      isPrevious: true,
    });
    await cloud.useCloudStore.getState().downloadPreviousSnapshot(id);
    expect(cloud.useCloudStore.getState().validationFailure?.message).toBe(
      'Cloud snapshot failed validation',
    );
    expect(cloud.useCloudStore.getState().validationFailure?.worldId).toBe(id);
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect(await storage.getWorldRecord(`${id}:recovered:4`)).toBeNull();

    mocks.downloadCloudWorld.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await cloud.useCloudStore.getState().downloadPreviousSnapshot(id);
    expect(cloud.useCloudStore.getState().validationFailure?.message).toBe(
      'Could not download previous snapshot',
    );
    expect(cloud.useCloudStore.getState().validationFailure?.worldId).toBe(id);
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect((await storage.listSavedWorlds()).length).toBe(1);
  });

  it('resolveConflict overwrite-cloud re-reads the local record, uses the exact revision, and clears conflict', async () => {
    const id = 'world:overwrite';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    cloud.useCloudStore.setState({ conflict: { worldId: id, cloud: makeSummary(id, 9) } });

    await cloud.useCloudStore.getState().resolveConflict('overwrite-cloud');

    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    const input = mocks.uploadCloudWorld.mock.calls[0][0] as UploadInput;
    expect(input.id).toBe(id);
    expect(input.overwriteRevision).toBe(9);
    expect(cloud.useCloudStore.getState().conflict).toBeNull();
    const after = (await storage.getWorldRecord(id))!;
    expect(after.cloudSyncedLocalRevision).toBe(after.localRevision);
    expect(after.state.seed).toBe(before.state.seed);
  });

  it('a stale 409 during overwrite updates conflict without overwriting local data', async () => {
    const id = 'world:overwrite-stale';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    const newer = makeSummary(id, 10);
    mocks.uploadCloudWorld.mockRejectedValueOnce(new ApiError(409, 'conflict', 'stale', newer));
    cloud.useCloudStore.setState({ conflict: { worldId: id, cloud: makeSummary(id, 9) } });

    await cloud.useCloudStore.getState().resolveConflict('overwrite-cloud');

    expect(cloud.useCloudStore.getState().conflict).toEqual({ worldId: id, cloud: newer });
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect(cloud.useCloudStore.getState().statusByWorld[id]).toBe('conflict');
  });

  it('resolveConflict overwrite-cloud clears an unusable conflict when the local record is missing', async () => {
    const id = 'world:overwrite-missing';
    cloud.useCloudStore.setState({ conflict: { worldId: id, cloud: makeSummary(id, 9) } });

    await cloud.useCloudStore.getState().resolveConflict('overwrite-cloud');

    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();
    expect(cloud.useCloudStore.getState().conflict).toBeNull();
  });

  it('resolveConflict download-cloud forks a dirty local world using the conflict revision', async () => {
    const id = 'world:resolve-dirty';
    await seedLinkedWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    cloud.useCloudStore.setState({ conflict: { worldId: id, cloud: makeSummary(id, 9) } });
    mocks.downloadCloudWorld.mockResolvedValueOnce({
      summary: makeSummary(id, 7),
      state: validCloudState('cloud-seed'),
      isPrevious: false,
    });

    await cloud.useCloudStore.getState().resolveConflict('download-cloud');

    const forkId = `${id}:cloud:9`;
    const fork = (await storage.getWorldRecord(forkId))!;
    expect(fork.name).toBe(`Cloud ${id} (cloud r9)`);
    expect(fork.state.seed).toBe('cloud-seed');
    expect(fork.cloudRevision).toBeUndefined();
    expect(await storage.getWorldRecord(id)).toEqual(before);
    expect(cloud.useCloudStore.getState().conflict).toBeNull();
  });

  it('resolveConflict download-cloud-fork always forks even a clean local world', async () => {
    const id = 'world:resolve-clean';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    cloud.useCloudStore.setState({ conflict: { worldId: id, cloud: makeSummary(id, 9) } });

    await cloud.useCloudStore.getState().resolveConflict('download-cloud-fork');

    const forkId = `${id}:cloud:9`;
    const fork = (await storage.getWorldRecord(forkId))!;
    expect(fork.state.seed).toBe('cloud-seed');
    expect(fork.name).toBe(`Cloud ${id} (cloud r9)`);
    expect(fork.cloudRevision).toBeUndefined();
    expect(fork.cloudUserId).toBeUndefined();
    expect(fork.cloudSyncedLocalRevision).toBeUndefined();
    expect(fork.createdByUserId).toBeUndefined();
    expect(await storage.getWorldRecord(id)).toEqual(before);
  });

  it('deleteCloudWorld calls the API with the exact revision, clears metadata, keeps local data, and refreshes', async () => {
    const id = 'world:delete';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;

    await cloud.useCloudStore.getState().deleteCloudWorld(id, 5);

    expect(mocks.deleteCloudWorld).toHaveBeenCalledWith(id, 5);
    expect(mocks.listCloudWorlds).toHaveBeenCalled();
    const after = (await storage.getWorldRecord(id))!;
    expect(after.state).toEqual(before.state);
    expect(after.localRevision).toBe(before.localRevision);
    expect(after.cloudRevision).toBeUndefined();
    expect(after.cloudUserId).toBeUndefined();
    expect(after.cloudSyncedLocalRevision).toBeUndefined();
    expect(after.createdByUserId).toBeUndefined();
  });

  it('a stale delete 409 refreshes the list and does not clear local metadata', async () => {
    const id = 'world:delete-stale';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;
    mocks.deleteCloudWorld.mockRejectedValueOnce(new ApiError(409, 'conflict', 'stale'));

    await cloud.useCloudStore.getState().deleteCloudWorld(id, 4);

    expect(mocks.deleteCloudWorld).toHaveBeenCalledWith(id, 4);
    expect(mocks.listCloudWorlds).toHaveBeenCalled();
    expect(await storage.getWorldRecord(id)).toEqual(before);
  });

  it('an upload completing after a successful cloud delete does not re-link the local world', async () => {
    const id = 'world:delete-inflight';
    await seedCleanWorld(id);
    const before = (await storage.getWorldRecord(id))!;

    let resolveUpload!: (summary: Summary) => void;
    mocks.uploadCloudWorld.mockImplementationOnce(
      () => new Promise<Summary>((resolve) => { resolveUpload = resolve; }),
    );
    let resolveDelete!: () => void;
    mocks.deleteCloudWorld.mockImplementationOnce(
      () => new Promise<void>((resolve) => { resolveDelete = resolve; }),
    );

    const uploading = cloud.useCloudStore.getState().syncWorld(id, { overwriteRevision: 5 });
    await drain();
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);

    const deleting = cloud.useCloudStore.getState().deleteCloudWorld(id, 5);
    await drain();
    expect(mocks.deleteCloudWorld).toHaveBeenCalledWith(id, 5);
    // The delete has not resolved yet, so its metadata is still present.
    expect((await storage.getWorldRecord(id))!.cloudRevision).toBe(5);

    resolveDelete();
    await deleting;
    expect((await storage.getWorldRecord(id))!.cloudRevision).toBeUndefined();

    resolveUpload(makeSummary(id, 6));
    await uploading;
    await drain();

    const after = (await storage.getWorldRecord(id))!;
    expect(after.state).toEqual(before.state);
    expect(after.localRevision).toBe(before.localRevision);
    expect(after.cloudRevision).toBeUndefined();
    expect(after.cloudUserId).toBeUndefined();
    expect(after.cloudSyncedLocalRevision).toBeUndefined();
    expect(cloud.useCloudStore.getState().statusByWorld[id]).not.toBe('synced');
  });

  it('clearConflict and clearValidationFailure reset their state', async () => {
    cloud.useCloudStore.setState({
      conflict: { worldId: 'x', cloud: makeSummary('x', 1) },
      validationFailure: { message: 'bad' },
    });
    await cloud.useCloudStore.getState().clearConflict();
    await cloud.useCloudStore.getState().clearValidationFailure();
    expect(cloud.useCloudStore.getState().conflict).toBeNull();
    expect(cloud.useCloudStore.getState().validationFailure).toBeNull();
  });

  it('unlinkCloudWorld never auto-uploads, but an explicit sync creates a new cloud world', async () => {
    const id = 'world:unlink-reset';
    await seedCleanWorld(id);

    await cloud.useCloudStore.getState().unlinkCloudWorld(id);
    expect(mocks.uploadCloudWorld).not.toHaveBeenCalled();

    await cloud.useCloudStore.getState().syncWorld(id, { allowUnlinked: true });
    expect(mocks.uploadCloudWorld).toHaveBeenCalledTimes(1);
    expect((await storage.getWorldRecord(id))!.cloudRevision).toBe(1);
  });
});
