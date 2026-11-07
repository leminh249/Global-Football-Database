import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeGameState, makePlayer, makeSeason,
} from '../../test/fixtures';
import { PlayersPage } from './PlayersPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 1, tier: 1, type: 'league',
});
const club = makeClub({ id: 'club:a', name: 'Alpha FC', competitionId: competition.id });
const alice = makePlayer({
  id: 'player:alice', clubId: club.id, displayName: 'A. Smith',
  fullName: 'Alice Smith', position: 'ST',
});
const bob = makePlayer({
  id: 'player:bob', clubId: club.id, displayName: 'B. Jones',
  fullName: 'Bob Jones', position: 'CB',
});
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  competitionClubs: { [competition.id]: [club.id] },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      players: { [alice.id]: alice, [bob.id]: bob },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('PlayersPage', () => {
  it('filters by full name after the debounce and updates the count', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><PlayersPage /></MemoryRouter>);

    expect(screen.getByText('A. Smith')).toBeInTheDocument();
    expect(screen.getByText('B. Jones')).toBeInTheDocument();
    expect(screen.getByText(/showing 2 of 2 matching players/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search players'), 'alice');

    await waitFor(() => {
      expect(screen.queryByText('B. Jones')).not.toBeInTheDocument();
    });
    expect(screen.getByText('A. Smith')).toBeInTheDocument();
    expect(screen.getByText(/showing 1 of 1 matching players/i)).toBeInTheDocument();
  });
});
