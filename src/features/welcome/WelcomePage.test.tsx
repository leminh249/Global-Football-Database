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
    expect(screen.getByRole('button', { name: /\+ Game mới/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tải trò chơi/i })).toBeInTheDocument();
  });

  it('opens New Game modal, allows typing world name, and creates career', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ Game mới/i }));
    expect(screen.getByRole('heading', { name: /Tạo thế giới mới/i })).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Tên thế giới/i);
    fireEvent.change(nameInput, { target: { value: 'Serie A Masterclass' } });

    const createButton = screen.getByRole('button', { name: /Bắt đầu sự nghiệp/i });
    fireEvent.click(createButton);

    await waitFor(() => {
      expect(useCareerStore.getState().createNamedCareer).toHaveBeenCalledWith(
        'Serie A Masterclass',
        expect.any(String),
      );
      expect(navigateMock).toHaveBeenCalledWith('/');
    });
  });

  it('opens Load Game modal and lists saved worlds', async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Tải trò chơi/i }));
    expect(screen.getByRole('heading', { name: /Danh sách thế giới/i })).toBeInTheDocument();
    expect(screen.getByText('Premier League Dynasty')).toBeInTheDocument();
    expect(screen.getByText(/Tuần 3/i)).toBeInTheDocument();
    expect(screen.getByText(/2025\/26/i)).toBeInTheDocument();

    const loadButton = screen.getByRole('button', { name: /Chơi tiếp/i });
    fireEvent.click(loadButton);

    await waitFor(() => {
      expect(useCareerStore.getState().loadNamedCareer).toHaveBeenCalledWith('world-1');
      expect(navigateMock).toHaveBeenCalledWith('/');
    });
  });
});
