import type {
  Club,
  Competition,
  Country,
  Fixture,
  GameState,
  Match,
  Player,
  PlayerId,
  Referee,
  Season,
  Staff,
  Standing,
} from '../domain/types';

export function makeCountry(overrides?: Partial<Country>): Country {
  return {
    id: 'country:eng',
    name: 'England',
    code: 'ENG',
    flagCode: 'gb-eng',
    confederation: 'UEFA',
    strength: 5,
    ...overrides,
  };
}

export function makeCompetition(overrides?: Partial<Competition>): Competition {
  return {
    id: 'competition:eng-premier-league',
    name: 'Premier League',
    shortName: 'EPL',
    type: 'league',
    countryId: 'country:eng',
    tier: 1,
    logo: null,
    teamCount: 20,
    format: 'double_round_robin',
    ...overrides,
  };
}

export function makeClub(overrides?: Partial<Club>): Club {
  return {
    id: 'club:eng-arsenal',
    name: 'Arsenal',
    shortName: 'Arsenal',
    countryId: 'country:eng',
    city: 'London',
    stadium: 'Emirates Stadium',
    capacity: 60_704,
    founded: 1886,
    colors: { primary: '#EF0107', secondary: '#FFFFFF' },
    logo: null,
    reputation: 85,
    transferBudget: 90_000_000,
    wageBudget: 4_000_000,
    competitionId: 'competition:eng-premier-league',
    tier: 1,
    promotionHistory: [],
    ...overrides,
  };
}

export function makePlayer(overrides?: Partial<Player>): Player {
  return {
    id: 'player:eng-001',
    clubId: 'club:eng-arsenal',
    retired: false,
    firstName: 'Sam',
    lastName: 'Green',
    displayName: 'Sam Green',
    fullName: 'Sam Green',
    birthDate: '2001-04-18',
    nationalityId: 'country:eng',
    birthCountryId: 'country:eng',
    naturalized: false,
    position: 'ST',
    secondaryPositions: [],
    foot: 'right',
    heightCm: 182,
    weightKg: 76,
    attributes: {
      pace: 80,
      shooting: 82,
      passing: 75,
      dribbling: 78,
      defending: 40,
      physical: 74,
      goalkeeping: 15,
      potential: 86,
    },
    value: 45_000_000,
    salary: 90_000,
    contractUntilSeason: 2028,
    form: 0.5,
    morale: 0.75,
    fitness: 1,
    injuryProneness: 0.1,
    discipline: 0.9,
    injury: null,
    injuryHistory: [],
    suspensionMatches: 0,
    seasonStats: {
      appearances: 0,
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      minutes: 0,
      ratingSum: 0,
    },
    clubHistory: [],
    transferHistory: [],
    ...overrides,
  };
}

export function makeStaff(overrides?: Partial<Staff>): Staff {
  return {
    id: 'staff:eng-001',
    clubId: 'club:eng-arsenal',
    retired: false,
    role: 'head_coach',
    firstName: 'Alex',
    lastName: 'Morgan',
    displayName: 'Alex Morgan',
    fullName: 'Alex Morgan',
    birthDate: '1975-09-12',
    nationalityId: 'country:eng',
    attributes: { tactics: 82, motivation: 80, youth: 70, negotiation: 75 },
    preferredFormation: '4-3-3',
    style: 'balanced',
    salary: 2_000_000,
    contractUntilSeason: 2028,
    clubHistory: [],
    ...overrides,
  };
}

export function makeReferee(overrides?: Partial<Referee>): Referee {
  return {
    id: 'referee:eng-001',
    firstName: 'Mark',
    lastName: 'Cole',
    displayName: 'Mark Cole',
    fullName: 'Mark Cole',
    birthDate: '1980-02-03',
    nationalityId: 'country:eng',
    strictness: 0.6,
    consistency: 0.7,
    matches: 0,
    yellowCards: 0,
    redCards: 0,
    penalties: 0,
    ...overrides,
  };
}

export function makeStanding(overrides?: Partial<Standing>): Standing {
  return {
    competitionId: 'competition:eng-premier-league',
    clubId: 'club:eng-arsenal',
    played: 10,
    won: 6,
    drawn: 2,
    lost: 2,
    goalsFor: 18,
    goalsAgainst: 10,
    points: 20,
    form: ['W', 'W', 'D', 'L', 'W'],
    ...overrides,
  };
}

export function makeFixture(overrides?: Partial<Fixture>): Fixture {
  return {
    id: 'fixture:season-2025-26-w01-club-eng-arsenal-club-eng-chelsea',
    seasonId: 'season:2025-26',
    competitionId: 'competition:eng-premier-league',
    week: 1,
    round: 1,
    date: '2025-08-16',
    homeClubId: 'club:eng-arsenal',
    awayClubId: 'club:eng-chelsea',
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: null,
    leg: null,
    ...overrides,
  };
}

export function makeMatch(overrides?: Partial<Match>): Match {
  const starters: PlayerId[] = Array.from(
    { length: 11 },
    (_, i) => `player:eng-${String(i + 1).padStart(3, '0')}`,
  );

  return {
    id: 'match:season-2025-26-fixture-0001',
    fixtureId: 'fixture:season-2025-26-w01-club-eng-arsenal-club-eng-chelsea',
    competitionId: 'competition:eng-premier-league',
    week: 1,
    date: '2025-08-16',
    homeClubId: 'club:eng-arsenal',
    awayClubId: 'club:eng-chelsea',
    homeScore: 2,
    awayScore: 1,
    homePenaltyScore: null,
    awayPenaltyScore: null,
    duration: 90,
    status: 'completed',
    homeLineup: {
      formation: '4-3-3',
      starters,
      bench: [],
      captainId: 'player:eng-001',
    },
    awayLineup: {
      formation: '4-2-3-1',
      starters,
      bench: [],
      captainId: 'player:eng-001',
    },
    homeCoachId: 'staff:eng-001',
    awayCoachId: 'staff:eng-001',
    refereeId: 'referee:eng-001',
    events: [],
    stats: {
      home: {
        possession: 55,
        shots: 14,
        shotsOnTarget: 6,
        corners: 5,
        fouls: 9,
        offsides: 2,
        yellowCards: 1,
        redCards: 0,
        xg: 1.8,
      },
      away: {
        possession: 45,
        shots: 10,
        shotsOnTarget: 4,
        corners: 3,
        fouls: 12,
        offsides: 1,
        yellowCards: 2,
        redCards: 0,
        xg: 1.1,
      },
    },
    playerRatings: { 'player:eng-001': 7.4 },
    ...overrides,
  };
}

export function makeSeason(overrides?: Partial<Season>): Season {
  const competitionId = 'competition:eng-premier-league';

  return {
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    phase: 'regular',
    midseasonWeek: 0,
    offseasonWeek: 0,
    competitionClubs: { [competitionId]: ['club:eng-arsenal'] },
    continentalStages: {},
    fixtures: [makeFixture()],
    standings: { [competitionId]: [makeStanding()] },
    matches: {},
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
    ...overrides,
  };
}

export function makeGameState(overrides?: Partial<GameState>): GameState {
  const country = makeCountry();
  const competition = makeCompetition();
  const club = makeClub();
  const player = makePlayer();
  const staff = makeStaff();
  const referee = makeReferee();
  const season = makeSeason();

  return {
    schemaVersion: 1,
    seed: 'test-seed',
    createdAt: '2026-07-01T00:00:00.000Z',
    updatedAt: '2026-07-01T00:00:00.000Z',
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: { [staff.id]: staff },
    referees: { [referee.id]: referee },
    seasons: [season],
    currentSeasonId: season.id,
    ...overrides,
  };
}
