import { create } from 'zustand';
import {
  CloudApiError,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  type CloudUser,
} from '../lib/cloudApi';

export type AuthStatus = 'unknown' | 'signed-out' | 'signed-in' | 'offline';

export interface AuthStore {
  user: CloudUser | null;
  status: AuthStatus;
  init(): Promise<void>;
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  status: 'unknown',

  async init() {
    try {
      const user = await fetchCurrentUser();
      set({ user, status: 'signed-in' });
    } catch (error) {
      // Auth state is optional: an unreachable server must never block local play.
      const signedOut = error instanceof CloudApiError && error.status === 401;
      set({ user: null, status: signedOut ? 'signed-out' : 'offline' });
    }
  },

  async login(email, password) {
    try {
      const user = await loginAccount(email, password);
      set({ user, status: 'signed-in' });
    } catch (error) {
      set({ user: null, status: 'signed-out' });
      throw error;
    }
  },

  async register(email, password) {
    try {
      const user = await registerAccount(email, password);
      set({ user, status: 'signed-in' });
    } catch (error) {
      set({ user: null, status: 'signed-out' });
      throw error;
    }
  },

  async logout() {
    try {
      await logoutAccount();
    } catch {
      // Best effort: the local session ends even if the server cannot be reached.
    } finally {
      set({ user: null, status: 'signed-out' });
    }
  },
}));
