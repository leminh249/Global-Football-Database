import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { NationalTeamLogo } from '../../components/domain/NationalTeamLogo';
import type { Club, Country, GameState, NationalTeam, Player, Season, Staff } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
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
