import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Card, Input, Modal } from '../../components/ui';
import type { CloudWorldSummary } from '../../lib/cloudApi';
import { useAuthStore } from '../../store/authStore';
import { useCareerStore } from '../../store/careerStore';
import { useCloudStore } from '../../store/cloudStore';
import type { WorldSyncStatus } from '../../store/cloudStore';

type Mode = 'login' | 'register';

const STATUS_LABELS: Record<WorldSyncStatus, string> = {
  synced: 'Synced',
  pending: 'Pending sync',
  syncing: 'Syncing…',
  offline: 'Offline',
  conflict: 'Conflict',
  'blocked-account': 'Account mismatch',
  error: 'Sync error',
};

export function CloudSyncCard() {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const authInit = useAuthStore((state) => state.init);
  const login = useAuthStore((state) => state.login);
  const register = useAuthStore((state) => state.register);
  const logout = useAuthStore((state) => state.logout);

  const currentWorldId = useCareerStore((state) => state.currentWorldId);
  const savedWorlds = useCareerStore((state) => state.savedWorlds);

  const worlds = useCloudStore((state) => state.worlds);
  const statusByWorld = useCloudStore((state) => state.statusByWorld);
  const preparing = useCloudStore((state) => state.preparing);
  const conflict = useCloudStore((state) => state.conflict);
  const validationFailure = useCloudStore((state) => state.validationFailure);
  const cloudInit = useCloudStore((state) => state.init);
  const flushWorldSync = useCloudStore((state) => state.flushWorldSync);
  const syncAllLocalWorlds = useCloudStore((state) => state.syncAllLocalWorlds);
  const downloadCloudWorld = useCloudStore((state) => state.downloadCloudWorld);
  const deleteCloudWorld = useCloudStore((state) => state.deleteCloudWorld);
  const resolveConflict = useCloudStore((state) => state.resolveConflict);
  const clearConflict = useCloudStore((state) => state.clearConflict);
  const downloadPreviousSnapshot = useCloudStore((state) => state.downloadPreviousSnapshot);
  const clearValidationFailure = useCloudStore((state) => state.clearValidationFailure);
  const unlinkCloudWorld = useCloudStore((state) => state.unlinkCloudWorld);

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CloudWorldSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const userId = user?.id;
  useEffect(() => {
    void authInit();
  }, [authInit]);

  useEffect(() => {
    if (status !== 'signed-in' || !userId) return;
    void cloudInit();
  }, [status, userId, cloudInit]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(email, password);
      else await register(email, password);
      setPassword('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  const currentStatus = currentWorldId ? statusByWorld[currentWorldId] : undefined;
  const syncDisabled = preparing || currentStatus === 'syncing';
  const blockedWorldIds = Object.entries(statusByWorld)
    .filter(([, value]) => value === 'blocked-account')
    .map(([id]) => id);
  if (currentStatus === 'blocked-account' && currentWorldId && !blockedWorldIds.includes(currentWorldId)) {
    blockedWorldIds.push(currentWorldId);
  }
  const recoveryWorldId = validationFailure?.worldId;

  function handleSyncNow() {
    if (currentWorldId) void flushWorldSync(currentWorldId);
    else void syncAllLocalWorlds();
  }

  async function handleDelete() {
    if (!deleteTarget || deleteBusy) return;
    const { id, revision } = deleteTarget;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteCloudWorld(id, revision);
      setDeleteTarget(null);
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setDeleteBusy(false);
    }
  }

  function handlePreviousSnapshot() {
    if (recoveryWorldId) void downloadPreviousSnapshot(recoveryWorldId);
  }

  let body;
  if (status === 'unknown') {
    body = (
      <p role="status" className="text-sm text-[var(--muted)]">
        Checking cloud account…
      </p>
    );
  } else if (status === 'offline') {
    body = (
      <p className="text-sm leading-6 text-[var(--muted)]">
        Cloud sync is offline right now. Local play works without an account.
      </p>
    );
  } else if (status === 'signed-in') {
    body = (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--muted)]">
            Signed in as <span className="font-medium text-[var(--text)]">{user?.email}</span>
          </p>
          <Button variant="secondary" onClick={() => void logout()}>Sign out</Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={handleSyncNow} disabled={syncDisabled}>Sync now</Button>
          {currentWorldId ? (
            <p role="status" className="text-sm text-[var(--muted)]">
              Current world:{' '}
              <span className="font-medium text-[var(--text)]">
                {STATUS_LABELS[currentStatus ?? 'pending']}
              </span>
            </p>
          ) : null}
        </div>

        <div>
          <p className="text-sm text-[var(--muted)]">
            This device has {savedWorlds.length} local world{savedWorlds.length === 1 ? '' : 's'}.
          </p>
          <Button
            variant="secondary"
            className="mt-2"
            onClick={() => void syncAllLocalWorlds()}
            disabled={syncDisabled}
          >
            Sync local worlds
          </Button>
        </div>

        <p className="text-xs text-[var(--muted)]">
          Local data is never deleted. Cloud copies are not deleted by local actions.
        </p>

        {blockedWorldIds.map((id) => (
          <div key={id} role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <p className="text-sm text-amber-100">
              This world is linked to a different cloud account. Unlink it to sync here. Local worlds stay untouched.
            </p>
            <Button
              variant="secondary"
              className="mt-2"
              aria-label={`Unlink ${id}`}
              disabled={preparing}
              onClick={() => void unlinkCloudWorld(id)}
            >
              Unlink
            </Button>
          </div>
        ))}

        {worlds.length > 0 ? (
          <div>
            <h3 className="text-sm font-medium text-[var(--text)]">Cloud worlds</h3>
            <ul className="mt-2 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
              {worlds.map((world) => (
                <li key={world.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="text-sm font-medium text-[var(--text)]">{world.name}</p>
                    <p className="text-xs text-[var(--muted)]">Revision {world.revision}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Download ${world.name}`}
                      disabled={preparing || statusByWorld[world.id] === 'syncing'}
                      onClick={() => void downloadCloudWorld(world.id)}
                    >
                      Download
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      aria-label={`Delete cloud copy of ${world.name}`}
                      disabled={preparing || statusByWorld[world.id] === 'syncing'}
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(world);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  } else {
    body = (
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <Input
          label="Password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>
            {mode === 'login' ? 'Log in' : 'Create account'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError(null);
            }}
          >
            {mode === 'login' ? 'Register' : 'Login'}
          </Button>
        </div>
        <p className="text-xs text-[var(--muted)]">Local play needs no account.</p>
        {error ? (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <section id="cloud-sync">
      <Card title="Cloud sync">{body}</Card>

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title="Delete cloud copy?"
        description={`Deletes only the cloud copy of ${deleteTarget?.name ?? ''} at revision ${deleteTarget?.revision ?? 0}.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleteBusy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} disabled={preparing} loading={deleteBusy}>
              Delete cloud copy
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--muted)]">Local data is not deleted.</p>
        {deleteError ? (
          <p role="alert" className="mt-3 text-sm text-red-300">{deleteError}</p>
        ) : null}
      </Modal>

      <Modal
        open={conflict !== null}
        onClose={() => clearConflict()}
        title="Sync conflict"
        description={conflict ? `The cloud copy is at revision ${conflict.cloud.revision}.` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => clearConflict()}>Cancel</Button>
            <Button
              variant="secondary"
              onClick={() => void resolveConflict('overwrite-cloud')}
              disabled={preparing}
            >
              Keep this device
            </Button>
            <Button onClick={() => void resolveConflict('download-cloud')} disabled={preparing}>
              Download cloud
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--muted)]">Choose which copy to keep. Local data is never deleted.</p>
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          disabled={preparing}
          onClick={() => void resolveConflict('download-cloud-fork')}
        >
          Always fork from cloud
        </Button>
      </Modal>

      <Modal
        open={validationFailure !== null}
        onClose={() => clearValidationFailure()}
        title="Download blocked"
        description="The cloud snapshot failed local validation."
        footer={
          <>
            <Button variant="secondary" onClick={() => clearValidationFailure()}>Dismiss</Button>
            <Button onClick={handlePreviousSnapshot} disabled={!recoveryWorldId || preparing}>
              Download previous snapshot
            </Button>
          </>
        }
      >
        <p role="alert" className="text-sm text-red-300">{validationFailure?.message}</p>
        <p className="mt-2 text-xs text-[var(--muted)]">Nothing is written locally until you choose.</p>
      </Modal>
    </section>
  );
}
