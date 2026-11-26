import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { appRoutes } from './app/router';
import { useCareerStore } from './store/careerStore';
import { makeGameState } from './test/fixtures';

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState(),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
    initWelcome: async () => undefined,
  });
});

describe('App', () => {
  it('renders the welcome page 100% when landing on /', () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('heading', { name: 'Global Football Database' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ New Game/i })).toBeInTheDocument();
  });

  it('renders the dashboard route inside the app shell when navigating to /dashboard', async () => {
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/dashboard'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { name: 'Matchday briefing' }, { timeout: 10_000 })).toBeInTheDocument();
  });
});
