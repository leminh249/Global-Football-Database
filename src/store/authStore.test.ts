import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudApiError, type CloudUser } from '../lib/cloudApi';
import { useAuthStore } from './authStore';

const fetchCurrentUser = vi.fn();
const loginAccount = vi.fn();
const registerAccount = vi.fn();
const logoutAccount = vi.fn();

vi.mock('../lib/cloudApi', async () => {
  const actual = await vi.importActual<typeof import('../lib/cloudApi')>('../lib/cloudApi');
  return {
    ...actual,
    fetchCurrentUser: (...args: unknown[]) => fetchCurrentUser(...args),
    loginAccount: (...args: unknown[]) => loginAccount(...args),
    registerAccount: (...args: unknown[]) => registerAccount(...args),
    logoutAccount: (...args: unknown[]) => logoutAccount(...args),
  };
});

const user: CloudUser = { id: 'user-1', email: 'manager@example.com' };

beforeEach(() => {
  fetchCurrentUser.mockReset();
  loginAccount.mockReset();
  registerAccount.mockReset();
  logoutAccount.mockReset();
  useAuthStore.setState({ user: null, status: 'unknown' });
});

describe('useAuthStore', () => {
  it('init marks a 401 as signed out without blocking', async () => {
    fetchCurrentUser.mockRejectedValue(new CloudApiError(401, 'unauthorized', 'Unauthorized'));

    await useAuthStore.getState().init();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'signed-out' });
  });

  it('init stores the current user on success', async () => {
    fetchCurrentUser.mockResolvedValue(user);

    await useAuthStore.getState().init();

    expect(useAuthStore.getState()).toMatchObject({ user, status: 'signed-in' });
  });

  it('init treats a network failure as offline with no user', async () => {
    fetchCurrentUser.mockRejectedValue(new CloudApiError(0, 'network', 'Network request failed'));

    await useAuthStore.getState().init();

    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'offline' });
  });

  it('login stores the user and marks the session signed in', async () => {
    loginAccount.mockResolvedValue(user);

    await useAuthStore.getState().login('manager@example.com', 'password123');

    expect(loginAccount).toHaveBeenCalledWith('manager@example.com', 'password123');
    expect(useAuthStore.getState()).toMatchObject({ user, status: 'signed-in' });
  });

  it('login rethrows an auth error and keeps the session signed out', async () => {
    const error = new CloudApiError(401, 'unauthorized', 'Invalid email or password');
    loginAccount.mockRejectedValue(error);
    useAuthStore.setState({ status: 'signed-out' });

    await expect(
      useAuthStore.getState().login('manager@example.com', 'wrong-password'),
    ).rejects.toBe(error);
    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'signed-out' });
  });

  it('register stores the user on success', async () => {
    registerAccount.mockResolvedValue(user);

    await useAuthStore.getState().register('manager@example.com', 'password123');

    expect(registerAccount).toHaveBeenCalledWith('manager@example.com', 'password123');
    expect(useAuthStore.getState()).toMatchObject({ user, status: 'signed-in' });
  });

  it('logout clears local auth state even when the API call rejects', async () => {
    useAuthStore.setState({ user, status: 'signed-in' });
    logoutAccount.mockRejectedValue(new CloudApiError(500, 'server', 'Server error'));

    await expect(useAuthStore.getState().logout()).resolves.toBeUndefined();

    expect(logoutAccount).toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'signed-out' });
  });
});
