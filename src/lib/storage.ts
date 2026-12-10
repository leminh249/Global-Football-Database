import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { worldTemplateSchema } from '../domain/schema';
import { archivePastSeasons, currentSeason } from '../domain/selectors';
import type { GameState, WorldTemplate } from '../domain/types';
import {
  applyPlayerScalars,
  applySimulationDelta,
  computePlayerOrderHash,
  stripPlayerScalars,
  type PlayerScalarSnapshot,
  type SimulationDelta,
  type StoredSimulationDelta,
} from '../sim/delta';
import { validateCareer } from './careerValidation';
import { APP_VERSION, SCHEMA_VERSION } from './version';
import { restoreWorldChunk, splitWorldState, type WorldChunk } from './worldChunks';

export interface SavedWorldSummary {
  id: string;
  name: string;
  seed: string;
  updatedAt: string;
  seasonYear: number;
  currentWeek: number;
  clubCount: number;
  localRevision?: number;
  cloudRevision?: number;
  cloudSyncedLocalRevision?: number;
  cloudUserId?: string;
  createdByUserId?: string;
}

export interface SavedWorldRecord extends SavedWorldSummary {
  state: GameState;
}

interface StoredWorldRecord extends SavedWorldRecord {
  chunkCount?: number;
}

export interface SaveWorldOptions {
  activate?: boolean;
}

interface GfdDB extends DBSchema {
  career: { key: 'current'; value: GameState };
  backup: { key: 'previous'; value: GameState };
  meta: { key: 'app'; value: StorageMeta };
  worlds: { key: string; value: StoredWorldRecord };
  worldChunks: { key: [string, number]; value: WorldChunk };
  worldSummaries: { key: string; value: SavedWorldSummary };
  worldDeltas: { key: [string, number]; value: StoredSimulationDelta };
  worldPlayerScalars: { key: string; value: PlayerScalarSnapshot };
  worldTemplate: { key: 'global'; value: WorldTemplate };
  active: { key: 'currentId'; value: string };
}

export interface StorageMeta {
  appVersion: string;
  schemaVersion: typeof SCHEMA_VERSION;
  lastSavedAt: string;
  seed: string;
}

export interface LoadedCareer {
  career: GameState;
  meta: StorageMeta;
  restoredFromBackup: boolean;
}

export class CareerStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CareerStorageError';
  }
}

export const STORAGE_DB_VERSION = 7;

type GfdStoreName =
  | 'career'
  | 'backup'
  | 'meta'
  | 'worlds'
  | 'worldChunks'
  | 'worldSummaries'
  | 'worldDeltas'
  | 'worldPlayerScalars'
  | 'worldTemplate'
  | 'active';
const REQUIRED_STORES: readonly GfdStoreName[] = [
  'career',
  'backup',
  'meta',
  'worlds',
  'worldChunks',
  'worldSummaries',
  'worldDeltas',
  'worldPlayerScalars',
  'worldTemplate',
  'active',
];

function createMissingStores(db: IDBPDatabase<GfdDB>): void {
  if (!db.objectStoreNames.contains('career')) db.createObjectStore('career');
  if (!db.objectStoreNames.contains('backup')) db.createObjectStore('backup');
  if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
  if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds');
  if (!db.objectStoreNames.contains('worldChunks')) db.createObjectStore('worldChunks');
  if (!db.objectStoreNames.contains('worldSummaries')) db.createObjectStore('worldSummaries');
  if (!db.objectStoreNames.contains('worldDeltas')) db.createObjectStore('worldDeltas');
  if (!db.objectStoreNames.contains('worldPlayerScalars')) db.createObjectStore('worldPlayerScalars');
  if (!db.objectStoreNames.contains('worldTemplate')) db.createObjectStore('worldTemplate');
  if (!db.objectStoreNames.contains('active')) db.createObjectStore('active');
}

let dbPromise: Promise<IDBPDatabase<GfdDB>> | null = null;

export function openStorage(): Promise<IDBPDatabase<GfdDB>> {
  if (!dbPromise) {
    dbPromise = (async () => {
      let db = await openDB<GfdDB>('gfd', STORAGE_DB_VERSION, {
        upgrade(upgradeDb) {
          createMissingStores(upgradeDb);
        },
        blocking() {
          db.close();
          dbPromise = null;
        },
        terminated() {
          dbPromise = null;
        },
      });

      const hasMissingStores = REQUIRED_STORES.some((s) => !db.objectStoreNames.contains(s));
      if (hasMissingStores) {
        const nextVersion = db.version + 1;
        db.close();
        db = await openDB<GfdDB>('gfd', nextVersion, {
          upgrade(upgradeDb) {
            createMissingStores(upgradeDb);
          },
          blocking() {
            db.close();
            dbPromise = null;
          },
          terminated() {
            dbPromise = null;
          },
        });
      }

      return db;
    })().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function metaFor(career: GameState): StorageMeta {
  return {
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    lastSavedAt: career.updatedAt,
    seed: career.seed,
  };
}

function isStorageMeta(value: unknown): value is StorageMeta {
  if (typeof value !== 'object' || value === null) return false;
  const meta = value as Record<string, unknown>;
  return typeof meta.appVersion === 'string'
    && meta.schemaVersion === SCHEMA_VERSION
    && typeof meta.lastSavedAt === 'string'
    && typeof meta.seed === 'string';
}

function toSummary(record: SavedWorldSummary): SavedWorldSummary {
  const summary: SavedWorldSummary = {
    id: record.id,
    name: record.name,
    seed: record.seed,
    updatedAt: record.updatedAt,
    seasonYear: record.seasonYear,
    currentWeek: record.currentWeek,
    clubCount: record.clubCount,
  };
  if (record.localRevision !== undefined) summary.localRevision = record.localRevision;
  if (record.cloudRevision !== undefined) summary.cloudRevision = record.cloudRevision;
  if (record.cloudSyncedLocalRevision !== undefined) {
    summary.cloudSyncedLocalRevision = record.cloudSyncedLocalRevision;
  }
  if (record.cloudUserId !== undefined) summary.cloudUserId = record.cloudUserId;
  if (record.createdByUserId !== undefined) summary.createdByUserId = record.createdByUserId;
  return summary;
}

function worldDeltaRange(id: string): IDBKeyRange {
  return IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
}

export async function saveWorld(
  id: string,
  name: string,
  state: GameState,
  options?: SaveWorldOptions,
): Promise<SavedWorldSummary>;
export async function saveWorld(
  id: string,
  name: string,
  state: GameState,
  delta?: SimulationDelta,
  options?: SaveWorldOptions,
): Promise<SavedWorldSummary>;
export async function saveWorld(
  id: string,
  name: string,
  state: GameState,
  deltaOrOptions?: SimulationDelta | SaveWorldOptions,
  options: SaveWorldOptions = {},
): Promise<SavedWorldSummary> {
  const isOptions = (value: unknown): value is SaveWorldOptions =>
    typeof value === 'object' && value !== null && 'activate' in value;
  const delta = isOptions(deltaOrOptions) ? undefined : (deltaOrOptions as SimulationDelta | undefined);
  const effectiveOptions = isOptions(deltaOrOptions) ? deltaOrOptions : options;

  const db = await openStorage();
  const tx = db.transaction(
    ['worlds', 'worldChunks', 'worldSummaries', 'worldDeltas', 'worldPlayerScalars', 'active', 'meta'],
    'readwrite',
  );
  // Read the lightweight summary, never the full world state: incremental saves stay cheap.
  const existingSummary = await tx.objectStore('worldSummaries').get(id);
  const season = currentSeason(state);
  const now = new Date().toISOString();
  const trimmedName = name.trim() || 'New World';

  const summary: SavedWorldSummary = {
    id,
    name: trimmedName,
    seed: state.seed,
    updatedAt: now,
    seasonYear: season.year,
    currentWeek: season.currentWeek,
    clubCount: Object.keys(state.clubs).length,
    localRevision: (existingSummary?.localRevision ?? 0) + 1,
  };
  if (existingSummary?.cloudRevision !== undefined) summary.cloudRevision = existingSummary.cloudRevision;
  if (existingSummary?.cloudSyncedLocalRevision !== undefined) {
    summary.cloudSyncedLocalRevision = existingSummary.cloudSyncedLocalRevision;
  }
  if (existingSummary?.cloudUserId !== undefined) summary.cloudUserId = existingSummary.cloudUserId;
  if (existingSummary?.createdByUserId !== undefined) {
    summary.createdByUserId = existingSummary.createdByUserId;
  }


  const storageMeta: StorageMeta = {
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    lastSavedAt: now,
    seed: state.seed,
  };

  const deltasStore = tx.objectStore('worldDeltas');
  const scalarsStore = tx.objectStore('worldPlayerScalars');

  const MAX_INCREMENTAL_DELTAS = 40;
  let savedIncrementally = false;
  if (delta && !delta.rollover) {
    const [baseKey, existingMeta] = await Promise.all([
      tx.objectStore('worlds').getKey(id),
      scalarsStore.get(id),
    ]);
    if (
      baseKey !== undefined
      && existingMeta
      && existingMeta.baseSeasonId === delta.seasonId
      && existingMeta.playerCount === delta.playerCount
      && existingMeta.playerOrderHash === delta.playerOrderHash
    ) {
      const lastCursor = await deltasStore.openKeyCursor(worldDeltaRange(id), 'prev');
      const nextSeq = lastCursor ? lastCursor.key[1] + 1 : 1;
      if (nextSeq <= MAX_INCREMENTAL_DELTAS) {
        const { stored, scalars } = stripPlayerScalars({ ...delta, updatedAt: now });
        scalars.baseSeasonId = delta.seasonId;
        await deltasStore.put(stored, [id, nextSeq]);
        await scalarsStore.put(scalars, id);
        // The lightweight worldSummaries row below carries the advanced revision metadata;
        // the base worlds record stays untouched for delta replay.
        savedIncrementally = true;
      }
    }
  }

  if (!savedIncrementally) {
    const snapshot = splitWorldState({ ...state, updatedAt: now });
    const record: StoredWorldRecord = {
      ...summary,
      state: snapshot.state,
      chunkCount: snapshot.chunks.length,
    };
    const { playerCount, playerOrderHash } = computePlayerOrderHash(state.players);
    await tx.objectStore('worlds').put(record, id);
    await tx.objectStore('worldChunks').delete(worldDeltaRange(id));
    for (const [index, chunk] of snapshot.chunks.entries()) {
      await tx.objectStore('worldChunks').put(chunk, [id, index]);
    }
    await deltasStore.delete(worldDeltaRange(id));
    await scalarsStore.put(
      {
        baseSeasonId: season.id,
        playerCount,
        playerOrderHash,
        floats: null,
        ints: null,
      },
      id,
    );
  }

  await tx.objectStore('worldSummaries').put(summary, id);
  if (effectiveOptions.activate !== false) {
    await tx.objectStore('active').put(id, 'currentId');
  }
  await tx.objectStore('meta').put(storageMeta, 'app');

  await tx.done;
  return summary;
}

export async function listSavedWorlds(): Promise<SavedWorldSummary[]> {
  const db = await openStorage();

  // Fast path: read only lightweight summaries (~200 B each) instead of 30 MB world states.
  const fastSummaries = await db.getAll('worldSummaries');
  if (fastSummaries.length > 0) {
    return fastSummaries
      .map(toSummary)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  const tx = db.transaction(['worlds', 'worldSummaries', 'career', 'backup', 'active'], 'readwrite');
  const worldsStore = tx.objectStore('worlds');
  const summariesStore = tx.objectStore('worldSummaries');
  const existingKeys = await worldsStore.getAllKeys();

  if (existingKeys.length > 0) {
    const records = await worldsStore.getAll();
    const summaries = records.map(toSummary);
    for (const summary of summaries) {
      await summariesStore.put(summary, summary.id);
    }
    await tx.done;
    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  const legacyCurrent = await tx.objectStore('career').get('current');
  const valid = validateCareer(legacyCurrent);
  if (valid) {
    const season = currentSeason(valid);
    const migratedSummary: SavedWorldSummary = {
      id: 'legacy-world',
      name: 'My World',
      seed: valid.seed,
      updatedAt: valid.updatedAt || new Date().toISOString(),
      seasonYear: season.year,
      currentWeek: season.currentWeek,
      clubCount: Object.keys(valid.clubs).length,
    };
    const migratedRecord: SavedWorldRecord = {
      ...migratedSummary,
      state: valid,
    };
    await worldsStore.put(migratedRecord, migratedSummary.id);
    await summariesStore.put(migratedSummary, migratedSummary.id);
    await tx.objectStore('active').put(migratedSummary.id, 'currentId');
    // Clear legacy single-career stores once migrated so deleting this world cannot resurrect it.
    await tx.objectStore('career').delete('current');
    await tx.objectStore('backup').delete('previous');
    lastSavedCareer = null;
    await tx.done;
    return [migratedSummary];
  }

  await tx.done;
  return [];
}

export async function loadWorld(
  id: string,
): Promise<{ record: SavedWorldRecord; restoredFromBackup: boolean } | null> {
  const db = await openStorage();
  const tx = db.transaction(
    ['worlds', 'worldChunks', 'worldSummaries', 'worldDeltas', 'worldPlayerScalars', 'active'],
    'readwrite',
  );
  const [raw, existingSummary] = await Promise.all([
    tx.objectStore('worlds').get(id),
    tx.objectStore('worldSummaries').get(id),
  ]);

  if (!raw) {
    await tx.done;
    return null;
  }

  if (raw.chunkCount) {
    let cursor = await tx.objectStore('worldChunks').openCursor(worldDeltaRange(id));
    let count = 0;
    while (cursor) {
      restoreWorldChunk(raw.state, cursor.value);
      count++;
      cursor = await cursor.continue();
    }
    if (count !== raw.chunkCount) throw new CareerStorageError('World snapshot is incomplete.');
  }

  const scalars = await tx.objectStore('worldPlayerScalars').get(id);
  let reconstructed: GameState = raw.state;
  let appliedDeltas = 0;
  try {
    let deltaCursor = await tx.objectStore('worldDeltas').openCursor(worldDeltaRange(id));
    while (deltaCursor) {
      reconstructed = applySimulationDelta(reconstructed, deltaCursor.value);
      appliedDeltas += 1;
      deltaCursor = await deltaCursor.continue();
    }
    if (appliedDeltas > 0 && scalars) {
      applyPlayerScalars(reconstructed, scalars);
    }
  } catch {
    await tx.done;
    return null;
  }

  // Archive before validation so the parser never clones dropped timelines.
  archivePastSeasons(reconstructed);
  const valid = validateCareer(reconstructed);
  if (!valid) {
    await tx.done;
    return null;
  }

  const season = currentSeason(valid);
  if (!scalars) {
    const { playerCount, playerOrderHash } = computePlayerOrderHash(valid.players);
    await tx.objectStore('worldPlayerScalars').put(
      {
        baseSeasonId: season.id,
        playerCount,
        playerOrderHash,
        floats: null,
        ints: null,
      },
      id,
    );
  }

  const record: SavedWorldRecord = {
    ...raw,
    updatedAt: valid.updatedAt || existingSummary?.updatedAt || raw.updatedAt,
    seasonYear: season.year,
    currentWeek: season.currentWeek,
    clubCount: Object.keys(valid.clubs).length,
    state: valid,
  };
  if (existingSummary?.localRevision !== undefined) record.localRevision = existingSummary.localRevision;
  if (existingSummary?.cloudRevision !== undefined) record.cloudRevision = existingSummary.cloudRevision;
  if (existingSummary?.cloudSyncedLocalRevision !== undefined) {
    record.cloudSyncedLocalRevision = existingSummary.cloudSyncedLocalRevision;
  }
  if (existingSummary?.cloudUserId !== undefined) record.cloudUserId = existingSummary.cloudUserId;
  if (existingSummary?.createdByUserId !== undefined) record.createdByUserId = existingSummary.createdByUserId;
  await tx.objectStore('worldSummaries').put(toSummary(record), id);
  await tx.objectStore('active').put(id, 'currentId');

  await tx.done;
  return { record, restoredFromBackup: false };
}

export async function deleteWorld(id: string): Promise<void> {
  const db = await openStorage();
  const tx = db.transaction(
    ['worlds', 'worldChunks', 'worldSummaries', 'worldDeltas', 'worldPlayerScalars', 'active', 'career', 'backup'],
    'readwrite',
  );
  await tx.objectStore('worlds').delete(id);
  await tx.objectStore('worldChunks').delete(worldDeltaRange(id));
  await tx.objectStore('worldSummaries').delete(id);
  await tx.objectStore('worldDeltas').delete(worldDeltaRange(id));
  await tx.objectStore('worldPlayerScalars').delete(id);
  const activeId = await tx.objectStore('active').get('currentId');
  if (activeId === id) {
    await tx.objectStore('active').delete('currentId');
  }
  const remaining = await tx.objectStore('worlds').count();
  if (remaining === 0) {
    await tx.objectStore('career').clear();
    await tx.objectStore('backup').clear();
    lastSavedCareer = null;
  }
  await tx.done;
}

export async function getWorldSummary(id: string): Promise<SavedWorldSummary | null> {
  const db = await openStorage();
  const tx = db.transaction(['worldSummaries', 'worlds'], 'readonly');
  const summary = await tx.objectStore('worldSummaries').get(id);
  if (summary) {
    await tx.done;
    return summary;
  }
  const record = await tx.objectStore('worlds').get(id);
  await tx.done;
  return record ? toSummary(record) : null;
}

export async function getWorldRecord(id: string): Promise<SavedWorldRecord | null> {
  const db = await openStorage();
  const tx = db.transaction(
    ['worlds', 'worldChunks', 'worldSummaries', 'worldDeltas', 'worldPlayerScalars'],
    'readonly',
  );
  const [record, summary, scalars] = await Promise.all([
    tx.objectStore('worlds').get(id),
    tx.objectStore('worldSummaries').get(id),
    tx.objectStore('worldPlayerScalars').get(id),
  ]);
  if (!record) return null;
  if (record.chunkCount) {
    let cursor = await tx.objectStore('worldChunks').openCursor(worldDeltaRange(id));
    let count = 0;
    while (cursor) {
      restoreWorldChunk(record.state, cursor.value);
      count++;
      cursor = await cursor.continue();
    }
    if (count !== record.chunkCount) throw new CareerStorageError('World snapshot is incomplete.');
  }
  let reconstructed: GameState = record.state;
  let appliedDeltas = 0;
  let deltaCursor = await tx.objectStore('worldDeltas').openCursor(worldDeltaRange(id));
  while (deltaCursor) {
    reconstructed = applySimulationDelta(reconstructed, deltaCursor.value);
    appliedDeltas += 1;
    deltaCursor = await deltaCursor.continue();
  }
  await tx.done;
  delete record.chunkCount;

  if (appliedDeltas > 0) {
    if (scalars) {
      applyPlayerScalars(reconstructed, scalars);
    }
    record.state = reconstructed;
    const season = currentSeason(reconstructed);
    record.updatedAt = reconstructed.updatedAt || summary?.updatedAt || record.updatedAt;
    record.seasonYear = season.year;
    record.currentWeek = season.currentWeek;
    record.clubCount = Object.keys(reconstructed.clubs).length;
  } else if (summary) {
    record.updatedAt = summary.updatedAt;
    record.seasonYear = summary.seasonYear;
    record.currentWeek = summary.currentWeek;
    record.clubCount = summary.clubCount;
  }

  if (summary?.localRevision !== undefined) record.localRevision = summary.localRevision;
  if (summary?.cloudRevision !== undefined) record.cloudRevision = summary.cloudRevision;
  if (summary?.cloudSyncedLocalRevision !== undefined) {
    record.cloudSyncedLocalRevision = summary.cloudSyncedLocalRevision;
  }
  if (summary?.cloudUserId !== undefined) record.cloudUserId = summary.cloudUserId;
  if (summary?.createdByUserId !== undefined) record.createdByUserId = summary.createdByUserId;
  archivePastSeasons(record.state);
  return record;
}

export async function markWorldCloudSynced(
  id: string,
  cloudRevision: number,
  uploadedLocalRevision: number,
  cloudUserId: string,
): Promise<boolean> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'worldSummaries'], 'readwrite');
  const store = tx.objectStore('worlds');
  const summaryStore = tx.objectStore('worldSummaries');
  const [record, existingSummary] = await Promise.all([store.get(id), summaryStore.get(id)]);
  if (!record) {
    await tx.done;
    return false;
  }

  const currentLocalRevision = existingSummary?.localRevision ?? record.localRevision;
  const synced = currentLocalRevision === uploadedLocalRevision;
  record.cloudRevision = cloudRevision;
  record.cloudUserId = cloudUserId;
  if (synced) record.cloudSyncedLocalRevision = uploadedLocalRevision;

  const nextSummary: SavedWorldSummary = {
    ...(existingSummary ?? toSummary(record)),
    cloudRevision,
    cloudUserId,
  };
  if (synced) nextSummary.cloudSyncedLocalRevision = uploadedLocalRevision;

  await store.put(record, id);
  await summaryStore.put(nextSummary, id);
  await tx.done;
  return synced;
}

export async function clearWorldCloudMeta(id: string): Promise<void> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'worldSummaries'], 'readwrite');
  const store = tx.objectStore('worlds');
  const summaryStore = tx.objectStore('worldSummaries');
  const [record, existingSummary] = await Promise.all([store.get(id), summaryStore.get(id)]);
  if (record) {
    delete record.cloudRevision;
    delete record.cloudSyncedLocalRevision;
    delete record.cloudUserId;
    await store.put(record, id);
    const nextSummary: SavedWorldSummary = { ...(existingSummary ?? toSummary(record)) };
    delete nextSummary.cloudRevision;
    delete nextSummary.cloudSyncedLocalRevision;
    delete nextSummary.cloudUserId;
    await summaryStore.put(nextSummary, id);
  }
  await tx.done;
}

export async function setWorldCreatedBy(id: string, userId: string): Promise<void> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'worldSummaries'], 'readwrite');
  const store = tx.objectStore('worlds');
  const summaryStore = tx.objectStore('worldSummaries');
  const [record, existingSummary] = await Promise.all([store.get(id), summaryStore.get(id)]);
  if (record) {
    record.createdByUserId = userId;
    await store.put(record, id);
    const nextSummary: SavedWorldSummary = {
      ...(existingSummary ?? toSummary(record)),
      createdByUserId: userId,
    };
    await summaryStore.put(nextSummary, id);
  }
  await tx.done;
}

export async function getActiveWorldId(): Promise<string | null> {
  const db = await openStorage();
  const tx = db.transaction(['worldSummaries', 'worlds', 'active'], 'readonly');
  const activeId = await tx.objectStore('active').get('currentId');
  if (!activeId) {
    await tx.done;
    return null;
  }
  const existsKey = (await tx.objectStore('worldSummaries').getKey(activeId))
    ?? (await tx.objectStore('worlds').getKey(activeId));
  await tx.done;
  return existsKey !== undefined ? activeId : null;
}

export async function setActiveWorldId(id: string | null): Promise<void> {
  const db = await openStorage();
  const tx = db.transaction(['active'], 'readwrite');
  if (id === null) {
    await tx.objectStore('active').delete('currentId');
  } else {
    await tx.objectStore('active').put(id, 'currentId');
  }
  await tx.done;
}

// The in-memory copy is the previous save for this session. Re-reading and
// re-validating the 30 MB legacy record on every week made the legacy career
// path slower than the simulation itself. Records loaded from disk are still
// validated before they enter this reference.
let lastSavedCareer: GameState | null = null;

export async function saveCareer(
  state: GameState,
  meta?: Partial<StorageMeta>,
): Promise<StorageMeta> {
  const db = await openStorage();
  const tx = db.transaction(['career', 'backup', 'meta'], 'readwrite');

  // Preserve the last readable save, never a corrupt one.
  if (lastSavedCareer) {
    await tx.objectStore('backup').put(lastSavedCareer, 'previous');
  } else {
    const current = await tx.objectStore('career').get('current');
    const currentCareer = validateCareer(current);
    if (currentCareer) {
      await tx.objectStore('backup').put(currentCareer, 'previous');
    }
  }
  await tx.objectStore('career').put(state, 'current');

  const storageMeta: StorageMeta = {
    appVersion: meta?.appVersion ?? APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    lastSavedAt: new Date().toISOString(),
    seed: state.seed,
  };
  await tx.objectStore('meta').put(storageMeta, 'app');
  await tx.done;
  lastSavedCareer = state;
  return storageMeta;
}

export async function loadCareer(): Promise<LoadedCareer | null> {
  lastSavedCareer = null;
  const db = await openStorage();
  const tx = db.transaction(['career', 'backup', 'meta'], 'readonly');
  const [current, backup, storedMeta] = await Promise.all([
    tx.objectStore('career').get('current'),
    tx.objectStore('backup').get('previous'),
    tx.objectStore('meta').get('app'),
  ]);
  await tx.done;

  const currentCareer = validateCareer(current);
  if (currentCareer) {
    archivePastSeasons(currentCareer);
    lastSavedCareer = currentCareer;
    const careerMeta = isStorageMeta(storedMeta) && storedMeta.seed === currentCareer.seed
      ? storedMeta
      : metaFor(currentCareer);
    return { career: currentCareer, meta: careerMeta, restoredFromBackup: false };
  }

  const backupCareer = validateCareer(backup);
  if (backupCareer) {
    archivePastSeasons(backupCareer);
    lastSavedCareer = backupCareer;
    return { career: backupCareer, meta: metaFor(backupCareer), restoredFromBackup: true };
  }

  if (current === undefined && backup === undefined) return null;
  throw new CareerStorageError(
    'Career data is unreadable. Import an exported career file to continue.',
  );
}

export async function clearCareer(): Promise<void> {
  lastSavedCareer = null;
  const db = await openStorage();
  const tx = db.transaction(
    ['career', 'backup', 'meta', 'worlds', 'worldChunks', 'worldSummaries', 'worldDeltas', 'worldPlayerScalars', 'active'],
    'readwrite',
  );
  await Promise.all([
    tx.objectStore('career').clear(),
    tx.objectStore('backup').clear(),
    tx.objectStore('meta').clear(),
    tx.objectStore('worlds').clear(),
    tx.objectStore('worldChunks').clear(),
    tx.objectStore('worldSummaries').clear(),
    tx.objectStore('worldDeltas').clear(),
    tx.objectStore('worldPlayerScalars').clear(),
    tx.objectStore('active').clear(),
  ]);
  await tx.done;
}

export async function saveWorldTemplate(template: WorldTemplate): Promise<WorldTemplate> {
  const candidate: WorldTemplate = {
    ...template,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
  const parsed = worldTemplateSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new CareerStorageError('Global world template data is invalid.');
  }
  const db = await openStorage();
  await db.put('worldTemplate', parsed.data, 'global');
  return parsed.data;
}

export async function loadWorldTemplate(): Promise<WorldTemplate | null> {
  const db = await openStorage();
  const raw = await db.get('worldTemplate', 'global');
  if (!raw) return null;
  const parsed = worldTemplateSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function hasCustomWorldTemplate(): Promise<boolean> {
  const db = await openStorage();
  return (await db.getKey('worldTemplate', 'global')) !== undefined;
}

export async function deleteWorldTemplate(): Promise<void> {
  const db = await openStorage();
  await db.delete('worldTemplate', 'global');
}

export async function deleteCareerDatabase(): Promise<void> {
  lastSavedCareer = null;
  const pending = dbPromise;
  dbPromise = null;
  if (pending) {
    try {
      const db = await pending;
      db.close();
    } catch {
      // A failed open has no connection to close.
    }
  }
  await deleteDB('gfd');
}

export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}
