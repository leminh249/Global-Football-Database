import { Button, Modal } from '../../components/ui';
import { formatBytes, formatDate, formatSeasonLabel } from '../../domain/format';
import type { ImportPreview } from '../../domain/schema';

export interface ImportPreviewModalProps {
  preview: ImportPreview;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-[var(--text)]">{value}</dd>
    </div>
  );
}

export function ImportPreviewModal({
  preview,
  busy,
  error,
  onCancel,
  onConfirm,
}: ImportPreviewModalProps) {
  const { summary } = preview;

  return (
    <Modal
      open
      onClose={onCancel}
      title="Replace current career?"
      description="Review the imported career before replacing the current one."
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={busy}>
            Replace current career
          </Button>
        </>
      }
    >
      <dl className="grid gap-4 sm:grid-cols-2">
        <Row label="Seed" value={summary.seed} />
        <Row
          label="Season"
          value={`${formatSeasonLabel(summary.seasonYear)} · Week ${summary.week}`}
        />
        <Row label="Phase" value={summary.phase === 'offseason' ? 'Off-season' : 'Regular season'} />
        <Row label="Clubs" value={summary.clubs.toLocaleString('en-GB')} />
        <Row label="Players" value={summary.players.toLocaleString('en-GB')} />
        <Row label="Competitions" value={summary.competitions.toLocaleString('en-GB')} />
        <Row label="App version" value={summary.appVersion} />
        <Row label="Schema version" value={preview.envelope.schemaVersion} />
        <Row label="Exported" value={formatDate(summary.exportedAt)} />
        <Row label="File size" value={formatBytes(summary.bytes)} />
      </dl>
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200"
        >
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
