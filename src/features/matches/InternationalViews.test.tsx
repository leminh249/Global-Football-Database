import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type {
  Competition,
  Country,
  Fixture,
  GameState,
  Match,
  NationalTeam,
  Player,
  Referee,
  Season,
  Staff,
} from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { PlayerPage } from '../players/PlayerPage';
import { StaffMemberPage } from '../staff/StaffMemberPage';
import { MatchPage } from './MatchPage';

const countryArg: Country = {
  id: 'country:arg', name: 'Argentina', code: 'ar', flagCode: 'ar', confederation: 'CONMEBOL', strength: 5, fifaRank: 1,
};
const countryFra: Country = {
  id: 'country:fra', name: 'France', code: 'fr', flagCode: 'fr', confederation: 'UEFA', strength: 5, fifaRank: 2,
};

const ntArg: NationalTeam = {
  id: 'nt:senior:country:arg', countryId: 'country:arg', tier: 'senior', active: true,
  fifaPoints: 1860, fifaRank: 1, previousFifaRank: 1, strengthTier: 'strong',
  headCoachId: 'staff:arg-head', assistantCoachId: null, squadPlayerIds: ['player:messi'], form: ['W'], honors: [],
};
const ntFra: NationalTeam = {
  id: 'nt:senior:country:fra', countryId: 'country:fra', tier: 'senior', active: true,
  fifaPoints: 1840, fifaRank: 2, previousFifaRank: 2, strengthTier: 'strong',
  headCoachId: 'staff:fra-head', assistantCoachId: null, squadPlayerIds: ['player:mbappe'], form: ['L'], honors: [],
};

const coachArg: Staff = {
  id: 'staff:arg-head', clubId: null, nationalTeamId: ntArg.id, retired: false, role: 'head_coach',
  firstName: 'Lionel', lastName: 'Scaloni', displayName: 'L. Scaloni', fullName: 'Lionel Scaloni',
  birthDate: '1978-05-16', nationalityId: 'country:arg',
  attributes: { tactics: 88, motivation: 90, youth: 80, negotiation: 75 },
  preferredFormation: '4-3-3', style: 'attacking', salary: 300_000, contractUntilSeason: 2028,
  clubHistory: [], nationalTeamHistory: [{ seasonId: '2025-26', nationalTeamId: ntArg.id, role: 'head_coach' }],
};
const coachFra: Staff = {
  ...coachArg, id: 'staff:fra-head', nationalTeamId: ntFra.id, firstName: 'Didier', lastName: 'Deschamps',
  displayName: 'D. Deschamps', fullName: 'Didier Deschamps', nationalityId: 'country:fra',
};

const playerMessi: Player = {
  id: 'player:messi', clubId: null, squad: 'senior', retired: false,
  firstName: 'Leo', lastName: 'Star', displayName: 'L. Star', fullName: 'Leo Star',
  birthDate: '1995-06-24', nationalityId: 'country:arg', birthCountryId: 'country:arg', naturalized: false,
  position: 'RW', secondaryPositions: ['AM'], foot: 'left', heightCm: 170, weightKg: 72,
  attributes: { pace: 85, shooting: 92, passing: 93, dribbling: 95, defending: 40, physical: 68, goalkeeping: 10, potential: 95 },
  value: 50_000_000, salary: 500_000, contractUntilSeason: 2028, form: 8.5, morale: 90, fitness: 95,
  injuryProneness: 15, discipline: 90, injury: null, injuryHistory: [], suspensionMatches: 0,
  internationalCaps: 112, internationalGoals: 68, internationalAssists: 41, capTiedCountryId: 'country:arg',
  seasonStats: { appearances: 20, goals: 15, assists: 10, yellowCards: 1, redCards: 0, minutes: 1700, ratingSum: 165 },
  clubHistory: [], transferHistory: [],
};

const referee: Referee = {
  id: 'ref:1', firstName: 'Szymon', lastName: 'Ref', displayName: 'S. Ref', fullName: 'Szymon Ref',
  birthDate: '1981-01-07', nationalityId: 'country:fra', strictness: 50, consistency: 90,
  matches: 10, yellowCards: 25, redCards: 1, penalties: 2,
};

const compWc: Competition = {
  id: 'competition:fifa-world-cup', name: 'FIFA World Cup', shortName: 'World Cup',
  type: 'international_tournament', countryId: null, tier: 1, logo: null, teamCount: 32, format: 'world_cup_32',
};

const fixture: Fixture = {
  id: 'fixture:wc-final', seasonId: '2025-26', competitionId: compWc.id, week: 41, round: 1,
  date: '2026-07-19', homeClubId: ntArg.id, awayClubId: ntFra.id, status: 'completed',
  homeScore: 3, awayScore: 2, matchId: 'match:wc-final', stage: 'final', leg: null,
  isInternational: true, isNeutralVenue: true,
};

const match: Match = {
  id: 'match:wc-final', fixtureId: fixture.id, competitionId: compWc.id, week: 41, date: '2026-07-19',
  homeClubId: ntArg.id, awayClubId: ntFra.id, homeScore: 3, awayScore: 2,
  homePenaltyScore: null, awayPenaltyScore: null, duration: 90, status: 'completed',
  homeLineup: { formation: '4-3-3', starters: ['player:messi'], bench: [], captainId: 'player:messi' },
  awayLineup: { formation: '4-3-3', starters: ['player:messi'], bench: [], captainId: 'player:messi' },
  homeCoachId: coachArg.id, awayCoachId: coachFra.id, refereeId: referee.id,
  events: [],
  stats: {
    home: { possession: 54, shots: 14, shotsOnTarget: 7, corners: 5, fouls: 11, offsides: 2, yellowCards: 2, redCards: 0, xg: 2.3 },
    away: { possession: 46, shots: 11, shotsOnTarget: 5, corners: 4, fouls: 13, offsides: 1, yellowCards: 2, redCards: 0, xg: 1.7 },
  },
  playerRatings: { 'player:messi': 8.9 },
};

function seedStore() {
  const season: Season = {
    id: '2025-26', year: 2025, currentWeek: 34, phase: 'offseason', midseasonWeek: 0, offseasonWeek: 7,
    competitionClubs: { [compWc.id]: [ntArg.id, ntFra.id] }, continentalStages: {},
    fixtures: [fixture], standings: {}, matches: { [match.id]: match },
    transfers: [], freeAgentPlayerIds: [], freeAgentStaffIds: [],
  };
  const career: GameState = {
    schemaVersion: 1, seed: 'intl-views', createdAt: '2025-08-01T00:00:00Z', updatedAt: '2025-08-01T00:00:00Z',
    countries: { [countryArg.id]: countryArg, [countryFra.id]: countryFra },
    competitions: { [compWc.id]: compWc },
    clubs: {},
    nationalTeams: { [ntArg.id]: ntArg, [ntFra.id]: ntFra },
    players: { [playerMessi.id]: playerMessi },
    staff: { [coachArg.id]: coachArg, [coachFra.id]: coachFra },
    referees: { [referee.id]: referee },
    seasons: [season], currentSeasonId: season.id,
  };
  useCareerStore.setState({ career, status: 'ready' });
}

describe('International integration in MatchPage, PlayerPage, StaffMemberPage', () => {
  it('renders MatchPage for a World Cup match with FlagCDN logos and /national-teams links', () => {
    seedStore();
    render(
      <MemoryRouter initialEntries={['/matches/match:wc-final']}>
        <Routes>
          <Route path="/matches/:matchId" element={<MatchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Argentina vs France/i)).toBeInTheDocument();
    const argLinks = screen.getAllByRole('link', { name: /Argentina/i });
    expect(argLinks.some((a) => a.getAttribute('href') === '/national-teams/nt:senior:country:arg')).toBe(true);
    const imgs = screen.getAllByRole('img');
    expect(imgs.some((img) => img.getAttribute('src')?.includes('flagcdn.com'))).toBe(true);
  });

  it('shows international caps, goals, and assists on PlayerPage', () => {
    seedStore();
    render(
      <MemoryRouter initialEntries={['/players/player:messi']}>
        <Routes>
          <Route path="/players/:playerId" element={<PlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/International career/i)).toBeInTheDocument();
    expect(screen.getByText('112')).toBeInTheDocument();
    expect(screen.getAllByText('68').length).toBeGreaterThanOrEqual(1);
  });

  it('shows current National Team link on StaffMemberPage', () => {
    seedStore();
    render(
      <MemoryRouter initialEntries={['/staff/staff:arg-head']}>
        <Routes>
          <Route path="/staff/:staffId" element={<StaffMemberPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const ntLinks = screen.getAllByRole('link', { name: /Argentina/i });
    expect(ntLinks.length).toBeGreaterThanOrEqual(2);
    expect(ntLinks.every((link) => link.getAttribute('href') === '/national-teams/nt:senior:country:arg')).toBe(true);
  });

  it('renders the national team flag for every player in an international lineup while keeping a foreign coach flag', () => {
    seedStore();
    const state = useCareerStore.getState().career!;
    const countryTha: Country = {
      id: 'country:tha', name: 'Thailand', code: 'th', flagCode: 'th', confederation: 'AFC', strength: 2, fifaRank: 100,
    };
    const countryBra: Country = {
      id: 'country:bra', name: 'Brazil', code: 'br', flagCode: 'br', confederation: 'CONMEBOL', strength: 5, fifaRank: 5,
    };
    const countryJpn: Country = {
      id: 'country:jpn', name: 'Japan', code: 'jp', flagCode: 'jp', confederation: 'AFC', strength: 4, fifaRank: 18,
    };
    const ntTha: NationalTeam = {
      id: 'nt:senior:country:tha', countryId: countryTha.id, tier: 'senior', active: true,
      fifaPoints: 1200, fifaRank: 100, previousFifaRank: 100, strengthTier: 'average',
      headCoachId: 'staff:tha-head', assistantCoachId: null,
      squadPlayerIds: ['player:tha-nat', 'player:tha-bench', 'player:tha-abs'],
      form: [], honors: [],
    };
    const foreignCoach: Staff = {
      ...coachArg,
      id: 'staff:tha-head',
      nationalTeamId: ntTha.id,
      firstName: 'Masatada', lastName: 'Ishii', displayName: 'M. Ishii', fullName: 'Masatada Ishii',
      nationalityId: countryJpn.id,
    };
    const starter: Player = {
      ...playerMessi,
      id: 'player:tha-nat',
      displayName: 'C. Silva',
      nationalityId: countryBra.id,
      secondNationalityId: countryTha.id,
      birthCountryId: countryBra.id,
    };
    const benchPlayer: Player = {
      ...playerMessi,
      id: 'player:tha-bench',
      displayName: 'K. Tanaka',
      nationalityId: countryJpn.id,
      birthCountryId: countryJpn.id,
    };
    const absentPlayer: Player = {
      ...playerMessi,
      id: 'player:tha-abs',
      displayName: 'L. Costa',
      nationalityId: countryBra.id,
      birthCountryId: countryBra.id,
    };
    const thaMatch: Match = {
      ...match,
      id: 'match:tha-friendly',
      homeClubId: ntTha.id,
      awayClubId: ntFra.id,
      homeCoachId: foreignCoach.id,
      homeLineup: {
        formation: '4-3-3',
        starters: [starter.id],
        bench: [benchPlayer.id],
        captainId: starter.id,
        absences: [{ playerId: absentPlayer.id, reason: 'injured', detail: 'Hamstring (2w)' }],
      },
      playerRatings: { [starter.id]: 7.4, [benchPlayer.id]: 6.8 },
    };

    const nextSeason = {
      ...state.seasons[0],
      matches: { ...state.seasons[0].matches, [thaMatch.id]: thaMatch },
    };
    useCareerStore.setState({
      career: {
        ...state,
        countries: { ...state.countries, [countryTha.id]: countryTha, [countryBra.id]: countryBra, [countryJpn.id]: countryJpn },
        nationalTeams: { ...state.nationalTeams, [ntTha.id]: ntTha },
        players: { ...state.players, [starter.id]: starter, [benchPlayer.id]: benchPlayer, [absentPlayer.id]: absentPlayer },
        staff: { ...state.staff, [foreignCoach.id]: foreignCoach },
        seasons: [nextSeason],
      },
    });

    render(
      <MemoryRouter initialEntries={[`/matches/${thaMatch.id}`]}>
        <Routes>
          <Route path="/matches/:matchId" element={<MatchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Lineups' }));

    for (const name of ['C. Silva', 'K. Tanaka', 'L. Costa']) {
      const row = screen.getByRole('link', { name }).closest('li')!;
      expect(within(row).getByRole('img', { name: 'Thailand' })).toBeInTheDocument();
    }

    const coachRow = screen.getByRole('link', { name: 'M. Ishii' }).parentElement!;
    expect(within(coachRow).getByRole('img', { name: 'Japan' })).toBeInTheDocument();
  });
});
