import AlertTriangle from 'lucide-react/icons/alert-triangle';
import Download from 'lucide-react/icons/download';
import HardDrive from 'lucide-react/icons/hard-drive';
import Info from 'lucide-react/icons/info';
import ShieldCheck from 'lucide-react/icons/shield-check';
import Trash2 from 'lucide-react/icons/trash-2';
import Upload from 'lucide-react/icons/upload';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, Input, Modal, PageHeader, ProgressBar } from '../../components/ui';
import { formatBytes, formatSeasonLabel } from '../../domain/format';
import type { ImportPreview } from '../../domain/schema';
import type { GameState } from '../../domain/types';
import { estimateExportBytesAsync, exportCareer, parseExportFile } from '../../lib/exportImport';
import { deleteCareerDatabase, getStorageEstimate } from '../../lib/storage';
import { APP_VERSION, SCHEMA_VERSION } from '../../lib/version';
import { useCareerStore } from '../../store/careerStore';
import { CloudSyncCard } from './CloudSyncCard';
import { ImportPreviewModal } from './ImportPreviewModal';

const LARGE_EXPORT_BYTES = 50 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function makeSeed(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Date.now().toString(36);
}

function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? singular : plural}`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date);
}

function CareerSummary({ career }: { career: GameState }) {
  const season = career.seasons.find((candidate) => candidate.id === career.currentSeasonId);
  const counts = [
    countLabel(Object.keys(career.clubs).length, 'club'),
    countLabel(Object.keys(career.players).length, 'player'),
    countLabel(Object.keys(career.competitions).length, 'competition'),
    countLabel(Object.keys(career.staff).length, 'staff member', 'staff members'),
    countLabel(Object.keys(career.referees).length, 'referee'),
  ];

  return (
    <Card>
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--text)]">
            Your world saves itself here. No Save button.
          </p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            Saved in this browser&apos;s local storage. Clearing browser data or changing the address
            removes it — keep a .json.gz copy to move it.
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-4 border-t border-[var(--border)] pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Input label="Career seed" value={career.seed} readOnly />
        <div>
          <p className="text-sm font-medium text-[var(--text)]">
            {season
              ? `${formatSeasonLabel(season.year)} · ${
                season.phase === 'offseason'
                  ? `Off-season week ${season.offseasonWeek} of 8`
                  : `Week ${season.currentWeek}`
              }`
              : 'No current season'}
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-[var(--muted)] sm:grid-cols-3">
            {counts.map((count) => (
              <li key={count}>{count}</li>
            ))}
          </ul>
        </div>
      </div>
      <dl className="mt-5 grid gap-3 border-t border-[var(--border)] pt-4 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-[var(--muted)]">Created</dt>
          <dd className="mt-0.5 font-medium text-[var(--text)]">{formatDateTime(career.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Last updated</dt>
          <dd className="mt-0.5 font-medium text-[var(--text)]">{formatDateTime(career.updatedAt)}</dd>
        </div>
      </dl>
    </Card>
  );
}

export function DataPage() {
  const career = useCareerStore((state) => state.career);
  const currentWorldName = useCareerStore((state) => state.currentWorldName);
  const status = useCareerStore((state) => state.status);
  const replaceCareer = useCareerStore((state) => state.replaceCareer);
  const createCareer = useCareerStore((state) => state.createCareer);
  const clearCareer = useCareerStore((state) => state.clearCareer);
  const navigate = useNavigate();
  const location = useLocation();

  const [seed, setSeed] = useState(makeSeed);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newCareerOpen, setNewCareerOpen] = useState(false);
  const [newCareerBusy, setNewCareerBusy] = useState(false);
  const [newCareerError, setNewCareerError] = useState<string | null>(null);

  const [pending, setPending] = useState<ImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSaveError, setImportSaveError] = useState<string | null>(null);

  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [estimateEntry, setEstimateEntry] = useState<{ career: GameState; bytes: number } | null>(null);
  const estimate = estimateEntry?.career === career ? estimateEntry.bytes : null;
  const busy = exportBusy || importBusy || newCareerBusy || deleteBusy || status === 'simulating';

  useEffect(() => {
    if (!career) return;
    let active = true;
    void estimateExportBytesAsync(career)
      .then((bytes) => {
        if (active) setEstimateEntry({ career, bytes });
      })
      .catch(() => {
        if (active) setEstimateEntry(null);
      });
    return () => {
      active = false;
    };
  }, [career]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const value = await getStorageEstimate();
      if (!active) return;
      setStorage(value);
      if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
        try {
          const granted = await navigator.storage.persisted();
          if (active) setPersisted(granted);
        } catch {
          if (active) setPersisted(null);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (location.hash !== '#cloud-sync') return;
    document.getElementById('cloud-sync')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [location.hash]);

  async function handleExport() {
    if (!career || busy) return;
    setExportBusy(true);
    setExportError(null);
    setExportStatus(null);
    try {
      const result = await exportCareer(career, currentWorldName);
      if (result.method === 'canceled') return;
      setExportStatus(
        result.method === 'share'
          ? `Shared ${result.filename} (${formatBytes(result.bytes)}).`
          : `Exported ${result.filename} (${formatBytes(result.bytes)}).`,
      );
    } catch (error) {
      setExportError(errorMessage(error));
    } finally {
      setExportBusy(false);
    }
  }

  async function handleImportFile(file: File | null) {
    if (!file || importBusy) return;
    setImportBusy(true);
    setImportError(null);
    setImportSaveError(null);
    setPending(null);
    try {
      const preview = await parseExportFile(file);
      setPending(preview);
    } catch (error) {
      setImportError(errorMessage(error));
    } finally {
      setImportBusy(false);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    void handleImportFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (importBusy) return;
    void handleImportFile(event.dataTransfer.files[0] ?? null);
  }

  async function handleImportConfirm() {
    if (!pending || importBusy) return;
    setImportBusy(true);
    setImportSaveError(null);
    try {
      await replaceCareer(pending.envelope.career);
      const storeError = useCareerStore.getState().error;
      if (storeError) {
        setImportSaveError(storeError);
        return;
      }
      setPending(null);
      navigate('/');
    } catch (error) {
      setImportSaveError(errorMessage(error));
    } finally {
      setImportBusy(false);
    }
  }

  async function submitNewCareer() {
    const trimmed = seed.trim();
    if (!trimmed) {
      setNewCareerError('Enter a seed to create a career.');
      return;
    }

    setNewCareerBusy(true);
    setNewCareerError(null);
    try {
      await createCareer(trimmed);
      const storeError = useCareerStore.getState().error;
      if (storeError) {
        setNewCareerError(storeError);
        return;
      }
      setNewCareerOpen(false);
      navigate('/');
    } catch (error) {
      setNewCareerError(errorMessage(error));
    } finally {
      setNewCareerBusy(false);
    }
  }

  function handleNewCareerClick() {
    if (busy) return;
    if (career) setNewCareerOpen(true);
    else void submitNewCareer();
  }

  async function handleDelete() {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await clearCareer();
      const storeError = useCareerStore.getState().error;
      if (storeError) {
        setDeleteError(storeError);
        return;
      }
      await deleteCareerDatabase();
      setDeleteOpen(false);
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function requestPersistence() {
    const storageApi = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storageApi?.persist) return;
    setStorageBusy(true);
    setStorageError(null);
    try {
      const granted = await storageApi.persist();
      setPersisted(granted);
      setStorage(await getStorageEstimate());
      if (!granted) {
        setStorageError('The browser did not grant persistent storage.');
      }
    } catch (error) {
      setStorageError(errorMessage(error));
    } finally {
      setStorageBusy(false);
    }
  }

  const storagePercent = storage && storage.quota > 0
    ? Math.min(100, (storage.usage / storage.quota) * 100)
    : 0;
  const persistenceAvailable = typeof navigator !== 'undefined'
    && typeof navigator.storage?.persist === 'function';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data"
        description="Copy a world to a file, open one from a file, or check where this world is saved."
      />

      {career ? <CareerSummary career={career} /> : null}

      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        <CloudSyncCard />

        {career ? (
          <Card title="Send this world">
            <p className="text-sm leading-6 text-[var(--muted)]">
              Make one compressed <code>.json.gz</code> file of the world you are playing. It keeps
              every match, player and history while being roughly ten times smaller than JSON. Nothing
              changes here. On a PC the file downloads; on a phone it opens Android&apos;s share sheet
              so you can send it to a PC.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                className="w-full sm:w-auto"
                onClick={() => void handleExport()}
                loading={exportBusy}
                disabled={busy}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export world (.json.gz)
              </Button>
              <span className="text-xs text-[var(--muted)]">
                Estimated size: {estimate === null ? 'Calculating…' : formatBytes(estimate)}
              </span>
            </div>
            {estimate !== null && estimate > LARGE_EXPORT_BYTES ? (
              <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                Large career: export may take several seconds and the file may be too large to share easily.
              </p>
            ) : null}
            {exportBusy ? (
              <p role="status" className="mt-4 text-sm text-[var(--muted)]">Exporting world…</p>
            ) : null}
            {exportStatus ? (
              <p role="status" className="mt-4 text-sm text-emerald-300">{exportStatus}</p>
            ) : null}
            {exportError ? (
              <p role="alert" className="mt-4 text-sm text-red-300">{exportError}</p>
            ) : null}
          </Card>
        ) : null}

        <Card title="Open another world">
          <p className="text-sm leading-6 text-[var(--muted)]">
            Pick a <code>.json.gz</code> or legacy <code>.json</code> file from another device. We
            check it and show a preview before anything is replaced.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              id="import-file"
              type="file"
              accept="application/json,application/gzip,application/x-gzip,.json,.json.gz,.gz"
              onChange={handleFileInput}
              disabled={busy}
              tabIndex={-1}
              className="sr-only"
            />
            <label htmlFor="import-file" className="sr-only">Import career file</label>
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Choose career file
            </Button>
            <span className="text-xs text-[var(--muted)]">.json.gz or .json exported from this app</span>
          </div>
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={handleDrop}
            className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-2)]/40 px-4 py-6 text-center"
          >
            <Upload className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[var(--text)]">Drop a career .json.gz or .json file here</p>
            <p className="mt-1 text-xs text-[var(--muted)]">The file is validated before it can replace your career.</p>
          </div>
          {importBusy ? (
            <p role="status" className="mt-4 text-sm text-[var(--muted)]">Reading and validating career…</p>
          ) : null}
          {importError ? (
            <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {importError}
            </p>
          ) : null}
          <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
            Want to keep your current world? Use Welcome → Import World instead.
          </p>
        </Card>

        <details className="xl:col-span-2">
          <summary className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 text-sm font-semibold text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
            More options
          </summary>
          <div className="mt-3 grid gap-6 md:grid-cols-2">
          <Card title="New career">
            <p className="text-sm leading-6 text-[var(--muted)]">
              Start a fresh world from a seed. Players, coaches, assistants, and referees are fictional.
            </p>
            <div className="mt-4 space-y-4">
              <Input
                label="New career seed"
                value={seed}
                onChange={(event) => {
                  setSeed(event.target.value);
                  setNewCareerError(null);
                }}
                hint="Use words or a UUID; the same seed recreates the same world."
                disabled={busy}
              />
              <Button onClick={handleNewCareerClick} loading={newCareerBusy} disabled={busy}>
                Create new career
              </Button>
            </div>
            {newCareerError && !newCareerOpen ? (
              <p role="alert" className="mt-4 text-sm text-red-300">{newCareerError}</p>
            ) : null}
          </Card>
  
          <Card title="Storage">
            {storage ? (
              <div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-[var(--muted)]">Browser usage</span>
                  <span className="font-medium tabular-nums text-[var(--text)]">
                    {formatBytes(storage.usage)} of {formatBytes(storage.quota)}
                  </span>
                </div>
                <ProgressBar
                  value={storagePercent}
                  max={100}
                  label="Browser storage usage"
                  className="mt-2"
                />
                <p className="mt-2 text-xs text-[var(--muted)]">
                  {storagePercent.toFixed(1)}% of the available quota.
                </p>
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                Storage usage is not available in this browser.
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                onClick={() => void requestPersistence()}
                disabled={!persistenceAvailable || persisted === true || storageBusy}
                loading={storageBusy}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Request persistent storage
              </Button>
              <span className="text-xs text-[var(--muted)]">
                Persistent storage: {persisted === null ? 'unknown' : persisted ? 'granted' : 'not granted'}
              </span>
            </div>
            {storageError ? (
              <p role="alert" className="mt-4 text-sm text-red-300">{storageError}</p>
            ) : null}
          </Card>
  
          <Card title="About">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <div className="space-y-3 text-sm leading-6 text-[var(--muted)]">
                <p>
                  All players, coaches, assistants, and referees are fictional. Club and competition
                  identities and logos are real where available.
                </p>
                <p>
                  Logos are stored locally and their sources are recorded in{' '}
                  <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 text-[var(--text)]">
                    assets-manifest.json
                  </code>
                  . National flags come from flagcdn.com.
                </p>
                <p>
                  This is a local-first app with optional cloud sync; your career is stored in this browser.
                </p>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-[var(--muted)]">App version</dt>
                    <dd className="font-medium text-[var(--text)]">{APP_VERSION}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Schema version</dt>
                    <dd className="font-medium text-[var(--text)]">{SCHEMA_VERSION}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Season data</dt>
                    <dd className="font-medium text-[var(--text)]">{formatSeasonLabel(career?.seasons[0]?.year ?? 2022)}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Storage</dt>
                    <dd className="font-medium text-[var(--text)]">IndexedDB · .json.gz export</dd>
                  </div>
                </dl>
              </div>
            </div>
          </Card>
          </div>
        </details>

        {career ? (
          <Card title="Delete this world">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
              <div>
                <p className="text-sm leading-6 text-[var(--muted)]">
                  Delete the saved career and its IndexedDB database from this browser. Export a
                  backup first if you want to keep it.
                </p>
                <Button
                  variant="danger"
                  className="mt-4"
                  onClick={() => setDeleteOpen(true)}
                  disabled={busy}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete this world
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </div>

      {pending ? (
        <ImportPreviewModal
          preview={pending}
          busy={importBusy}
          error={importSaveError}
          onCancel={() => {
            if (!importBusy) setPending(null);
          }}
          onConfirm={() => void handleImportConfirm()}
        />
      ) : null}

      <Modal
        open={newCareerOpen}
        onClose={() => {
          if (!newCareerBusy) setNewCareerOpen(false);
        }}
        title="Create a new career?"
        description="This replaces your current career. Export first if you want to keep it."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setNewCareerOpen(false)}
              disabled={newCareerBusy}
            >
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void submitNewCareer()} loading={newCareerBusy}>
              Create new career
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--muted)]">
          Seed: <span className="font-medium text-[var(--text)]">{seed.trim() || '(empty)'}</span>
        </p>
        {newCareerError ? (
          <p role="alert" className="mt-3 text-sm text-red-300">{newCareerError}</p>
        ) : null}
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleteBusy) setDeleteOpen(false);
        }}
        title="Delete career?"
        description="This removes the saved career and the IndexedDB database. It cannot be undone."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteOpen(false)}
              disabled={deleteBusy}
            >
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} loading={deleteBusy}>
              Delete career
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
          <p className="text-sm leading-6 text-[var(--muted)]">
            Export a backup first if you may want to restore this career later.
          </p>
        </div>
        {deleteError ? (
          <p role="alert" className="mt-3 text-sm text-red-300">{deleteError}</p>
        ) : null}
      </Modal>
    </div>
  );
}
