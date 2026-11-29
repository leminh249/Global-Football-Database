import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { AwardsPage } from './AwardsPage';

const player = makePlayer({ id: 'player:a', displayName: 'Alpha Star' });
const coach = makeStaff({ id: 'staff:a', displayName: 'Boss One' });
const season = makeSeason({ id: 'season:2025-26', year: 2025 });

const awards = {
  [season.id]: {
    seasonId: season.id,
    year: 2025,
    ballonDor: [{ personId: player.id, score: 8.9, detail: '8.90 avg rating' }],
    goldenBoot: [],
    youngPlayer: [],
    bestGoalkeeper: [],
    managerOfYear: [{ personId: coach.id, score: 30, detail: '10 wins' }],
    legends: [],
    legendTopScorer: [],
  },
};

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      players: { [player.id]: player },
      staff: { [coach.id]: coach },
      seasons: [season],
      currentSeasonId: season.id,
      awards,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('AwardsPage', () => {
  it('renders all seven categories with profile links', () => {
    render(<MemoryRouter><AwardsPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: "Ballon d'Or" })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Golden Boot' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Legendary Top Scorer' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Star' })).toHaveAttribute('href', '/players/player:a');
    expect(screen.getByRole('link', { name: 'Boss One' })).toHaveAttribute('href', '/staff/staff:a');
  });

  it('shows the empty state when no season has awards', () => {
    useCareerStore.setState({ career: makeGameState({ awards: undefined }) });
    render(<MemoryRouter><AwardsPage /></MemoryRouter>);
    expect(screen.getByText('No awards yet')).toBeInTheDocument();
  });
});
