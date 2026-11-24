import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudWorldSummary, UploadCloudWorldInput } from '../lib/cloudApi';
import { makeGameState } from '../test/fixtures';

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
}));

vi.mock('../lib/cloudApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/cloudApi')>();
  return {
    ...actual,
    listCloudWorlds: (...args: unknown[]) => mocks.listCloudWorlds(...args),
    uploadCloudWorld: (...args: unknown[]) => mocks.uploadCloudWorld(...args),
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
  mocks.encodeWorldState.mockImplementation(async () => ({
    body: new Uint8Array([1, 2, 3]),
    encoding: 'identity',
    contentSha256: 'content',
    stateSha256: 'state',
    sizeBytes: 3,
  }));
  mocks.uploadCloudWorld.mockImplementation(async (input: UploadInput) => makeSummary(input.id, 1));
  mocks.listCloudWorlds.mockResolvedValue([]);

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
