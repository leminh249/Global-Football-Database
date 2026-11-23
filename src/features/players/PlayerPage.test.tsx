import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makeMatch, makePlayer, makeSeason,
} from '../../test/fixtures';
import { PlayerPage } from './PlayerPage';

const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 1, tier: 1, type: 'league',
});
const club = makeClub({ id: 'club:a', name: 'Alpha FC', competitionId: competition.id });
const alice = makePlayer({
  id: 'player:alice', clubId: club.id, displayName: 'Alice Smith',
  fullName: 'Alice Silva Smith', position: 'ST', birthDate: '2001-04-18',
  nationalityId: england.id,
  seasonStats: {
    appearances: 12,
    goals: 7,
    assists: 4,
    yellowCards: 1,
    redCards: 0,
    minutes: 980,
    ratingSum: 88.8,
  },
  clubHistory: [
    { seasonId: 'season:2024-25', clubId: club.id, appearances: 20, goals: 10, assists: 5, ratingSum: 144 },
  ],
});
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  competitionClubs: { [competition.id]: [club.id] },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      countries: { [england.id]: england },
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      players: { [alice.id]: alice },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('PlayerPage Club History', () => {
  it('renders a dynamic leading row for the active current season with a Current badge', () => {
    render(
      <MemoryRouter initialEntries={['/players/player:alice']}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Alice Smith' })).toBeInTheDocument();
    // Check that Current badge is displayed in club history
    const currentBadges = screen.getAllByText('Current');
    expect(currentBadges.length).toBeGreaterThan(0);
    // Shows current season appearances (12) and goals (7)
    expect(screen.getAllByText('12').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('7').length).toBeGreaterThanOrEqual(2);
  });

  it('renders year-by-year international history and tournament honors on PlayerPage', () => {
    const worldCup = makeCompetition({
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'WC',
      type: 'international_tournament',
      countryId: null,
      tier: null,
      format: 'world_cup_32',
    });
    const wcMatch2026 = makeMatch({
      id: 'match:wc-2026',
      fixtureId: 'fixture:wc-2026',
      competitionId: worldCup.id,
      date: '2026-06-18',
      homeClubId: 'nt:senior:country:eng',
      awayClubId: 'nt:senior:country:fra',
      homeScore: 2,
      awayScore: 0,
      homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      playerRatings: { [alice.id]: 8.5 },
      events: [
        { id: 'ev1', minute: 22, type: 'goal', clubId: 'nt:senior:country:eng', playerId: alice.id },
      ],
    });
    const u20Match2025 = makeMatch({
      id: 'match:u20-2025',
      fixtureId: 'fixture:u20-2025',
      competitionId: 'competition:u20',
      date: '2025-09-10',
      homeClubId: 'nt:u20:country:eng',
      awayClubId: 'nt:u20:country:fra',
      homeScore: 1,
      awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      playerRatings: { [alice.id]: 7.4 },
      events: [],
    });
    const intlSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [competition.id]: [club.id] },
      matches: { [wcMatch2026.id]: wcMatch2026, [u20Match2025.id]: u20Match2025 },
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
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
          'nt:u20:country:eng': {
            id: 'nt:u20:country:eng',
            countryId: england.id,
            tier: 'u20',
            active: true,
            fifaPoints: 1500,
            fifaRank: 5,
            previousFifaRank: 5,
            strengthTier: 'strong',
            headCoachId: null,
            assistantCoachId: null,
            squadPlayerIds: [alice.id],
            form: ['D'],
            honors: [],
          },
        },
        players: {
          [alice.id]: {
            ...alice,
            internationalCaps: 1,
            internationalGoals: 1,
            u20Caps: 1,
            capTiedCountryId: england.id,
          },
        },
        seasons: [intlSeason],
        currentSeasonId: intlSeason.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/players/player:alice']}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('FIFA World Cup')).toBeInTheDocument();
    expect(screen.getByText('Winner')).toBeInTheDocument();
    expect(screen.getByText('2026')).toBeInTheDocument();
    expect(screen.getByText('2025')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /England U20/i })).toHaveAttribute(
      'href',
      '/national-teams/nt:u20:country:eng',
    );
  });

  it('shows injury, club suspension, and international suspension badges in the player profile header', () => {
    const unavailableAlice = {
      ...alice,
      injury: { type: 'Knee', weeksOut: 4, occurredWeek: 2 },
      suspensionMatches: 2,
      internationalSuspensionMatches: 1,
    };
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [competition.id]: competition },
        clubs: { [club.id]: club },
        players: { [unavailableAlice.id]: unavailableAlice },
        seasons: [season],
        currentSeasonId: season.id,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/players/player:alice']}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Injured · Knee \(4w\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Suspended \(2m\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Intl ban \(1m\)/i)).toBeInTheDocument();
  });
});
