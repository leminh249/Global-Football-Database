import { create } from 'zustand';
import {
  CloudApiError,
  deleteCloudWorld as apiDeleteCloudWorld,
  downloadCloudWorld as apiDownloadCloudWorld,
  listCloudWorlds,
  uploadCloudWorld,
  type CloudWorldSummary,
  type DownloadedCloudWorld,
} from '../lib/cloudApi';
import { validateCareer } from '../lib/careerValidation';
import { encodeWorldState } from '../lib/syncEncoder';
import {
  clearWorldCloudMeta,
  getWorldRecord,
  getWorldSummary,
  listSavedWorlds,
  markWorldCloudSynced,
  saveWorld,
  type SavedWorldRecord,
} from '../lib/storage';
import { useAuthStore } from './authStore';

export const SYNC_DEBOUNCE_MS = 2000;
export const SYNC_MAX_WAIT_MS = 10000;

export type WorldSyncStatus =
  | 'synced'
  | 'pending'
  | 'syncing'
  | 'offline'
  | 'conflict'
  | 'blocked-account'
  | 'error';

export type CloudConflict = { worldId: string; cloud: CloudWorldSummary };

export interface CloudValidationFailure {
  message: string;
  worldId?: string;
}

export class CloudValidationError extends Error implements CloudValidationFailure {
  readonly worldId?: string;

  constructor(message: string, worldId?: string) {
    super(message);
    this.name = 'CloudValidationError';
    this.worldId = worldId;
  }
}

export interface SyncWorldOptions {
  allowUnlinked?: boolean;
  overwriteRevision?: number;
}

export interface CloudStore {
  worlds: CloudWorldSummary[];
  statusByWorld: Record<string, WorldSyncStatus>;
  preparing: boolean;
  conflict: CloudConflict | null;
  validationFailure: CloudValidationFailure | null;
  refreshWorlds(): Promise<void>;
  enqueueWorldSync(worldId: string): Promise<void>;
  flushWorldSync(worldId: string): Promise<void>;
  syncWorld(worldId: string, options?: SyncWorldOptions): Promise<void>;
  syncAllLocalWorlds(): Promise<void>;
  downloadCloudWorld(id: string): Promise<void>;
  downloadPreviousSnapshot(id: string): Promise<void>;
  deleteCloudWorld(id: string, expectedRevision: number): Promise<void>;
  resolveConflict(
    action: 'overwrite-cloud' | 'download-cloud' | 'download-cloud-fork',
  ): Promise<void>;
  clearConflict(): void;
  clearValidationFailure(): void;
  unlinkCloudWorld(id: string): Promise<void>;
  init(): Promise<void>;
}

// Queue state is module-scoped so every caller of enqueueWorldSync coalesces
// into the same per-world timer and single in-flight upload.
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const firstQueuedAt = new Map<string, number>();
const inFlight = new Map<string, true>();
const rerun = new Map<string, true>();
// Explicit sync requests that arrived while a world was uploading; unlike
// save-coalescing reruns these run immediately, with their original options.
const explicitReruns = new Map<string, SyncWorldOptions>();
// Bumped when a world's cloud copy is deleted. An upload that started before
// the bump must never mark the local record synced when it finishes afterwards.
const invalidationEpochs = new Map<string, number>();
let preparingDepth = 0;

function updateStatus(worldId: string, status: WorldSyncStatus): void {
  useCloudStore.setState((state) => ({
    statusByWorld: { ...state.statusByWorld, [worldId]: status },
  }));
}

// A list failure only says something about connectivity. Decision and terminal
// states must survive it, otherwise state.conflict would have no matching
// per-world status and the user would lose the resolution path.
const CONNECTIVITY_STATUSES: ReadonlySet<WorldSyncStatus> = new Set([
  'synced',
  'pending',
  'offline',
  'error',
]);

function setAllStatuses(status: WorldSyncStatus): void {
  const statusByWorld: Record<string, WorldSyncStatus> = {};
  for (const [id, prior] of Object.entries(useCloudStore.getState().statusByWorld)) {
    statusByWorld[id] = CONNECTIVITY_STATUSES.has(prior) ? status : prior;
  }
  useCloudStore.setState({ statusByWorld });
}

function beginPreparing(): void {
  preparingDepth += 1;
  useCloudStore.setState({ preparing: true });
}

function endPreparing(): void {
  preparingDepth = Math.max(0, preparingDepth - 1);
  if (preparingDepth === 0) useCloudStore.setState({ preparing: false });
}

function cancelTimer(worldId: string): void {
  const timer = timers.get(worldId);
  if (timer !== undefined) clearTimeout(timer);
  timers.delete(worldId);
}

function clearTimer(worldId: string): void {
  cancelTimer(worldId);
  firstQueuedAt.delete(worldId);
}

function scheduleTimer(worldId: string): void {
  cancelTimer(worldId);
  const now = Date.now();
  if (!firstQueuedAt.has(worldId)) firstQueuedAt.set(worldId, now);
  const remaining = SYNC_MAX_WAIT_MS - (now - firstQueuedAt.get(worldId)!);
  const delay = Math.min(SYNC_DEBOUNCE_MS, Math.max(0, remaining));
  const timer = setTimeout(() => {
    timers.delete(worldId);
    firstQueuedAt.delete(worldId);
    void runUpload(worldId, { allowUnlinked: true });
  }, delay);
  timers.set(worldId, timer);
}

function summaryFromRecord(record: SavedWorldRecord): CloudWorldSummary {
  return {
    id: record.id,
    name: record.name,
    seed: record.seed,
    seasonYear: record.seasonYear,
    currentWeek: record.currentWeek,
    clubCount: record.clubCount,
    revision: record.cloudRevision ?? 0,
    sizeBytes: 0,
    updatedAt: record.updatedAt,
  };
}

function applyUploadError(error: unknown, worldId: string, record: SavedWorldRecord): void {
  if (error instanceof CloudApiError) {
    if (error.status === 401) {
      useAuthStore.setState({ user: null, status: 'offline' });
      updateStatus(worldId, 'offline');
      return;
    }
    if (error.status === 409) {
      updateStatus(worldId, 'conflict');
      useCloudStore.setState({
        conflict: { worldId, cloud: error.world ?? summaryFromRecord(record) },
      });
      return;
    }
    if (error.code === 'network') {
      updateStatus(worldId, 'offline');
      return;
    }
  }
  updateStatus(worldId, 'error');
}

async function runUpload(worldId: string, options: SyncWorldOptions = {}): Promise<void> {
  const user = useAuthStore.getState().user;
  if (!user) return;
  if (inFlight.has(worldId)) {
    rerun.set(worldId, true);
    return;
  }

  inFlight.set(worldId, true);
  try {
    const record = await getWorldRecord(worldId);
    if (!record) {
      rerun.delete(worldId);
      return;
    }
    if (record.cloudUserId !== undefined && record.cloudUserId !== user.id) {
      rerun.delete(worldId);
      updateStatus(worldId, 'blocked-account');
      return;
    }
    if (record.cloudRevision === undefined && !options.allowUnlinked) {
      rerun.delete(worldId);
      updateStatus(worldId, 'pending');
      return;
    }

    updateStatus(worldId, 'syncing');
    // Capture before encoding/upload: a cloud delete during either step must
    // invalidate this upload's right to re-link the local record.
    const uploadEpoch = invalidationEpochs.get(worldId) ?? 0;
    let needsRerun = false;
    beginPreparing();
    try {
      // Snapshot before encoding: saveWorld may advance localRevision while the
      // upload is in flight, and markWorldCloudSynced rejects a stale snapshot.
      const snapshotLocalRevision = record.localRevision ?? 0;
      const encoded = await encodeWorldState(record.state);
      const summary = await uploadCloudWorld({
        id: record.id,
        name: record.name,
        seed: record.seed,
        seasonYear: record.seasonYear,
        currentWeek: record.currentWeek,
        clubCount: record.clubCount,
        body: encoded.body,
        encoding: encoded.encoding,
        contentSha256: encoded.contentSha256,
        stateSha256: encoded.stateSha256,
        ...(record.cloudRevision !== undefined
          ? { baseRevision: record.cloudRevision }
          : {}),
        ...(options.overwriteRevision !== undefined
          ? { overwriteRevision: options.overwriteRevision }
          : {}),
      });
      if ((invalidationEpochs.get(worldId) ?? 0) !== uploadEpoch) {
        // The cloud copy was deleted while this upload was in flight. Leave
        // local metadata alone and let a later explicit sync decide.
        rerun.delete(worldId);
        updateStatus(worldId, 'pending');
        return;
      }
      const synced = await markWorldCloudSynced(
        record.id,
        summary.revision,
        snapshotLocalRevision,
        user.id,
      );
      if (synced) {
        updateStatus(worldId, 'synced');
        if (useCloudStore.getState().conflict?.worldId === worldId) {
          useCloudStore.setState({ conflict: null });
        }
      } else {
        updateStatus(worldId, 'pending');
        needsRerun = true;
      }
    } catch (error) {
      applyUploadError(error, worldId, record);
    } finally {
      endPreparing();
    }

    if (!explicitReruns.has(worldId)) {
      const status = useCloudStore.getState().statusByWorld[worldId];
      if (status === 'conflict' || !useAuthStore.getState().user) {
        // A 409 ends automatic retries; a 401 leaves no user to upload as.
        rerun.delete(worldId);
      } else if (needsRerun || rerun.get(worldId)) {
        rerun.delete(worldId);
        updateStatus(worldId, 'pending');
        scheduleTimer(worldId);
      }
    }
  } finally {
    inFlight.delete(worldId);
    const explicit = explicitReruns.get(worldId);
    if (explicit !== undefined) {
      explicitReruns.delete(worldId);
      // An explicit request wins over a save-coalescing rerun: it re-reads the
      // record, so it already captures the latest local state.
      rerun.delete(worldId);
      void runUpload(worldId, explicit);
    }
  }
}

async function enqueueWorldSync(worldId: string): Promise<void> {
  const user = useAuthStore.getState().user;
  if (!user) return;
  // A 409 stops automatic retries for that world until an explicit action.
  if (useCloudStore.getState().statusByWorld[worldId] === 'conflict') return;

  const record = await getWorldSummary(worldId);
  if (!record) return;
  if (record.cloudUserId !== undefined && record.cloudUserId !== user.id) {
    updateStatus(worldId, 'blocked-account');
    return;
  }
  if (inFlight.has(worldId)) {
    rerun.set(worldId, true);
    return;
  }

  const canAutoSync =
    (record.cloudRevision !== undefined && record.cloudUserId === user.id) ||
    (record.cloudUserId === undefined && record.createdByUserId === user.id);
  if (!canAutoSync) {
    updateStatus(worldId, 'pending');
    return;
  }
  scheduleTimer(worldId);
  updateStatus(worldId, 'pending');
}

async function syncWorld(worldId: string, options: SyncWorldOptions = {}): Promise<void> {
  clearTimer(worldId);
  if (inFlight.has(worldId)) {
    explicitReruns.set(worldId, options);
    return;
  }
  await runUpload(worldId, options);
}

async function flushWorldSync(worldId: string): Promise<void> {
  clearTimer(worldId);
  await syncWorld(worldId, { allowUnlinked: true });
}

async function syncAllLocalWorlds(): Promise<void> {
  const user = useAuthStore.getState().user;
  if (!user) return;
  beginPreparing();
  try {
    const summaries = await listSavedWorlds();
    for (const summary of summaries) {
      try {
        await syncWorld(summary.id, { allowUnlinked: true });
      } catch {
        // One failing world must not block the rest of the local worlds.
      }
    }
  } finally {
    endPreparing();
  }
}

function applyCloudError(error: unknown, worldId: string): void {
  if (error instanceof CloudApiError) {
    if (error.status === 401) {
      useAuthStore.setState({ user: null, status: 'offline' });
      updateStatus(worldId, 'offline');
      return;
    }
    if (error.code === 'network') {
      updateStatus(worldId, 'offline');
      return;
    }
  }
  updateStatus(worldId, 'error');
}

interface ApplyDownloadOptions {
  previous?: boolean;
  forceFork?: boolean;
  forkRevision?: number;
  failureMessage?: string;
}

async function applyDownload(worldId: string, options: ApplyDownloadOptions = {}): Promise<void> {
  const user = useAuthStore.getState().user;
  if (!user) return;

  let downloaded: DownloadedCloudWorld;
  try {
    downloaded = await apiDownloadCloudWorld(worldId, options.previous ? { previous: true } : {});
  } catch (error) {
    applyCloudError(error, worldId);
    if (options.failureMessage) {
      useCloudStore.setState({
        validationFailure: new CloudValidationError(options.failureMessage, worldId),
      });
    }
    return;
  }

  const state = validateCareer(downloaded.state);
  if (!state) {
    useCloudStore.setState({
      validationFailure: new CloudValidationError('Cloud snapshot failed validation', worldId),
    });
    return;
  }

  const local = await getWorldRecord(worldId);
  const accountMismatch =
    local !== null && local.cloudUserId !== undefined && local.cloudUserId !== user.id;
  const clean = local !== null && local.cloudSyncedLocalRevision === local.localRevision;
  const fork = options.forceFork || accountMismatch || (local !== null && !clean);

  if (fork) {
    const revision = options.forkRevision ?? downloaded.summary.revision;
    const label = options.previous ? 'recovered' : 'cloud';
    const forkId = `${worldId}:${label}:${revision}`;
    await saveWorld(forkId, `${downloaded.summary.name} (${label} r${revision})`, state, {
      activate: false,
    });
    updateStatus(forkId, 'pending');
  } else {
    const saved = await saveWorld(worldId, downloaded.summary.name, state, { activate: false });
    await markWorldCloudSynced(
      worldId,
      downloaded.summary.revision,
      saved.localRevision ?? 0,
      user.id,
    );
    updateStatus(worldId, 'synced');
  }

  if (useCloudStore.getState().conflict?.worldId === worldId) {
    useCloudStore.setState({ validationFailure: null, conflict: null });
  } else {
    useCloudStore.setState({ validationFailure: null });
  }
}

async function downloadCloudWorld(worldId: string): Promise<void> {
  await applyDownload(worldId);
}

async function downloadPreviousSnapshot(worldId: string): Promise<void> {
  await applyDownload(worldId, {
    previous: true,
    forceFork: true,
    failureMessage: 'Could not download previous snapshot',
  });
}

async function deleteCloudWorld(worldId: string, expectedRevision: number): Promise<void> {
  // A queued upload would recreate the just-deleted cloud world from local data.
  clearTimer(worldId);
  rerun.delete(worldId);
  explicitReruns.delete(worldId);
  try {
    await apiDeleteCloudWorld(worldId, expectedRevision);
  } catch (error) {
    if (error instanceof CloudApiError && error.status === 409) {
      await refreshWorlds();
      return;
    }
    applyCloudError(error, worldId);
    return;
  }
  // Bump synchronously before any further await: an upload resolving from here
  // on is stale and must not re-link the just-deleted world.
  invalidationEpochs.set(worldId, (invalidationEpochs.get(worldId) ?? 0) + 1);
  clearTimer(worldId);
  rerun.delete(worldId);
  explicitReruns.delete(worldId);
  await clearWorldCloudMeta(worldId);
  if (useCloudStore.getState().conflict?.worldId === worldId) {
    useCloudStore.setState({ conflict: null });
  }
  updateStatus(worldId, 'pending');
  await refreshWorlds();
}

async function resolveConflict(
  action: 'overwrite-cloud' | 'download-cloud' | 'download-cloud-fork',
): Promise<void> {
  const conflict = useCloudStore.getState().conflict;
  if (!conflict) return;
  const { worldId, cloud } = conflict;
  if (action === 'overwrite-cloud') {
    const local = await getWorldRecord(worldId);
    if (!local) {
      // Nothing local to upload, so this conflict can no longer be resolved.
      useCloudStore.setState({ conflict: null });
      return;
    }
    await syncWorld(worldId, { overwriteRevision: cloud.revision });
    return;
  }
  await applyDownload(worldId, {
    ...(action === 'download-cloud-fork' ? { forceFork: true } : {}),
    forkRevision: cloud.revision,
  });
}

function clearConflict(): void {
  useCloudStore.setState({ conflict: null });
}

function clearValidationFailure(): void {
  useCloudStore.setState({ validationFailure: null });
}

async function unlinkCloudWorld(id: string): Promise<void> {
  clearTimer(id);
  rerun.delete(id);
  explicitReruns.delete(id);
  await clearWorldCloudMeta(id);
  if (useCloudStore.getState().conflict?.worldId === id) {
    useCloudStore.setState({ conflict: null });
  }
  updateStatus(id, 'pending');
}

async function refreshWorlds(): Promise<void> {
  try {
    const worlds = await listCloudWorlds();
    useCloudStore.setState({ worlds });
  } catch (error) {
    if (error instanceof CloudApiError && error.status === 401) {
      useAuthStore.setState({ user: null, status: 'offline' });
    }
    setAllStatuses(error instanceof CloudApiError && error.code === 'server' ? 'error' : 'offline');
  }
}

async function init(): Promise<void> {
  const user = useAuthStore.getState().user;
  if (!user) return;
  await refreshWorlds();
  const summaries = await listSavedWorlds();
  for (const summary of summaries) {
    if (
      summary.cloudUserId === user.id &&
      summary.localRevision !== summary.cloudSyncedLocalRevision
    ) {
      await enqueueWorldSync(summary.id);
    }
  }
}

export const useCloudStore = create<CloudStore>(() => ({
  worlds: [],
  statusByWorld: {},
  preparing: false,
  conflict: null,
  validationFailure: null,
  refreshWorlds,
  enqueueWorldSync,
  flushWorldSync,
  syncWorld,
  syncAllLocalWorlds,
  downloadCloudWorld,
  downloadPreviousSnapshot,
  deleteCloudWorld,
  resolveConflict,
  clearConflict,
  clearValidationFailure,
  unlinkCloudWorld,
  init,
}));
