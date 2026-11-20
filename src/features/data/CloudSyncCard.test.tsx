import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudApiError } from '../../lib/cloudApi';
import { useAuthStore } from '../../store/authStore';
import { CloudSyncCard } from './CloudSyncCard';

const init = vi.fn();
const login = vi.fn();
const register = vi.fn();
const logout = vi.fn();

beforeEach(() => {
  init.mockReset();
  login.mockReset();
  register.mockReset();
  logout.mockReset();
  useAuthStore.setState({
    user: null,
    status: 'signed-out',
    init,
    login,
    register,
    logout,
  });
});

describe('CloudSyncCard', () => {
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
    useAuthStore.setState({
      user: { id: 'user-1', email: 'manager@example.com' },
      status: 'signed-in',
    });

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
