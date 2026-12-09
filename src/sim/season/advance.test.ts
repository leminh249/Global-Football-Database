import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { createRng } from '../rng';
import { generateRoundRobin } from '../schedule/roundRobin';
import { getWeekDate } from '../schedule/calendar';
import type { Player } from '../../domain/types';
import { makeCompetition, makeFixture, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { createStandings } from './standings';
import { advanceWeek, simulateFixture } from './advance';

const clubs = loadClubs().slice(0, 4);
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function makeMiniGame() {
  const players = Object.fromEntries(clubs.flatMap((club) => generateSquad({
    club,
    countries,
    namePools,
    rng: createRng(`mini:${club.id}`),
    seasonYear: 2025,
  }).map((player) => [player.id, player])));
  const staff = Object.fromEntries(clubs.flatMap((club) => generateClubStaff({
    club,
    countries,
    namePools,
    rng: createRng(`mini-staff:${club.id}`),
    seasonYear: 2025,
  }).map((member) => [member.id, member])));
  const referees = Object.fromEntries(generateReferees(60, { countries, namePools, rng: createRng('mini-refs') }).map((referee) => [referee.id, referee]));
  const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 4, tier: 1, type: 'league' });
  const clubIds = clubs.map((club) => club.id);
  const clubMap = Object.fromEntries(clubs.map((club) => [club.id, { ...club, competitionId: competition.id }]));
  const rounds = generateRoundRobin(clubIds, createRng('mini-fixtures'));
  const fixtures = rounds.map((pairs, index) => makeFixture({
    id: `fixture:mini:${index + 1}`,
    seasonId: 'season:2025-26',
    competitionId: competition.id,
    week: index + 1,
    round: index + 1,
    date: getWeekDate(2025, index + 1, 'weekend'),
    homeClubId: pairs[0].homeClubId,
    awayClubId: pairs[0].awayClubId,
  }));
  // One fixture per round is enough for the loop test; the other pair is ignored.
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    competitionClubs: { [competition.id]: clubIds },
    fixtures,
    standings: { [competition.id]: createStandings(competition.id, clubIds) },
  });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: clubMap,
    players,
    staff,
    referees,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('advanceWeek', () => {
  it('counts every fixture in the week when serving suspensions', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    const idleHome = clubs[2];
    const idleAway = clubs[3];

    season.fixtures.push(makeFixture({
      id: 'fixture:mini-completed',
      seasonId: season.id,
      competitionId: 'competition:mini',
      week: 1,
      round: 1,
      date: getWeekDate(2025, 1, 'midweek'),
      homeClubId: idleHome.id,
      awayClubId: idleAway.id,
      status: 'completed',
      homeScore: 1,
      awayScore: 0,
    }));

    const suspended = Object.values(game.players).find((player) => player.clubId === idleHome.id)!;
    suspended.suspensionMatches = 1;

    advanceWeek(game);

    expect(game.players[suspended.id].suspensionMatches).toBe(0);
  });

  it('simulates every scheduled fixture, updates the table, and increments the week', () => {
    const game = makeMiniGame();
    advanceWeek(game);
    const season = game.seasons[0];
    expect(season.fixtures.filter((f) => f.week === 1).every((f) => f.status === 'completed')).toBe(true);
    expect(Object.keys(season.matches)).toHaveLength(1);
    expect(season.currentWeek).toBe(2);
    expect(season.standings['competition:mini'].reduce((sum, row) => sum + row.played, 0)).toBe(2);
  });

  it('moves to the off-season after week 34', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    season.currentWeek = 34;
    season.fixtures = [makeFixture({
      id: 'fixture:final-week',
      seasonId: season.id,
      competitionId: 'competition:mini',
      week: 34,
      round: 1,
      date: getWeekDate(2025, 34, 'weekend'),
      homeClubId: clubs[0].id,
      awayClubId: clubs[1].id,
    })];
    advanceWeek(game);
    expect(season.phase).toBe('offseason');
    expect(season.offseasonWeek).toBe(0);
    expect(game.awards?.[season.id]?.seasonId).toBe(season.id);
  });

  it('recovers fitness, injuries, and suspensions after the week', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    const fixture = season.fixtures.find((candidate) => candidate.week === 1)!;
    const playingClubIds = new Set([fixture.homeClubId, fixture.awayClubId]);
    const idle = Object.values(game.players).find((player) => (
      player.clubId !== null && !playingClubIds.has(player.clubId)
    ))!;
    idle.fitness = 50;
    idle.form = 7;
    idle.morale = 70;
    const suspended = Object.values(game.players).find((player) => player.clubId === fixture.homeClubId)!;
    suspended.suspensionMatches = 1;
    const injured = Object.values(game.players).find((player) => (
      player.clubId === fixture.awayClubId && player.id !== suspended.id
    ))!;
    injured.injury = { type: 'Hamstring', weeksOut: 2, occurredWeek: 0 };

    advanceWeek(game);

    expect(game.players[idle.id]).toMatchObject({ fitness: 58, form: 6.8, morale: 68 });
    expect(game.players[suspended.id].suspensionMatches).toBe(0);
    expect(game.players[injured.id].injury?.weeksOut).toBe(1);
  });

  it('opens the mid-season transfer phase after simulating week 17 instead of jumping to week 18', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    season.currentWeek = 17;
    season.fixtures = [];

    advanceWeek(game);

    expect(season.phase).toBe('midseason');
    expect(season.midseasonWeek).toBe(0);
    expect(season.currentWeek).toBe(17);
    expect(season.transfers.some((transfer) => transfer.window === 'midseason')).toBe(false);
  });

  it('decrements internationalSuspensionMatches after an international fixture week when the player sat out', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    const allPlayers = Object.values(game.players);
    const homePlayers = allPlayers.filter((p) => p.clubId === clubs[0].id);
    const awayPlayers = allPlayers.filter((p) => p.clubId === clubs[1].id);
    const homeStaff = Object.values(game.staff).find((s) => s.clubId === clubs[0].id && s.role === 'head_coach')!;
    const awayStaff = Object.values(game.staff).find((s) => s.clubId === clubs[1].id && s.role === 'head_coach')!;

    const ntHomeId = 'nt:senior:country:eng';
    const ntAwayId = 'nt:senior:country:esp';
    game.countries['country:esp'] = {
      id: 'country:esp',
      name: 'Spain',
      code: 'ESP',
      flagCode: 'es',
      confederation: 'UEFA',
      strength: 5,
    };
    game.competitions['competition:intl-friendly'] = makeCompetition({
      id: 'competition:intl-friendly',
      name: 'International Friendly',
      shortName: 'Friendly',
      countryId: null,
      tier: null,
      type: 'international_friendly',
      format: 'international_friendly',
      teamCount: 2,
    });
    game.nationalTeams = {
      [ntHomeId]: {
        id: ntHomeId,
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1800,
        fifaRank: 1,
        previousFifaRank: 1,
        strengthTier: 'strong',
        headCoachId: homeStaff.id,
        assistantCoachId: null,
        squadPlayerIds: homePlayers.map((p) => p.id),
        form: [],
        honors: [],
      },
      [ntAwayId]: {
        id: ntAwayId,
        countryId: 'country:esp',
        tier: 'senior',
        active: true,
        fifaPoints: 1790,
        fifaRank: 2,
        previousFifaRank: 2,
        strengthTier: 'strong',
        headCoachId: awayStaff.id,
        assistantCoachId: null,
        squadPlayerIds: awayPlayers.map((p) => p.id),
        form: [],
        honors: [],
      },
    };

    const bannedPlayer = homePlayers[0];
    bannedPlayer.internationalSuspensionMatches = 1;
    const nonPlayingTeamPlayer = allPlayers.find((p) => p.clubId === clubs[2].id)!;
    nonPlayingTeamPlayer.internationalSuspensionMatches = 1;

    season.fixtures = [makeFixture({
      id: 'fixture:intl-1',
      seasonId: season.id,
      competitionId: 'competition:intl-friendly',
      week: 1,
      round: 1,
      date: getWeekDate(2025, 1, 'weekend'),
      homeClubId: ntHomeId,
      awayClubId: ntAwayId,
      isInternational: true,
    })];

    advanceWeek(game);

    const match = Object.values(season.matches)[0];
    expect([...match.homeLineup.starters, ...match.homeLineup.bench]).not.toContain(bannedPlayer.id);
    expect(game.players[bannedPlayer.id].internationalSuspensionMatches).toBe(0);
    expect(game.players[nonPlayingTeamPlayer.id].internationalSuspensionMatches).toBe(1);
  });

  it('backfills depleted U-20 national squads using fit-player count and U-20 eligibility rules only', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    const allPlayers = Object.values(game.players);
    const homePool = allPlayers.filter((p) => p.clubId === clubs[0].id);
    const awayPool = allPlayers.filter((p) => p.clubId === clubs[1].id);
    const reservePool = allPlayers.filter((p) => p.clubId === clubs[2].id);
    const homeStaff = Object.values(game.staff).find((s) => s.clubId === clubs[0].id && s.role === 'head_coach')!;
    const awayStaff = Object.values(game.staff).find((s) => s.clubId === clubs[1].id && s.role === 'head_coach')!;

    // Make home & away squads U-20 eligible for 2025 (born 2006)
    for (const p of [...homePool, ...awayPool]) {
      p.birthDate = '2006-05-01';
      p.nationalityId = clubs[0].id === p.clubId ? 'country:eng' : 'country:esp';
    }
    // Injure 16 of the 23+ home players so total length is >= 23, but fit count < 11!
    for (const p of homePool.slice(0, 16)) {
      p.injury = { type: 'Hamstring', weeksOut: 3, occurredWeek: 0 };
    }

    // Reserve pool: first 15 are U-20 eligible for England; player 15 is 30 years old (overage);
    // player 16 is U-20 eligible but claimed by senior England NT.
    for (let i = 0; i < reservePool.length; i += 1) {
      const p = reservePool[i];
      p.nationalityId = 'country:eng';
      p.birthDate = i === 15 ? '1995-01-01' : '2007-04-01';
      p.form = i === 15 || i === 16 ? 10 : 6;
      p.fitness = 95;
    }
    const overageStar = reservePool[15];
    const seniorClaimed = reservePool[16];

    game.countries['country:esp'] = {
      id: 'country:esp',
      name: 'Spain',
      code: 'ESP',
      flagCode: 'es',
      confederation: 'UEFA',
      strength: 5,
    };
    game.competitions['competition:fifa-u20-world-cup'] = makeCompetition({
      id: 'competition:fifa-u20-world-cup',
      name: 'FIFA U-20 World Cup',
      shortName: 'U-20 WC',
      countryId: null,
      tier: null,
      type: 'international_u20',
      format: 'group_knockout',
      teamCount: 24,
    });
    game.nationalTeams = {
      'nt:u20:country:eng': {
        id: 'nt:u20:country:eng',
        countryId: 'country:eng',
        tier: 'u20',
        active: true,
        fifaPoints: 1800,
        fifaRank: 1,
        previousFifaRank: 1,
        strengthTier: 'strong',
        headCoachId: homeStaff.id,
        assistantCoachId: null,
        squadPlayerIds: homePool.slice(0, 21).map((p) => p.id),
        form: [],
        honors: [],
      },
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1850,
        fifaRank: 1,
        previousFifaRank: 1,
        strengthTier: 'strong',
        headCoachId: homeStaff.id,
        assistantCoachId: null,
        squadPlayerIds: [seniorClaimed.id],
        form: [],
        honors: [],
      },
      'nt:u20:country:esp': {
        id: 'nt:u20:country:esp',
        countryId: 'country:esp',
        tier: 'u20',
        active: true,
        fifaPoints: 1790,
        fifaRank: 2,
        previousFifaRank: 2,
        strengthTier: 'strong',
        headCoachId: awayStaff.id,
        assistantCoachId: null,
        squadPlayerIds: awayPool.slice(0, 21).map((p) => p.id),
        form: [],
        honors: [],
      },
    };

    season.fixtures = [makeFixture({
      id: 'fixture:u20-backfill',
      seasonId: season.id,
      competitionId: 'competition:fifa-u20-world-cup',
      week: 1,
      round: 1,
      date: '2025-10-01',
      homeClubId: 'nt:u20:country:eng',
      awayClubId: 'nt:u20:country:esp',
      isInternational: true,
    })];

    advanceWeek(game);
    const match = Object.values(season.matches)[0];
    const usedIds = [...match.homeLineup.starters, ...match.homeLineup.bench];
    expect(match.homeLineup.starters).toHaveLength(11);
    expect(usedIds).not.toContain(overageStar.id);
    expect(usedIds).not.toContain(seniorClaimed.id);
    for (const pid of usedIds) {
      expect(game.players[pid].birthDate >= '2005-01-01').toBe(true);
      expect(game.players[pid].birthDate <= '2009-12-31').toBe(true);
    }
  });

  it('aligns emergency U-20 backfill during even-summer U-20 qualifiers with the upcoming odd-year U-20 World Cup cohort', () => {
    const game = makeMiniGame();
    const season = game.seasons[0]; // year 2025 -> even summer 2026 -> 2027 U-20 WC cohort (2007-2011)
    game.competitions['competition:u20q-uefa'] = makeCompetition({
      id: 'competition:u20q-uefa',
      name: 'UEFA U-19 Championship Qualifiers',
      shortName: 'UEFA U-19 Q',
      type: 'international_u20',
      countryId: null,
      tier: 1,
      teamCount: 54,
      format: 'u20_qualifier',
    });

    const positions: Player['position'][] = ['GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST', 'CB', 'CM', 'LW', 'RW', 'ST'];
    const makeU20Squad = (prefix: string, countryId: string) =>
      positions.map((pos, idx) => makePlayer({
        id: `player:${prefix}:${idx}`,
        clubId: null,
        nationalityId: countryId,
        birthCountryId: countryId,
        position: pos,
        birthDate: '2008-06-01',
        fitness: 95,
      }));
    const engPool = makeU20Squad('eng-q27', 'country:eng');
    const espPool = makeU20Squad('esp-q27', 'country:esp');
    // Born 2006: eligible for 2025/2026 cohort, but OVER-AGE for 2027 U-20 WC cohort (min 2007-01-01)
    const born2006Star = makePlayer({
      id: 'player:eng-born-2006',
      clubId: null,
      nationalityId: 'country:eng',
      birthCountryId: 'country:eng',
      position: 'ST',
      birthDate: '2006-05-01',
      fitness: 100,
      form: 10,
      attributes: { pace: 95, shooting: 95, passing: 95, dribbling: 95, defending: 60, physical: 90, goalkeeping: 20, potential: 96 },
    });
    for (const p of [...engPool, ...espPool, born2006Star]) game.players[p.id] = p;

    const coachId = Object.keys(game.staff)[0];
    game.nationalTeams = {
      'nt:u20:country:eng': {
        id: 'nt:u20:country:eng', countryId: 'country:eng', tier: 'u20', active: true,
        fifaPoints: 1800, fifaRank: 1, previousFifaRank: 1, strengthTier: 'strong',
        headCoachId: coachId, assistantCoachId: null,
        squadPlayerIds: engPool.slice(0, 6).map((p) => p.id), // Force emergency backfill
        form: [], honors: [],
      },
      'nt:u20:country:esp': {
        id: 'nt:u20:country:esp', countryId: 'country:esp', tier: 'u20', active: true,
        fifaPoints: 1790, fifaRank: 2, previousFifaRank: 2, strengthTier: 'strong',
        headCoachId: coachId, assistantCoachId: null,
        squadPlayerIds: espPool.map((p) => p.id),
        form: [], honors: [],
      },
    };
    season.fixtures = [makeFixture({
      id: 'fixture:u20q-backfill',
      seasonId: season.id,
      competitionId: 'competition:u20q-uefa',
      week: 1,
      round: 1,
      date: '2025-09-04',
      homeClubId: 'nt:u20:country:eng',
      awayClubId: 'nt:u20:country:esp',
      isInternational: true,
    })];

    advanceWeek(game);
    const match = Object.values(season.matches)[0];
    const usedIds = [...match.homeLineup.starters, ...match.homeLineup.bench];
    expect(usedIds).not.toContain(born2006Star.id);
    for (const pid of usedIds) {
      expect(game.players[pid].birthDate >= '2007-01-01').toBe(true);
    }
  });

  it('excludes active national team call-ups from club fixtures scheduled during an international break week', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    const homePlayers = Object.values(game.players).filter((p) => p.clubId === clubs[0].id);
    const calledUp = homePlayers[0];

    game.nationalTeams = {
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1800,
        fifaRank: 1,
        previousFifaRank: 1,
        strengthTier: 'strong',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [calledUp.id],
        form: [],
        honors: [],
      },
    };

    const breakFixture = makeFixture({
      id: 'fixture:club-break',
      seasonId: season.id,
      competitionId: 'competition:mini',
      week: 12,
      round: 1,
      date: getWeekDate(2025, 12, 'midweek'),
      homeClubId: clubs[0].id,
      awayClubId: clubs[1].id,
    });
    const result = simulateFixture(game, breakFixture, createRng('break-conflict'));
    const usedIds = [...result.match.homeLineup.starters, ...result.match.homeLineup.bench];
    expect(usedIds).not.toContain(calledUp.id);
  });

  it('refreshes senior squads and advances WCQ stages on non-break pre-playoff Week 23', () => {
    const game = makeMiniGame();
    const season = game.seasons[0];
    season.currentWeek = 23;
    season.fixtures = [];
    const afcComp = makeCompetition({
      id: 'competition:wcq-afc',
      name: 'World Cup Qualifiers (AFC)',
      shortName: 'WCQ AFC',
      countryId: null,
      teamCount: 46,
      tier: 1,
      type: 'international_qualifier',
      format: 'wc_qualifier',
    });
    game.competitions[afcComp.id] = afcComp;
    game.countries = countries;

    const allPlayers = Object.values(game.players);
    const jpnPlayers = allPlayers.slice(0, 23);
    const korPlayers = allPlayers.slice(23, 46);
    for (const p of jpnPlayers) {
      p.nationalityId = 'country:jpn';
      p.birthCountryId = 'country:jpn';
    }
    for (const p of korPlayers) {
      p.nationalityId = 'country:kor';
      p.birthCountryId = 'country:kor';
    }
    const coachId = Object.keys(game.staff)[0];
    game.nationalTeams = {
      'nt:senior:country:jpn': {
        id: 'nt:senior:country:jpn', countryId: 'country:jpn', tier: 'senior', active: true,
        fifaPoints: 1650, fifaRank: 18, previousFifaRank: 18, strengthTier: 'strong',
        headCoachId: coachId, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
      },
      'nt:senior:country:kor': {
        id: 'nt:senior:country:kor', countryId: 'country:kor', tier: 'senior', active: true,
        fifaPoints: 1620, fifaRank: 22, previousFifaRank: 22, strengthTier: 'strong',
        headCoachId: coachId, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
      },
    };
    game.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: { [afcComp.id]: { A: ['nt:senior:country:jpn', 'nt:senior:country:kor'] } },
      qualifierRound1Groups: { [afcComp.id]: { A: ['nt:senior:country:jpn', 'nt:senior:country:kor'] } },
      qualifierStage: { [afcComp.id]: 'playoff' },
      qualifierDirectQualified: {},
      qualifierPlayoffCandidate: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    season.fixtures.push(makeFixture({
      id: 'fixture:wcq-afc-w23-playoff',
      seasonId: season.id,
      competitionId: afcComp.id,
      week: 23,
      round: 1,
      date: '2026-03-04',
      homeClubId: 'nt:senior:country:jpn',
      awayClubId: 'nt:senior:country:kor',
      stage: 'playoff',
      leg: null,
      wcqRound: 2,
      isInternational: true,
      isNeutralVenue: true,
    }));

    advanceWeek(game);

    expect(game.nationalTeams['nt:senior:country:jpn'].squadPlayerIds.length).toBeGreaterThanOrEqual(11);
    expect(season.fixtures[0].status).toBe('completed');
    expect(game.internationalCycle.qualifierStage?.[afcComp.id]).toBe('complete');
    expect(game.internationalCycle.qualifierPlayoffCandidate?.AFC).toBeDefined();
  });

  it('is deterministic', () => {
    const a = makeMiniGame();
    const b = structuredClone(a);
    advanceWeek(a);
    advanceWeek(b);
    expect(a.seasons[0].matches).toEqual(b.seasons[0].matches);
  });
});
