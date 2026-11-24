import { describe, expect, it } from 'vitest';
import { assertReferentialIntegrity } from '../domain/schema';
import { getClubStrength } from '../domain/clubs';
import type {
  Club,
  ClubId,
  Competition,
  CompetitionId,
  Country,
  Fixture,
  GameState,
  Match,
  Player,
  Season,
  Staff,
  Transfer,
} from '../domain/types';
import {
  assertWorldReadyForNextSeason,
  createClub,
  createLeague,
  deleteClub,
  deleteClubs,
  deleteLeague,
  getWorldReadiness,
  suggestLeagueTier,
  updateClub,
  updateLeague,
} from './editor';
import { createNewGame } from './generation/world';

function makeCountry(id: string, name: string): Country {
  return {
    id,
    name,
    code: name.slice(0, 3).toUpperCase(),
    flagCode: id,
    confederation: 'UEFA',
    strength: 3,
  };
}

function makeLeague(
  id: CompetitionId,
  countryId: string,
  tier: 1 | 2 | 3,
  teamCount = 0,
  extra: Partial<Competition> = {},
): Competition {
  return {
    id,
    name: `${countryId} Tier ${tier}`,
    shortName: `${countryId} T${tier}`,
    type: 'league',
    countryId,
    tier,
    logo: null,
    teamCount,
    format: 'double_round_robin',
    ...extra,
  };
}

function makeClub(
  id: ClubId,
  countryId: string,
  competitionId: CompetitionId,
  tier: 1 | 2 | 3,
  reputation = 65,
  extra: Partial<Club> = {},
): Club {
  return {
    id,
    name: `Club ${id}`,
    shortName: `C${id}`,
    countryId,
    city: 'City',
    stadium: 'Stadium',
    capacity: 15_000,
    founded: 2000,
    colors: { primary: '#111111', secondary: '#ffffff' },
    logo: null,
    reputation,
    transferBudget: 10_000_000,
    wageBudget: 20_000_000,
    competitionId,
    tier,
    promotionHistory: [],
    ...extra,
  };
}

function makePlayer(id: string, clubId: ClubId | null, extra: Partial<Player> = {}): Player {
  return {
    id,
    clubId,
    squad: 'senior',
    retired: false,
    firstName: 'Test',
    lastName: id,
    displayName: `Test ${id}`,
    fullName: `Test ${id}`,
    birthDate: '2000-01-01',
    nationalityId: 'country:eng',
    birthCountryId: 'country:eng',
    naturalized: false,
    position: 'CM',
    secondaryPositions: [],
    foot: 'right',
    heightCm: 180,
    weightKg: 75,
    attributes: {
      pace: 65,
      shooting: 65,
      passing: 65,
      dribbling: 65,
      defending: 65,
      physical: 65,
      goalkeeping: 10,
      potential: 75,
    },
    value: 1_000_000,
    salary: 500_000,
    contractUntilSeason: 2027,
    form: 70,
    morale: 70,
    fitness: 100,
    injuryProneness: 10,
    discipline: 80,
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
    clubHistory: clubId ? [{ seasonId: '2025-26', clubId, appearances: 1, goals: 0, assists: 0 }] : [],
    transferHistory: [],
    ...extra,
  };
}

function makeStaff(id: string, clubId: ClubId | null): Staff {
  return {
    id,
    clubId,
    retired: false,
    role: 'head_coach',
    firstName: 'Coach',
    lastName: id,
    displayName: `Coach ${id}`,
    fullName: `Coach ${id}`,
    birthDate: '1980-01-01',
    nationalityId: 'country:eng',
    attributes: { tactics: 65, motivation: 65, youth: 65, negotiation: 65 },
    preferredFormation: '4-3-3',
    style: 'balanced',
    salary: 200_000,
    contractUntilSeason: 2027,
    clubHistory: clubId ? [{ seasonId: '2025-26', clubId, role: 'head_coach' }] : [],
  };
}

function makeMinimalState(): GameState {
  const eng = makeCountry('country:eng', 'England');
  const prt = makeCountry('country:por', 'Portugal');
  const l1 = makeLeague('comp:eng-1', 'country:eng', 1, 4);
  const c1 = makeClub('club:eng-1', 'country:eng', 'comp:eng-1', 1, 85);
  const c2 = makeClub('club:eng-2', 'country:eng', 'comp:eng-1', 1, 70);
  const c3 = makeClub('club:eng-3', 'country:eng', 'comp:eng-1', 1, 65);
  const c4 = makeClub('club:eng-4', 'country:eng', 'comp:eng-1', 1, 50);

  const season: Season = {
    id: '2025-26',
    year: 2025,
    currentWeek: 5,
    phase: 'regular',
    midseasonWeek: 0,
    offseasonWeek: 0,
    competitionClubs: {
      'comp:eng-1': ['club:eng-1', 'club:eng-2', 'club:eng-3', 'club:eng-4'],
    },
    continentalStages: {},
    fixtures: [],
    standings: {
      'comp:eng-1': [
        { competitionId: 'comp:eng-1', clubId: 'club:eng-1', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] },
        { competitionId: 'comp:eng-1', clubId: 'club:eng-2', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] },
        { competitionId: 'comp:eng-1', clubId: 'club:eng-3', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] },
        { competitionId: 'comp:eng-1', clubId: 'club:eng-4', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] },
      ],
    },
    matches: {},
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
  };

  return {
    schemaVersion: 1,
    seed: 'test-seed',
    createdAt: '2025-07-01T00:00:00.000Z',
    updatedAt: '2025-07-01T00:00:00.000Z',
    countries: { 'country:eng': eng, 'country:por': prt },
    competitions: { 'comp:eng-1': l1 },
    clubs: {
      'club:eng-1': c1,
      'club:eng-2': c2,
      'club:eng-3': c3,
      'club:eng-4': c4,
    },
    players: {},
    staff: {},
    referees: {},
    seasons: [season],
    currentSeasonId: '2025-26',
  };
}

describe('suggestLeagueTier', () => {
  it('returns first free tier: none -> 1, 1 -> 2, 1+2 -> 3, all -> null', () => {
    const state = makeMinimalState();
    expect(suggestLeagueTier(state, 'country:por')).toBe(1);
    expect(suggestLeagueTier(state, 'country:eng')).toBe(2);

    state.competitions['comp:eng-2'] = makeLeague('comp:eng-2', 'country:eng', 2, 0, { createdSeasonId: '2025-26' });
    state.seasons[0].competitionClubs['comp:eng-2'] = [];
    expect(suggestLeagueTier(state, 'country:eng')).toBe(3);

    state.competitions['comp:eng-3'] = makeLeague('comp:eng-3', 'country:eng', 3, 0, { createdSeasonId: '2025-26' });
    state.seasons[0].competitionClubs['comp:eng-3'] = [];
    expect(suggestLeagueTier(state, 'country:eng')).toBeNull();
  });
});

describe('createLeague', () => {
  it('generates custom ID, sets empty competitionClubs, createdSeasonId, and nextTeamCount', () => {
    const state = makeMinimalState();
    const created = createLeague(state, {
      name: 'Liga Portugal 2!',
      logo: 'data:image/png;base64,abc',
      countryId: 'country:por',
      tier: 2,
      teamCount: 18,
    });

    expect(created.id).toBe('competition:custom:liga-portugal-2-1');
    expect(created.shortName).toBe('Liga Portugal 2!');
    expect(created.type).toBe('league');
    expect(created.format).toBe('double_round_robin');
    expect(created.teamCount).toBe(0);
    expect(created.nextTeamCount).toBe(18);
    expect(created.createdSeasonId).toBe('2025-26');
    expect(state.seasons[0].competitionClubs[created.id]).toEqual([]);
    expect(state.seasons[0].standings[created.id]).toBeUndefined();

    const second = createLeague(state, {
      name: 'Liga Portugal 2!',
      logo: null,
      countryId: 'country:por',
      tier: 3,
      teamCount: 0,
    });
    expect(second.id).toBe('competition:custom:liga-portugal-2-2');
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });

  it('accepts 0, 3, 19, 24 and rejects 1, 2, 25 and occupied country/tier', () => {
    const state = makeMinimalState();
    expect(() =>
      createLeague(state, { name: 'Bad 1', logo: null, countryId: 'country:por', tier: 1, teamCount: 1 }),
    ).toThrow('Choose 0 (dormant) or 3–24 clubs.');
    expect(() =>
      createLeague(state, { name: 'Bad 2', logo: null, countryId: 'country:por', tier: 1, teamCount: 2 }),
    ).toThrow('Choose 0 (dormant) or 3–24 clubs.');
    expect(() =>
      createLeague(state, { name: 'Bad 25', logo: null, countryId: 'country:por', tier: 1, teamCount: 25 }),
    ).toThrow('Choose 0 (dormant) or 3–24 clubs.');
    expect(() =>
      createLeague(state, { name: 'Dup Tier', logo: null, countryId: 'country:eng', tier: 1, teamCount: 10 }),
    ).toThrow('This country already has a league in that division.');

    const l3 = createLeague(state, { name: 'Size 3', logo: null, countryId: 'country:por', tier: 1, teamCount: 3 });
    expect(l3.nextTeamCount).toBe(3);
    const l19 = createLeague(state, { name: 'Size 19', logo: null, countryId: 'country:por', tier: 2, teamCount: 19 });
    expect(l19.nextTeamCount).toBe(19);
    const l24 = createLeague(state, { name: 'Size 24', logo: null, countryId: 'country:por', tier: 3, teamCount: 24 });
    expect(l24.nextTeamCount).toBe(24);
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });
});

describe('createClub', () => {
  it('sets defaults per strength, generates senior/U19/staff without collisions, and leaves current season fixtures/standings untouched', () => {
    const state = makeMinimalState();
    const club = createClub(state, {
      name: 'FC Custom',
      logo: null,
      competitionId: 'comp:eng-1',
      strength: 'strong',
    });

    expect(club.id).toBe('club:custom:fc-custom-1');
    expect(club.shortName).toBe('FC Custom');
    expect(club.countryId).toBe('country:eng');
    expect(club.city).toBe('England');
    expect(club.stadium).toBe('FC Custom Stadium');
    expect(club.capacity).toBe(15_000);
    expect(club.founded).toBe(2025);
    expect(club.colors).toEqual({ primary: '#1F7A4D', secondary: '#FFFFFF' });
    expect(club.reputation).toBe(85);
    expect(club.transferBudget).toBe(80_000_000);
    expect(club.wageBudget).toBe(200_000_000);
    expect(club.tier).toBe(1);
    expect(club.strength).toBe('strong');

    const clubPlayers = Object.values(state.players).filter((p) => p.clubId === club.id);
    const senior = clubPlayers.filter((p) => p.squad !== 'u19');
    const u19 = clubPlayers.filter((p) => p.squad === 'u19');
    const clubStaff = Object.values(state.staff).filter((s) => s.clubId === club.id);
    expect(senior.length).toBeGreaterThan(15);
    expect(u19.length).toBeGreaterThan(5);
    expect(clubStaff.length).toBe(2);

    // Not added to current season's competitionClubs or standings
    expect(state.seasons[0].competitionClubs['comp:eng-1']).not.toContain(club.id);
    expect(state.seasons[0].standings['comp:eng-1'].some((r) => r.clubId === club.id)).toBe(false);
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });

  it('enforces tier strength constraints', () => {
    const state = makeMinimalState();
    const tier2 = createLeague(state, { name: 'Eng 2', logo: null, countryId: 'country:eng', tier: 2, teamCount: 4 });
    const tier3 = createLeague(state, { name: 'Eng 3', logo: null, countryId: 'country:eng', tier: 3, teamCount: 4 });

    expect(() =>
      createClub(state, { name: 'Too Strong 2', logo: null, competitionId: tier2.id, strength: 'strong' }),
    ).toThrow();
    expect(() =>
      createClub(state, { name: 'Too Strong 3', logo: null, competitionId: tier3.id, strength: 'average' }),
    ).toThrow();

    const weakClub = createClub(state, { name: 'Weak 3', logo: null, competitionId: tier3.id, strength: 'weak' });
    expect(weakClub.reputation).toBe(45);
    expect(weakClub.transferBudget).toBe(3_000_000);
    expect(weakClub.wageBudget).toBe(8_000_000);
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });
});

describe('updateLeague & updateClub', () => {
  it('updateLeague updates name/logo immediately, sets nextTeamCount, rejects occupied tier, and downgrades current + inbound clubs', () => {
    const state = makeMinimalState();
    const tier2 = createLeague(state, { name: 'Eng 2', logo: null, countryId: 'country:eng', tier: 2, teamCount: 4 });
    const tier3 = createLeague(state, { name: 'Eng 3', logo: null, countryId: 'country:eng', tier: 3, teamCount: 4 });

    // Inbound club moving from tier2 to tier3? No, let's have a club in prt tier 1 moving to eng tier 1
    const prt1 = createLeague(state, { name: 'Prt 1', logo: null, countryId: 'country:por', tier: 1, teamCount: 4 });
    const inbound = createClub(state, { name: 'Inbound Strong', logo: null, competitionId: prt1.id, strength: 'strong' });
    updateClub(state, inbound.id, { competitionId: 'comp:eng-1' });
    expect(inbound.nextCompetitionId).toBe('comp:eng-1');

    // Reject occupied tier
    expect(() => updateLeague(state, 'comp:eng-1', { tier: 2 })).toThrow(
      'This country already has a league in that division.',
    );

    // Delete tier2 so tier 2 is free, then move comp:eng-1 to tier 2
    deleteLeague(state, tier2.id);
    const updated = updateLeague(state, 'comp:eng-1', {
      name: 'Eng Championship',
      logo: 'new-logo',
      tier: 2,
      teamCount: 18,
    });
    expect(updated.name).toBe('Eng Championship');
    expect(updated.shortName).toBe('Eng Championship');
    expect(updated.logo).toBe('new-logo');
    expect(updated.teamCount).toBe(4);
    expect(updated.nextTeamCount).toBe(18);
    expect(updated.tier).toBe(2);

    // Current member club:eng-1 (was rep 85 -> strong) downgraded to average
    expect(state.clubs['club:eng-1'].tier).toBe(2);
    expect(state.clubs['club:eng-1'].strength).toBe('average');
    expect(state.clubs['club:eng-1'].reputation).toBe(79);
    // Weak club:eng-4 was NOT upgraded
    expect(getClubStrength(state.clubs['club:eng-4'])).toBe('weak');
    // Inbound club downgraded to average too
    expect(inbound.strength).toBe('average');
    expect(inbound.tier).toBe(1); // still in prt1 until rollover

    expect(tier3.id).toBeDefined();
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });

  it('updateClub applies name/logo immediately, stores nextCompetitionId, rejects illegal strength, and downgrades on move to lower tier', () => {
    const state = makeMinimalState();
    const tier2 = createLeague(state, { name: 'Eng 2', logo: null, countryId: 'country:eng', tier: 2, teamCount: 4 });

    const moved = updateClub(state, 'club:eng-1', {
      name: 'Renamed FC',
      logo: 'logo-1',
      competitionId: tier2.id,
    });
    expect(moved.name).toBe('Renamed FC');
    expect(moved.logo).toBe('logo-1');
    expect(moved.competitionId).toBe('comp:eng-1');
    expect(moved.nextCompetitionId).toBe(tier2.id);
    expect(moved.strength).toBe('average');

    // Reject illegal strength while pending move to tier 2
    expect(() => updateClub(state, 'club:eng-1', { strength: 'strong' })).toThrow();

    // Clearing move by setting competitionId back to current
    updateClub(state, 'club:eng-1', { competitionId: 'comp:eng-1' });
    expect(moved.nextCompetitionId).toBeUndefined();
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });
});

describe('deleteClubs & deleteClub', () => {
  it('frees players/staff, cleans clubHistory, nulls transfers, recomputes league standings from remaining regular fixtures, cancels unfinished cup, and updates teamCount without touching nextTeamCount', () => {
    const state = makeMinimalState();
    state.competitions['comp:eng-1'].nextTeamCount = 4;
    state.competitions['comp:eng-cup'] = {
      id: 'comp:eng-cup',
      name: 'FA Cup',
      shortName: 'FAC',
      type: 'domestic_cup',
      countryId: 'country:eng',
      tier: null,
      logo: null,
      teamCount: 4,
      format: 'domestic_knockout',
    };

    const p1 = makePlayer('p1', 'club:eng-1');
    const s1 = makeStaff('s1', 'club:eng-1');
    const s2 = makeStaff('s2', 'club:eng-2');
    state.players[p1.id] = p1;
    state.staff[s1.id] = s1;
    state.staff[s2.id] = s2;
    state.referees['ref:1'] = {
      id: 'ref:1',
      firstName: 'Ref',
      lastName: 'One',
      displayName: 'Ref One',
      fullName: 'Ref One',
      birthDate: '1980-01-01',
      nationalityId: 'country:eng',
      strictness: 50,
      consistency: 50,
      matches: 0,
      yellowCards: 0,
      redCards: 0,
      penalties: 0,
    };

    const makeMatch = (id: string, fixtureId: string, home: string, away: string, hg: number, ag: number): Match => ({
      id,
      fixtureId,
      competitionId: 'comp:eng-1',
      week: 1,
      date: '2025-08-10',
      homeClubId: home,
      awayClubId: away,
      homeScore: hg,
      awayScore: ag,
      homePenaltyScore: null,
      awayPenaltyScore: null,
      duration: 90,
      status: 'completed',
      homeLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'p1' },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'p1' },
      homeCoachId: 's1',
      awayCoachId: 's2',
      refereeId: 'ref:1',
      events: [],
      stats: {
        home: { possession: 50, shots: 10, shotsOnTarget: 4, corners: 5, fouls: 10, offsides: 1, yellowCards: 1, redCards: 0, xg: 1.5 },
        away: { possession: 50, shots: 8, shotsOnTarget: 3, corners: 3, fouls: 12, offsides: 2, yellowCards: 2, redCards: 0, xg: 1.0 },
      },
      playerRatings: {},
    });

    const f1: Fixture = {
      id: 'fix:1',
      seasonId: '2025-26',
      competitionId: 'comp:eng-1',
      week: 1,
      round: 1,
      date: '2025-08-10',
      homeClubId: 'club:eng-1',
      awayClubId: 'club:eng-2',
      status: 'completed',
      homeScore: 2,
      awayScore: 0,
      matchId: 'match:1',
      stage: null,
      leg: null,
    };
    const f2: Fixture = {
      id: 'fix:2',
      seasonId: '2025-26',
      competitionId: 'comp:eng-1',
      week: 2,
      round: 2,
      date: '2025-08-17',
      homeClubId: 'club:eng-2',
      awayClubId: 'club:eng-3',
      status: 'completed',
      homeScore: 1,
      awayScore: 1,
      matchId: 'match:2',
      stage: null,
      leg: null,
    };
    const cupFix: Fixture = {
      id: 'fix:cup-1',
      seasonId: '2025-26',
      competitionId: 'comp:eng-cup',
      week: 3,
      round: 1,
      date: '2025-08-24',
      homeClubId: 'club:eng-1',
      awayClubId: 'club:eng-2',
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'round_of_16',
      leg: null,
    };

    const season = state.seasons[0];
    season.fixtures = [f1, f2, cupFix];
    season.matches = {
      'match:1': makeMatch('match:1', 'fix:1', 'club:eng-1', 'club:eng-2', 2, 0),
      'match:2': makeMatch('match:2', 'fix:2', 'club:eng-2', 'club:eng-3', 1, 1),
    };
    season.competitionClubs['comp:eng-cup'] = ['club:eng-1', 'club:eng-2', 'club:eng-3', 'club:eng-4'];
    const transfer: Transfer = {
      id: 'tr:1',
      seasonId: '2025-26',
      type: 'player',
      window: 'offseason',
      week: 0,
      playerId: 'p1',
      fromClubId: 'club:eng-2',
      toClubId: 'club:eng-1',
      fee: 500_000,
      salary: 500_000,
    };
    season.transfers.push(transfer);
    p1.transferHistory.push({
      transferId: 'tr:1',
      seasonId: '2025-26',
      fromClubId: 'club:eng-2',
      toClubId: 'club:eng-1',
      fee: 500_000,
    });

    deleteClub(state, 'club:eng-1');

    expect(state.clubs['club:eng-1']).toBeUndefined();
    expect(p1.clubId).toBeNull();
    expect(p1.clubHistory).toEqual([]);
    expect(s1.clubId).toBeNull();
    expect(s1.clubHistory).toEqual([]);
    expect(season.freeAgentPlayerIds).toContain('p1');
    expect(season.freeAgentStaffIds).toContain('s1');
    expect(transfer.toClubId).toBeNull();
    expect(p1.transferHistory[0].toClubId).toBeNull();

    // League standings recomputed from remaining completed regular fixture (f2: eng-2 1-1 eng-3)
    const eng2Row = season.standings['comp:eng-1'].find((r) => r.clubId === 'club:eng-2');
    expect(eng2Row).toMatchObject({ played: 1, drawn: 1, lost: 0, points: 1, goalsFor: 1, goalsAgainst: 1 });
    expect(season.matches['match:1']).toBeUndefined();
    expect(season.fixtures.some((f) => f.id === 'fix:1')).toBe(false);

    // Unfinished cup canceled
    expect(season.competitionClubs['comp:eng-cup']).toBeUndefined();
    expect(season.fixtures.some((f) => f.competitionId === 'comp:eng-cup')).toBe(false);

    // League teamCount recomputed, nextTeamCount untouched
    expect(state.competitions['comp:eng-1'].teamCount).toBe(3);
    expect(state.competitions['comp:eng-1'].nextTeamCount).toBe(4);
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });

  it('deleteClubs handles empty set without error', () => {
    const state = makeMinimalState();
    deleteClubs(state, new Set());
    expect(Object.keys(state.clubs)).toHaveLength(4);
  });
});

describe('deleteLeague', () => {
  it('cascades current members, cancels pending inbound moves, and cleans up competition records', () => {
    const state = makeMinimalState();
    const prt1 = createLeague(state, { name: 'Prt 1', logo: null, countryId: 'country:por', tier: 1, teamCount: 3 });
    const inbound = createClub(state, { name: 'Inbound', logo: null, competitionId: prt1.id, strength: 'average' });
    updateClub(state, inbound.id, { competitionId: 'comp:eng-1' });
    inbound.promotionHistory.push({
      seasonId: '2025-26',
      fromCompetitionId: 'comp:eng-1',
      toCompetitionId: prt1.id,
      type: 'promoted',
    });

    deleteLeague(state, 'comp:eng-1');

    expect(state.competitions['comp:eng-1']).toBeUndefined();
    expect(state.clubs['club:eng-1']).toBeUndefined();
    expect(state.clubs[inbound.id]).toBeDefined();
    expect(state.clubs[inbound.id].nextCompetitionId).toBeUndefined();
    expect(state.clubs[inbound.id].promotionHistory).toEqual([]);
    expect(state.seasons[0].competitionClubs['comp:eng-1']).toBeUndefined();
    expect(state.seasons[0].standings['comp:eng-1']).toBeUndefined();
    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });
});

describe('getWorldReadiness & assertWorldReadyForNextSeason', () => {
  it('allows 0 (warning) and 19 clubs, and errors on mismatch, 1 club, 25 clubs, illegal strength, and duplicate tier', () => {
    const state = makeMinimalState();
    const dormant = createLeague(state, { name: 'Dormant', logo: null, countryId: 'country:por', tier: 1, teamCount: 0 });

    // Dormant produces warning, not error
    const issues = getWorldReadiness(state);
    expect(issues).toEqual([
      expect.objectContaining({ severity: 'warning', competitionId: dormant.id }),
    ]);
    expect(() => assertWorldReadyForNextSeason(state)).not.toThrow();

    // Target mismatch
    state.competitions['comp:eng-1'].nextTeamCount = 19;
    expect(() => assertWorldReadyForNextSeason(state)).toThrow(/target 19/);
    delete state.competitions['comp:eng-1'].nextTeamCount;

    // 1 club without target
    deleteClubs(state, new Set(['club:eng-2', 'club:eng-3', 'club:eng-4']));
    expect(() => assertWorldReadyForNextSeason(state)).toThrow(/1 club/);

    // 25 clubs without target
    for (let i = 2; i <= 25; i++) {
      state.clubs[`club:eng-${i}`] = makeClub(`club:eng-${i}`, 'country:eng', 'comp:eng-1', 1);
    }
    expect(() => assertWorldReadyForNextSeason(state)).toThrow(/25 club/);

    // 19 clubs is valid
    for (let i = 20; i <= 25; i++) {
      delete state.clubs[`club:eng-${i}`];
    }
    expect(() => assertWorldReadyForNextSeason(state)).not.toThrow();

    // Illegal explicit strength
    state.clubs['club:eng-1'].tier = 2;
    state.clubs['club:eng-1'].strength = 'strong';
    expect(() => assertWorldReadyForNextSeason(state)).toThrow(/strong/i);
    state.clubs['club:eng-1'].tier = 1;
    delete state.clubs['club:eng-1'].strength;

    // Duplicate tier
    state.competitions['comp:eng-dup'] = makeLeague('comp:eng-dup', 'country:eng', 1, 0);
    expect(() => assertWorldReadyForNextSeason(state)).toThrow(/tier 1/i);
  });
});

describe('editor smoke test on full createNewGame world', () => {
  it('creates a league + club, edits, deletes a club, and passes referential integrity', () => {
    const state = createNewGame('editor-smoke');
    const tier = suggestLeagueTier(state, 'country:aut');
    expect(tier).toBe(2);

    const newLeague = createLeague(state, {
      name: '2. Liga',
      logo: null,
      countryId: 'country:aut',
      tier: 2,
      teamCount: 3,
    });
    const newClub = createClub(state, {
      name: 'Sporting B',
      logo: null,
      competitionId: newLeague.id,
      strength: 'average',
    });
    expect(state.clubs[newClub.id]).toBeDefined();

    // Delete one seeded club
    const seededClubId = Object.keys(state.clubs).find((id) => !id.startsWith('club:custom:'))!;
    deleteClub(state, seededClubId);

    expect(() => assertReferentialIntegrity(state)).not.toThrow();
  });
});
