import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { assertReferentialIntegrity, gameStateSchema } from '../domain/schema';
import type { GameState } from '../domain/types';
import { APP_VERSION, SCHEMA_VERSION } from './version';

interface GfdDB extends DBSchema {
  career: { key: 'current'; value: GameState };
  backup: { key: 'previous'; value: GameState };
  meta: { key: 'app'; value: StorageMeta };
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

let dbPromise: Promise<IDBPDatabase<GfdDB>> | null = null;

function openStorage(): Promise<IDBPDatabase<GfdDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GfdDB>('gfd', 1, {
      upgrade(db) {
        db.createObjectStore('career');
        db.createObjectStore('backup');
        db.createObjectStore('meta');
      },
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

export async function saveCareer(
  state: GameState,
  meta?: Partial<StorageMeta>,
): Promise<StorageMeta> {
  const db = await openStorage();
  const tx = db.transaction(['career', 'backup', 'meta'], 'readwrite');
  const current = await tx.objectStore('career').get('current');
  const currentCareer = validateCareer(current);

  // Preserve the last readable save, never a corrupt one.
  if (currentCareer) {
    await tx.objectStore('backup').put(currentCareer, 'previous');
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
  return storageMeta;
}

export async function loadCareer(): Promise<LoadedCareer | null> {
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
    const careerMeta = isStorageMeta(storedMeta) && storedMeta.seed === currentCareer.seed
      ? storedMeta
      : metaFor(currentCareer);
    return { career: currentCareer, meta: careerMeta, restoredFromBackup: false };
  }

  const backupCareer = validateCareer(backup);
  if (backupCareer) {
    return { career: backupCareer, meta: metaFor(backupCareer), restoredFromBackup: true };
  }

  if (current === undefined && backup === undefined) return null;
  throw new CareerStorageError(
    'Career data is unreadable. Import an exported career file to continue.',
  );
}

export async function clearCareer(): Promise<void> {
  const db = await openStorage();
  const tx = db.transaction(['career', 'backup', 'meta'], 'readwrite');
  await Promise.all([
    tx.objectStore('career').clear(),
    tx.objectStore('backup').clear(),
    tx.objectStore('meta').clear(),
  ]);
  await tx.done;
}

export async function deleteCareerDatabase(): Promise<void> {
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
