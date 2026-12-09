import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { NationalTeamLogo } from '../../components/domain/NationalTeamLogo';
import type { Club, Country, GameState, NationalTeam, Player, Position, Season, Staff } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { makeCompetition, makeFixture, makeMatch, makePlayer } from '../../test/fixtures';
import { NationalTeamPage } from './NationalTeamPage';
import { NationalTeamsPage } from './NationalTeamsPage';

const countryVie: Country = {
  id: 'country:vie',
  name: 'Vietnam',
  code: 'vn',
  flagCode: 'vn',
  confederation: 'AFC',
  strength: 2,
  fifaRank: 110,
};

const countryBra: Country = {
  id: 'country:bra',
  name: 'Brazil',
  code: 'br',
  flagCode: 'br',
  confederation: 'CONMEBOL',
  strength: 5,
  fifaRank: 5,
};

const coachVie: Staff = {
  id: 'staff:nt-vie-head',
  clubId: null,
  nationalTeamId: 'nt:senior:country:vie',
  retired: false,
  role: 'head_coach',
  firstName: 'Kim',
  lastName: 'Sang-sik',
  displayName: 'K. Sang-sik',
  fullName: 'Kim Sang-sik',
  birthDate: '1976-12-17',
  nationalityId: 'country:kor',
  attributes: { tactics: 76, motivation: 80, youth: 72, negotiation: 70 },
  preferredFormation: '4-2-3-1',
  style: 'balanced',
  salary: 120_000,
  contractUntilSeason: 2028,
  clubHistory: [],
  nationalTeamHistory: [{ seasonId: '2025-26', nationalTeamId: 'nt:senior:country:vie', role: 'head_coach' }],
};

const countryKor: Country = {
  id: 'country:kor',
  name: 'South Korea',
  code: 'kr',
  flagCode: 'kr',
  confederation: 'AFC',
  strength: 4,
  fifaRank: 23,
};

const countrySmr: Country = {
  id: 'country:smr',
  name: 'San Marino',
  code: 'sm',
  flagCode: 'sm',
  confederation: 'UEFA',
  strength: 1,
  fifaRank: 211,
};

const clubHanoi: Club = {
  id: 'club:hanoi',
  name: 'Hanoi FC',
  shortName: 'HAN',
  countryId: 'country:vie',
  city: 'Hanoi',
  stadium: 'Hang Day',
  capacity: 22000,
  founded: 2006,
  colors: { primary: '#5b21b6', secondary: '#ffffff' },
  logo: '/assets/clubs/vie-hanoi-fc.png',
  reputation: 65,
  transferBudget: 1_000_000,
  wageBudget: 500_000,
  competitionId: 'competition:vie-v-league-1',
  tier: 1,
  promotionHistory: [],
};

const assistantVie: Staff = {
  ...coachVie,
  id: 'staff:nt-vie-asst',
  role: 'assistant',
  firstName: 'Choi',
  lastName: 'Won-kwon',
  displayName: 'C. Won-kwon',
  fullName: 'Choi Won-kwon',
  nationalityId: 'country:kor',
  nationalTeamHistory: [{ seasonId: '2025-26', nationalTeamId: 'nt:senior:country:vie', role: 'assistant' }],
};

const playerVie: Player = {
  id: 'player:vie-1',
  clubId: clubHanoi.id,
  squad: 'senior',
  retired: false,
  firstName: 'Quang',
  lastName: 'Hai',
  displayName: 'Q. Hai',
  fullName: 'Nguyen Quang Hai',
  birthDate: '1997-04-12',
  nationalityId: 'country:vie',
  birthCountryId: 'country:vie',
  naturalized: false,
  position: 'AM',
  secondaryPositions: ['RW'],
  foot: 'left',
  heightCm: 168,
  weightKg: 65,
  attributes: { pace: 78, shooting: 76, passing: 82, dribbling: 83, defending: 50, physical: 65, goalkeeping: 15, potential: 82 },
  value: 1_200_000,
  salary: 40_000,
  contractUntilSeason: 2028,
  form: 8.2,
  morale: 85,
  fitness: 94,
  injuryProneness: 20,
  discipline: 85,
  injury: null,
  injuryHistory: [],
  suspensionMatches: 0,
  internationalCaps: 62,
  internationalGoals: 12,
  internationalAssists: 15,
  capTiedCountryId: 'country:vie',
  seasonStats: { appearances: 12, goals: 4, assists: 5, yellowCards: 1, redCards: 0, minutes: 1000, ratingSum: 90 },
  clubHistory: [],
  transferHistory: [],
};

const ntBra: NationalTeam = {
  id: 'nt:senior:country:bra',
  countryId: 'country:bra',
  tier: 'senior',
  active: true,
  fifaPoints: 1785.5,
  fifaRank: 5,
  previousFifaRank: 6,
  strengthTier: 'strong',
  headCoachId: null,
  assistantCoachId: null,
  squadPlayerIds: [],
  form: ['W', 'W', 'D'],
  honors: [],
};

const ntVie: NationalTeam = {
  id: 'nt:senior:country:vie',
  countryId: 'country:vie',
  tier: 'senior',
  active: true,
  fifaPoints: 1180.25,
  fifaRank: 110,
  previousFifaRank: 114,
  strengthTier: 'weak',
  headCoachId: coachVie.id,
  assistantCoachId: assistantVie.id,
  squadPlayerIds: [playerVie.id],
  form: ['W', 'W'],
  honors: [
    {
      seasonId: '2025-26',
      year: 2026,
      competitionId: 'competition:aff-championship',
      competitionName: 'AFF Championship',
      placement: 'winner',
    },
  ],
};

const ntSmr: NationalTeam = {
  id: 'nt:senior:country:smr',
  countryId: 'country:smr',
  tier: 'senior',
  active: false,
  fifaPoints: 800,
  fifaRank: 211,
  previousFifaRank: 211,
  strengthTier: 'weak',
  headCoachId: null,
  assistantCoachId: null,
  squadPlayerIds: [],
  form: [],
  honors: [],
};

function seedStore() {
  const season: Season = {
    id: '2025-26',
    year: 2025,
    currentWeek: 5,
    phase: 'regular',
    midseasonWeek: 0,
    offseasonWeek: 0,
    competitionClubs: {},
    continentalStages: {},
    fixtures: [],
    standings: {},
    matches: {},
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
  };
  const career: GameState = {
    schemaVersion: 1,
    seed: 'ui-nt-test',
    createdAt: '2025-08-01T00:00:00Z',
    updatedAt: '2025-08-01T00:00:00Z',
    countries: {
      [countryVie.id]: countryVie,
      [countryBra.id]: countryBra,
      [countryKor.id]: countryKor,
      [countrySmr.id]: countrySmr,
    },
    competitions: {},
    clubs: { [clubHanoi.id]: clubHanoi },
    nationalTeams: { [ntBra.id]: ntBra, [ntVie.id]: ntVie, [ntSmr.id]: ntSmr },
    players: { [playerVie.id]: playerVie },
    staff: { [coachVie.id]: coachVie, [assistantVie.id]: assistantVie },
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  };
  useCareerStore.setState({ career, status: 'ready' });
}

describe('National Teams UI & FlagCDN logos', () => {
  it('renders NationalTeamLogo with FlagCDN img URL', () => {
    render(<NationalTeamLogo country={countryVie} tier="senior" size={40} />);
    const img = screen.getByRole('img', { name: /Vietnam/i });
    expect(img.getAttribute('src')).toBe('https://flagcdn.com/w80/vn.png');
  });

  it('renders NationalTeamsPage FIFA Rankings sorted by rank with FlagCDN logos', () => {
    seedStore();
    render(
      <MemoryRouter initialEntries={['/national-teams']}>
        <Routes>
          <Route path="/national-teams" element={<NationalTeamsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Brazil')).toBeInTheDocument();
    expect(screen.getByText('Vietnam')).toBeInTheDocument();
    expect(screen.getByText('1785.5')).toBeInTheDocument();
    expect(screen.getAllByText('Strong').length).toBeGreaterThanOrEqual(2);
  });

  it('shows inactive nations by default so FIFA ranks stay continuous', () => {
    seedStore();
    render(
      <MemoryRouter initialEntries={['/national-teams']}>
        <Routes>
          <Route path="/national-teams" element={<NationalTeamsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('San Marino')).toBeInTheDocument();
    expect(screen.getByText('#211')).toBeInTheDocument();
  });

  it('renders NationalTeamPage with squad call-ups, coach, and honors', () => {
    seedStore();
    render(
      <MemoryRouter initialEntries={['/national-teams/nt:senior:country:vie']}>
        <Routes>
          <Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /Vietnam/i })).toBeInTheDocument();
    expect(screen.getByText(/Kim Sang-sik/i)).toBeInTheDocument();
    expect(screen.getByText(/Choi Won-kwon/i)).toBeInTheDocument();
    expect(screen.getByText(/Nguyen Quang Hai/i)).toBeInTheDocument();
    expect(screen.getByText('Hanoi FC')).toBeInTheDocument();
    const imgs = screen.getAllByRole('img');
    expect(imgs.some((img) => img.getAttribute('src')?.includes('flagcdn.com/w20/kr.png'))).toBe(true);
    expect(imgs.some((img) => img.getAttribute('src') === '/assets/clubs/vie-hanoi-fc.png')).toBe(true);
  });

  it('renders a normal player form as Good instead of a red rating', () => {
    seedStore();
    const state = useCareerStore.getState().career!;
    const player = state.players[playerVie.id];
    useCareerStore.setState({
      career: {
        ...state,
        players: { ...state.players, [player.id]: { ...player, form: 6.6 } },
      },
    });
    render(
      <MemoryRouter initialEntries={['/national-teams/nt:senior:country:vie']}>
        <Routes>
          <Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.getAllByRole('img', { name: 'Form 6.6 out of 10, Good' }),
    ).toHaveLength(2);
  });
});

describe('National team squad ordering and search', () => {
  function makePlayer(id: string, fullName: string, position: Position, rating: number): Player {
    const attributes = {
      pace: rating,
      shooting: rating,
      passing: rating,
      dribbling: rating,
      defending: rating,
      physical: rating,
      goalkeeping: rating,
      potential: rating,
    };
    return { ...playerVie, id, fullName, displayName: fullName, position, attributes };
  }

  function seedSquad(players: Player[]) {
    seedStore();
    const career = useCareerStore.getState().career!;
    useCareerStore.setState({
      career: {
        ...career,
        players: Object.fromEntries(players.map((player) => [player.id, player])),
        nationalTeams: {
          ...career.nationalTeams,
          [ntVie.id]: { ...ntVie, squadPlayerIds: players.map((player) => player.id) },
        },
      },
    });
  }

  function renderSquad() {
    return render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVie.id}`]}>
        <Routes>
          <Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  function renderedPlayerNames() {
    return screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('/players/'))
      .map((link) => link.textContent);
  }

  it('orders the squad by GK, DEF, MID, FWD before overall rating', () => {
    seedSquad([
      makePlayer('p:st', 'Forward One', 'ST', 90),
      makePlayer('p:cm', 'Mid One', 'CM', 88),
      makePlayer('p:gk2', 'Keeper Two', 'GK', 80),
      makePlayer('p:cb', 'Defender One', 'CB', 85),
      makePlayer('p:gk1', 'Keeper One', 'GK', 95),
    ]);
    renderSquad();

    expect(renderedPlayerNames()).toEqual([
      'Keeper One', 'Keeper Two', 'Defender One', 'Mid One', 'Forward One',
    ]);
  });

  it('filters the squad by typed name, ignoring diacritics', async () => {
    seedSquad([
      makePlayer('p:1', 'Nguyễn Quang Hải', 'AM', 80),
      makePlayer('p:2', 'Trần Đình Triệu', 'GK', 85),
    ]);
    renderSquad();

    await userEvent.setup().type(screen.getByRole('searchbox', { name: /search players/i }), 'quang hai');

    expect(renderedPlayerNames()).toEqual(['Nguyễn Quang Hải']);
  });

  it('shows an empty message when no squad player matches the search', async () => {
    seedSquad([makePlayer('p:1', 'Nguyễn Quang Hải', 'AM', 80)]);
    renderSquad();

    await userEvent.setup().type(screen.getByRole('searchbox', { name: /search players/i }), 'zzzz');

    expect(screen.getByText('No players match your filters.')).toBeInTheDocument();
  });

  it('filters the squad by position group', async () => {
    seedSquad([
      makePlayer('p:gk', 'Keeper One', 'GK', 80),
      makePlayer('p:cb', 'Defender One', 'CB', 85),
      makePlayer('p:cm', 'Mid One', 'CM', 88),
      makePlayer('p:st', 'Forward One', 'ST', 90),
    ]);
    renderSquad();

    await userEvent.setup().selectOptions(
      screen.getByRole('combobox', { name: /position/i }),
      'Defenders',
    );

    expect(renderedPlayerNames()).toEqual(['Defender One']);
  });

  it('combines the position filter with the name search', async () => {
    seedSquad([
      makePlayer('p:cm1', 'Mid One', 'CM', 88),
      makePlayer('p:cm2', 'Mid Two', 'CM', 87),
      makePlayer('p:st', 'Forward One', 'ST', 90),
    ]);
    renderSquad();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole('combobox', { name: /position/i }), 'Midfielders');
    await user.type(screen.getByRole('searchbox', { name: /search players/i }), 'mid two');

    expect(renderedPlayerNames()).toEqual(['Mid Two']);
  });
});

describe('National team fixtures AET/PEN formatting and alignment', () => {
  it('shows current season first down to world-creation season for both senior and U-20 teams, keeping recentMatches newest-first', async () => {
    seedStore();
    const career = useCareerStore.getState().career!;
    const current = career.seasons[0];
    const ntVieU20: NationalTeam = {
      ...ntVie,
      id: 'nt:u20:country:vie',
      tier: 'u20',
    };
    const ntSmrU20: NationalTeam = {
      ...ntSmr,
      id: 'nt:u20:country:smr',
      tier: 'u20',
    };

    const startFixture = makeFixture({
      id: 'fixture:start',
      seasonId: '2022-23',
      date: '2023-03-20',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:start',
      homeScore: 0,
      awayScore: 3,
    });
    const startMatch = makeMatch({
      id: 'match:start',
      fixtureId: startFixture.id,
      homeScore: 0,
      awayScore: 3,
    });
    const oldFixture = makeFixture({
      id: 'fixture:old',
      seasonId: '2024-25',
      date: '2025-06-01',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:old',
      homeScore: 1,
      awayScore: 1,
    });
    const oldMatch = makeMatch({
      id: 'match:old',
      fixtureId: oldFixture.id,
      homeScore: 1,
      awayScore: 1,
      duration: 120,
      homePenaltyScore: 5,
      awayPenaltyScore: 4,
    });
    const currentCompletedFixture = makeFixture({
      id: 'fixture:cur-done',
      seasonId: current.id,
      date: '2025-09-01',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:cur-done',
      homeScore: 4,
      awayScore: 0,
    });
    const currentCompletedMatch = makeMatch({
      id: 'match:cur-done',
      fixtureId: currentCompletedFixture.id,
      homeScore: 4,
      awayScore: 0,
    });
    const u20StartFixture = makeFixture({
      id: 'fixture:u20-start',
      seasonId: '2022-23',
      date: '2023-05-15',
      homeClubId: ntVieU20.id,
      awayClubId: ntSmrU20.id,
      status: 'completed',
      homeScore: 2,
      awayScore: 1,
    });
    const u20MidFixture = makeFixture({
      id: 'fixture:u20-mid',
      seasonId: '2023-24',
      date: '2024-06-15',
      homeClubId: ntVieU20.id,
      awayClubId: ntSmrU20.id,
      status: 'completed',
      homeScore: 3,
      awayScore: 0,
    });
    const u20CurFixture = makeFixture({
      id: 'fixture:u20-cur',
      seasonId: current.id,
      date: '2025-10-10',
      homeClubId: ntVieU20.id,
      awayClubId: ntSmrU20.id,
      status: 'completed',
      homeScore: 1,
      awayScore: 0,
    });

    useCareerStore.setState({
      career: {
        ...career,
        nationalTeams: {
          ...career.nationalTeams,
          [ntVieU20.id]: ntVieU20,
          [ntSmrU20.id]: ntSmrU20,
        },
        seasons: [
          { ...current, id: '2022-23', year: 2022, fixtures: [startFixture, u20StartFixture], matches: { [startMatch.id]: startMatch } },
          { ...current, id: '2023-24', year: 2023, fixtures: [u20MidFixture], matches: {} },
          { ...current, id: '2024-25', year: 2024, fixtures: [oldFixture], matches: { [oldMatch.id]: oldMatch } },
          { ...current, fixtures: [currentCompletedFixture, u20CurFixture], matches: { [currentCompletedMatch.id]: currentCompletedMatch } },
        ],
      },
    });

    const seniorView = render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVie.id}?tab=fixtures`]}>
        <Routes><Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId('nt-fixture-matchup')).toHaveLength(3);
    expect(screen.getByText('5–4 pens')).toBeInTheDocument();
    // Current season first, descending down to world-creation season (2022/23)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '2025/26',
      '2024/25',
      '2022/23',
    ]);
    // Header recentMatches pills remain newest completed first (2025/26 -> 2024/25 -> 2022/23)
    const matchLinks = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href')?.startsWith('/matches/'))
      .slice(0, 3)
      .map((a) => a.getAttribute('href'));
    expect(matchLinks).toEqual(['/matches/match:cur-done', '/matches/match:old', '/matches/match:start']);

    const user = userEvent.setup();
    await user.type(screen.getByRole('combobox', { name: 'Season' }), '2024');
    await user.click(screen.getByRole('option', { name: /2024/ }));
    expect(screen.getAllByTestId('nt-fixture-matchup')).toHaveLength(1);
    expect(screen.getByText('5–4 pens')).toBeInTheDocument();
    seniorView.unmount();

    // U-20 team follows the same descending season order (current -> lower -> world-creation season)
    const u20View = render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVieU20.id}?tab=fixtures`]}>
        <Routes><Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId('nt-fixture-matchup')).toHaveLength(3);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '2025/26',
      '2023/24',
      '2022/23',
    ]);
    u20View.unmount();
  });

  it('orders fixtures newest-first within a season: late 2023 above 2022 in 2022/23', async () => {
    seedStore();
    const career = useCareerStore.getState().career!;
    const current = career.seasons[0];
    const season2223 = makeFixture({
      id: 'fixture:early-2022',
      seasonId: '2022-23',
      date: '2022-09-10',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:early',
      homeScore: 1,
      awayScore: 0,
    });
    const season2223Mid = makeFixture({
      id: 'fixture:mid-2023',
      seasonId: '2022-23',
      date: '2023-03-20',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:mid',
      homeScore: 0,
      awayScore: 3,
    });
    const season2223Late = makeFixture({
      id: 'fixture:late-2023',
      seasonId: '2022-23',
      date: '2023-06-10',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:late',
      homeScore: 2,
      awayScore: 1,
    });
    const curFixture = makeFixture({
      id: 'fixture:cur',
      seasonId: current.id,
      date: '2025-09-01',
      homeClubId: ntVie.id,
      awayClubId: ntSmr.id,
      status: 'completed',
      matchId: 'match:cur',
      homeScore: 4,
      awayScore: 0,
    });
    const matchFor = (fixture: ReturnType<typeof makeFixture>) => makeMatch({
      id: fixture.matchId!,
      fixtureId: fixture.id,
      homeScore: fixture.homeScore ?? 0,
      awayScore: fixture.awayScore ?? 0,
    });

    useCareerStore.setState({
      career: {
        ...career,
        seasons: [
          {
            ...current,
            id: '2022-23',
            year: 2022,
            fixtures: [season2223, season2223Mid, season2223Late],
            matches: {
              [season2223.matchId!]: matchFor(season2223),
              [season2223Mid.matchId!]: matchFor(season2223Mid),
              [season2223Late.matchId!]: matchFor(season2223Late),
            },
          },
          { ...current, fixtures: [curFixture], matches: { [curFixture.matchId!]: matchFor(curFixture) } },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVie.id}?tab=fixtures`]}>
        <Routes><Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '2025/26',
      '2022/23',
    ]);
    // Within 2022/23: June 2023 first, then March 2023, then the 2022 match last
    const displayedDates = screen
      .getAllByTestId('nt-fixture-matchup')
      .map((el) => el.parentElement?.textContent?.slice(0, 10));
    expect(displayedDates).toEqual(['2025-09-01', '2023-06-10', '2023-03-20', '2022-09-10']);
    // Header recentMatches pills (3 shown) stay newest completed first across and within seasons
    const matchLinks = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href')?.startsWith('/matches/'))
      .slice(0, 3)
      .map((a) => a.getAttribute('href'));
    expect(matchLinks).toEqual([
      '/matches/match:cur',
      '/matches/match:late',
      '/matches/match:mid',
    ]);
  });
  it('shows AET and pens badges with win/loss styling and aligned matchup grid on Fixtures tab', async () => {
    seedStore();
    const career = useCareerStore.getState().career!;
    const season = career.seasons[0];
    const wcComp = makeCompetition({
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'World Cup',
      type: 'international_regional',
      tier: 1,
      countryId: null,
      teamCount: 48,
      format: 'world_cup_32',
    });

    const aetFixture = makeFixture({
      id: 'fix:aet',
      seasonId: season.id,
      competitionId: wcComp.id,
      week: 40,
      date: '2026-06-28',
      homeClubId: ntVie.id,
      awayClubId: ntBra.id,
      status: 'completed',
      homeScore: 2,
      awayScore: 1,
      matchId: 'match:aet',
      stage: 'quarter_final',
    });
    const penFixture = makeFixture({
      id: 'fix:pen',
      seasonId: season.id,
      competitionId: wcComp.id,
      week: 41,
      date: '2026-07-02',
      homeClubId: ntVie.id,
      awayClubId: ntBra.id,
      status: 'completed',
      homeScore: 1,
      awayScore: 1,
      matchId: 'match:pen',
      stage: 'semi_final',
    });

    const aetMatch = makeMatch({
      id: 'match:aet',
      fixtureId: aetFixture.id,
      competitionId: wcComp.id,
      week: 40,
      date: aetFixture.date,
      homeClubId: ntVie.id,
      awayClubId: ntBra.id,
      homeScore: 2,
      awayScore: 1,
      duration: 120,
      homePenaltyScore: null,
      awayPenaltyScore: null,
    });
    const penMatch = makeMatch({
      id: 'match:pen',
      fixtureId: penFixture.id,
      competitionId: wcComp.id,
      week: 41,
      date: penFixture.date,
      homeClubId: ntVie.id,
      awayClubId: ntBra.id,
      homeScore: 1,
      awayScore: 1,
      duration: 120,
      homePenaltyScore: 4,
      awayPenaltyScore: 5,
    });

    useCareerStore.setState({
      career: {
        ...career,
        competitions: { ...career.competitions, [wcComp.id]: wcComp },
        seasons: [
          {
            ...season,
            fixtures: [aetFixture, penFixture],
            matches: {
              [aetMatch.id]: aetMatch,
              [penMatch.id]: penMatch,
            },
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVie.id}`]}>
        <Routes>
          <Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: /Fixtures \(2\)/i }));

    expect(screen.getByText('AET')).toBeInTheDocument();
    expect(screen.getByText('4–5 pens')).toBeInTheDocument();
    expect(screen.getAllByTestId('nt-fixture-matchup')).toHaveLength(2);
  });

  it('shows injury and international suspension badges in the national team squad table', () => {
    seedStore();
    const career = structuredClone(useCareerStore.getState().career!);
    career.players[playerVie.id] = {
      ...career.players[playerVie.id],
      injury: { type: 'Calf', weeksOut: 2, occurredWeek: 1 },
      internationalSuspensionMatches: 1,
    };
    useCareerStore.setState({ career });

    render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVie.id}`]}>
        <Routes>
          <Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Injured \(2w\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Intl ban \(1m\)/i)).toBeInTheDocument();
  });

  it('prioritizes the World Cup squad on the main Squad tab and shows a separate Regional B Squad tab when overlapping with World Cup', async () => {
    seedStore();
    const career = structuredClone(useCareerStore.getState().career!);
    const regionalPlayer = makePlayer({
      id: 'player:vie-b-1',
      firstName: 'Minh',
      lastName: 'Tran',
      displayName: 'Minh Tran',
      fullName: 'Minh Tran',
      nationalityId: countryVie.id,
      birthCountryId: countryVie.id,
      position: 'CM',
      clubId: null,
      fitness: 92,
      form: 7.2,
    });
    career.players[regionalPlayer.id] = regionalPlayer;
    const affComp = makeCompetition({
      id: 'competition:aff-championship',
      name: 'AFF Championship',
      shortName: 'AFF Cup',
      type: 'international_regional',
      countryId: null,
    });
    career.competitions[affComp.id] = affComp;
    career.seasons[0].competitionClubs['competition:fifa-world-cup'] = [ntVie.id];
    career.seasons[0].competitionClubs[affComp.id] = [ntVie.id];
    career.seasons[0].regionalAlternateSquads = {
      [ntVie.id]: [regionalPlayer.id],
    };
    useCareerStore.setState({ career });

    render(
      <MemoryRouter initialEntries={[`/national-teams/${ntVie.id}`]}>
        <Routes>
          <Route path="/national-teams/:nationalTeamId" element={<NationalTeamPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Primary Squad tab shows World Cup squad, NOT the regional B-squad player
    expect(screen.getByText(playerVie.fullName)).toBeInTheDocument();
    expect(screen.queryByText(regionalPlayer.fullName)).not.toBeInTheDocument();

    // Dedicated Regional B Squad tab appears and displays the disjoint regional squad
    const regionalTab = screen.getByRole('button', { name: /Regional B Squad \(1\)/i });
    await userEvent.setup().click(regionalTab);

    expect(screen.getByText(regionalPlayer.fullName)).toBeInTheDocument();
    expect(screen.queryByText(playerVie.fullName)).not.toBeInTheDocument();
    expect(screen.getByText(/AFF Cup/i)).toBeInTheDocument();
  });
});
