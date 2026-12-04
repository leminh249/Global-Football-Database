import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makePlayer, makeSeason, makeStanding,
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

    const career = screen.getByRole('heading', { name: 'International career' }).closest('section')!;
    const intlHonorsList = within(career).getByRole('list');
    expect(within(intlHonorsList).getByText('FIFA World Cup')).toBeInTheDocument();
    expect(within(intlHonorsList).getByText('FIFA U-20 World Cup')).toBeInTheDocument();
    expect(within(intlHonorsList).getByText('Winner')).toBeInTheDocument();
    expect(within(intlHonorsList).getByText('Runner-up')).toBeInTheDocument();
    expect(within(intlHonorsList).getByText('(2026)')).toBeInTheDocument();
    expect(within(intlHonorsList).getByText('(2025)')).toBeInTheDocument();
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

describe('PlayerPage club honors, competition achievements, and individual awards', () => {
  it('renders club honors, individual awards (season + per-competition + Team of the Tournament), and filterable club competition achievements', () => {
    const opp = makeClub({ id: 'club:b', name: 'Beta FC', competitionId: competition.id });
    const cup = makeCompetition({
      id: 'competition:fa-cup', name: 'FA Cup', shortName: 'FAC',
      type: 'domestic_cup', tier: null, countryId: england.id, format: 'domestic_knockout',
    });
    const ucl = makeCompetition({
      id: 'competition:uefa-cl', name: 'UEFA Champions League', shortName: 'UCL',
      type: 'continental', tier: null, countryId: null, format: 'continental_league_phase',
    });

    const leagueMatch = makeMatch({
      id: 'match:pl-1', fixtureId: 'fixture:pl-1', competitionId: competition.id,
      homeClubId: club.id, awayClubId: opp.id, homeScore: 3, awayScore: 0,
      homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      playerRatings: { [alice.id]: 8.6 },
      events: [{ id: 'ev:pl', minute: 12, type: 'goal', clubId: club.id, playerId: alice.id }],
    });
    const cupFinal = makeMatch({
      id: 'match:cup-f', fixtureId: 'fixture:cup-f', competitionId: cup.id,
      homeClubId: opp.id, awayClubId: club.id, homeScore: 2, awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      awayLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      playerRatings: { [alice.id]: 7.8 },
      events: [{ id: 'ev:cup', minute: 50, type: 'goal', clubId: club.id, playerId: 'player:mate', relatedPlayerId: alice.id }],
    });
    const uclSemi = makeMatch({
      id: 'match:ucl-sf', fixtureId: 'fixture:ucl-sf', competitionId: ucl.id,
      homeClubId: club.id, awayClubId: opp.id, homeScore: 1, awayScore: 2,
      homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
      playerRatings: { [alice.id]: 8.1 },
    });

    const pastSeason = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: {
        [competition.id]: [club.id, opp.id],
        [cup.id]: [club.id, opp.id],
        [ucl.id]: [club.id, opp.id],
      },
      continentalStages: { [cup.id]: 'complete', [ucl.id]: 'complete' },
      fixtures: [
        makeFixture({ id: 'fixture:pl-1', seasonId: 'season:2024-25', competitionId: competition.id, homeClubId: club.id, awayClubId: opp.id, status: 'completed', homeScore: 3, awayScore: 0, matchId: leagueMatch.id }),
        makeFixture({ id: 'fixture:cup-f', seasonId: 'season:2024-25', competitionId: cup.id, stage: 'final', homeClubId: opp.id, awayClubId: club.id, status: 'completed', homeScore: 2, awayScore: 1, matchId: cupFinal.id }),
        makeFixture({ id: 'fixture:ucl-sf', seasonId: 'season:2024-25', competitionId: ucl.id, stage: 'semi_final', homeClubId: club.id, awayClubId: opp.id, status: 'completed', homeScore: 1, awayScore: 2, matchId: uclSemi.id }),
      ],
      standings: {
        [competition.id]: [
          makeStanding({ competitionId: competition.id, clubId: club.id, points: 3, played: 1 }),
          makeStanding({ competitionId: competition.id, clubId: opp.id, points: 0, played: 1 }),
        ],
      },
      matches: {
        [leagueMatch.id]: leagueMatch,
        [cupFinal.id]: cupFinal,
        [uclSemi.id]: uclSemi,
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        updatedAt: '2026-07-01T00:00:00Z',
        countries: { [england.id]: england },
        competitions: { [competition.id]: competition, [cup.id]: cup, [ucl.id]: ucl },
        clubs: { [club.id]: club, [opp.id]: opp },
        players: { [alice.id]: alice },
        seasons: [pastSeason, season],
        currentSeasonId: season.id,
        awards: {
          [pastSeason.id]: {
            seasonId: pastSeason.id,
            year: 2024,
            ballonDor: [{ personId: alice.id, score: 8.5, detail: '8.50 avg rating · 25 goals · 10 assists' }],
            goldenBoot: [
              { personId: 'player:other', score: 30, detail: '30 goals' },
              { personId: alice.id, score: 25, detail: '25 goals · 10 assists' },
            ],
            youngPlayer: [],
            bestGoalkeeper: [],
            managerOfYear: [],
            legends: [],
            legendTopScorer: [],
          },
        },
        teamOfTournament: {
          [pastSeason.id]: {
            [ucl.id]: {
              seasonId: pastSeason.id,
              competitionId: ucl.id,
              formation: '4-3-3',
              players: [
                { playerId: alice.id, position: 'ST', score: 8.7, detail: '8.70 avg rating · 9 goals · 3 assists', clubId: club.id },
              ],
              awards: {
                bestPlayer: { playerId: alice.id, position: 'ST', score: 8.7, detail: '8.70 avg rating · 9 goals · 3 assists', clubId: club.id },
              },
            },
          },
        },
      }),
    });

    render(
      <MemoryRouter initialEntries={['/players/player:alice']}>
        <Routes><Route path="/players/:playerId" element={<PlayerPage />} /></Routes>
      </MemoryRouter>,
    );

    // 1. Club honors card shows League Winner & FA Cup Runner-up (not UCL Semi-final)
    const clubHonors = screen.getByRole('heading', { name: 'Club honors' }).closest('section')!;
    const clubHonorsList = within(clubHonors).getByRole('list');
    expect(within(clubHonorsList).getByText('Mini League')).toBeInTheDocument();
    expect(within(clubHonorsList).getByText('FA Cup')).toBeInTheDocument();
    expect(within(clubHonorsList).getByText('Winner')).toBeInTheDocument();
    expect(within(clubHonorsList).getByText('Runner-up')).toBeInTheDocument();
    expect(within(clubHonorsList).queryByText('UEFA Champions League')).not.toBeInTheDocument();

    // 2. Individual awards card shows Ballon d'Or, Golden Boot (#2), UCL Best Player, and UCL Team of the Tournament
    const indAwards = screen.getByRole('heading', { name: 'Individual awards' }).closest('section')!;
    expect(within(indAwards).getByText("Ballon d'Or")).toBeInTheDocument();
    expect(within(indAwards).getByText('Golden Boot')).toBeInTheDocument();
    expect(within(indAwards).getByText('Best Player')).toBeInTheDocument();
    expect(within(indAwards).getAllByText('UEFA Champions League').length).toBeGreaterThanOrEqual(2);
    expect(within(indAwards).getByRole('link', { name: /UEFA Champions League.*2024\/25/i })).toHaveAttribute(
      'href',
      `/team-of-tournament?competitionId=${encodeURIComponent(ucl.id)}&seasonId=${encodeURIComponent(pastSeason.id)}`,
    );

    // 3. Club competition achievements table shows all 3 competitions and supports filtering
    const achTable = screen.getByRole('table', { name: 'Alice Smith club competition achievements' });
    expect(within(achTable).getByText('Mini League')).toBeInTheDocument();
    expect(within(achTable).getByText('FA Cup')).toBeInTheDocument();
    expect(within(achTable).getByText('UEFA Champions League')).toBeInTheDocument();
    expect(within(achTable).getByText('Semi-final')).toBeInTheDocument();

    const achSection = achTable.closest('section')!;
    fireEvent.click(within(achSection).getByRole('button', { name: 'Honors only' }));
    expect(within(achTable).getByText('Mini League')).toBeInTheDocument();
    expect(within(achTable).getByText('FA Cup')).toBeInTheDocument();
    expect(within(achTable).queryByText('UEFA Champions League')).not.toBeInTheDocument();
  });

  it('filters player club honors, individual awards, and club competition achievements by season and competition and caps long lists to recent items', () => {
    const opp = makeClub({ id: 'club:b', name: 'Beta FC', competitionId: competition.id });
    const cup = makeCompetition({
      id: 'competition:fa-cup', name: 'FA Cup', shortName: 'FAC',
      type: 'domestic_cup', tier: null, countryId: england.id, format: 'domestic_knockout',
    });

    // 10 seasons (2016..2025) where Alice plays and wins both Mini League and FA Cup every season -> 20 honors & 20 achievements
    const seasons = Array.from({ length: 10 }, (_, idx) => {
      const year = 2016 + idx;
      const sid = `season:${year}-${String(year + 1).slice(-2)}`;
      const lm = makeMatch({
        id: `m:l:${year}`, fixtureId: `f:l:${year}`, competitionId: competition.id,
        homeClubId: club.id, awayClubId: opp.id, homeScore: 2, awayScore: 0,
        homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
        awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
        playerRatings: { [alice.id]: 8.3 },
      });
      const cm = makeMatch({
        id: `m:c:${year}`, fixtureId: `f:c:${year}`, competitionId: cup.id,
        homeClubId: club.id, awayClubId: opp.id, homeScore: 1, awayScore: 0,
        homeLineup: { formation: '4-3-3', starters: [alice.id], bench: [], captainId: alice.id },
        awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
        playerRatings: { [alice.id]: 8.1 },
      });
      return makeSeason({
        id: sid,
        year,
        competitionClubs: { [competition.id]: [club.id, opp.id], [cup.id]: [club.id, opp.id] },
        continentalStages: { [cup.id]: 'complete' },
        fixtures: [
          makeFixture({ id: `f:l:${year}`, seasonId: sid, competitionId: competition.id, homeClubId: club.id, awayClubId: opp.id, status: 'completed', homeScore: 2, awayScore: 0, matchId: lm.id }),
          makeFixture({ id: `f:c:${year}`, seasonId: sid, competitionId: cup.id, stage: 'final', homeClubId: club.id, awayClubId: opp.id, status: 'completed', homeScore: 1, awayScore: 0, matchId: cm.id }),
        ],
        standings: {
          [competition.id]: [
            makeStanding({ competitionId: competition.id, clubId: club.id, points: 3, played: 1 }),
            makeStanding({ competitionId: competition.id, clubId: opp.id, points: 0, played: 1 }),
          ],
        },
        matches: { [lm.id]: lm, [cm.id]: cm },
      });
    });

    const awardsBySeason = Object.fromEntries(
      seasons.slice(0, 9).map((s) => [
        s.id,
        {
          seasonId: s.id,
          year: s.year,
          ballonDor: [{ personId: alice.id, score: 8.5, detail: '8.50 avg rating' }],
          goldenBoot: [],
          youngPlayer: [],
          bestGoalkeeper: [],
          managerOfYear: [],
          legends: [],
          legendTopScorer: [],
        },
      ]),
    );
    const xiBySeason = Object.fromEntries(
      seasons.slice(0, 9).map((s) => [
        s.id,
        {
          [competition.id]: {
            seasonId: s.id,
            competitionId: competition.id,
            formation: '4-3-3' as const,
            players: [{ playerId: alice.id, position: 'ST' as const, score: 8.6, detail: '8.60 avg rating', clubId: club.id }],
            awards: {
              bestPlayer: { playerId: alice.id, position: 'ST' as const, score: 8.6, detail: '8.60 avg rating', clubId: club.id },
            },
          },
        },
      ]),
    );

    useCareerStore.setState({
      career: makeGameState({
        updatedAt: '2026-09-01T00:00:00Z',
        countries: { [england.id]: england },
        competitions: { [competition.id]: competition, [cup.id]: cup },
        clubs: { [club.id]: club, [opp.id]: opp },
        players: { [alice.id]: alice },
        seasons,
        currentSeasonId: seasons[seasons.length - 1].id,
        awards: awardsBySeason,
        teamOfTournament: xiBySeason,
      }),
    });

    render(
      <MemoryRouter initialEntries={['/players/player:alice']}>
        <Routes><Route path="/players/:playerId" element={<PlayerPage />} /></Routes>
      </MemoryRouter>,
    );

    // 1. Club honors capped to 6 recent items by default (20 total) + filters by season & competition
    const clubHonors = screen.getByRole('heading', { name: 'Club honors' }).closest('section')!;
    expect(within(clubHonors).getAllByRole('listitem')).toHaveLength(6);
    expect(within(clubHonors).getByRole('button', { name: /Show all \(20\)/i })).toBeInTheDocument();

    fireEvent.change(within(clubHonors).getByLabelText(/Filter club honors by competition/i), {
      target: { value: cup.id },
    });
    expect(within(clubHonors).getByRole('button', { name: /Show all \(10\)/i })).toBeInTheDocument();

    fireEvent.change(within(clubHonors).getByLabelText(/Filter club honors by season/i), {
      target: { value: 'season:2024-25' },
    });
    const clubHonorsList = within(clubHonors).getByRole('list');
    expect(within(clubHonorsList).getAllByRole('listitem')).toHaveLength(1);
    expect(within(clubHonorsList).getByText('FA Cup')).toBeInTheDocument();

    // 2. Individual awards capped to recent items + filterable by season & competition
    const indAwards = screen.getByRole('heading', { name: 'Individual awards' }).closest('section')!;
    expect(within(indAwards).getByRole('button', { name: /Show all \(18\)/i })).toBeInTheDocument();
    fireEvent.change(within(indAwards).getByLabelText(/Filter individual awards by competition/i), {
      target: { value: competition.id },
    });
    expect(within(indAwards).queryByText("Ballon d'Or")).not.toBeInTheDocument();
    expect(within(indAwards).getAllByText('Best Player').length).toBeGreaterThan(0);

    // 3. Club competition achievements capped to latest 8 (20 total) + filterable by season & competition
    const achSection = screen.getByRole('heading', { name: 'Club competition achievements' }).closest('section')!;
    const achTable = within(achSection).getByRole('table', { name: 'Alice Smith club competition achievements' });
    expect(within(achTable).getAllByRole('row')).toHaveLength(1 + 8);
    expect(within(achSection).getByRole('button', { name: /Show all \(20\)/i })).toBeInTheDocument();

    fireEvent.change(within(achSection).getByLabelText(/Filter achievements by season/i), {
      target: { value: 'season:2023-24' },
    });
    expect(within(achTable).getAllByRole('row')).toHaveLength(1 + 2);
    fireEvent.change(within(achSection).getByLabelText(/Filter achievements by competition/i), {
      target: { value: cup.id },
    });
    expect(within(achTable).getAllByRole('row')).toHaveLength(1 + 1);
  });
});
