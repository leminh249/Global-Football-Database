import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudWorldSummary } from '../../lib/cloudApi';
import { CloudApiError } from '../../lib/cloudApi';
import { useAuthStore } from '../../store/authStore';
import { useCareerStore } from '../../store/careerStore';
import { CloudValidationError, useCloudStore } from '../../store/cloudStore';
import { CloudSyncCard } from './CloudSyncCard';

const authInit = vi.fn();
const login = vi.fn();
const register = vi.fn();
const logout = vi.fn();

const cloudInit = vi.fn();
const flushWorldSync = vi.fn();
const syncAllLocalWorlds = vi.fn();
const downloadCloudWorld = vi.fn();
const downloadPreviousSnapshot = vi.fn();
const deleteCloudWorld = vi.fn();
const resolveConflict = vi.fn();
const clearConflict = vi.fn();
const clearValidationFailure = vi.fn();
const unlinkCloudWorld = vi.fn();

function summary(id: string, revision: number): CloudWorldSummary {
  return {
    id,
    name: `Cloud ${id}`,
    seed: 'seed',
    seasonYear: 2025,
    currentWeek: 1,
    clubCount: 2,
    revision,
    sizeBytes: 100,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function signedIn() {
  useAuthStore.setState({
    user: { id: 'user-1', email: 'manager@example.com' },
    status: 'signed-in',
  });
}

beforeEach(() => {
  for (const mock of [
    authInit, login, register, logout, cloudInit, flushWorldSync, syncAllLocalWorlds,
    downloadCloudWorld, downloadPreviousSnapshot, deleteCloudWorld, resolveConflict,
    clearConflict, clearValidationFailure, unlinkCloudWorld,
  ]) {
    mock.mockReset();
  }

  useAuthStore.setState({
    user: null,
    status: 'signed-out',
    init: authInit,
    login,
    register,
    logout,
  });
  useCareerStore.setState({ currentWorldId: null, savedWorlds: [] });
  useCloudStore.setState({
    worlds: [],
    statusByWorld: {},
    preparing: false,
    conflict: null,
    validationFailure: null,
    init: cloudInit,
    flushWorldSync,
    syncAllLocalWorlds,
    downloadCloudWorld,
    downloadPreviousSnapshot,
    deleteCloudWorld,
    resolveConflict,
    clearConflict,
    clearValidationFailure,
    unlinkCloudWorld,
  });
});

describe('CloudSyncCard account UI', () => {
  it('renders a labelled login form with a toggle and local-play reassurance', () => {
    render(<CloudSyncCard />);

    expect(document.getElementById('cloud-sync')).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/password/i)).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: /log in/i })).toHaveAttribute('type', 'submit');
    expect(screen.getByRole('button', { name: /register/i })).toHaveAttribute('type', 'button');
    expect(screen.getByText(/Local play needs no account/i)).toBeInTheDocument();
  });

  it('toggles between login and registration modes', () => {
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: /register/i }));
    expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^login$/i }));
    expect(screen.getByRole('button', { name: /log in/i })).toBeInTheDocument();
  });

  it('shows the email and a Sign out button when signed in', () => {
    signedIn();

    render(<CloudSyncCard />);

    expect(screen.getByText('manager@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
  });

  it('shows the API message in an alert when login fails', async () => {
    login.mockRejectedValue(new CloudApiError(401, 'unauthorized', 'Invalid email or password'));
    render(<CloudSyncCard />);

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'manager@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
    });
    expect(login).toHaveBeenCalledWith('manager@example.com', 'password123');
  });

  it('registers a new account from the register form', async () => {
    register.mockResolvedValue(undefined);
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: /register/i }));
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(register).toHaveBeenCalledWith('new@example.com', 'password123');
    });
  });

  it('renders a non-blocking note while checking or offline', () => {
    useAuthStore.setState({ status: 'unknown' });
    const { unmount } = render(<CloudSyncCard />);
    expect(screen.getByText(/checking/i)).toBeInTheDocument();
    unmount();

    useAuthStore.setState({ status: 'offline' });
    render(<CloudSyncCard />);
    expect(screen.getByText(/offline/i)).toBeInTheDocument();
  });
});

describe('CloudSyncCard signed-in sync UI', () => {
  const statusCases = [
    ['synced', /synced/i],
    ['pending', /pending sync/i],
    ['syncing', /syncing/i],
    ['offline', /offline/i],
    ['conflict', /conflict/i],
    ['blocked-account', /account mismatch/i],
    ['error', /sync error/i],
  ] as const;

  it.each(statusCases)('shows the %s status label for the current world', (status, label) => {
    signedIn();
    useCareerStore.setState({ currentWorldId: 'world-1' });
    useCloudStore.setState({ statusByWorld: { 'world-1': status } });

    render(<CloudSyncCard />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('refreshes cloud state once on signed-in mount and does not re-auth', () => {
    signedIn();
    const { rerender } = render(<CloudSyncCard />);

    expect(cloudInit).toHaveBeenCalledTimes(1);
    expect(authInit).toHaveBeenCalledTimes(1);
    rerender(<CloudSyncCard />);
    expect(cloudInit).toHaveBeenCalledTimes(1);
  });

  it('Sync now flushes the active world', () => {
    signedIn();
    useCareerStore.setState({ currentWorldId: 'world-1' });
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));

    expect(flushWorldSync).toHaveBeenCalledWith('world-1');
    expect(syncAllLocalWorlds).not.toHaveBeenCalled();
  });

  it('Sync now syncs every local world when no world is active', () => {
    signedIn();
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));

    expect(syncAllLocalWorlds).toHaveBeenCalledTimes(1);
    expect(flushWorldSync).not.toHaveBeenCalled();
  });

  it('shows the local world count and syncs all local worlds', () => {
    signedIn();
    useCareerStore.setState({
      savedWorlds: [
        { id: 'a', name: 'A', seed: 's', updatedAt: '', seasonYear: 2025, currentWeek: 1, clubCount: 0 },
        { id: 'b', name: 'B', seed: 's', updatedAt: '', seasonYear: 2025, currentWeek: 1, clubCount: 0 },
      ],
    });
    render(<CloudSyncCard />);

    expect(screen.getByText(/This device has 2 local worlds/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sync local worlds' }));
    expect(syncAllLocalWorlds).toHaveBeenCalledTimes(1);
  });

  it('disables sync actions while preparing or syncing', () => {
    signedIn();
    useCareerStore.setState({ currentWorldId: 'world-1' });
    useCloudStore.setState({ statusByWorld: { 'world-1': 'syncing' } });
    const { unmount } = render(<CloudSyncCard />);

    expect(screen.getByRole('button', { name: 'Sync now' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sync local worlds' })).toBeDisabled();
    unmount();

    useCloudStore.setState({ statusByWorld: {}, preparing: true });
    render(<CloudSyncCard />);
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sync local worlds' })).toBeDisabled();
  });

  it('lists cloud worlds with their revision and downloads the selected one', () => {
    signedIn();
    useCloudStore.setState({ worlds: [summary('world-1', 7)] });
    render(<CloudSyncCard />);

    expect(screen.getByText(/revision 7/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Download Cloud world-1' }));
    expect(downloadCloudWorld).toHaveBeenCalledWith('world-1');
  });

  it('labels each row action with its own world name', () => {
    signedIn();
    useCloudStore.setState({
      worlds: [summary('world-1', 7), summary('world-2', 9)],
    });
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Download Cloud world-2' }));
    expect(downloadCloudWorld).toHaveBeenCalledTimes(1);
    expect(downloadCloudWorld).toHaveBeenCalledWith('world-2');

    fireEvent.click(screen.getByRole('button', { name: 'Delete cloud copy of Cloud world-1' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/revision 7/i);
    fireEvent.click(within(dialog).getByRole('button', { name: /delete cloud copy/i }));
    expect(deleteCloudWorld).toHaveBeenCalledWith('world-1', 7);
  });

  it('confirms deletion of only the cloud copy at the exact revision', () => {
    signedIn();
    useCloudStore.setState({ worlds: [summary('world-1', 7)] });
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete cloud copy of Cloud world-1' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/revision 7/i);
    expect(dialog).toHaveTextContent(/only the cloud copy/i);

    fireEvent.click(within(dialog).getByRole('button', { name: /delete cloud copy/i }));
    expect(deleteCloudWorld).toHaveBeenCalledWith('world-1', 7);
  });

  it('states that local data is never deleted and cloud copies survive local actions', () => {
    signedIn();
    render(<CloudSyncCard />);

    expect(screen.getByText(/local data is never deleted/i)).toBeInTheDocument();
    expect(screen.getByText(/cloud copies are not deleted/i)).toBeInTheDocument();
  });

  it('offers an unlink action for each world blocked by an account mismatch', () => {
    signedIn();
    useCloudStore.setState({
      statusByWorld: {
        'world-9': 'blocked-account',
        'world-10': 'blocked-account',
      },
    });
    render(<CloudSyncCard />);

    expect(screen.getAllByRole('alert')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink world-9' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unlink world-10' }));

    expect(unlinkCloudWorld).toHaveBeenCalledTimes(2);
    expect(unlinkCloudWorld).toHaveBeenNthCalledWith(1, 'world-9');
    expect(unlinkCloudWorld).toHaveBeenNthCalledWith(2, 'world-10');
  });

  it('keeps the delete dialog open until the cloud deletion resolves', async () => {
    signedIn();
    let resolveDelete: (() => void) | undefined;
    deleteCloudWorld.mockImplementation(
      () => new Promise<void>((resolve) => { resolveDelete = resolve; }),
    );
    useCloudStore.setState({ worlds: [summary('world-1', 7)] });
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete cloud copy of Cloud world-1' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /delete cloud copy/i }),
    );

    expect(deleteCloudWorld).toHaveBeenCalledWith('world-1', 7);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => { resolveDelete?.(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the delete dialog open with an error when the cloud deletion fails', async () => {
    signedIn();
    deleteCloudWorld.mockRejectedValue(new Error('Cloud unavailable'));
    useCloudStore.setState({ worlds: [summary('world-1', 7)] });
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete cloud copy of Cloud world-1' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /delete cloud copy/i }),
    );

    await waitFor(() => {
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Cloud unavailable');
    });
    expect(deleteCloudWorld).toHaveBeenCalledWith('world-1', 7);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('CloudSyncCard recovery dialogs', () => {
  it('resolves a conflict using the latest cloud revision', () => {
    signedIn();
    const cloud = summary('world-1', 12);
    useCloudStore.setState({ conflict: { worldId: 'world-1', cloud } });
    render(<CloudSyncCard />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent(/revision 12/i);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep this device' }));
    expect(resolveConflict).toHaveBeenCalledWith('overwrite-cloud');

    act(() => {
      useCloudStore.setState({ conflict: { worldId: 'world-1', cloud } });
    });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Download cloud' }));
    expect(resolveConflict).toHaveBeenCalledWith('download-cloud');

    act(() => {
      useCloudStore.setState({ conflict: { worldId: 'world-1', cloud } });
    });
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Always fork from cloud' }),
    );
    expect(resolveConflict).toHaveBeenCalledWith('download-cloud-fork');
  });

  it('recovers the failed world even when other worlds are active or were just opened', () => {
    signedIn();
    useCareerStore.setState({ currentWorldId: 'world-B' });
    useCloudStore.setState({
      worlds: [summary('world-B', 2)],
      validationFailure: new CloudValidationError('Cloud snapshot failed validation', 'world-A'),
    });
    render(<CloudSyncCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Download Cloud world-B' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Cloud snapshot failed validation');
    expect(dialog).toHaveTextContent(/nothing is written locally/i);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Download previous snapshot' }));
    expect(downloadPreviousSnapshot).toHaveBeenCalledTimes(1);
    expect(downloadPreviousSnapshot).toHaveBeenCalledWith('world-A');
    expect(deleteCloudWorld).not.toHaveBeenCalled();
  });

  it('disables recovery when the validation failure has no confirmed world id', () => {
    signedIn();
    useCareerStore.setState({ currentWorldId: 'world-1' });
    useCloudStore.setState({
      validationFailure: new CloudValidationError('Cloud snapshot failed validation'),
    });
    render(<CloudSyncCard />);

    const recovery = within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Download previous snapshot',
    });
    expect(recovery).toBeDisabled();

    fireEvent.click(recovery);
    expect(downloadPreviousSnapshot).not.toHaveBeenCalled();
  });

  it('dismisses a validation failure without downloading anything', () => {
    signedIn();
    useCloudStore.setState({
      validationFailure: new CloudValidationError('Cloud snapshot failed validation'),
    });
    render(<CloudSyncCard />);

    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Dismiss' }),
    );

    expect(clearValidationFailure).toHaveBeenCalledTimes(1);
    expect(downloadPreviousSnapshot).not.toHaveBeenCalled();
  });
});
