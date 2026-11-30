import { render, screen, within } from '@testing-library/react';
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
  it('marks current and archived borrowing club stints as Loan', () => {
    const career = structuredClone(useCareerStore.getState().career!);
    career.players[alice.id].loan = { fromClubId: 'club:parent', untilSeason: 2025, transferId: 'transfer:loan' };
    Object.assign(career.players[alice.id].clubHistory[0], { isLoan: true });
    useCareerStore.setState({ career });
    render(<MemoryRouter initialEntries={['/players/player:alice']}>
      <Routes><Route path="/players/:playerId" element={<PlayerPage />} /></Routes>
    </MemoryRouter>);
    const history = screen.getByRole('table', { name: 'Alice Smith club history' });
    expect(within(history).getAllByText('Loan')).toHaveLength(2);
    expect(within(history).getByText('12')).toBeInTheDocument();
    expect(within(history).getByText('20')).toBeInTheDocument();
  });

  it('uses match rating badges, national-team-style attribute badges, and club context in season stats', () => {
    render(<MemoryRouter initialEntries={['/players/player:alice']}>
      <Routes><Route path="/players/:playerId" element={<PlayerPage />} /></Routes>
    </MemoryRouter>);
    const stats = screen.getByRole('heading', { name: 'Season stats' }).closest('section')!;
    expect(within(stats).getByLabelText('Rating 7.4')).toBeInTheDocument();
    expect(within(stats).getByRole('link', { name: /Alpha FC/ })).toHaveAttribute('href', `/clubs/${club.id}`);
    expect(within(stats).getByRole('link', { name: /Mini League/ })).toHaveAttribute('href', `/competitions/${competition.id}?season=${season.id}`);
    const attributes = screen.getByRole('heading', { name: 'Attributes' }).closest('section')!;
    expect(within(attributes).getByRole('group', { name: 'Pace' })).toHaveTextContent(String(alice.attributes.pace));
    expect(within(within(attributes).getByRole('group', { name: 'Pace' })).getByLabelText(`OVR ${alice.attributes.pace}`)).toBeInTheDocument();
  });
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
      competitionId: 'competition:fifa-u20-world-cup',
      date: '2025-09-10',
      homeClubId: 'nt:u20:country:eng',
      awayClubId: 'nt:u20:country:fra',
      homeScore: 2,
      awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      playerRatings: { [alice.id]: 7.4 },
      events: [
        { id: 'ev-u20-1', minute: 55, type: 'goal', clubId: 'nt:u20:country:eng', playerId: 'player:teammate', relatedPlayerId: alice.id },
      ],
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
            honors: [
              {
                seasonId: 'season:2025-26',
                year: 2025,
                competitionId: 'competition:fifa-u20-world-cup',
                competitionName: 'FIFA U-20 World Cup',
                placement: 'runner_up',
              },
            ],
          },
        },
        players: {
          [alice.id]: {
            ...alice,
            internationalCaps: 0,
            internationalGoals: 0,
            u20Caps: 0,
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
    expect(screen.getByText('FIFA U-20 World Cup')).toBeInTheDocument();
    expect(screen.getByText('Winner')).toBeInTheDocument();
    expect(screen.getByText('Runner-up')).toBeInTheDocument();
    expect(screen.getByText('2026')).toBeInTheDocument();
    expect(screen.getByText('2025')).toBeInTheDocument();
    const career = screen.getByRole('heading', { name: 'International career' }).closest('section')!;
    expect(within(career).getByText('Senior Caps').nextElementSibling).toHaveTextContent('1');
    expect(within(career).getByText('Goals').nextElementSibling).toHaveTextContent('1');
    expect(within(career).getByText('U20 Caps').nextElementSibling).toHaveTextContent('1');
    expect(within(career).getByText('U20 Assists').nextElementSibling).toHaveTextContent('1');
    expect(within(career).getByText(/Total: 2 caps · 1 goal · 1 assist/i)).toBeInTheDocument();
    expect(within(career).getAllByRole('link', { name: /England/ }).some((link) => link.getAttribute('href') === '/national-teams/nt:senior:country:eng')).toBe(true);
    expect(within(career).getAllByRole('link', { name: /England U20/i }).some((link) => link.getAttribute('href') === '/national-teams/nt:u20:country:eng')).toBe(true);
    expect(within(career).getByLabelText('Rating 8.5')).toBeInTheDocument();
    expect(within(career).getByLabelText('Rating 7.4')).toBeInTheDocument();
    expect(within(career).getByRole('link', { name: /FIFA World Cup/ })).toHaveAttribute('href', `/competitions/${worldCup.id}?season=${intlSeason.id}`);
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

 describe('current club history after transfers', () => {
  it.each(['midseason', 'offseason'] as const)('shows the destination immediately during %s', (phase) => {
    const game = useCareerStore.getState().career!;
    const nextClub = makeClub({ id: 'club:new', name: 'New FC', competitionId: competition.id });
    game.clubs[nextClub.id] = nextClub;
    game.seasons[0].phase = phase;
    game.seasons[0].offseasonWeek = phase === 'offseason' ? 1 : 0;
    const person = game.players[alice.id];
    person.clubId = nextClub.id;
    person.clubHistory = [{ seasonId: season.id, clubId: club.id, appearances: 12, goals: 7, assists: 4 }];
    useCareerStore.setState({ career: { ...game } });
    render(<MemoryRouter initialEntries={['/players/player:alice']}><Routes><Route path="/players/:playerId" element={<PlayerPage />} /></Routes></MemoryRouter>);
    const table = screen.getByRole('table', { name: /Alice Smith club history/i });
    const currentRow = Array.from(table.querySelectorAll('tbody tr')).find(row => row.textContent?.includes('Current'));
    expect(currentRow).toHaveTextContent('New FC');
    expect(currentRow).toHaveTextContent(phase === 'offseason' ? '2026/27' : '2025/26');
    expect(table).toHaveTextContent('Alpha FC');
  });
 });
