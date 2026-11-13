import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGameState } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { WelcomePage } from './WelcomePage';

const navigateMock = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

describe('WelcomePage', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    useCareerStore.setState({
      career: null,
      status: 'ready',
      error: null,
      currentWorldId: null,
      currentWorldName: '',
      savedWorlds: [
        {
          id: 'world-1',
          name: 'Premier League Dynasty',
          seed: 'seed-premier',
          updatedAt: '2026-11-08T12:00:00.000Z',
          seasonYear: 2025,
          currentWeek: 3,
          clubCount: 20,
        },
      ],
      init: vi.fn(),
    createNamedCareer: vi.fn().mockImplementation(async (name: string, seed: string) => {
        useCareerStore.setState({
          career: makeGameState({ seed }),
          currentWorldId: 'new-world-id',
          currentWorldName: name,
        });
      }),
      loadNamedCareer: vi.fn().mockImplementation(async (id: string) => {
        useCareerStore.setState({
          career: makeGameState(),
          currentWorldId: id,
          currentWorldName: 'Premier League Dynasty',
        });
      }),
      deleteSavedCareer: vi.fn(),
      refreshSavedWorlds: vi.fn(),
    });
  });

  it('renders the game title and main menu buttons', () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Global Football Database')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ New Game/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Load Game/i })).toBeInTheDocument();
  });

  it('opens New Game modal, allows typing world name, and creates career', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ New Game/i }));
    expect(screen.getByRole('heading', { name: /Create new world/i })).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/World name/i);
    fireEvent.change(nameInput, { target: { value: 'Serie A Masterclass' } });

    const createButton = screen.getByRole('button', { name: /Start career/i });
    fireEvent.click(createButton);

    await waitFor(() => {
      expect(useCareerStore.getState().createNamedCareer).toHaveBeenCalledWith(
        'Serie A Masterclass',
        expect.any(String),
      );
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('opens Load Game modal and lists saved worlds, loading navigates to /dashboard', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Load Game/i }));
    expect(screen.getByRole('heading', { name: /Saved worlds/i })).toBeInTheDocument();
    expect(screen.getAllByText('Premier League Dynasty').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Week 3/i)).toBeInTheDocument();
    expect(screen.getByText(/2025\/26/i)).toBeInTheDocument();

    const loadButton = screen.getByRole('button', { name: 'Load' });
    fireEvent.click(loadButton);

    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).toHaveBeenCalledWith('world-1');
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('calls init on mount and enables Continue with ongoing world name from savedWorlds', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    expect(useCareerStore.getState().init).toHaveBeenCalled();
    const continueBtn = screen.getByRole('button', { name: /Continue/i });
    expect(continueBtn).toBeEnabled();
    expect(screen.getByText('Premier League Dynasty')).toBeInTheDocument();

    fireEvent.click(continueBtn);
    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).toHaveBeenCalledWith('world-1');
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('navigates directly to /dashboard on Continue when career is already in memory', async () => {
    useCareerStore.setState({
      career: makeGameState(),
      currentWorldId: 'world-1',
      currentWorldName: 'Premier League Dynasty',
    });

    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    const continueBtn = screen.getByRole('button', { name: /Continue/i });
    expect(continueBtn).toBeEnabled();

    fireEvent.click(continueBtn);
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('disables Continue when no career and no saved worlds exist', () => {
    useCareerStore.setState({
      career: null,
      currentWorldId: null,
      currentWorldName: '',
      savedWorlds: [],
    });

    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    const continueBtn = screen.getByRole('button', { name: /Continue/i });
    expect(continueBtn).toBeDisabled();
    expect(screen.getByText('No saved data')).toBeInTheDocument();
  });
});
