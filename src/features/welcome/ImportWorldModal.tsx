import Upload from 'lucide-react/icons/upload';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Modal } from '../../components/ui';
import { formatBytes, formatDate, formatSeasonLabel } from '../../domain/format';
import type { ImportPreview } from '../../domain/schema';
import { parseExportFile } from '../../lib/exportImport';
import { useCareerStore } from '../../store/careerStore';

export interface ImportWorldModalProps {
  onClose: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-[var(--text)]">{value}</dd>
    </div>
  );
}

export function ImportWorldModal({ onClose }: ImportWorldModalProps) {
  const navigate = useNavigate();
  const importWorld = useCareerStore((state) => state.importWorld);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ImportPreview | null>(null);
  const [worldName, setWorldName] = useState('Imported world');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setPending(null);
    try {
      setPending(await parseExportFile(file));
    } catch (readError) {
      setError(errorMessage(readError));
    } finally {
      setBusy(false);
    }
  }

  async function handleImport() {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await importWorld(worldName.trim() || 'Imported world', pending.envelope.career);
      if (!ok) {
        setError(useCareerStore.getState().error || 'Could not import world.');
        return;
      }
      onClose();
      navigate('/dashboard');
    } finally {
      setBusy(false);
    }
  }

  const summary = pending?.summary;

  return (
    <Modal
      open
      onClose={onClose}
      title="Import world"
      description="Open a world exported from another device. Nothing is saved until you confirm."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void handleImport()} loading={busy} disabled={!pending}>
            Import &amp; open
          </Button>
        </>
      }
    >
      <input
        ref={fileInputRef}
        id="welcome-import-file"
        type="file"
        accept="application/json,application/gzip,application/x-gzip,.json,.json.gz,.gz"
        onChange={(event) => void handleFileInput(event)}
        disabled={busy}
        tabIndex={-1}
        className="sr-only"
      />
      <label htmlFor="welcome-import-file" className="sr-only">Import world file</label>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={busy}>
          <Upload className="h-4 w-4" aria-hidden="true" />
          Choose .json.gz or .json file
        </Button>
        <span className="text-xs text-[var(--muted)]">
          Exported from Global Football Database
        </span>
      </div>

      {busy && !pending ? (
        <p role="status" className="mt-4 text-sm text-[var(--muted)]">
          Reading and validating world…
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200"
        >
          {error}
        </p>
      ) : null}

      {pending && summary ? (
        <div className="mt-4 space-y-4">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Row label="Seed" value={summary.seed} />
            <Row
              label="Season"
              value={`${formatSeasonLabel(summary.seasonYear)} · Week ${summary.week}`}
            />
            <Row label="Clubs" value={summary.clubs.toLocaleString('en-GB')} />
            <Row label="Players" value={summary.players.toLocaleString('en-GB')} />
            <Row label="Exported" value={formatDate(summary.exportedAt)} />
            <Row label="File size" value={formatBytes(summary.bytes)} />
          </dl>
          <Input
            label="World name"
            value={worldName}
            onChange={(event) => setWorldName(event.target.value)}
            hint="This name appears in your saved worlds."
            disabled={busy}
            required
          />
        </div>
      ) : null}
    </Modal>
  );
}
