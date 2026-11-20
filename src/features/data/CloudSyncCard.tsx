import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Card, Input } from '../../components/ui';
import { useAuthStore } from '../../store/authStore';

type Mode = 'login' | 'register';

export function CloudSyncCard() {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const init = useAuthStore((state) => state.init);
  const login = useAuthStore((state) => state.login);
  const register = useAuthStore((state) => state.register);
  const logout = useAuthStore((state) => state.logout);

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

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
        <p className="text-sm text-[var(--muted)]">
          Signed in as <span className="font-medium text-[var(--text)]">{user?.email}</span>
        </p>
        <Button variant="secondary" onClick={() => void logout()}>Sign out</Button>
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
    </section>
  );
}
