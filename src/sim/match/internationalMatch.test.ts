import { describe, expect, it } from 'vitest';
import type {
  Club,
  Competition,
  Country,
  Fixture,
  GameState,
  Lineup,
  NationalTeam,
  Player,
  Position,
  Referee,
  Season,
  Staff,
} from '../../domain/types';
import { createRng } from '../rng';
import { applyMatchResult } from '../season/apply';
import { simulateMatch } from './engine';
import { calculateTeamStrength } from './strength';
import { loadCountries } from '../../data/seedData';
import { makeCompetition, makeFixture, makeGameState, makeReferee } from '../../test/fixtures';
import { simulateFixture } from '../season/advance';

function makePlayer(id: string, nationalityId: string, position: Position, fitness = 90): Player {
  return {
    id,
    clubId: 'club:x',
    squad: 'senior',
    retired: false,
    firstName: 'P',
    lastName: id,
    displayName: `P. ${id}`,
    fullName: `P ${id}`,
    birthDate: '2000-01-01',
    nationalityId,
    birthCountryId: nationalityId,
    naturalized: false,
    position,
    secondaryPositions: [],
    foot: 'right',
    heightCm: 180,
    weightKg: 75,
    attributes: {
      pace: 78, shooting: 78, passing: 78, dribbling: 78, defending: 78, physical: 78,
      goalkeeping: position === 'GK' ? 78 : 20, potential: 82,
    },
    value: 1_000_000,
    salary: 50_000,
    contractUntilSeason: 2028,
    form: 7,
    morale: 75,
    fitness,
    injuryProneness: 10,
    discipline: 80,
    injury: null,
    injuryHistory: [],
    suspensionMatches: 0,
    seasonStats: {
      appearances: 5,
      goals: 1,
      assists: 1,
      yellowCards: 0,
      redCards: 0,
      minutes: 450,
      ratingSum: 35,
    },
    clubHistory: [],
    transferHistory: [],
  };
}

function makeSquad(prefix: string, countryId: string, fitness = 90): Player[] {
  const positions: Position[] = [
    'GK', 'GK',
    'CB', 'CB', 'CB', 'LB', 'RB', 'LB',
    'DM', 'CM', 'CM', 'AM', 'CM',
    'LW', 'RW', 'ST', 'ST', 'LW',
  ];
  return positions.map((pos, i) => makePlayer(`${prefix}:${i}`, countryId, pos, fitness));
}

function makeStaff(id: string, countryId: string, nationalTeamId: string): Staff {
  return {
    id,
    clubId: null,
    nationalTeamId,
    retired: false,
    role: 'head_coach',
    firstName: 'Coach',
    lastName: id,
    displayName: `C. ${id}`,
    fullName: `Coach ${id}`,
    birthDate: '1975-01-01',
    nationalityId: countryId,
    attributes: { tactics: 75, motivation: 75, youth: 70, negotiation: 70 },
    preferredFormation: '4-3-3',
    style: 'balanced',
    salary: 100_000,
    contractUntilSeason: 2028,
    clubHistory: [],
  };
}

describe('international match engine integration', () => {
  it.each(['senior', 'u20'] as const)('uses regional physique through the %s fixture path while keeping player quality decisive', (tier) => {
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const homeId = `nt:${tier}:country:sen`;
    const awayId = `nt:${tier}:country:ger`;
    const homeCoach = makeStaff('staff:home', 'country:sen', homeId);
    const awayCoach = makeStaff('staff:away', 'country:ger', awayId);
    const team = (id: string, countryId: string, strong: boolean): NationalTeam => ({
      id, countryId, tier, active: true, fifaPoints: strong ? 1800 : 1000,
      fifaRank: strong ? 10 : 150, previousFifaRank: strong ? 10 : 150,
      strengthTier: strong ? 'strong' : 'weak', headCoachId: strong ? homeCoach.id : awayCoach.id,
      assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    });
    const home = team(homeId, 'country:sen', true);
    const away = team(awayId, 'country:ger', false);
    const competition = makeCompetition({ id: 'competition:regional-test', type: 'international_friendly' });
    const fixture = makeFixture({ homeClubId: homeId, awayClubId: awayId, competitionId: competition.id,
      isInternational: true, isNeutralVenue: true, date: '2025-10-01' });
    const run = (seed: number, homeHeight: number, homeWeight: number) => {
      const squad = (prefix: string, country: string, ability: number, heightCm: number, weightKg: number) =>
        makeSquad(prefix, country, 95).map((p) => ({ ...p, heightCm, weightKg, birthDate: '2007-01-01',
          attributes: { pace: ability, shooting: ability, passing: ability, dribbling: ability,
            defending: ability, physical: ability, goalkeeping: p.position === 'GK' ? ability : 20, potential: 95 },
        }));
      const homePlayers = squad('home', home.countryId, 88, homeHeight, homeWeight);
      const awayPlayers = squad('away', away.countryId, 55, 190, 85);
      const state = makeGameState({ countries, clubs: {}, competitions: { [competition.id]: competition },
        players: Object.fromEntries([...homePlayers, ...awayPlayers].map((p) => [p.id, p])),
        staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
        referees: { 'referee:test': makeReferee({ id: 'referee:test' }) },
        nationalTeams: {
          [homeId]: { ...home, squadPlayerIds: homePlayers.map((p) => p.id) },
          [awayId]: { ...away, squadPlayerIds: awayPlayers.map((p) => p.id) },
        },
      });
      return simulateFixture(state, fixture, createRng(`regional-national-${seed}`)).match;
    };
    let wins = 0;
    let losses = 0;
    let physiqueChanges = 0;
    for (let seed = 0; seed < 60; seed += 1) {
      const small = run(seed, 170, 65);
      const tall = run(seed, 190, 85);
      if (small.homeScore > small.awayScore) wins += 1;
      if (small.homeScore < small.awayScore) losses += 1;
      if (small.homeScore !== tall.homeScore || small.awayScore !== tall.awayScore) physiqueChanges += 1;
    }
    expect(wins).toBeGreaterThan(losses * 2);
    expect(physiqueChanges).toBeGreaterThan(0);
  });
  it('applies FIFA strengthTier bonus and disables home advantage on neutral venues', () => {
    const squad = makeSquad('t', 'country:bra', 90);
    const players = Object.fromEntries(squad.map((p) => [p.id, p]));
    const lineup: Lineup = {
      formation: '4-3-3',
      starters: squad.slice(0, 11).map((p) => p.id),
      bench: squad.slice(11, 18).map((p) => p.id),
      captainId: squad[0].id,
    };
    const staff = [makeStaff('staff:bra', 'country:bra', 'nt:senior:country:bra')];

    const strongNeutral = calculateTeamStrength({
      lineup,
      players,
      staff,
      isHome: true,
      internationalContext: { strengthTier: 'strong', isNeutralVenue: true },
    });
    const avgNeutral = calculateTeamStrength({
      lineup,
      players,
      staff,
      isHome: true,
      internationalContext: { strengthTier: 'average', isNeutralVenue: true },
    });
    const weakNeutral = calculateTeamStrength({
      lineup,
      players,
      staff,
      isHome: true,
      internationalContext: { strengthTier: 'weak', isNeutralVenue: true },
    });
    const avgHome = calculateTeamStrength({
      lineup,
      players,
      staff,
      isHome: true,
      internationalContext: { strengthTier: 'average', isNeutralVenue: false },
    });

    expect(strongNeutral.overall).toBeGreaterThan(avgNeutral.overall + 2);
    expect(avgNeutral.overall).toBeGreaterThan(weakNeutral.overall + 2);
    expect(avgHome.overall).toBeGreaterThan(avgNeutral.overall);
  });

  it('records u20Caps, u20Goals, and u20Assists on U-20 matches without cap-tying players', () => {
    const homeId = 'nt:u20:country:bra';
    const awayId = 'nt:u20:country:arg';
    const homeSquad = makeSquad('bra-u20', 'country:bra');
    const awaySquad = makeSquad('arg-u20', 'country:arg');
    const scorer = homeSquad[15];
    const assister = homeSquad[10];
    const competition = makeCompetition({ id: 'competition:u20q-conmebol', type: 'international_u20', format: 'u20_qualifier' });
    const fixture = makeFixture({
      id: 'fixture:u20q:1',
      competitionId: competition.id,
      homeClubId: homeId,
      awayClubId: awayId,
      isInternational: true,
    });
    const state = makeGameState({
      competitions: { [competition.id]: competition },
      players: Object.fromEntries([...homeSquad, ...awaySquad].map((p) => [p.id, p])),
      referees: { 'ref:1': makeReferee({ id: 'ref:1' }) },
      nationalTeams: {
        [homeId]: {
          id: homeId, countryId: 'country:bra', tier: 'u20', active: true,
          fifaPoints: 1700, fifaRank: 5, previousFifaRank: 5, strengthTier: 'strong',
          headCoachId: null, assistantCoachId: null, squadPlayerIds: homeSquad.map((p) => p.id), form: [], honors: [],
        },
        [awayId]: {
          id: awayId, countryId: 'country:arg', tier: 'u20', active: true,
          fifaPoints: 1750, fifaRank: 1, previousFifaRank: 1, strengthTier: 'strong',
          headCoachId: null, assistantCoachId: null, squadPlayerIds: awaySquad.map((p) => p.id), form: [], honors: [],
        },
      },
    });
    state.seasons[0].fixtures = [fixture];

    applyMatchResult(state, fixture, {
      match: {
        id: 'match:u20q:1',
        fixtureId: fixture.id,
        competitionId: competition.id,
        week: 4,
        date: '2025-09-04',
        homeClubId: homeId,
        awayClubId: awayId,
        homeScore: 1,
        awayScore: 0,
        homePenaltyScore: null,
        awayPenaltyScore: null,
        duration: 90,
        status: 'completed',
        homeLineup: { formation: '4-3-3', starters: homeSquad.slice(0, 11).map((p) => p.id), bench: [scorer.id], captainId: homeSquad[0].id },
        awayLineup: { formation: '4-3-3', starters: awaySquad.slice(0, 11).map((p) => p.id), bench: [], captainId: awaySquad[0].id },
        homeCoachId: 'staff:1',
        awayCoachId: 'staff:2',
        refereeId: 'ref:1',
        events: [{ id: 'ev:1', minute: 42, type: 'goal', clubId: homeId, playerId: scorer.id, relatedPlayerId: assister.id }],
        stats: {
          home: { possession: 52, shots: 10, shotsOnTarget: 4, corners: 5, fouls: 9, offsides: 1, yellowCards: 1, redCards: 0, xg: 1.3 },
          away: { possession: 48, shots: 7, shotsOnTarget: 2, corners: 3, fouls: 10, offsides: 0, yellowCards: 1, redCards: 0, xg: 0.6 },
        },
        playerRatings: { [scorer.id]: 8.2, [assister.id]: 7.9, [awaySquad[0].id]: 6.5 },
      },
      playerUpdates: {},
      refereeUpdate: state.referees['ref:1'],
    });

    expect(state.players[scorer.id].u20Caps).toBe(1);
    expect(state.players[scorer.id].u20Goals).toBe(1);
    expect(state.players[scorer.id].u20Assists).toBe(0);
    expect(state.players[assister.id].u20Caps).toBe(1);
    expect(state.players[assister.id].u20Assists).toBe(1);
    expect(state.players[scorer.id].capTiedCountryId).toBeUndefined();
    expect(state.players[assister.id].capTiedCountryId).toBeUndefined();
  });

  it('isolates club seasonStats and updates international caps, cap-tying, form, and FIFA rankings', () => {
    const cHome: Country = {
      id: 'country:bra', name: 'Brazil', code: 'br', flagCode: 'br', confederation: 'CONMEBOL', strength: 5, fifaRank: 5,
    };
    const cAway: Country = {
      id: 'country:vie', name: 'Vietnam', code: 'vn', flagCode: 'vn', confederation: 'AFC', strength: 2, fifaRank: 112,
    };
    const homePlayers = makeSquad('bra', 'country:bra', 92);
    const awayPlayers = makeSquad('vie', 'country:vie', 85);
    const homeCoach = makeStaff('staff:bra-head', 'country:bra', 'nt:senior:country:bra');
    const awayCoach = makeStaff('staff:vie-head', 'country:vie', 'nt:senior:country:vie');
    const homeAssistant = { ...makeStaff('staff:bra-asst', 'country:bra', 'nt:senior:country:bra'), role: 'assistant' as const };
    const awayAssistant = { ...makeStaff('staff:vie-asst', 'country:vie', 'nt:senior:country:vie'), role: 'assistant' as const };
    const referee: Referee = {
      id: 'ref:1', firstName: 'Ref', lastName: 'One', displayName: 'R. One', fullName: 'Ref One',
      birthDate: '1980-01-01', nationalityId: 'country:eng', strictness: 50, consistency: 80,
      matches: 0, yellowCards: 0, redCards: 0, penalties: 0,
    };

    const ntHome: NationalTeam = {
      id: 'nt:senior:country:bra', countryId: 'country:bra', tier: 'senior', active: true,
      fifaPoints: 1750, fifaRank: 5, previousFifaRank: 5, strengthTier: 'strong',
      headCoachId: homeCoach.id, assistantCoachId: null,
      squadPlayerIds: homePlayers.map((p) => p.id), form: [], honors: [],
    };
    const ntAway: NationalTeam = {
      id: 'nt:senior:country:vie', countryId: 'country:vie', tier: 'senior', active: true,
      fifaPoints: 1165, fifaRank: 112, previousFifaRank: 112, strengthTier: 'weak',
      headCoachId: awayCoach.id, assistantCoachId: null,
      squadPlayerIds: awayPlayers.map((p) => p.id), form: [], honors: [],
    };

    const comp: Competition = {
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'World Cup',
      type: 'international_tournament',
      countryId: null,
      tier: 1,
      logo: null,
      teamCount: 32,
      format: 'world_cup_32',
    };

    const fixture: Fixture = {
      id: 'fixture:2025-26:wc:1:bra:vie',
      seasonId: '2025-26',
      competitionId: comp.id,
      week: 35,
      round: 1,
      date: '2026-06-14',
      homeClubId: ntHome.id,
      awayClubId: ntAway.id,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'group_stage',
      leg: null,
      group: 'A',
      isInternational: true,
      isNeutralVenue: true,
    };

    const season: Season = {
      id: '2025-26',
      year: 2025,
      currentWeek: 34,
      phase: 'offseason',
      midseasonWeek: 0,
      offseasonWeek: 1,
      competitionClubs: { [comp.id]: [ntHome.id, ntAway.id] },
      continentalStages: {},
      fixtures: [fixture],
      standings: {
        [comp.id]: [
          { competitionId: comp.id, clubId: ntHome.id, group: 'A', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] },
          { competitionId: comp.id, clubId: ntAway.id, group: 'A', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] },
        ],
      },
      matches: {},
      transfers: [],
      freeAgentPlayerIds: [],
      freeAgentStaffIds: [],
    };

    const state: GameState = {
      schemaVersion: 1,
      seed: 'wc-match-test',
      createdAt: '2025-08-01T00:00:00Z',
      updatedAt: '2025-08-01T00:00:00Z',
      countries: { [cHome.id]: cHome, [cAway.id]: cAway },
      competitions: { [comp.id]: comp },
      clubs: {},
      nationalTeams: { [ntHome.id]: ntHome, [ntAway.id]: ntAway },
      players: Object.fromEntries([...homePlayers, ...awayPlayers].map((p) => [p.id, p])),
      staff: { [homeCoach.id]: homeCoach, [awayCoach.id]: awayCoach },
      referees: { [referee.id]: referee },
      seasons: [season],
      currentSeasonId: season.id,
    };

    const homePseudoClub: Pick<Club, 'id' | 'countryId' | 'reputation'> = {
      id: ntHome.id, countryId: cHome.id, reputation: 90,
    };
    const awayPseudoClub: Pick<Club, 'id' | 'countryId' | 'reputation'> = {
      id: ntAway.id, countryId: cAway.id, reputation: 55,
    };

    const result = simulateMatch({
      fixture,
      home: {
        club: homePseudoClub as Club,
        players: homePlayers,
        staff: [homeCoach, homeAssistant],
        internationalContext: { strengthTier: ntHome.strengthTier, isNeutralVenue: true },
      },
      away: {
        club: awayPseudoClub as Club,
        players: awayPlayers,
        staff: [awayCoach, awayAssistant],
        internationalContext: { strengthTier: ntAway.strengthTier, isNeutralVenue: true },
      },
      referee,
      rng: createRng('wc-match-rng'),
      countries: state.countries,
      isInternational: true,
    });

    expect(result.match).toMatchObject({ homeAssistantCoachId: homeAssistant.id, awayAssistantCoachId: awayAssistant.id });
    applyMatchResult(state, fixture, result);

    // Club seasonStats untouched!
    for (const starterId of result.match.homeLineup.starters) {
      const p = state.players[starterId];
      expect(p.seasonStats.appearances).toBe(5);
      expect(p.internationalCaps).toBe(1);
      expect(p.capTiedCountryId).toBe('country:bra');
    }
    expect(state.nationalTeams![ntHome.id].form.length).toBe(1);
    expect(state.nationalTeams![ntHome.id].fifaPoints).not.toBe(1750);
  });
});
