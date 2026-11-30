import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as ratings from '../../domain/ratings';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makeMatch, makePlayer, makeSeason,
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
  fullName: 'Bob Jones', position: 'CB', nationalityId: brazil.id,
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
  it('calculates overall ratings once per candidate when sorting a large player list', () => {
    const players = Array.from({ length: 200 }, (_, i) => makePlayer({
      ...alice, id: `player:perf-${i}`, displayName: `Performance ${i}`,
      attributes: { ...alice.attributes, shooting: 1 + (i * 37) % 99 },
    }));
    useCareerStore.setState({ career: { ...useCareerStore.getState().career!, players: Object.fromEntries(players.map(p => [p.id, p])) } });
    const overall = vi.spyOn(ratings, 'getOverallRating');
    try {
      render(<MemoryRouter><PlayersPage /></MemoryRouter>);
      expect(overall.mock.calls.length).toBeLessThanOrEqual(players.length + 50);
    } finally {
      overall.mockRestore();
    }
  });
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

  it('searches players across position, club, and nationality in the main search bar', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><PlayersPage /></MemoryRouter>);

    // Type position 'CB' (Bob is CB, Alice is ST)
    await user.type(screen.getByLabelText('Search players'), 'CB');

    await waitFor(() => {
      expect(screen.queryByText('Alice Smith')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Search players'));
    // Type nationality 'England' (Alice is England, Bob has no nationality in fixture)
    await user.type(screen.getByLabelText('Search players'), 'England ST');

    await waitFor(() => {
      expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
  });

  it('filters by nationality combobox and displays active filter chips with remove functionality', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><PlayersPage /></MemoryRouter>);

    const natInput = screen.getByLabelText('Nationality');
    await user.click(natInput);
    await user.type(natInput, 'England');
    await user.click(screen.getByRole('option', { name: /England/i }));

    // Chip should appear
    expect(screen.getByText('Nationality: England')).toBeInTheDocument();
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument();

    // Clicking remove on the active filter chip restores the full list
    await user.click(screen.getByLabelText('Remove filter: Nationality: England'));
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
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

  it('displays international caps/goals and honors on PlayersPage and filters by national team', async () => {
    const worldCup = makeCompetition({
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'WC',
      type: 'international_tournament',
      countryId: null,
      tier: null,
      format: 'world_cup_32',
    });
    const wcMatch = makeMatch({
      id: 'match:wc-1',
      fixtureId: 'fixture:wc-1',
      competitionId: worldCup.id,
      date: '2026-06-15',
      homeClubId: 'nt:senior:country:eng',
      awayClubId: 'nt:senior:country:bra',
      homeScore: 2,
      awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      playerRatings: { [alice.id]: 8.1 },
      events: [],
    });
    const intlSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [competition.id]: [club.id] },
      matches: { [wcMatch.id]: wcMatch },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england, [brazil.id]: brazil },
        competitions: { [competition.id]: competition, [worldCup.id]: worldCup },
        clubs: { [club.id]: club },
        nationalTeams: {
          'nt:senior:country:eng': {
            id: 'nt:senior:country:eng',
            countryId: england.id,
            tier: 'senior',
            active: true,
            fifaPoints: 1850,
            fifaRank: 3,
            previousFifaRank: 4,
            strengthTier: 'strong',
            headCoachId: null,
            assistantCoachId: null,
            squadPlayerIds: [alice.id],
            form: ['W'],
            honors: [
              {
                seasonId: 'season:2025-26',
                year: 2026,
                competitionId: worldCup.id,
                competitionName: 'FIFA World Cup',
                placement: 'winner',
              },
            ],
          },
          'nt:senior:country:bra': {
            id: 'nt:senior:country:bra',
            countryId: brazil.id,
            tier: 'senior',
            active: true,
            fifaPoints: 1820,
            fifaRank: 5,
            previousFifaRank: 5,
            strengthTier: 'strong',
            headCoachId: null,
            assistantCoachId: null,
            squadPlayerIds: [],
            form: ['L'],
            honors: [],
          },
        },
        players: {
          [alice.id]: {
            ...alice,
            internationalCaps: 5,
            internationalGoals: 2,
            capTiedCountryId: england.id,
          },
          [bob.id]: bob,
        },
        seasons: [intlSeason],
        currentSeasonId: intlSeason.id,
      }),
    });

    const user = userEvent.setup();
    render(<MemoryRouter><PlayersPage /></MemoryRouter>);

    // International caps/goals and honors badge shown for Alice
    expect(screen.getByText('5 (2)')).toBeInTheDocument();
    expect(screen.getByLabelText(/1 international honor/i)).toBeInTheDocument();

    // Filter by National team combobox
    const ntInput = screen.getByLabelText('National team');
    await user.click(ntInput);
    await user.type(ntInput, 'England');
    await user.click(screen.getByRole('option', { name: /England/i }));

    expect(screen.getByText('National team: England')).toBeInTheDocument();
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.queryByText('Bob Jones')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Remove filter: National team: England'));
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
  });

  it('shows both senior and U-20 caps/goals in the Intl column when a player has both', () => {
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england, [brazil.id]: brazil },
        competitions: { [competition.id]: competition },
        clubs: { [club.id]: club },
        players: {
          [alice.id]: {
            ...alice,
            internationalCaps: 10,
            internationalGoals: 3,
            u20Caps: 6,
            u20Goals: 2,
          },
          [bob.id]: bob,
        },
        seasons: [season],
        currentSeasonId: season.id,
      }),
    });

    render(<MemoryRouter><PlayersPage /></MemoryRouter>);
    expect(screen.getByText('10 (3) · U20 6 (2)')).toBeInTheDocument();
  });

  it('displays injury and suspension badges in the Status column', () => {
    const injuredBob = {
      ...bob,
      injury: { type: 'Ankle', weeksOut: 2, occurredWeek: 1 },
    };
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england, [brazil.id]: brazil },
        competitions: { [competition.id]: competition },
        clubs: { [club.id]: club },
        players: { [alice.id]: alice, [injuredBob.id]: injuredBob },
        seasons: [season],
        currentSeasonId: season.id,
      }),
    });

    render(<MemoryRouter><PlayersPage /></MemoryRouter>);
    expect(screen.getByText(/Suspended \(2m\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Injured \(2w\)/i)).toBeInTheDocument();
  });
});
