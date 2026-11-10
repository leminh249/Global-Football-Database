import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeGameState, makePlayer, makeSeason,
} from '../../test/fixtures';
import { TransferPersonModal } from './TransferPersonModal';

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const clubA = makeClub({
  id: 'club:a',
  name: 'Club A',
  competitionId: competition.id,
  transferBudget: 50_000_000,
  wageBudget: 5_000_000,
});
const clubB = makeClub({
  id: 'club:b',
  name: 'Club B',
  competitionId: competition.id,
  transferBudget: 10_000_000,
  wageBudget: 2_000_000,
});
const player = makePlayer({
  id: 'player:star',
  clubId: clubA.id,
  displayName: 'Star Striker',
  value: 5_000_000,
  salary: 50_000,
});
const seasonOpen = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  currentWeek: 19, // Mid-season window open (18-21)
  phase: 'regular',
  competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
});

describe('TransferPersonModal', () => {
  beforeEach(() => {
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [competition.id]: competition },
        clubs: { [clubA.id]: clubA, [clubB.id]: clubB },
        players: { [player.id]: player },
        seasons: [seasonOpen],
        currentSeasonId: seasonOpen.id,
      }),
      status: 'ready',
      error: null,
      transferPlayer: vi.fn(),
      transferStaff: vi.fn(),
    });
  });

  it('renders modal with target clubs, allows selecting Club B, and submits transfer', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const transferPlayer = vi.fn();
    useCareerStore.setState({ transferPlayer });

    render(
      <TransferPersonModal
        open={true}
        onClose={onClose}
        person={player}
        type="player"
      />,
    );

    expect(screen.getByRole('heading', { name: /Transfer Star Striker/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Destination club/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Destination club/i), clubB.id);

    // Click confirm transfer
    const submitBtn = screen.getByRole('button', { name: /Complete Transfer/i });
    expect(submitBtn).toBeEnabled();
    await user.click(submitBtn);

    expect(transferPlayer).toHaveBeenCalledWith(expect.objectContaining({
      playerId: player.id,
      toClubId: clubB.id,
    }));
    expect(onClose).toHaveBeenCalled();
  });

  it('disables transfer button when transfer window is closed', () => {
    const seasonClosed = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 10, // Closed window
      phase: 'regular',
    });
    useCareerStore.setState({
      career: makeGameState({
        clubs: { [clubA.id]: clubA, [clubB.id]: clubB },
        players: { [player.id]: player },
        seasons: [seasonClosed],
        currentSeasonId: seasonClosed.id,
      }),
    });

    render(
      <TransferPersonModal
        open={true}
        onClose={vi.fn()}
        person={player}
        type="player"
      />,
    );

    expect(screen.getByText(/transfer window is currently closed/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Complete Transfer/i })).toBeDisabled();
  });
});
