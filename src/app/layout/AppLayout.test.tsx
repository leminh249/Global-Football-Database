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
  });
});

describe('AppLayout', () => {
  it('renders the primary navigation and an empty-career prompt', () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('link', { name: /skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Players' })).toBeInTheDocument();
    expect(screen.getByText(/create or import a career/i)).toBeInTheDocument();
  });

  it('renders the data page without a loaded career', () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/data'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('heading', { name: 'Data' })).toBeInTheDocument();
  });

  it('shows the current season and week when a career is loaded', () => {
    const season = makeSeason({ currentWeek: 12, phase: 'regular' });
    useCareerStore.setState({ career: makeGameState({ seasons: [season], currentSeasonId: season.id }), status: 'ready' });
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    const topBar = screen.getByRole('banner', { name: 'Career status' });
    expect(within(topBar).getByText(/2025\/26/i)).toBeInTheDocument();
    expect(within(topBar).getByText(/week 12/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /simulate week/i })).toBeEnabled();
  });
});
