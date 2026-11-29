import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { TeamOfTournamentPage } from './TeamOfTournamentPage';

const season = makeSeason({ id: 'season:2025-26', year: 2025 });
const country = makeCountry({ name: 'England', flagCode: 'gb-eng' });
const club = makeClub({ id: 'club:eng-arsenal', name: 'Arsenal', shortName: 'ARS', logo: '/assets/clubs/arsenal.png' });
const player = makePlayer({
  id: 'player:a', displayName: 'Alpha Star', position: 'GK',
  nationalityId: country.id, clubId: club.id,
});
const competition = makeCompetition({ id: 'competition:eng-premier-league', name: 'Premier League', type: 'league' });

const snapshots = {
  [season.id]: {
    [competition.id]: {
      seasonId: season.id,
      competitionId: competition.id,
      formation: '4-3-3' as const,
      players: [{ playerId: player.id, position: 'GK' as const, score: 8.4, detail: '8.40 avg rating · 0 goals · 0 assists' }],
    },
  },
};

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      players: { [player.id]: player },
      countries: { [country.id]: country },
      clubs: { [club.id]: club },
      competitions: { [competition.id]: competition },
      seasons: [season],
      currentSeasonId: season.id,
      teamOfTournament: snapshots,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('TeamOfTournamentPage', () => {
  it('renders the XI with profile links', () => {
    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Team of the Tournament' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Star' })).toHaveAttribute('href', '/players/player:a');
    expect(screen.getByRole('option', { name: 'Premier League' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'England' })).toHaveAttribute('src', 'https://flagcdn.com/w20/gb-eng.png');
    expect(screen.getByRole('img', { name: 'Arsenal logo' })).toBeInTheDocument();
    expect(screen.getByText('ARS')).toBeInTheDocument();
    expect(screen.getByText('GK')).toBeInTheDocument();
    expect(screen.getByLabelText('Rating 8.4')).toBeInTheDocument();
  });

  it('shows the empty state when no snapshots exist', () => {
    useCareerStore.setState({ career: makeGameState({ teamOfTournament: undefined }) });
    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);
    expect(screen.getByText('No team of the tournament yet')).toBeInTheDocument();
  });

  it('preselects the season and competition from query params', () => {
    const otherCompetition = makeCompetition({ id: 'competition:eng-championship', name: 'Championship', type: 'league', tier: 2 });
    const otherSeason = makeSeason({ id: 'season:2024-25', year: 2024 });
    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        competitions: { [competition.id]: competition, [otherCompetition.id]: otherCompetition },
        seasons: [season, otherSeason],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: snapshots[season.id],
          [otherSeason.id]: {
            [otherCompetition.id]: {
              seasonId: otherSeason.id,
              competitionId: otherCompetition.id,
              formation: '4-4-2' as const,
              players: [{ playerId: player.id, position: 'ST' as const, score: 7.9, detail: '7.90 avg rating' }],
            },
          },
        },
      }),
    });
    render(
      <MemoryRouter initialEntries={[`/team-of-tournament?competitionId=${encodeURIComponent(otherCompetition.id)}&seasonId=${encodeURIComponent(otherSeason.id)}`]}>
        <TeamOfTournamentPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('combobox', { name: 'Season' })).toHaveValue(otherSeason.id);
    expect(screen.getByRole('combobox', { name: 'Competition' })).toHaveValue(otherCompetition.id);
    expect(screen.getByRole('heading', { name: '4-4-2 · Best XI' })).toBeInTheDocument();
  });

  it('lists an international U20 XI once, under Youth', () => {
    const u20 = makeCompetition({ id: 'competition:fifa-u20-world-cup', name: 'U20 World Cup', type: 'international_u20' });
    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        competitions: { [competition.id]: competition, [u20.id]: u20 },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: snapshots[season.id][competition.id],
            [u20.id]: {
              seasonId: season.id,
              competitionId: u20.id,
              formation: '4-3-3',
              players: [{ playerId: player.id, position: 'ST' as const, score: 7, detail: '7.00 avg rating' }],
            },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    const options = screen.getAllByRole('option', { name: 'U20 World Cup' });
    expect(options).toHaveLength(1);
    expect(options[0].closest('optgroup')).toHaveAttribute('label', 'Youth');
  });

  it('shows the empty state for a snapshot with no eligible players', () => {
    useCareerStore.setState({
      career: makeGameState({
        players: { [player.id]: player },
        competitions: { [competition.id]: competition },
        seasons: [season],
        currentSeasonId: season.id,
        teamOfTournament: {
          [season.id]: {
            [competition.id]: { ...snapshots[season.id][competition.id], players: [] },
          },
        },
      }),
    });

    render(<MemoryRouter><TeamOfTournamentPage /></MemoryRouter>);

    expect(screen.getByText('No XI for this competition')).toBeInTheDocument();
    expect(screen.queryByText('4-3-3 · Best XI')).not.toBeInTheDocument();
  });

  it('links back to the originating competition', () => {
    render(
      <MemoryRouter initialEntries={['/team-of-tournament?competitionId=competition:eng-premier-league&seasonId=season:2025-26']}>
        <TeamOfTournamentPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Back to Premier League' })).toHaveAttribute(
      'href',
      '/competitions/competition:eng-premier-league',
    );
  });
});
