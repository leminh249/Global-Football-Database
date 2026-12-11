import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createExportEnvelope } from '../../domain/schema';
import { makeCompetition, makeGameState, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import packageJson from '../../../package.json';
import { WelcomePage } from './WelcomePage';

const navigateMock = vi.fn();
const importWorldMock = vi.fn();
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
    importWorldMock.mockReset();
    importWorldMock.mockResolvedValue(true);
    useCareerStore.setState({
      career: null,
      status: 'ready',
      error: null,
      currentWorldId: null,
      currentWorldName: '',
      hasCustomTemplate: false,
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
      initWelcome: vi.fn(),
      importWorld: importWorldMock,
      createNamedCareer: vi.fn().mockImplementation(async (name: string, seed: string) => {
        useCareerStore.setState({
          career: makeGameState({ seed }),
          currentWorldId: 'new-world-id',
          currentWorldName: name,
        });
        return true;
      }),
      loadNamedCareer: vi.fn().mockImplementation(async (id: string) => {
        useCareerStore.setState({
          career: makeGameState(),
          currentWorldId: id,
          currentWorldName: 'Premier League Dynasty',
        });
        return true;
      }),
      deleteSavedCareer: vi.fn(),
      refreshSavedWorlds: vi.fn(),
    });
  });

  it('shows a spinner on Continue while the world is loading', async () => {
    let finishLoad: () => void = () => undefined;
    useCareerStore.setState({
      loadNamedCareer: vi.fn(() => new Promise<boolean>((resolve) => {
        finishLoad = () => resolve(true);
      })),
    });

    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    expect(screen.getByRole('button', { name: /^loading/i })).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      finishLoad();
    });
  });

  it('renders the game title and main menu buttons', () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Global Football Database')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Game/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Load Game/i })).toBeInTheDocument();
  });

  it('shows the local-first footer with the current package version, not a stale one', () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(`Local-first single-player career · v${packageJson.version}`),
    ).toBeInTheDocument();
    expect(screen.queryByText(/v0\.1\.0/)).not.toBeInTheDocument();
  });

  it('opens New Game modal, allows typing world name, and creates career', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /New Game/i }));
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

  it('shows inline error in New Game modal and stays on Welcome when creation fails', async () => {
    useCareerStore.setState({
      createNamedCareer: vi.fn().mockImplementation(async () => {
        useCareerStore.setState({
          error: 'World Editor needs attention before creating a new world: Premier League has 19 clubs (target 20).',
        });
        return false;
      }),
    });

    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /New Game/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start career/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Premier League has 19 clubs/i);
    });
    expect(navigateMock).not.toHaveBeenCalled();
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

  it('imports a valid world JSON as a new world and opens the dashboard', async () => {
    const competition = makeCompetition({ teamCount: 1 });
    const season = makeSeason({ id: 'season:2025-26', fixtures: [] });
    const career = makeGameState({
      seed: 'pc-seed',
      competitions: { [competition.id]: competition },
      seasons: [season],
      currentSeasonId: season.id,
    });
    const envelope = createExportEnvelope(career, '0.1.0', '2026-11-24T12:00:00.000Z');
    const file = new File([JSON.stringify(envelope)], 'pc-world.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', {
      value: () => Promise.reject(new RangeError('Invalid string length')),
    });

    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Import World/i }));
    fireEvent.change(await screen.findByLabelText(/Import world file/i), {
      target: { files: [file] },
    });

    await waitFor(() => expect(screen.getByLabelText(/World name/i)).toHaveValue('Imported world'));
    fireEvent.change(screen.getByLabelText(/World name/i), {
      target: { value: 'PC World' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Import & open/i }));

    await waitFor(() => {
      expect(importWorldMock).toHaveBeenCalledWith(
        'PC World',
        expect.objectContaining({ seed: 'pc-seed' }),
      );
      expect(navigateMock).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('rejects an invalid import file without creating a world', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Import World/i }));
    fireEvent.change(await screen.findByLabelText(/Import world file/i), {
      target: { files: [new File(['{not json'], 'broken.json', { type: 'application/json' })] },
    });

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/not valid json/i));
    expect(importWorldMock).not.toHaveBeenCalled();
  });

  it('calls lightweight initWelcome on mount instead of full init and enables Continue', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    expect(useCareerStore.getState().initWelcome).toHaveBeenCalledTimes(1);
    expect(useCareerStore.getState().init).not.toHaveBeenCalled();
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

  it('disables Continue when no saved worlds exist, while keeping global World Editor enabled', () => {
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

    const editorBtn = screen.getByRole('button', { name: /World Editor/i });
    expect(editorBtn).toBeEnabled();
    expect(editorBtn).toHaveTextContent(/new worlds/i);
  });

  it('navigates straight to /editor without loading any saved world', async () => {
    useCareerStore.setState({ hasCustomTemplate: true });

    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    const buttons = screen.getAllByRole('button');
    const continueIdx = buttons.findIndex((b) => /Continue/i.test(b.textContent ?? ''));
    const loadIdx = buttons.findIndex((b) => /Load Game/i.test(b.textContent ?? ''));
    const editorIdx = buttons.findIndex((b) => /World Editor/i.test(b.textContent ?? ''));
    expect(continueIdx).toBeGreaterThan(-1);
    expect(loadIdx).toBeGreaterThan(continueIdx);
    expect(editorIdx).toBeGreaterThan(loadIdx);

    const editorBtn = screen.getByRole('button', { name: /World Editor/i });
    expect(editorBtn).toBeEnabled();
    expect(editorBtn).toHaveTextContent(/Customized for new worlds/i);

    fireEvent.click(editorBtn);
    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).not.toHaveBeenCalled();
      expect(navigateMock).toHaveBeenCalledWith('/editor');
    });
  });

  it('disables World Editor while simulating', () => {
    useCareerStore.setState({ status: 'simulating' });
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /World Editor/i })).toBeDisabled();
  });
});
