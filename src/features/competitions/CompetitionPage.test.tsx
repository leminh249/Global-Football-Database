import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import {
  makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makePlayer, makeSeason, makeStanding,
} from '../../test/fixtures';
import type { NationalTeam } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { INTERNATIONAL_COMPETITIONS } from '../../sim/international';
import { MatchPage } from '../matches/MatchPage';
import { PlayerPage } from '../players/PlayerPage';
import { CompetitionPage } from './CompetitionPage';
import { CompetitionsPage } from './CompetitionsPage';

const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const scorer = makePlayer({
  id: 'player:1', clubId: a.id, displayName: 'Star Striker', nationalityId: england.id,
  seasonStats: { appearances: 1, goals: 2, assists: 1, yellowCards: 0, redCards: 0, minutes: 90, ratingSum: 8.2 },
});
const match = makeMatch({
  id: 'match:1', fixtureId: 'fixture:1', competitionId: competition.id,
  homeClubId: a.id, awayClubId: b.id, homeScore: 2, awayScore: 1,
  events: [
    { id: 'ev:1', minute: 10, type: 'goal', clubId: a.id, playerId: scorer.id, scoreAfter: { home: 1, away: 0 } },
    { id: 'ev:2', minute: 40, type: 'goal', clubId: a.id, playerId: scorer.id, scoreAfter: { home: 2, away: 0 } },
  ],
  playerRatings: { [scorer.id]: 8.2 },
});
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [a.id, b.id] },
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1, goalsFor: 2, goalsAgainst: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1, goalsFor: 1, goalsAgainst: 2 }),
    ],
  },
  matches: { [match.id]: match },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      countries: { [england.id]: england },
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      players: { [scorer.id]: scorer },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('CompetitionPage', () => {
  it.each(['club_world_cup', 'international_tournament'] as const)(
    'filters group matchdays independently of knockout rounds in a %s', (type) => {
      const rounds = [1, 2, 3, 4, 5, 6];
      const fixtures = rounds.map((round) => makeFixture({
        id: `group-${round}`, competitionId: competition.id, stage: 'group_stage', week: 35, round,
        homeClubId: a.id, awayClubId: b.id,
      }));
      fixtures.push({ ...fixtures[0], id: 'final', stage: 'final', week: 38 });
      const career = useCareerStore.getState().career!;
      useCareerStore.setState({ career: {
        ...career, competitions: { [competition.id]: { ...competition, type } }, seasons: [{ ...season, fixtures }],
      } });
      render(<MemoryRouter initialEntries={[`/competitions/${competition.id}?tab=fixtures`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>);
      const select = screen.getByRole('combobox', { name: 'Round' });
      for (const round of rounds) {
        fireEvent.change(select, { target: { value: String(round) } });
        expect(screen.getByRole('heading', { name: `Week 35 · Round ${round}` })).toBeInTheDocument();
        expect(screen.getAllByText('Alpha')).toHaveLength(1);
      }
    },
  );
  it('lands on Fixtures at the current round by default, and All rounds stays selectable', () => {
    const fixtures = [
      makeFixture({ id: 'r1', competitionId: competition.id, week: 1, round: 1, status: 'completed', homeScore: 2, awayScore: 1 }),
      makeFixture({ id: 'r2', competitionId: competition.id, week: 2, round: 2 }),
    ];
    const career = useCareerStore.getState().career!;
    useCareerStore.setState({ career: { ...career, seasons: [{ ...season, fixtures }] } });
    render(<MemoryRouter initialEntries={[`/competitions/${competition.id}`]}>
      <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
    </MemoryRouter>);

    expect(screen.getByRole('tab', { name: 'Fixtures' })).toHaveAttribute('aria-selected', 'true');
    const roundSelect = screen.getByRole('combobox', { name: 'Round' });
    expect(roundSelect).toHaveValue('2');
    expect(screen.getByRole('heading', { name: 'Week 2 · Round 2' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Week 1 · Round 1' })).not.toBeInTheDocument();

    fireEvent.change(roundSelect, { target: { value: 'all' } });
    expect(roundSelect).toHaveValue('all');
    expect(screen.getByRole('heading', { name: 'Week 1 · Round 1' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Table' }));
    expect(screen.getByRole('tab', { name: 'Table' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('table', { name: 'Mini League table' })).toBeInTheDocument();
  });

  it('separates midweek and weekend league rounds within the selected week', () => {
    const fixture = { competitionId: competition.id, week: 4, stage: null, homeClubId: a.id, awayClubId: b.id };
    const fixtures = [
      makeFixture({ ...fixture, id: 'weekend', round: 5, date: '2025-08-30' }),
      makeFixture({ ...fixture, id: 'midweek', round: 4, date: '2025-08-27' }),
    ];
    const career = useCareerStore.getState().career!;
    useCareerStore.setState({ career: { ...career, seasons: [{ ...season, fixtures }] } });
    render(<MemoryRouter initialEntries={[`/competitions/${competition.id}?tab=fixtures&week=4`]}>
      <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
    </MemoryRouter>);
    const headings = screen.getAllByRole('heading', { name: /^Week 4/ });
    expect(headings.map((heading) => heading.textContent)).toEqual(['Week 4 · Round 4', 'Week 4 · Round 5']);
    for (const heading of headings) {
      expect(within(heading.closest('section')!).getAllByText('Alpha')).toHaveLength(1);
    }
    fireEvent.change(screen.getByRole('combobox', { name: 'Round' }), { target: { value: '5' } });
    expect(screen.queryByRole('heading', { name: 'Week 4 · Round 4' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Week 4 · Round 5' })).toBeInTheDocument();
  });
  it('filters knockout stages from round of 32 through the final', () => {
    const stages = ['round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'final'] as const;
    const fixtures = stages.map((stage, index) => makeFixture({
      id: `ko-${stage}`, competitionId: competition.id, stage, week: 36 + index,
      homeClubId: a.id, awayClubId: b.id,
    }));
    const career = useCareerStore.getState().career!;
    useCareerStore.setState({ career: {
      ...career,
      competitions: { [competition.id]: { ...competition, type: 'international_tournament' } },
      seasons: [{ ...season, fixtures }],
    } });
    render(<MemoryRouter initialEntries={[`/competitions/${competition.id}?tab=fixtures`]}>
      <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
    </MemoryRouter>);
    expect(screen.getByRole('option', { name: 'Round of 32' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Final' })).toBeInTheDocument();
    const select = screen.getByRole('combobox', { name: 'Round' });
    for (const [index, stage] of stages.entries()) {
      fireEvent.change(select, { target: { value: stage } });
      expect(screen.getAllByRole('heading', { name: /^Week/ }).map((heading) => heading.textContent))
        .toEqual([`Week ${36 + index}`]);
    }
  });
  it('shows hosts and confirmed qualifiers in Teams before OST fixtures, then updates when another team qualifies', () => {
    const wc = makeCompetition({ id: 'competition:fifa-world-cup', name: 'FIFA World Cup', type: 'international_tournament', countryId: null });
    const ids = ['nt:senior:country:eng', 'nt:senior:country:fra', 'nt:senior:country:ger'];
    const countries = [england, makeCountry({ id: 'country:fra', name: 'France' }), makeCountry({ id: 'country:ger', name: 'Germany' })];
    const selected = makeSeason({ year: 2025, phase: 'offseason', tournamentHosts: { [wc.id]: [ids[0]] } });
    const career = makeGameState({
      competitions: { [wc.id]: wc }, seasons: [selected], currentSeasonId: selected.id,
      countries: Object.fromEntries(countries.map((country) => [country.id, country])),
      nationalTeams: Object.fromEntries(countries.map((country, index) => [ids[index], {
        id: ids[index], countryId: country.id, tier: 'senior', active: true, fifaRank: index + 1,
      } as NationalTeam])),
      internationalCycle: { targetWorldCupYear: 2026, worldCupHostId: ids[0], lastHostConfederationIndex: 0,
        qualifierStandings: {}, qualifierGroups: {}, playoffParticipants: [], playoffWinners: [], completedTournaments: {},
        qualifierDirectQualified: { UEFA: [ids[1]] },
      },
    });
    useCareerStore.setState({ career });
    render(<MemoryRouter initialEntries={[`/competitions/${wc.id}?tab=clubs`]}>
      <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
    </MemoryRouter>);
    expect(screen.getByRole('link', { name: /England.*Host/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /France/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Germany/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Teams' }));
    // A store update from simulation makes later qualification visible immediately.
    const latest = { ...career, internationalCycle: { ...career.internationalCycle!, qualifierDirectQualified: { UEFA: [ids[1], ids[2]] } } };
    act(() => useCareerStore.setState({ career: latest }));
    expect(screen.getByRole('link', { name: /Germany/ })).toBeInTheDocument();
  });
  it('searches participating clubs and filters home and away fixtures', async () => {
    const c = makeClub({ id: 'club:c', name: 'Gamma' });
    const fixtures = [
      makeFixture({ id: 'fixture:group', competitionId: competition.id, stage: 'group_stage', round: 1, week: 1, homeClubId: a.id, awayClubId: b.id }),
      makeFixture({ id: 'fixture:away', competitionId: competition.id, week: 20, homeClubId: c.id, awayClubId: a.id }),
      makeFixture({ id: 'fixture:other', competitionId: competition.id, week: 20, homeClubId: b.id, awayClubId: c.id }),
    ];
    const career = useCareerStore.getState().career!;
    useCareerStore.setState({ career: { ...career, clubs: { ...career.clubs, [c.id]: c }, seasons: [{ ...season, fixtures }] } });
    render(<MemoryRouter initialEntries={[`/competitions/${competition.id}?tab=fixtures&week=1`]}>
      <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
    </MemoryRouter>);
    const user = userEvent.setup();
    await user.type(screen.getByRole('combobox', { name: 'Team' }), 'Alpha');
    await user.click(screen.getByRole('option', { name: 'Alpha' }));
    expect(screen.getByRole('combobox', { name: 'Week' })).toHaveValue('all');
    expect(screen.getAllByText('Alpha')).toHaveLength(2);
    expect(screen.getAllByText('Beta')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Clear team selection' }));
    await user.keyboard('{Escape}');
    expect(screen.getAllByText('Beta')).toHaveLength(2);
  });
  it.each([
    { duration: 90 as const, homeScore: 2, awayScore: 1, homePenaltyScore: null, awayPenaltyScore: null, suffix: null },
    { duration: 120 as const, homeScore: 3, awayScore: 2, homePenaltyScore: null, awayPenaltyScore: null, suffix: 'AET' },
    { duration: 120 as const, homeScore: 1, awayScore: 1, homePenaltyScore: 4, awayPenaltyScore: 3, suffix: '4–3 pens' },
  ])('shows knockout result $homeScore–$awayScore $suffix in archived competition fixtures', (result) => {
    const knockoutMatch = makeMatch({ ...match, ...result });
    const fixture = makeFixture({
      id: knockoutMatch.fixtureId, competitionId: competition.id,
      homeClubId: a.id, awayClubId: b.id, status: 'completed',
      homeScore: result.homeScore, awayScore: result.awayScore, matchId: knockoutMatch.id,
      stage: 'final',
    });
    const archived = makeSeason({ ...season, fixtures: [fixture], matches: { [knockoutMatch.id]: knockoutMatch } });
    const current = makeSeason({ id: 'season:2026-27', year: 2026 });
    useCareerStore.setState({ career: {
      ...useCareerStore.getState().career!, seasons: [archived, current], currentSeasonId: current.id,
    } });
    render(
      <MemoryRouter initialEntries={[`/competitions/${competition.id}?tab=fixtures&season=${archived.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    const scoreLink = screen.getByRole('link', { name: /Alpha.*Beta/ });
    expect(scoreLink).toHaveAttribute('href', `/matches/${knockoutMatch.id}`);
    expect(scoreLink).toHaveTextContent(`${result.homeScore}–${result.awayScore}`);
    if (result.suffix) expect(scoreLink).toHaveTextContent(result.suffix);
    else {
      expect(scoreLink).not.toHaveTextContent('AET');
      expect(scoreLink).not.toHaveTextContent('pens');
    }
  });

  it('shows the league table, stats with flags and club logos, and switches to the clubs tab', () => {
    render(
      <MemoryRouter initialEntries={['/competitions/competition:mini']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Mini League' })).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.getAllByText('Star Striker').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByAltText('England').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByLabelText('Alpha badge').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    expect(screen.getByRole('link', { name: /Alpha/ })).toBeInTheDocument();
  });

  it('links to the competition team of the tournament', () => {
    render(
      <MemoryRouter initialEntries={[`/competitions/${competition.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Team of the Tournament' })).toHaveAttribute(
      'href',
      `/team-of-tournament?competitionId=${encodeURIComponent(competition.id)}&seasonId=${encodeURIComponent(season.id)}`,
    );
  });

  it('shows AET on a drawn knockout fixture decided in extra time', () => {
    const cup = makeCompetition({
      id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup',
      type: 'international_tournament', teamCount: 32,
    });
    const final = makeFixture({
      id: 'fixture:wc-final', competitionId: cup.id, stage: 'final', leg: null,
      homeClubId: a.id, awayClubId: b.id, status: 'completed',
      homeScore: 2, awayScore: 2, matchId: 'match:wc-final',
    });
    const finalMatch = makeMatch({
      id: 'match:wc-final', fixtureId: final.id, competitionId: cup.id,
      homeClubId: a.id, awayClubId: b.id, homeScore: 2, awayScore: 2, duration: 120,
    });
    const cupSeason = makeSeason({
      id: 'season:2025-26', fixtures: [final], matches: { [finalMatch.id]: finalMatch },
      competitionClubs: { [cup.id]: [a.id, b.id] },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [cup.id]: cup }, clubs: { [a.id]: a, [b.id]: b },
        seasons: [cupSeason], currentSeasonId: cupSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Fixtures' }));

    expect(screen.getByText('AET')).toBeInTheDocument();
  });

  it('shows the shootout score on a knockout fixture decided by penalties', () => {
    const cup = makeCompetition({
      id: 'competition:test-cup', name: 'Test Cup', shortName: 'Test Cup',
      type: 'international_tournament', teamCount: 2,
    });
    const final = makeFixture({
      id: 'fixture:cup-final', competitionId: cup.id, stage: 'final', leg: null,
      homeClubId: a.id, awayClubId: b.id, status: 'completed',
      homeScore: 1, awayScore: 1, matchId: 'match:cup-final',
    });
    const finalMatch = makeMatch({
      id: 'match:cup-final', fixtureId: final.id, competitionId: cup.id,
      homeClubId: a.id, awayClubId: b.id, homeScore: 1, awayScore: 1,
      duration: 120, homePenaltyScore: 4, awayPenaltyScore: 3,
    });
    const cupSeason = makeSeason({
      id: 'season:2025-26', fixtures: [final], matches: { [finalMatch.id]: finalMatch },
      competitionClubs: { [cup.id]: [a.id, b.id] },
    });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [cup.id]: cup }, clubs: { [a.id]: a, [b.id]: b },
        seasons: [cupSeason], currentSeasonId: cupSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:test-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Fixtures' }));

    expect(screen.getByText('4–3 pens')).toBeInTheDocument();
  });

  it('shows group tables and knockout bracket for youth competitions', () => {
    const youthComp = makeCompetition({
      id: 'competition:uefa-youth-league',
      name: 'UEFA Youth League',
      shortName: 'Youth League',
      type: 'youth',
      teamCount: 32,
    });
    const youthSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [youthComp.id]: [a.id, b.id] },
      continentalStages: { [youthComp.id]: 'group_stage' },
      standings: {
        [youthComp.id]: [
          makeStanding({ competitionId: youthComp.id, clubId: a.id, group: 'A', points: 3, played: 1 }),
          makeStanding({ competitionId: youthComp.id, clubId: b.id, group: 'A', points: 0, played: 1 }),
        ],
      },
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [youthComp.id]: youthComp },
        clubs: { [a.id]: a, [b.id]: b },
        players: {},
        seasons: [youthSeason],
        currentSeasonId: youthSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-youth-league']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'UEFA Youth League' })).toBeInTheDocument();
    expect(screen.getByText('Group A')).toBeInTheDocument();
    // A single group table spans the full width instead of leaving the
    // right half of the two-column grid empty.
    const groupGrid = screen.getByText('Group A').closest('div[class*="grid"]');
    expect(groupGrid).not.toHaveClass('lg:grid-cols-2');
    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
  });

  it('shows no promotion/relegation hints for an unpaired league', () => {
    render(
      <MemoryRouter initialEntries={['/competitions/competition:mini']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/No automatic promotion or relegation/i)).toBeInTheDocument();
    expect(screen.queryByText('Promotion play-offs')).not.toBeInTheDocument();
  });

  it('shows promotion to tier 2 for a tier 3 league and no continental hints for custom tier 1', () => {
    const makeLeagueClubs = (compId: string, prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        makeClub({ id: `club:${prefix}-${i}`, name: `${prefix} ${i + 1}`, competitionId: compId }),
      );

    const t1 = makeCompetition({
      id: 'competition:custom-t1',
      name: 'Custom Premier',
      shortName: 'C1',
      type: 'league',
      tier: 1,
      countryId: england.id,
      teamCount: 12,
      createdSeasonId: 'season:2025-26',
    });
    const t2 = makeCompetition({
      id: 'competition:custom-t2',
      name: 'Custom Second',
      shortName: 'C2',
      type: 'league',
      tier: 2,
      countryId: england.id,
      teamCount: 6,
      createdSeasonId: 'season:2025-26',
    });
    const t3 = makeCompetition({
      id: 'competition:custom-t3',
      name: 'Custom Third',
      shortName: 'C3',
      type: 'league',
      tier: 3,
      countryId: england.id,
      teamCount: 6,
      createdSeasonId: 'season:2025-26',
    });

    const t1Clubs = makeLeagueClubs(t1.id, 'T1', 12);
    const t2Clubs = makeLeagueClubs(t2.id, 'T2', 6);
    const t3Clubs = makeLeagueClubs(t3.id, 'T3', 6);
    const allClubs = [...t1Clubs, ...t2Clubs, ...t3Clubs];

    const customSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 34,
      competitionClubs: {
        [t1.id]: t1Clubs.map((c) => c.id),
        [t2.id]: t2Clubs.map((c) => c.id),
        [t3.id]: t3Clubs.map((c) => c.id),
      },
      standings: {
        [t1.id]: t1Clubs.map((c, idx) => makeStanding({ competitionId: t1.id, clubId: c.id, points: 30 - idx })),
        [t2.id]: t2Clubs.map((c, idx) => makeStanding({ competitionId: t2.id, clubId: c.id, points: 20 - idx })),
        [t3.id]: t3Clubs.map((c, idx) => makeStanding({ competitionId: t3.id, clubId: c.id, points: 20 - idx })),
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [t1.id]: t1, [t2.id]: t2, [t3.id]: t3 },
        clubs: Object.fromEntries(allClubs.map((c) => [c.id, c])),
        seasons: [customSeason],
        currentSeasonId: customSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={[`/competitions/${t1.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Continental places')).not.toBeInTheDocument();
    expect(screen.getByText(/Top 3 promoted \/ bottom 3 relegated/i)).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={[`/competitions/${t3.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Top 3 promoted \/ bottom 3 relegated/i)).toBeInTheDocument();
    expect(screen.queryByText('Promotion play-offs')).not.toBeInTheDocument();
  });

  it('keeps play-off bracket for active seeded tier 2 pair', () => {
    const makeLeagueClubs = (compId: string, prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        makeClub({ id: `club:${prefix}-${i}`, name: `${prefix} ${i + 1}`, competitionId: compId }),
      );

    const t1 = makeCompetition({
      id: 'competition:eng-pl',
      name: 'Premier League',
      shortName: 'PL',
      type: 'league',
      tier: 1,
      countryId: england.id,
      teamCount: 12,
    });
    const t2 = makeCompetition({
      id: 'competition:eng-champ',
      name: 'Championship',
      shortName: 'Champ',
      type: 'league',
      tier: 2,
      countryId: england.id,
      teamCount: 8,
    });

    const t1Clubs = makeLeagueClubs(t1.id, 'PL', 12);
    const t2Clubs = makeLeagueClubs(t2.id, 'CH', 8);
    const allClubs = [...t1Clubs, ...t2Clubs];

    const seededSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 34,
      competitionClubs: {
        [t1.id]: t1Clubs.map((c) => c.id),
        [t2.id]: t2Clubs.map((c) => c.id),
      },
      standings: {
        [t1.id]: t1Clubs.map((c, idx) => makeStanding({ competitionId: t1.id, clubId: c.id, points: 30 - idx })),
        [t2.id]: t2Clubs.map((c, idx) => makeStanding({ competitionId: t2.id, clubId: c.id, points: 20 - idx })),
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [t1.id]: t1, [t2.id]: t2 },
        clubs: Object.fromEntries(allClubs.map((c) => [c.id, c])),
        seasons: [seededSeason],
        currentSeasonId: seededSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={[`/competitions/${t2.id}`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Promotion play-offs')).toBeInTheDocument();
  });

  it('displays the Qualification preliminary stage description and knockout bracket for continental competitions', () => {
    const ucl = makeCompetition({
      id: 'competition:uefa-champions-league',
      name: 'UEFA Champions League',
      shortName: 'UCL',
      type: 'continental',
      teamCount: 36,
    });
    const uclSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 1,
      competitionClubs: { [ucl.id]: [a.id, b.id] },
      continentalStages: { [ucl.id]: 'preliminary' },
      standings: {
        [ucl.id]: [
          makeStanding({ competitionId: ucl.id, clubId: a.id, points: 0, played: 0 }),
          makeStanding({ competitionId: ucl.id, clubId: b.id, points: 0, played: 0 }),
        ],
      },
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [ucl.id]: ucl },
        clubs: { [a.id]: a, [b.id]: b },
        players: {},
        seasons: [uclSeason],
        currentSeasonId: uclSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-champions-league']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Two-legged Qualification ties in Weeks 1–2/i)).toBeInTheDocument();
    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
  });

  it('links national teams in international competitions and labels the World Cup as World', () => {
    const arg = makeCountry({
      id: 'country:arg', name: 'Argentina', code: 'ARG', flagCode: 'ar', confederation: 'CONMEBOL',
    });
    const bra = makeCountry({
      id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br', confederation: 'CONMEBOL',
    });
    const wc = makeCompetition({
      id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup',
      type: 'international_tournament', countryId: null, teamCount: 2,
    });
    const argTeam: NationalTeam = {
      id: 'nt:senior:country:arg', countryId: arg.id, tier: 'senior', active: true,
      fifaPoints: 1860, fifaRank: 1, previousFifaRank: 1, strengthTier: 'strong',
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const braTeam: NationalTeam = {
      ...argTeam, id: 'nt:senior:country:bra', countryId: bra.id, fifaRank: 5,
    };
    const wcSeason = makeSeason({
      id: 'season:2025-26', year: 2025,
      competitionClubs: { [wc.id]: [argTeam.id, braTeam.id] },
      tournamentHosts: { [wc.id]: [argTeam.id] },
      standings: {},
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [arg.id]: arg, [bra.id]: bra },
        competitions: { [wc.id]: wc },
        clubs: {},
        nationalTeams: { [argTeam.id]: argTeam, [braTeam.id]: braTeam },
        players: {},
        seasons: [wcSeason], currentSeasonId: wcSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Host: Argentina/)).toBeInTheDocument();
    expect(screen.getByText(/World · International tournament/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Teams' }));
    expect(screen.getByRole('link', { name: /Argentina/ }))
      .toHaveAttribute('href', '/national-teams/nt:senior:country:arg');
    expect(screen.getByRole('link', { name: /Brazil/ }))
      .toHaveAttribute('href', '/national-teams/nt:senior:country:bra');
  });

  it('shows the Draw tab for all senior continental tournaments (e.g. Copa America, OFC Cup) and hides it for regional cups', () => {
    const copa = makeCompetition({
      id: 'competition:conmebol-copa-america',
      name: 'CONMEBOL Copa América',
      shortName: 'Copa América',
      type: 'international_tournament',
      countryId: null,
      teamCount: 10,
    });
    const aff = makeCompetition({
      id: 'competition:aff-championship',
      name: 'AFF Championship',
      shortName: 'AFF Cup',
      type: 'international_regional',
      countryId: null,
      teamCount: 10,
    });
    const season = makeSeason({ id: 'season:2027-28', year: 2027, standings: {}, fixtures: [] });
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [copa.id]: copa, [aff.id]: aff },
        seasons: [season],
        currentSeasonId: season.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/competitions/competition:conmebol-copa-america']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('tab', { name: 'Draw' })).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/competitions/competition:aff-championship']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('tab', { name: 'Draw' })).not.toBeInTheDocument();
  });

  it('links national teams in Stats tab to /national-teams/ and renders accurate WCQ status without an empty knockout bracket', () => {
    const nzl = makeCountry({ id: 'country:nzl', name: 'New Zealand', code: 'NZL', flagCode: 'nz', confederation: 'OFC' });
    const fij = makeCountry({ id: 'country:fij', name: 'Fiji', code: 'FIJ', flagCode: 'fj', confederation: 'OFC' });
    const wcqOfc = makeCompetition({
      id: 'competition:wcq-ofc', name: 'World Cup Qualifiers (OFC)', shortName: 'WCQ OFC',
      type: 'international_qualifier', countryId: null, teamCount: 2, format: 'wc_qualifier',
    });
    const nzlTeam: NationalTeam = {
      id: 'nt:senior:country:nzl', countryId: nzl.id, tier: 'senior', active: true,
      fifaPoints: 1300, fifaRank: 80, previousFifaRank: 80, strengthTier: 'average',
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const fijTeam: NationalTeam = {
      ...nzlTeam, id: 'nt:senior:country:fij', countryId: fij.id, fifaRank: 150,
    };
    const nzStriker = makePlayer({
      id: 'player:nz1', clubId: null, displayName: 'C. Wood', nationalityId: nzl.id,
    });
    const wcqMatch = makeMatch({
      id: 'match:ofc-1', fixtureId: 'fixture:ofc-1', competitionId: wcqOfc.id,
      homeClubId: nzlTeam.id, awayClubId: fijTeam.id, homeScore: 2, awayScore: 0,
      homeLineup: { formation: '4-3-3', starters: [nzStriker.id], bench: [], captainId: nzStriker.id },
      events: [
        { id: 'ev:nz1', minute: 15, type: 'goal', clubId: nzlTeam.id, playerId: nzStriker.id, scoreAfter: { home: 1, away: 0 } },
      ],
      playerRatings: { [nzStriker.id]: 8.0 },
    });
    const ofcSeason = makeSeason({
      id: 'season:2025-26', year: 2025,
      competitionClubs: { [wcqOfc.id]: [nzlTeam.id, fijTeam.id] },
      standings: {
        [wcqOfc.id]: [
          makeStanding({ competitionId: wcqOfc.id, clubId: nzlTeam.id, group: 'A', points: 3, played: 1, goalsFor: 2, goalsAgainst: 0 }),
          makeStanding({ competitionId: wcqOfc.id, clubId: fijTeam.id, group: 'A', points: 0, played: 1, goalsFor: 0, goalsAgainst: 2 }),
        ],
      },
      matches: { [wcqMatch.id]: wcqMatch },
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [nzl.id]: nzl, [fij.id]: fij },
        competitions: { [wcqOfc.id]: wcqOfc },
        clubs: {},
        nationalTeams: { [nzlTeam.id]: nzlTeam, [fijTeam.id]: fijTeam },
        players: { [nzStriker.id]: nzStriker },
        seasons: [ofcSeason],
        currentSeasonId: ofcSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-ofc']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    // OFC has 0 direct slots and 1 play-off slot -> 1st shows Play-off, not Qualified
    expect(screen.getByText('Play-off')).toBeInTheDocument();
    expect(screen.queryByText('Qualified')).not.toBeInTheDocument();
    // Confederation qualifiers do not show an empty Knockout bracket card
    expect(screen.queryByText('Knockout bracket')).not.toBeInTheDocument();

    // Stats tab links to /national-teams/... (not /clubs/...)
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    const teamLinks = screen.getAllByRole('link', { name: /NZL/i });
    expect(teamLinks.some((el) => el.getAttribute('href') === '/national-teams/nt:senior:country:nzl')).toBe(true);
  });

  it('renders Intercontinental Play-offs without an empty group-table state', () => {
    const playoffComp = makeCompetition({
      id: 'competition:wcq-intercontinental-playoff',
      name: 'World Cup Intercontinental Play-offs',
      shortName: 'WC Play-offs',
      type: 'international_qualifier',
      countryId: null,
      teamCount: 4,
      format: 'single_elimination',
    });
    const playoffSeason = makeSeason({
      id: 'season:2025-26', year: 2025,
      competitionClubs: {},
      standings: {},
      fixtures: [],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [playoffComp.id]: playoffComp },
        clubs: {},
        seasons: [playoffSeason],
        currentSeasonId: playoffSeason.id,
      }),
      status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-intercontinental-playoff']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('No table data for this season.')).not.toBeInTheDocument();
    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
  });

  it('preserves competition, tab, match lineup tab, and filters when navigating back from Player -> Match -> World Cup -> Competitions', () => {
    const wc = makeCompetition({
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'World Cup',
      type: 'international_tournament',
      countryId: null,
      teamCount: 2,
      format: 'world_cup_32',
    });
    const wcFixture = makeFixture({
      id: 'fixture:wc-1',
      competitionId: wc.id,
      week: 3,
      homeClubId: a.id,
      awayClubId: b.id,
      status: 'completed',
      homeScore: 2,
      awayScore: 1,
      matchId: 'match:wc-1',
    });
    const wcMatch = makeMatch({
      id: 'match:wc-1',
      fixtureId: wcFixture.id,
      competitionId: wc.id,
      week: 3,
      homeClubId: a.id,
      awayClubId: b.id,
      homeScore: 2,
      awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: [scorer.id], bench: [], captainId: scorer.id },
      awayLineup: { formation: '4-4-2', starters: [], bench: [], captainId: '' },
      playerRatings: { [scorer.id]: 8.4 },
    });
    const wcSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [wc.id]: [a.id, b.id], [competition.id]: [a.id, b.id] },
      fixtures: [wcFixture],
      matches: { [wcMatch.id]: wcMatch },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [wc.id]: wc, [competition.id]: competition },
        clubs: { [a.id]: a, [b.id]: b },
        players: { [scorer.id]: scorer },
        seasons: [wcSeason],
        currentSeasonId: wcSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
          <Route path="/competitions/:competitionId" element={<CompetitionPage />} />
          <Route path="/matches/:matchId" element={<MatchPage />} />
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // 1. Filter CompetitionsPage to International and open FIFA World Cup
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'international' } });
    fireEvent.click(screen.getByRole('link', { name: /FIFA World Cup/i }));
    expect(screen.getByRole('heading', { name: 'FIFA World Cup' })).toBeInTheDocument();

    // 2. Switch to Fixtures tab, filter to Week 3, and open match details
    fireEvent.click(screen.getByRole('tab', { name: 'Fixtures' }));
    fireEvent.change(screen.getByLabelText('Week'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('link', { name: /Alpha.*2–1.*Beta/i }));
    expect(screen.getByRole('heading', { name: 'Alpha vs Beta' })).toBeInTheDocument();

    // 3. Switch to Lineups tab and open player profile
    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));
    fireEvent.click(screen.getByRole('link', { name: /Star Striker/i }));
    expect(screen.getByRole('heading', { name: 'Star Striker' })).toBeInTheDocument();

    // 4. Back from Player -> returns to MatchPage on Lineups tab
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Alpha vs Beta' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Lineups' })).toHaveAttribute('aria-selected', 'true');

    // 5. Back from Match -> returns to FIFA World Cup on Fixtures tab with Week 3 still selected
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'FIFA World Cup' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Fixtures' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Week')).toHaveValue('3');

    // 6. Back from World Cup -> returns to CompetitionsPage with International filter still active
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Competitions' })).toBeInTheDocument();
    expect(screen.getByLabelText('Category')).toHaveValue('international');
  });

  it('preserves selected KnockoutBracket stage when returning from a knockout match', () => {
    const ucl = makeCompetition({
      id: 'competition:uefa-champions-league',
      name: 'UEFA Champions League',
      shortName: 'UCL',
      type: 'continental',
      countryId: null,
      teamCount: 2,
    });
    const semiFixture = makeFixture({
      id: 'fixture:ucl-sf',
      competitionId: ucl.id,
      stage: 'semi_final',
      round: 1,
      leg: null,
      homeClubId: a.id,
      awayClubId: b.id,
      status: 'completed',
      homeScore: 1,
      awayScore: 0,
      matchId: 'match:ucl-sf',
    });
    const finalFixture = makeFixture({
      id: 'fixture:ucl-f',
      competitionId: ucl.id,
      stage: 'final',
      round: 1,
      leg: null,
      homeClubId: a.id,
      awayClubId: b.id,
      status: 'completed',
      homeScore: 3,
      awayScore: 2,
      matchId: 'match:ucl-f',
    });
    const sfMatch = makeMatch({
      id: 'match:ucl-sf',
      fixtureId: semiFixture.id,
      competitionId: ucl.id,
      homeClubId: a.id,
      awayClubId: b.id,
      homeScore: 1,
      awayScore: 0,
    });
    const fMatch = makeMatch({
      id: 'match:ucl-f',
      fixtureId: finalFixture.id,
      competitionId: ucl.id,
      homeClubId: a.id,
      awayClubId: b.id,
      homeScore: 3,
      awayScore: 2,
    });
    const uclSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [ucl.id]: [a.id, b.id] },
      standings: {
        [ucl.id]: [
          makeStanding({ competitionId: ucl.id, clubId: a.id, points: 3, played: 1 }),
          makeStanding({ competitionId: ucl.id, clubId: b.id, points: 0, played: 1 }),
        ],
      },
      fixtures: [semiFixture, finalFixture],
      matches: { [sfMatch.id]: sfMatch, [fMatch.id]: fMatch },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [ucl.id]: ucl },
        clubs: { [a.id]: a, [b.id]: b },
        seasons: [uclSeason],
        currentSeasonId: uclSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:uefa-champions-league?tab=table']}>
        <Routes>
          <Route path="/competitions/:competitionId" element={<CompetitionPage />} />
          <Route path="/matches/:matchId" element={<MatchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Defaults to Final (latest completed stage), switch to Semi-finals
    fireEvent.click(screen.getByRole('button', { name: 'Semi-finals' }));
    expect(screen.getByRole('button', { name: 'Semi-finals' })).toHaveAttribute('aria-current', 'step');

    // Open the semi-final match, then click Back
    fireEvent.click(screen.getByRole('link', { name: 'Match' }));
    expect(screen.getByRole('heading', { name: 'Alpha vs Beta' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'UEFA Champions League' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Semi-finals' })).toHaveAttribute('aria-current', 'step');
  });

  it('shows explicit C1, C2, and C3 zones even for 8-club Tier 1 leagues instead of generic Continental places or dashes', () => {
    const uefaCodes = [
      'eng', 'esp', 'ita', 'ger', 'fra', 'por', 'ned', 'bel', 'sco', 'tur',
      'sui', 'cro', 'den', 'aut', 'nor', 'swe', 'pol', 'ukr', 'hun', 'gre', 'srb', 'cze', 'rou',
    ];
    const countries = Object.fromEntries(
      uefaCodes.map((code, idx) => [
        `country:${code}`,
        makeCountry({
          id: `country:${code}`,
          name: code === 'cze' ? 'Czech Republic' : `Nation ${code.toUpperCase()}`,
          confederation: 'UEFA',
          strength: idx < 5 ? 5 : idx < 10 ? 4 : 3,
        }),
      ]),
    );
    const competitions = Object.fromEntries(
      uefaCodes.map((code) => [
        code === 'cze' ? 'competition:cze-first-league' : `competition:${code}-league`,
        makeCompetition({
          id: code === 'cze' ? 'competition:cze-first-league' : `competition:${code}-league`,
          name: code === 'cze' ? 'Czech First League' : `${code.toUpperCase()} League`,
          shortName: code === 'cze' ? 'CFL' : code.toUpperCase(),
          type: 'league',
          tier: 1,
          countryId: `country:${code}`,
          teamCount: code === 'cze' ? 8 : 16,
        }),
      ]),
    );
    const czeLeague = competitions['competition:cze-first-league'];
    const czeClubs = Array.from({ length: 8 }, (_, i) =>
      makeClub({
        id: `club:cze-${i}`,
        name: `Czech Club ${i + 1}`,
        competitionId: czeLeague.id,
        countryId: 'country:cze',
      }),
    );
    const allClubs = [
      ...czeClubs,
      ...Object.values(competitions).filter((comp) => comp.id !== czeLeague.id).flatMap((comp) =>
        Array.from({ length: comp.teamCount }, (_, index) => makeClub({
          id: `club:${comp.id}:${index}`, competitionId: comp.id, countryId: comp.countryId!,
        }))),
    ];
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 14,
      competitionClubs: Object.fromEntries(Object.values(competitions).map((comp) => [
        comp.id, allClubs.filter((club) => club.competitionId === comp.id).map((club) => club.id),
      ])),
      standings: {
        [czeLeague.id]: czeClubs.map((c, idx) =>
          makeStanding({ competitionId: czeLeague.id, clubId: c.id, played: 14, points: 30 - idx * 2 }),
        ),
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries,
        competitions,
        clubs: Object.fromEntries(allClubs.map((c) => [c.id, c])),
        seasons: [season],
        currentSeasonId: season.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={[`/competitions/${czeLeague.id}`]}>
        <Routes>
          <Route path="/competitions/:competitionId" element={<CompetitionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Continental places')).not.toBeInTheDocument();
    expect(screen.getAllByText(/^C1(?:\s*\(Qual\))?$/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/^C2(?:\s*\(Qual\))?$/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/^C3(?:\s*\(Qual\))?$/).length).toBeGreaterThanOrEqual(1);
  });

  it('uses continental competition short names in league Zone badges instead of generic C1/C2/C3 codes', () => {
    const uefaCodes = [
      'eng', 'esp', 'ita', 'ger', 'fra', 'por', 'ned', 'bel', 'sco', 'tur',
      'sui', 'cro', 'den', 'aut', 'nor', 'swe', 'pol', 'ukr', 'hun', 'gre', 'srb', 'cze', 'rou',
    ];
    const countries = Object.fromEntries(
      uefaCodes.map((code, idx) => [
        `country:${code}`,
        makeCountry({
          id: `country:${code}`,
          name: `Nation ${code.toUpperCase()}`,
          confederation: 'UEFA',
          strength: idx < 5 ? 5 : idx < 10 ? 4 : 3,
        }),
      ]),
    );
    const domesticCompetitions = Object.fromEntries(
      uefaCodes.map((code) => [
        code === 'esp' ? 'competition:esp-la-liga' : `competition:${code}-league`,
        makeCompetition({
          id: code === 'esp' ? 'competition:esp-la-liga' : `competition:${code}-league`,
          name: code === 'esp' ? 'La Liga' : `${code.toUpperCase()} League`,
          shortName: code === 'esp' ? 'La Liga' : code.toUpperCase(),
          type: 'league',
          tier: 1,
          countryId: `country:${code}`,
          teamCount: 16,
        }),
      ]),
    );
    const competitions = {
      ...domesticCompetitions,
      'competition:uefa-champions-league': makeCompetition({
        id: 'competition:uefa-champions-league',
        name: 'UEFA Champions League',
        shortName: 'Champions League',
        type: 'continental',
        countryId: null,
        tier: null,
        teamCount: 36,
      }),
      'competition:uefa-europa-league': makeCompetition({
        id: 'competition:uefa-europa-league',
        name: 'UEFA Europa League',
        shortName: 'Europa League',
        type: 'continental',
        countryId: null,
        tier: null,
        teamCount: 36,
      }),
      'competition:uefa-conference-league': makeCompetition({
        id: 'competition:uefa-conference-league',
        name: 'UEFA Conference League',
        shortName: 'Conference League',
        type: 'continental',
        countryId: null,
        tier: null,
        teamCount: 36,
      }),
    };
    const laLiga = domesticCompetitions['competition:esp-la-liga'];
    const allClubs = Object.values(domesticCompetitions).flatMap((comp) =>
      Array.from({ length: comp.teamCount }, (_, index) => makeClub({
        id: `club:${comp.id}:${index}`,
        name: `${comp.shortName} Club ${index + 1}`,
        competitionId: comp.id,
        countryId: comp.countryId!,
      })),
    );
    const laLigaClubs = allClubs.filter((c) => c.competitionId === laLiga.id);
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 38,
      competitionClubs: Object.fromEntries(Object.values(domesticCompetitions).map((comp) => [
        comp.id, allClubs.filter((club) => club.competitionId === comp.id).map((club) => club.id),
      ])),
      standings: {
        [laLiga.id]: laLigaClubs.map((c, idx) =>
          makeStanding({ competitionId: laLiga.id, clubId: c.id, played: 38, points: 100 - idx * 3 }),
        ),
      },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries,
        competitions,
        clubs: Object.fromEntries(allClubs.map((c) => [c.id, c])),
        seasons: [season],
        currentSeasonId: season.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={[`/competitions/${laLiga.id}`]}>
        <Routes>
          <Route path="/competitions/:competitionId" element={<CompetitionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText(/^C[123](?:\s*\(Qual\))?$/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Champions League(?:\s*\(Qual\))?$/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/^Europa League(?:\s*\(Qual\))?$/).length).toBeGreaterThanOrEqual(1);
  });

  it('shows Best third-placed teams table and marks top 4 3rd-place teams as Qualified in FIFA U-20 World Cup', () => {
    const u20Comp = makeCompetition({
      id: 'competition:fifa-u20-world-cup',
      name: 'FIFA U-20 World Cup',
      shortName: 'U-20 WC',
      type: 'international_u20',
      countryId: null,
      tier: 1,
      teamCount: 24,
      format: 'group_knockout',
    });
    const groups = ['A', 'B', 'C', 'D', 'E', 'F'];
    const thirdPts = [6, 5, 4, 4, 2, 1];
    const countries: Record<string, ReturnType<typeof makeCountry>> = {};
    const nationalTeams: Record<string, NationalTeam> = {};
    const standings = [];

    for (let gi = 0; gi < groups.length; gi += 1) {
      const g = groups[gi];
      for (let pos = 0; pos < 4; pos += 1) {
        const code = `${g}${pos + 1}`;
        const cid = `country:${code.toLowerCase()}`;
        const ntid = `nt:u20:${cid}`;
        countries[cid] = makeCountry({ id: cid, name: `Nation ${code}`, code, flagCode: 'gb' });
        nationalTeams[ntid] = {
          id: ntid,
          countryId: cid,
          tier: 'u20',
          active: true,
          fifaPoints: 1500,
          fifaRank: gi * 4 + pos + 1,
          previousFifaRank: gi * 4 + pos + 1,
          strengthTier: 'average',
          headCoachId: null,
          assistantCoachId: null,
          squadPlayerIds: [],
          form: [],
          honors: [],
        };
        const pts = pos === 0 ? 9 : pos === 1 ? 6 : pos === 2 ? thirdPts[gi] : 0;
        standings.push(
          makeStanding({
            competitionId: u20Comp.id,
            clubId: ntid,
            group: g,
            played: 3,
            won: Math.floor(pts / 3),
            drawn: pts % 3,
            lost: 3 - Math.floor(pts / 3) - (pts % 3),
            goalsFor: pts + 1,
            goalsAgainst: 3,
            points: pts,
          }),
        );
      }
    }

    const u20Season = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      competitionClubs: { [u20Comp.id]: Object.keys(nationalTeams) },
      continentalStages: { [u20Comp.id]: 'group_stage' },
      standings: { [u20Comp.id]: standings },
      fixtures: [],
    });

    useCareerStore.setState({
      career: makeGameState({
        countries,
        competitions: { [u20Comp.id]: u20Comp },
        clubs: {},
        nationalTeams,
        seasons: [u20Season],
        currentSeasonId: u20Season.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-u20-world-cup']}>
        <Routes>
          <Route path="/competitions/:competitionId" element={<CompetitionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Best third-placed teams')).toBeInTheDocument();
    // 12 top-2 teams + 4 best 3rd-place teams in group tables (16) + 4 Qualified badges in the Best 3rd table = 20
    expect(screen.getAllByText('Qualified')).toHaveLength(20);
  });

  it('shows Round 1 / Round 2 buttons switching WCQ tables, Best runners-up table, and play-off bracket on WCQ AFC', () => {
    const wcqAfc = makeCompetition({
      id: 'competition:wcq-afc',
      name: 'World Cup Qualifiers (AFC)',
      shortName: 'WCQ AFC',
      type: 'international_qualifier',
      countryId: null,
      tier: 1,
      teamCount: 46,
      format: 'wc_qualifier',
    });

    const countries: Record<string, ReturnType<typeof makeCountry>> = {};
    const nationalTeams: Record<string, NationalTeam> = {};
    const r1Groups: Record<string, string[]> = { A: [], B: [], C: [], D: [] };
    const r1Standings = [];
    const groupNames = ['A', 'B', 'C', 'D'];

    for (let gi = 0; gi < 4; gi += 1) {
      const g = groupNames[gi];
      for (let pos = 0; pos < 5; pos += 1) {
        const idx = gi * 5 + pos + 1;
        const cid = `country:afc${idx}`;
        const ntid = `nt:senior:${cid}`;
        countries[cid] = makeCountry({ id: cid, name: `Asia ${idx}`, code: `A${idx}`, flagCode: 'jp', confederation: 'AFC' });
        nationalTeams[ntid] = {
          id: ntid,
          countryId: cid,
          tier: 'senior',
          active: true,
          fifaPoints: 1600 - idx * 10,
          fifaRank: idx,
          previousFifaRank: idx,
          strengthTier: 'average',
          headCoachId: null,
          assistantCoachId: null,
          squadPlayerIds: [],
          form: [],
          honors: [],
        };
        r1Groups[g].push(ntid);
        r1Standings.push(
          makeStanding({
            competitionId: wcqAfc.id,
            clubId: ntid,
            group: g,
            played: 8,
            points: 20 - pos * 4,
            goalsFor: 15 - pos * 2,
            goalsAgainst: 5 + pos,
          }),
        );
      }
    }

    const r2A = [r1Groups.A[0], r1Groups.B[0], r1Groups.C[0], r1Groups.D[0]];
    const r2B = [r1Groups.A[1], r1Groups.B[1], r1Groups.C[1], r1Groups.D[1]];
    const r2Standings = [
      ...r2A.map((id, i) => makeStanding({ competitionId: wcqAfc.id, clubId: id, group: 'A', played: 6, points: 14 - i * 3 })),
      ...r2B.map((id, i) => makeStanding({ competitionId: wcqAfc.id, clubId: id, group: 'B', played: 6, points: 14 - i * 3 })),
    ];

    const playoffFixture = makeFixture({
      id: 'fixture:afc-po',
      competitionId: wcqAfc.id,
      homeClubId: r2A[2],
      awayClubId: r2B[2],
      stage: 'playoff',
      wcqRound: 2,
      week: 14,
      round: 1,
      isInternational: true,
    });

    const wcqSeason = makeSeason({
      id: 'season:2029-30',
      year: 2029,
      competitionClubs: { [wcqAfc.id]: [...r2A, ...r2B] },
      standings: { [wcqAfc.id]: r2Standings },
      fixtures: [playoffFixture],
    });

    useCareerStore.setState({
      career: makeGameState({
        countries,
        competitions: { [wcqAfc.id]: wcqAfc },
        clubs: {},
        nationalTeams,
        seasons: [wcqSeason],
        currentSeasonId: wcqSeason.id,
        internationalCycle: {
          targetWorldCupYear: 2030,
          worldCupHostId: null,
          lastHostConfederationIndex: 0,
          qualifierStandings: { [wcqAfc.id]: r2Standings },
          qualifierGroups: { [wcqAfc.id]: r1Groups },
          qualifierStage: { [wcqAfc.id]: 'playoff' },
          qualifierRound1Groups: { [wcqAfc.id]: r1Groups },
          qualifierRound1Standings: { [wcqAfc.id]: r1Standings },
          qualifierRound2Groups: { [wcqAfc.id]: { A: r2A, B: r2B } },
          qualifierRound2Standings: { [wcqAfc.id]: r2Standings },
          continentalQualifiers: { AFC: Object.keys(nationalTeams) },
          playoffParticipants: [],
          playoffWinners: [],
          completedTournaments: {},
        },
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:wcq-afc?tab=table']}>
        <Routes>
          <Route path="/competitions/:competitionId" element={<CompetitionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Buttons appear for each round that exists; the latest round shows first
    expect(screen.getByRole('button', { name: 'Round 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Round 2' })).toBeInTheDocument();
    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Group A' }).length).toBe(1);
    expect(screen.queryByRole('heading', { name: 'Group D' })).not.toBeInTheDocument();

    // Round 1 button shows the Round 1 tables (groups A-D) and its Best runners-up table
    fireEvent.click(screen.getByRole('button', { name: 'Round 1' }));
    expect(screen.getByRole('heading', { name: 'Group D' })).toBeInTheDocument();
    expect(screen.getByText('Best runners-up (Round 2 qualification)')).toBeInTheDocument();

    // Round 2 button switches back to the latest round's tables
    fireEvent.click(screen.getByRole('button', { name: 'Round 2' }));
    expect(screen.queryByRole('heading', { name: 'Group D' })).not.toBeInTheDocument();
  });

  it('renders 48-team FIFA U-20 World Cup with 12 groups, top-8 best third-placed table, and Round of 32 copy', () => {
    const u20Wc = makeCompetition({
      id: 'competition:fifa-u20-world-cup',
      name: 'FIFA U-20 World Cup',
      shortName: 'U-20 WC',
      type: 'international_u20',
      countryId: null,
      tier: 1,
      teamCount: 48,
      format: 'world_cup_48',
    });
    const groups = 'ABCDEFGHIJKL'.split('');
    const countries: Record<string, ReturnType<typeof makeCountry>> = {};
    const nationalTeams: Record<string, NationalTeam> = {};
    const standings = [];

    let idx = 0;
    for (const g of groups) {
      for (let pos = 0; pos < 4; pos += 1) {
        idx += 1;
        const cid = `country:t${idx}`;
        const ntid = `nt:u20:${cid}`;
        countries[cid] = makeCountry({ id: cid, name: `Team ${idx}`, code: `T${idx}` });
        nationalTeams[ntid] = {
          id: ntid, countryId: cid, tier: 'u20', active: true,
          fifaPoints: 1500 - idx, fifaRank: idx, previousFifaRank: idx, strengthTier: 'average',
          headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
        };
        standings.push(makeStanding({
          competitionId: u20Wc.id,
          clubId: ntid,
          group: g,
          played: 3,
          won: 3 - pos,
          lost: pos,
          points: (3 - pos) * 3,
          goalsFor: (4 - pos) * 2,
          goalsAgainst: pos * 2,
        }));
      }
    }

    const u20Season = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      phase: 'offseason',
      continentalStages: { [u20Wc.id]: 'group_stage' },
      standings: { [u20Wc.id]: standings },
      competitionClubs: { [u20Wc.id]: Object.keys(nationalTeams) },
    });

    useCareerStore.setState({
      career: makeGameState({
        countries,
        competitions: { [u20Wc.id]: u20Wc },
        nationalTeams,
        seasons: [u20Season],
        currentSeasonId: u20Season.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-u20-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/12 groups of 4 teams\. Top 2 from each group plus 8 best third-placed teams advance to Round of 32/i)).toBeInTheDocument();
    expect(screen.getByText('Best third-placed teams')).toBeInTheDocument();
    expect(screen.getByText('Group L')).toBeInTheDocument();
  });

  it('does not show 12-group Round of 32 copy when a legacy 6-group U-20 World Cup is active', () => {
    const u20Wc = makeCompetition({
      id: 'competition:fifa-u20-world-cup',
      name: 'FIFA U-20 World Cup',
      shortName: 'U-20 WC',
      type: 'international_u20',
      countryId: null,
      tier: 1,
      teamCount: 48,
      format: 'world_cup_48',
    });
    const groups = 'ABCDEF'.split('');
    const countries: Record<string, ReturnType<typeof makeCountry>> = {};
    const nationalTeams: Record<string, NationalTeam> = {};
    const standings = [];
    let idx = 0;
    for (const g of groups) {
      for (let pos = 0; pos < 4; pos += 1) {
        idx += 1;
        const cid = `country:leg${idx}`;
        const ntid = `nt:u20:${cid}`;
        countries[cid] = makeCountry({ id: cid, name: `Legacy ${idx}`, code: `L${idx}` });
        nationalTeams[ntid] = {
          id: ntid, countryId: cid, tier: 'u20', active: true,
          fifaPoints: 1500 - idx, fifaRank: idx, previousFifaRank: idx, strengthTier: 'average',
          headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
        };
        standings.push(makeStanding({
          competitionId: u20Wc.id, clubId: ntid, group: g, played: 3, won: 3 - pos, lost: pos, points: (3 - pos) * 3,
        }));
      }
    }
    const legacySeason = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      phase: 'offseason',
      continentalStages: { [u20Wc.id]: 'group_stage' },
      standings: { [u20Wc.id]: standings },
      competitionClubs: { [u20Wc.id]: Object.keys(nationalTeams) },
    });
    useCareerStore.setState({
      career: makeGameState({
        countries,
        competitions: { [u20Wc.id]: u20Wc },
        nationalTeams,
        seasons: [legacySeason],
        currentSeasonId: legacySeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:fifa-u20-world-cup']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText(/12 groups of 4 teams/i)).not.toBeInTheDocument();
    expect(screen.getByText(/6 groups of 4 teams\. Top 2 from each group plus 4 best third-placed teams advance to Round of 16/i)).toBeInTheDocument();
  });

  it('renders OFC U-19 Qualifiers 2-legged play-off bracket cleanly when no group tables exist', () => {
    const ofcQ = makeCompetition({
      id: 'competition:u20q-ofc',
      name: 'OFC U-19 Championship Qualifiers',
      shortName: 'OFC U-19 Q',
      type: 'international_u20',
      countryId: null,
      tier: 1,
      teamCount: 4,
      format: 'u20_qualifier',
    });
    const sam = makeCountry({ id: 'country:sam', name: 'Samoa', code: 'SAM', confederation: 'OFC' });
    const tga = makeCountry({ id: 'country:tga', name: 'Tonga', code: 'TGA', confederation: 'OFC' });
    const ntSam: NationalTeam = {
      id: 'nt:u20:country:sam', countryId: sam.id, tier: 'u20', active: true,
      fifaPoints: 1000, fifaRank: 189, previousFifaRank: 189, strengthTier: 'weak',
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const ntTga: NationalTeam = {
      id: 'nt:u20:country:tga', countryId: tga.id, tier: 'u20', active: true,
      fifaPoints: 990, fifaRank: 199, previousFifaRank: 199, strengthTier: 'weak',
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const qSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      continentalStages: { [ofcQ.id]: 'playoff' },
      standings: { [ofcQ.id]: [] },
      competitionClubs: { [ofcQ.id]: [ntSam.id, ntTga.id] },
      fixtures: [
        makeFixture({
          id: 'fix:ofc:l1', competitionId: ofcQ.id, stage: 'playoff', leg: 1, round: 1,
          homeClubId: ntSam.id, awayClubId: ntTga.id, isInternational: true,
        }),
        makeFixture({
          id: 'fix:ofc:l2', competitionId: ofcQ.id, stage: 'playoff', leg: 2, round: 1,
          homeClubId: ntTga.id, awayClubId: ntSam.id, isInternational: true,
        }),
      ],
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [sam.id]: sam, [tga.id]: tga },
        competitions: { [ofcQ.id]: ofcQ },
        nationalTeams: { [ntSam.id]: ntSam, [ntTga.id]: ntTga },
        seasons: [qSeason],
        currentSeasonId: qSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/competitions/competition:u20q-ofc?tab=table']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Knockout bracket')).toBeInTheDocument();
    expect(screen.queryByText('No table data for this season.')).not.toBeInTheDocument();
    expect(screen.getByText(/Aggregate level after 180 minutes/i)).toBeInTheDocument();
  });

  it('shows Tournament awards in the Stats tab when a Team of the Tournament snapshot exists', () => {
    const wc = makeCompetition({
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'WC',
      type: 'international_tournament',
      countryId: null,
      tier: null,
      format: 'world_cup_32',
    });
    const mvp = makePlayer({ id: 'player:wc-mvp', displayName: 'World MVP', position: 'ST', nationalityId: england.id });
    const gk = makePlayer({ id: 'player:wc-gk', displayName: 'World GK', position: 'GK', nationalityId: england.id });
    const young = makePlayer({ id: 'player:wc-young', displayName: 'World Kid', position: 'RW', nationalityId: england.id, birthDate: '2005-04-01' });
    const doneSeason = makeSeason({ id: 'season:2024-25', year: 2024 });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [england.id]: england },
        competitions: { [wc.id]: wc },
        players: { [mvp.id]: mvp, [gk.id]: gk, [young.id]: young },
        seasons: [doneSeason],
        currentSeasonId: doneSeason.id,
        teamOfTournament: {
          [doneSeason.id]: {
            [wc.id]: {
              seasonId: doneSeason.id,
              competitionId: wc.id,
              formation: '4-3-3',
              players: [
                { playerId: gk.id, position: 'GK', score: 8.1, detail: '8.10 avg rating · 0 goals · 0 assists' },
                { playerId: mvp.id, position: 'ST', score: 8.9, detail: '8.90 avg rating · 7 goals · 2 assists' },
              ],
              awards: {
                bestPlayer: { playerId: mvp.id, position: 'ST', score: 8.9, detail: '8.90 avg rating · 7 goals · 2 assists' },
                bestGoalkeeper: { playerId: gk.id, position: 'GK', score: 8.1, detail: '8.10 avg rating · 0 goals · 0 assists' },
                bestYoungPlayer: { playerId: young.id, position: 'RW', score: 8.0, detail: '8.00 avg rating · 3 goals · 3 assists' },
              },
            },
          },
        },
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={[`/competitions/${wc.id}?tab=stats`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    const awardsRegion = screen.getByRole('region', { name: 'Tournament awards' });
    expect(within(awardsRegion).getByText('Best Player')).toBeInTheDocument();
    expect(within(awardsRegion).getByRole('link', { name: 'World MVP' })).toBeInTheDocument();
    expect(within(awardsRegion).getByText('Best Goalkeeper')).toBeInTheDocument();
    expect(within(awardsRegion).getByRole('link', { name: 'World GK' })).toBeInTheDocument();
    expect(within(awardsRegion).getByText('Best Young Player')).toBeInTheDocument();
    expect(within(awardsRegion).getByRole('link', { name: 'World Kid' })).toBeInTheDocument();
  });

  it('renders FIFA Arab Cup with Draw tab, World scope, and Host badge in the Teams tab', () => {
    const arabComp = makeCompetition({
      id: 'competition:fifa-arab-cup',
      name: 'FIFA Arab Cup',
      shortName: 'Arab Cup',
      type: 'international_regional',
      countryId: null,
      tier: 2,
      teamCount: 16,
      format: 'group_knockout',
    });
    const qat = makeCountry({ id: 'country:qat', name: 'Qatar', code: 'QAT', flagCode: 'qa', confederation: 'AFC', fifaRank: 55 });
    const mar = makeCountry({ id: 'country:mar', name: 'Morocco', code: 'MAR', flagCode: 'ma', confederation: 'CAF', fifaRank: 5 });
    const alg = makeCountry({ id: 'country:alg', name: 'Algeria', code: 'ALG', flagCode: 'dz', confederation: 'CAF', fifaRank: 32 });
    const egy = makeCountry({ id: 'country:egy', name: 'Egypt', code: 'EGY', flagCode: 'eg', confederation: 'CAF', fifaRank: 26 });
    const makeNt = (c: typeof qat): NationalTeam => ({
      id: `nt:senior:${c.id}`,
      countryId: c.id,
      tier: 'senior',
      active: true,
      fifaPoints: 1500,
      fifaRank: c.fifaRank ?? 50,
      previousFifaRank: c.fifaRank ?? 50,
      strengthTier: 'average',
      headCoachId: null,
      assistantCoachId: null,
      squadPlayerIds: [],
      form: [],
      honors: [],
    });
    const arabSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      tournamentHosts: { [arabComp.id]: ['nt:senior:country:qat'] },
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [qat.id]: qat, [mar.id]: mar, [alg.id]: alg, [egy.id]: egy },
        competitions: { [arabComp.id]: arabComp },
        nationalTeams: {
          'nt:senior:country:qat': makeNt(qat),
          'nt:senior:country:mar': makeNt(mar),
          'nt:senior:country:alg': makeNt(alg),
          'nt:senior:country:egy': makeNt(egy),
        },
        seasons: [arabSeason],
        currentSeasonId: arabSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={[`/competitions/${arabComp.id}?tab=clubs`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'FIFA Arab Cup' })).toBeInTheDocument();
    expect(screen.getByText(/World/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Draw' })).toBeInTheDocument();
    expect(screen.getByText('Qatar')).toBeInTheDocument();
    expect(screen.getByText('Host · Automatic qualification')).toBeInTheDocument();
  });

  it('avoids 0-groups copy in FIFA Arab Cup preliminary/off-cycle table views and includes Preliminary round in Fixtures filter', () => {
    const arabComp = makeCompetition({
      id: 'competition:fifa-arab-cup',
      name: 'FIFA Arab Cup',
      shortName: 'Arab Cup',
      type: 'international_regional',
      countryId: null,
      tier: 2,
      teamCount: 16,
      format: 'group_knockout',
    });
    const qat = makeCountry({ id: 'country:qat', name: 'Qatar', code: 'QAT', flagCode: 'qa', confederation: 'AFC', fifaRank: 55 });
    const oma = makeCountry({ id: 'country:oma', name: 'Oman', code: 'OMA', flagCode: 'om', confederation: 'AFC', fifaRank: 81 });
    const makeNt = (c: typeof qat): NationalTeam => ({
      id: `nt:senior:${c.id}`,
      countryId: c.id,
      tier: 'senior',
      active: true,
      fifaPoints: 1400,
      fifaRank: c.fifaRank ?? 60,
      previousFifaRank: c.fifaRank ?? 60,
      strengthTier: 'average',
      headCoachId: null,
      assistantCoachId: null,
      squadPlayerIds: [],
      form: [],
      honors: [],
    });
    const prelimFixture = makeFixture({
      id: 'fixture:arab-prelim-1',
      competitionId: arabComp.id,
      week: 17,
      round: 1,
      stage: 'preliminary',
      leg: null,
      homeClubId: 'nt:senior:country:qat',
      awayClubId: 'nt:senior:country:oma',
      isInternational: true,
    });
    const groupFixture = makeFixture({
      id: 'fixture:arab-group-1',
      competitionId: arabComp.id,
      week: 18,
      round: 1,
      stage: 'group_stage',
      group: 'A',
      leg: null,
      homeClubId: 'nt:senior:country:qat',
      awayClubId: 'nt:senior:country:oma',
      isInternational: true,
    });

    // 1. Week 17 preliminary state (no standings yet) -> no "0 groups" copy.
    const prelimSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      continentalStages: { [arabComp.id]: 'preliminary' },
      fixtures: [prelimFixture],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [qat.id]: qat, [oma.id]: oma },
        competitions: { [arabComp.id]: arabComp },
        nationalTeams: { 'nt:senior:country:qat': makeNt(qat), 'nt:senior:country:oma': makeNt(oma) },
        seasons: [prelimSeason],
        currentSeasonId: prelimSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });
    const { unmount } = render(
      <MemoryRouter initialEntries={[`/competitions/${arabComp.id}?tab=table`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText(/0 groups/i)).toBeNull();
    expect(screen.getByText('Qualifying play-offs decide the final 7 berths for the 16-team group stage.')).toBeInTheDocument();
    expect(screen.getByText('Group tables appear after the late-November qualifying play-offs.')).toBeInTheDocument();
    unmount();

    // 2. Off-cycle 2026-27 season -> explicit off-cycle copy, no "0 groups".
    const offCycleSeason = makeSeason({ id: 'season:2026-27', year: 2026, fixtures: [] });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [qat.id]: qat, [oma.id]: oma },
        competitions: { [arabComp.id]: arabComp },
        nationalTeams: { 'nt:senior:country:qat': makeNt(qat), 'nt:senior:country:oma': makeNt(oma) },
        seasons: [offCycleSeason],
        currentSeasonId: offCycleSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });
    const offCycleView = render(
      <MemoryRouter initialEntries={[`/competitions/${arabComp.id}?tab=table`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText(/0 groups/i)).toBeNull();
    expect(screen.getAllByText(/No FIFA Arab Cup is scheduled for the 2026–27 season/i).length).toBeGreaterThan(0);
    offCycleView.unmount();

    // 3. Fixtures tab with both preliminary and group_stage fixtures exposes Preliminary round in Round selector.
    const mixedSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      fixtures: [prelimFixture, groupFixture],
    });
    useCareerStore.setState({
      career: makeGameState({
        countries: { [qat.id]: qat, [oma.id]: oma },
        competitions: { [arabComp.id]: arabComp },
        nationalTeams: { 'nt:senior:country:qat': makeNt(qat), 'nt:senior:country:oma': makeNt(oma) },
        seasons: [mixedSeason],
        currentSeasonId: mixedSeason.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });
    render(
      <MemoryRouter initialEntries={[`/competitions/${arabComp.id}?tab=fixtures`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('option', { name: 'Preliminary round' })).toBeInTheDocument();
  });

  it('keeps Best group winners / runners-up tables visible on WCQ pages in non-WC off-years (2026/27) and historical seasons, and renders Preliminary brackets', () => {
    const wcqAfc = makeCompetition({
      id: 'competition:wcq-afc',
      name: 'World Cup Qualifiers (AFC)',
      shortName: 'WCQ AFC',
      type: 'international_qualifier',
      countryId: null,
      tier: 1,
      teamCount: 46,
      format: 'wc_qualifier',
    });
    const jpn = makeCountry({ id: 'country:jpn', name: 'Japan', code: 'JPN', flagCode: 'jp', confederation: 'AFC', fifaRank: 18 });
    const kor = makeCountry({ id: 'country:kor', name: 'South Korea', code: 'KOR', flagCode: 'kr', confederation: 'AFC', fifaRank: 22 });
    const irn = makeCountry({ id: 'country:irn', name: 'Iran', code: 'IRN', flagCode: 'ir', confederation: 'AFC', fifaRank: 20 });
    const aus = makeCountry({ id: 'country:aus', name: 'Australia', code: 'AUS', flagCode: 'au', confederation: 'AFC', fifaRank: 25 });
    const vie = makeCountry({ id: 'country:vie', name: 'Vietnam', code: 'VIE', flagCode: 'vn', confederation: 'AFC', fifaRank: 95 });
    const tha = makeCountry({ id: 'country:tha', name: 'Thailand', code: 'THA', flagCode: 'th', confederation: 'AFC', fifaRank: 99 });
    const makeNt = (c: typeof jpn): NationalTeam => ({
      id: `nt:senior:${c.id}`, countryId: c.id, tier: 'senior', active: true,
      fifaPoints: 1500, fifaRank: c.fifaRank ?? 50, previousFifaRank: c.fifaRank ?? 50,
      strengthTier: 'average', headCoachId: null, assistantCoachId: null,
      squadPlayerIds: [], form: [], honors: [],
    });
    const r1Standings = [
      makeStanding({ competitionId: wcqAfc.id, clubId: 'nt:senior:country:jpn', group: 'A', played: 4, points: 12, goalsFor: 10, goalsAgainst: 1 }),
      makeStanding({ competitionId: wcqAfc.id, clubId: 'nt:senior:country:vie', group: 'A', played: 4, points: 6, goalsFor: 5, goalsAgainst: 5 }),
      makeStanding({ competitionId: wcqAfc.id, clubId: 'nt:senior:country:kor', group: 'B', played: 4, points: 10, goalsFor: 8, goalsAgainst: 2 }),
      makeStanding({ competitionId: wcqAfc.id, clubId: 'nt:senior:country:tha', group: 'B', played: 4, points: 4, goalsFor: 3, goalsAgainst: 6 }),
      makeStanding({ competitionId: wcqAfc.id, clubId: 'nt:senior:country:irn', group: 'C', played: 4, points: 9, goalsFor: 7, goalsAgainst: 3 }),
      makeStanding({ competitionId: wcqAfc.id, clubId: 'nt:senior:country:aus', group: 'D', played: 4, points: 8, goalsFor: 6, goalsAgainst: 3 }),
    ];
    const prelimFixture = makeFixture({
      id: 'fixture:2025-26:wcq-afc:r1:prelim:t1:l1',
      seasonId: 'season:2025-26',
      competitionId: wcqAfc.id,
      week: 4,
      round: 1,
      stage: 'preliminary',
      leg: 1,
      wcqRound: 1,
      homeClubId: 'nt:senior:country:vie',
      awayClubId: 'nt:senior:country:tha',
      isInternational: true,
    });
    const season2025 = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      standings: { [wcqAfc.id]: r1Standings },
      fixtures: [prelimFixture],
    });
    const season2026 = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      standings: {},
      fixtures: [],
    });

    useCareerStore.setState({
      career: makeGameState({
        countries: { [jpn.id]: jpn, [kor.id]: kor, [irn.id]: irn, [aus.id]: aus, [vie.id]: vie, [tha.id]: tha },
        competitions: { [wcqAfc.id]: wcqAfc },
        nationalTeams: {
          'nt:senior:country:jpn': makeNt(jpn),
          'nt:senior:country:kor': makeNt(kor),
          'nt:senior:country:irn': makeNt(irn),
          'nt:senior:country:aus': makeNt(aus),
          'nt:senior:country:vie': makeNt(vie),
          'nt:senior:country:tha': makeNt(tha),
        },
        seasons: [season2025, season2026],
        currentSeasonId: season2026.id,
        internationalCycle: {
          targetWorldCupYear: 2030,
          worldCupHostId: null,
          worldCupHostIds: [],
          lastHostConfederationIndex: 0,
          qualifierStandings: {},
          qualifierGroups: {},
          qualifierStage: {},
          wcqCycleSnapshots: {
            '2026': {
              targetWorldCupYear: 2026,
              worldCupHostIds: [],
              isCompressed: true,
              qualifierStage: { [wcqAfc.id]: 'complete' },
              qualifierRound1Groups: {
                [wcqAfc.id]: {
                  A: ['nt:senior:country:jpn', 'nt:senior:country:vie'],
                  B: ['nt:senior:country:kor', 'nt:senior:country:tha'],
                  C: ['nt:senior:country:irn'],
                  D: ['nt:senior:country:aus'],
                },
              },
              qualifierRound1Standings: { [wcqAfc.id]: r1Standings },
              qualifierRound2Groups: {},
              qualifierRound2Standings: {},
              qualifierDirectQualified: { AFC: ['nt:senior:country:jpn', 'nt:senior:country:kor', 'nt:senior:country:irn', 'nt:senior:country:aus'] },
              qualifierPlayoffCandidate: { AFC: 'nt:senior:country:vie' },
              continentalQualifiers: { AFC: r1Standings.map((r) => r.clubId) },
            },
          },
          playoffParticipants: [],
          playoffWinners: [],
          completedTournaments: {},
        },
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });

    // 1. Explicit off-year deep link 2026/27 shows completed 2026 banner, Best group winners table, and Preliminary round bracket
    const offYear = render(
      <MemoryRouter initialEntries={[`/competitions/${wcqAfc.id}?season=season:2026-27&tab=table`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Completed 2026 World Cup qualification/i)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /best group winners/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Preliminary round' })).toBeInTheDocument();
    offYear.unmount();

    // 2. Historical 2025/26 viewed via season selector still renders Best group winners & runners-up tables
    render(
      <MemoryRouter initialEntries={[`/competitions/${wcqAfc.id}?season=season:2025-26&tab=table`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('table', { name: /best group winners/i })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /best runners-up/i })).toBeInTheDocument();
  });

  it('filters periodic competition SeasonSelector to only seasons with an edition, defaults to latest edition, and omits selector before first edition', () => {
    const wc = INTERNATIONAL_COMPETITIONS.find((c) => c.id === 'competition:fifa-world-cup')!;
    const season2022 = makeSeason({ id: 'season:2022-23', year: 2022 });
    const season2025 = makeSeason({ id: 'season:2025-26', year: 2025 });
    const season2026 = makeSeason({ id: 'season:2026-27', year: 2026 });

    // 1. Before first edition (2022/23 only): SeasonSelector is omitted
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [wc.id]: wc },
        seasons: [season2022],
        currentSeasonId: season2022.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });
    const beforeFirst = render(
      <MemoryRouter initialEntries={[`/competitions/${wc.id}?tab=table`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('combobox', { name: /season/i })).not.toBeInTheDocument();
    beforeFirst.unmount();

    // 2. Off-year 2026/27 after 2025/26 World Cup: SeasonSelector lists ONLY 2025/26 and auto-selects it
    useCareerStore.setState({
      career: makeGameState({
        competitions: { [wc.id]: wc },
        seasons: [season2022, season2025, season2026],
        currentSeasonId: season2026.id,
      }),
      status: 'ready',
      error: null,
      restoredFromBackup: false,
      init: async () => undefined,
    });
    render(
      <MemoryRouter initialEntries={[`/competitions/${wc.id}?tab=table`]}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    const combobox = screen.getByRole('combobox', { name: /season/i }) as HTMLInputElement;
    expect(combobox.value).toBe('2025/26');
    fireEvent.focus(combobox);
    const optionTexts = screen.getAllByRole('option').map((o) => o.textContent);
    expect(optionTexts).toEqual(['2025/26']);
  });
});
