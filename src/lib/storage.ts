import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { loadClubs, loadCompetitions } from '../data/seedData';
import { assertReferentialIntegrity, gameStateSchema } from '../domain/schema';
import { currentSeason } from '../domain/selectors';
import type { GameState } from '../domain/types';
import { normalizeCareerDisplayNames } from './personNames';
import { APP_VERSION, SCHEMA_VERSION } from './version';

const SEED_CLUB_LOGOS = new Map(loadClubs().map((c) => [c.id, c.logo]));
const SEED_COMP_LOGOS = new Map(loadCompetitions().map((c) => [c.id, c.logo]));

export interface SavedWorldSummary {
  id: string;
  name: string;
  seed: string;
  updatedAt: string;
  seasonYear: number;
  currentWeek: number;
  clubCount: number;
}

export interface SavedWorldRecord extends SavedWorldSummary {
  state: GameState;
}

interface GfdDB extends DBSchema {
  career: { key: 'current'; value: GameState };
  backup: { key: 'previous'; value: GameState };
  meta: { key: 'app'; value: StorageMeta };
  worlds: { key: string; value: SavedWorldRecord };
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

export const STORAGE_DB_VERSION = 4;

type GfdStoreName = 'career' | 'backup' | 'meta' | 'worlds' | 'active';
const REQUIRED_STORES: readonly GfdStoreName[] = ['career', 'backup', 'meta', 'worlds', 'active'];

function createMissingStores(db: IDBPDatabase<GfdDB>): void {
  if (!db.objectStoreNames.contains('career')) db.createObjectStore('career');
  if (!db.objectStoreNames.contains('backup')) db.createObjectStore('backup');
  if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
  if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds');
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

function validateCareer(value: unknown): GameState | null {
  if (value === undefined || value === null) return null;
  const parsed = gameStateSchema.safeParse(value);
  if (!parsed.success) return null;
  try {
    assertReferentialIntegrity(parsed.data);
  } catch {
    return null;
  }
  normalizeCareerDisplayNames(parsed.data);
  for (const club of Object.values(parsed.data.clubs)) {
    const latestLogo = SEED_CLUB_LOGOS.get(club.id);
    if (latestLogo !== undefined) {
      club.logo = latestLogo;
    }
  }
  for (const comp of Object.values(parsed.data.competitions)) {
    const latestLogo = SEED_COMP_LOGOS.get(comp.id);
    if (latestLogo !== undefined) {
      comp.logo = latestLogo;
    }
  }
  return parsed.data;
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

export async function saveWorld(
  id: string,
  name: string,
  state: GameState,
): Promise<SavedWorldSummary> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'active', 'meta'], 'readwrite');
  const season = currentSeason(state);
  const now = new Date().toISOString();
  const trimmedName = name.trim() || 'Thế giới mới';

  const summary: SavedWorldSummary = {
    id,
    name: trimmedName,
    seed: state.seed,
    updatedAt: now,
    seasonYear: season.year,
    currentWeek: season.currentWeek,
    clubCount: Object.keys(state.clubs).length,
  };

  const record: SavedWorldRecord = {
    ...summary,
    state: { ...state, updatedAt: now },
  };

  await tx.objectStore('worlds').put(record, id);
  await tx.objectStore('active').put(id, 'currentId');

  const storageMeta: StorageMeta = {
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    lastSavedAt: now,
    seed: state.seed,
  };
  await tx.objectStore('meta').put(storageMeta, 'app');

  await tx.done;
  return summary;
}

export async function listSavedWorlds(): Promise<SavedWorldSummary[]> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'career', 'active'], 'readwrite');
  const worldsStore = tx.objectStore('worlds');
  const records = await worldsStore.getAll();

  if (records.length === 0) {
    const legacyCurrent = await tx.objectStore('career').get('current');
    const valid = validateCareer(legacyCurrent);
    if (valid) {
      const season = currentSeason(valid);
      const migratedSummary: SavedWorldSummary = {
        id: 'legacy-world',
        name: 'Thế giới của tôi',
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
      await tx.objectStore('active').put(migratedSummary.id, 'currentId');
      await tx.done;
      return [migratedSummary];
    }
  }

  await tx.done;
  return records
    .map(({ id, name, seed, updatedAt, seasonYear, currentWeek, clubCount }) => ({
      id,
      name,
      seed,
      updatedAt,
      seasonYear,
      currentWeek,
      clubCount,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadWorld(
  id: string,
): Promise<{ record: SavedWorldRecord; restoredFromBackup: boolean } | null> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'active', 'career', 'backup', 'meta'], 'readwrite');
  const raw = await tx.objectStore('worlds').get(id);

  if (!raw) {
    await tx.done;
    return null;
  }

  const valid = validateCareer(raw.state);
  if (!valid) {
    await tx.done;
    return null;
  }

  const record: SavedWorldRecord = { ...raw, state: valid };
  await tx.objectStore('active').put(id, 'currentId');

  const current = await tx.objectStore('career').get('current');
  const currentCareer = validateCareer(current);
  if (currentCareer && currentCareer.seed !== valid.seed) {
    await tx.objectStore('backup').put(currentCareer, 'previous');
  }
  await tx.objectStore('career').put(valid, 'current');

  await tx.done;
  return { record, restoredFromBackup: false };
}

export async function deleteWorld(id: string): Promise<void> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'active'], 'readwrite');
  await tx.objectStore('worlds').delete(id);
  const activeId = await tx.objectStore('active').get('currentId');
  if (activeId === id) {
    await tx.objectStore('active').delete('currentId');
  }
  await tx.done;
}

export async function getActiveWorldId(): Promise<string | null> {
  const db = await openStorage();
  const tx = db.transaction(['worlds', 'active'], 'readonly');
  const activeId = await tx.objectStore('active').get('currentId');
  if (!activeId) {
    await tx.done;
    return null;
  }
  const exists = await tx.objectStore('worlds').get(activeId);
  await tx.done;
  return exists ? activeId : null;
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
    lastSavedCareer = currentCareer;
    const careerMeta = isStorageMeta(storedMeta) && storedMeta.seed === currentCareer.seed
      ? storedMeta
      : metaFor(currentCareer);
    return { career: currentCareer, meta: careerMeta, restoredFromBackup: false };
  }

  const backupCareer = validateCareer(backup);
  if (backupCareer) {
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
  const tx = db.transaction(['career', 'backup', 'meta', 'worlds', 'active'], 'readwrite');
  await Promise.all([
    tx.objectStore('career').clear(),
    tx.objectStore('backup').clear(),
    tx.objectStore('meta').clear(),
    tx.objectStore('worlds').clear(),
    tx.objectStore('active').clear(),
  ]);
  await tx.done;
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
