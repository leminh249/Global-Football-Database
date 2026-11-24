import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeGameState, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { appRoutes } from '../router';

beforeEach(() => {
  useCareerStore.setState({
    career: null,
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
    initWelcome: async () => undefined,
  });
});

describe('AppLayout', () => {
  it('renders the primary navigation and an empty-career prompt on /dashboard', () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/dashboard'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('link', { name: /skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Players' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Data' })).toHaveAttribute('href', '/data');
    expect(screen.getByText(/create or import a career/i)).toBeInTheDocument();
  });

  it('renders the data page without a loaded career', () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/data'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('heading', { name: 'Data' })).toBeInTheDocument();
  });

  it('shows the current season and week when a career is loaded, and includes Switch world button in TopBar', () => {
    const season = makeSeason({ currentWeek: 12, phase: 'regular' });
    useCareerStore.setState({
      career: makeGameState({ seasons: [season], currentSeasonId: season.id }),
      currentWorldName: 'Test League',
      status: 'ready',
    });
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/dashboard'] });
    render(<RouterProvider router={router} />);
    const topBar = screen.getByRole('banner', { name: 'Career status' });
    expect(within(topBar).getByText(/2025\/26/i)).toBeInTheDocument();
    expect(within(topBar).getByText(/week 12/i)).toBeInTheDocument();
    expect(within(topBar).getByRole('button', { name: /Switch world/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /simulate week/i })).toBeEnabled();
  });

  it('renders the welcome page when navigating to / or /welcome', () => {
    const routerRoot = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    const { unmount } = render(<RouterProvider router={routerRoot} />);
    expect(screen.getByRole('heading', { name: 'Global Football Database' })).toBeInTheDocument();
    unmount();

    const routerWelcome = createMemoryRouter(appRoutes, { initialEntries: ['/welcome'] });
    render(<RouterProvider router={routerWelcome} />);
    expect(screen.getByRole('heading', { name: 'Global Football Database' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ New Game/i })).toBeInTheDocument();
  });

  it('renders /editor as a standalone global page without in-game sidebar or top bar', async () => {
    useCareerStore.setState({
      career: null,
      worldTemplate: {
        schemaVersion: 1,
        updatedAt: '2026-11-20T00:00:00.000Z',
        countries: {},
        competitions: {},
        clubs: {},
      },
      loadGlobalTemplate: async () => useCareerStore.getState().worldTemplate!,
    });
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/editor'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { name: 'World Editor' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /primary/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('banner', { name: 'Career status' })).not.toBeInTheDocument();
  });

  it('renders the career loading workspace and suppresses empty-career copy in TopBar while loading', () => {
    useCareerStore.setState({
      career: null,
      status: 'loading',
      currentWorldName: 'Premier League',
    });
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/competitions'] });
    render(<RouterProvider router={router} />);

    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText(/Loading Premier League/i)).toBeInTheDocument();
    expect(screen.getByText(/Syncing world state/i)).toBeInTheDocument();
    expect(screen.queryByText(/No career loaded/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Create career/i })).not.toBeInTheDocument();
  });
});
