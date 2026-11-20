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
    expect(screen.getAllByText('Premier League Dynasty').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(continueBtn);
    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).toHaveBeenCalledWith('world-1');
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('navigates to the cloud sync card from the Cloud sync button', () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Cloud sync/i }));

    expect(navigateMock).toHaveBeenCalledWith('/data#cloud-sync');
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
    expect(screen.getAllByText('No saved data').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /World Editor/i })).toBeDisabled();
  });

  it('places World Editor between Continue and Load Game and loads ongoing world before navigating to /editor', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    const buttons = screen.getAllByRole('button');
    const continueIdx = buttons.findIndex((b) => /Continue/i.test(b.textContent ?? ''));
    const editorIdx = buttons.findIndex((b) => /World Editor/i.test(b.textContent ?? ''));
    const loadIdx = buttons.findIndex((b) => /Load Game/i.test(b.textContent ?? ''));
    expect(continueIdx).toBeGreaterThan(-1);
    expect(editorIdx).toBeGreaterThan(continueIdx);
    expect(loadIdx).toBeGreaterThan(editorIdx);

    const editorBtn = screen.getByRole('button', { name: /World Editor/i });
    expect(editorBtn).toBeEnabled();
    expect(editorBtn).toHaveTextContent('Premier League Dynasty');

    fireEvent.click(editorBtn);
    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).toHaveBeenCalledWith('world-1');
      expect(navigateMock).toHaveBeenCalledWith('/editor');
    });
  });

  it('navigates directly to /editor on World Editor when career is already in memory', async () => {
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

    const editorBtn = screen.getByRole('button', { name: /World Editor/i });
    fireEvent.click(editorBtn);
    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).not.toHaveBeenCalled();
      expect(navigateMock).toHaveBeenCalledWith('/editor');
    });
  });

  it('disables World Editor when store status is loading or simulating', () => {
    useCareerStore.setState({ status: 'loading' });
    const { unmount } = render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /World Editor/i })).toBeDisabled();
    unmount();

    useCareerStore.setState({ status: 'simulating' });
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /World Editor/i })).toBeDisabled();
  });
});
