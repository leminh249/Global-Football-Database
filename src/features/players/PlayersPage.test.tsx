import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason,
} from '../../test/fixtures';
import { PlayerPage } from './PlayerPage';
import { PlayersPage } from './PlayersPage';

const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
const brazil = makeCountry({ id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br' });
const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 1, tier: 1, type: 'league',
});
const club = makeClub({ id: 'club:a', name: 'Alpha FC', competitionId: competition.id });
const alice = makePlayer({
  id: 'player:alice', clubId: club.id, displayName: 'Alice Smith',
  fullName: 'Alice Silva Smith', position: 'ST', birthDate: '2001-04-18',
  nationalityId: england.id, birthCountryId: brazil.id, naturalized: true,
  suspensionMatches: 2,
  clubHistory: [
    { seasonId: 'season:2024-25', clubId: club.id, appearances: 10, goals: 5, assists: 2, ratingSum: 73 },
    { seasonId: 'season:2023-24', clubId: club.id, appearances: 0, goals: 0, assists: 0, ratingSum: 0 },
  ],
});
const bob = makePlayer({
  id: 'player:bob', clubId: club.id, displayName: 'Bob Jones',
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
      countries: { [england.id]: england, [brazil.id]: brazil },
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

    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getByText(/showing 2 of 2 matching players/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search players'), 'alice');

    await waitFor(() => {
      expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText(/showing 1 of 1 matching players/i)).toBeInTheDocument();
  });

  it('shows birth date, birth country for naturalized players, and active suspension badge on PlayerPage', () => {
    render(
      <MemoryRouter initialEntries={['/players/player:alice']}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Alice Smith' })).toBeInTheDocument();
    expect(screen.queryByText(/Known as/)).not.toBeInTheDocument();
    expect(screen.queryByText('Alice Silva Smith')).not.toBeInTheDocument();
    expect(screen.getByText(/18 Apr 2001/i)).toBeInTheDocument();
    expect(screen.getByText(/Born in Brazil/i)).toBeInTheDocument();
    expect(screen.getByText(/Suspended \(2m\)/i)).toBeInTheDocument();
    expect(screen.getAllByLabelText('Alpha FC badge').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('7.3')).toBeInTheDocument();
  });
});
