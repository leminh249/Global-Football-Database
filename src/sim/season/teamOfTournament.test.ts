import { describe, expect, it } from 'vitest';
import { FORMATION_SLOTS } from '../../domain/constants';
import { gameStateSchema } from '../../domain/schema';
import type { Match, Player } from '../../domain/types';
import { makeClub, makeCompetition, makeGameState, makeMatch, makePlayer, makeSeason } from '../../test/fixtures';
import { computeTeamOfTournament, deriveTournamentAwards, TEAM_XI_MIN_APPEARANCES } from './teamOfTournament';

const LEAGUE = 'competition:eng-premier-league';
const WCQ = 'competition:wcq-uefa';
const CUP = 'competition:fa-cup';
const SUPER_CUP = 'competition:eng-super-cup';
const FRIENDLY = 'competition:international-friendlies';
const U20 = 'competition:fifa-u20-world-cup';
const U20Q = 'competition:u20q-afc';

const competitions = {
  [CUP]: makeCompetition({ id: CUP, type: 'domestic_cup' }),
  [SUPER_CUP]: makeCompetition({ id: SUPER_CUP, type: 'domestic_super_cup', format: 'single_match_final' }),
  [LEAGUE]: makeCompetition({ id: LEAGUE, type: 'league' }),
  [WCQ]: makeCompetition({ id: WCQ, type: 'international_qualifier' }),
  [FRIENDLY]: makeCompetition({ id: FRIENDLY, type: 'international_friendly' }),
  [U20]: makeCompetition({ id: U20, type: 'international_u20' }),
  [U20Q]: makeCompetition({ id: U20Q, type: 'international_u20', format: 'u20_qualifier' }),
};

function playersFor(positions: Player['position'][]): Player[] {
  return positions.map((position, index) => makePlayer({
    id: `player:p${index}`,
    displayName: `Player ${index}`,
    position,
  }));
}

function matchesFor(competitionId: string, roster: Player[], apps: number): Match[] {
  return Array.from({ length: apps }, (_, week) => makeMatch({
    id: `match:${competitionId}:${week}`,
    competitionId,
    playerRatings: Object.fromEntries(roster.map((player) => [player.id, 7])),
  }));
}

function worldFor(roster: Player[], matches: Match[]) {
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    matches: Object.fromEntries(matches.map((match) => [match.id, match])),
  });
  const game = makeGameState({
    players: Object.fromEntries(roster.map((player) => [player.id, player])),
    competitions,
    seasons: [season],
    currentSeasonId: season.id,
  });
  return { game, season };
}

function matchesWithRatings(competitionId: string, ratings: Record<string, number>, events: Match['events'] = []): Match[] {
  return Array.from({ length: TEAM_XI_MIN_APPEARANCES }, (_, week) => makeMatch({
    id: `match:${competitionId}:${week}`,
    competitionId,
    playerRatings: ratings,
    events: week === 0 ? events : [],
  }));
}

function flatRatings(roster: Player[], overrides: Record<string, number> = {}): Record<string, number> {
  return { ...Object.fromEntries(roster.map((player) => [player.id, 7])), ...overrides };
}

// Compare players competing for the same striker slots.
function samePositionWorld(overrides: Record<string, number> = {}, events: Match['events'] = []) {
  const roster = playersFor(Array<Player['position']>(11).fill('ST'));
  return { roster, ...worldFor(roster, matchesWithRatings(LEAGUE, flatRatings(roster, overrides), events)) };
}

function xiOrder(world: ReturnType<typeof worldFor>): string[] {
  return computeTeamOfTournament(world.game, world.season)[LEAGUE].players.map((entry) => entry.playerId);
}

describe('computeTeamOfTournament', () => {
  it.each([LEAGUE, CUP, U20])('requires sustained tournament form in every unit of %s', (id) => {
    const roster = playersFor(['GK', 'CB', 'CM', 'ST']);
    const regulars = roster.map((p) => ({ ...p, id: p.id + ':regular' }));
    const cameos = roster.map((p) => ({ ...p, id: p.id + ':cameo' }));
    const matches = matchesFor(id, regulars, 12).map((match, index) => ({
      ...match,
      playerRatings: {
        ...Object.fromEntries(roster.map((p) => [p.id, 6.3])),
        ...Object.fromEntries(regulars.map((p) => [p.id, 7.8])),
        ...(index < 3 ? Object.fromEntries(cameos.map((p) => [p.id, 9.8])) : {}),
      },
    }));
    const { game, season } = worldFor([...roster, ...regulars, ...cameos], matches);
    const xi = computeTeamOfTournament(game, season)[id];
    expect(xi.players.map((p) => [p.playerId, p.position])).toEqual(regulars.map((p) => [p.id, p.position]));
  });

  it('returns an empty map for a season with no matches', () => {
    const { game, season } = worldFor([], []);
    expect(computeTeamOfTournament(game, season)).toEqual({});
  });

  it('rewards regular appearances and consistent ratings among eligible keepers', () => {
    const roster = playersFor(['GK', 'GK', 'GK']);
    const [occasional, streaky, consistent] = roster;
    const matches = matchesFor(LEAGUE, roster, 12).map((match, index) => ({
      ...match,
      playerRatings: {
        ...(index < 6 ? { [occasional.id]: 7.5 } : {}),
        [streaky.id]: index % 2 ? 8.5 : 6.5,
        [consistent.id]: 7.5,
      },
    }));
    expect(xiOrder(worldFor(roster, matches))).toEqual([consistent.id]);
  });

  it('skips qualifiers, u20 qualifiers, and friendlies but keeps U20 finals and league matches', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const matches = [LEAGUE, WCQ, FRIENDLY, U20, U20Q].flatMap((id) => matchesFor(id, roster, TEAM_XI_MIN_APPEARANCES));
    const { game, season } = worldFor(roster, matches);

    expect(Object.keys(computeTeamOfTournament(game, season)).sort()).toEqual([LEAGUE, U20].sort());
  });

  it('excludes players below the appearance floor', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const short = worldFor(roster, matchesFor(LEAGUE, roster, TEAM_XI_MIN_APPEARANCES - 1));
    expect(computeTeamOfTournament(short.game, short.season)[LEAGUE].players).toHaveLength(0);

    const full = worldFor(roster, matchesFor(LEAGUE, roster, TEAM_XI_MIN_APPEARANCES));
    expect(computeTeamOfTournament(full.game, full.season)[LEAGUE].players).toHaveLength(11);
  });

  it('keeps competitions separate and records the competition average as score', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const league = matchesFor(LEAGUE, roster, 3).map((match) => ({ ...match, playerRatings: { ...match.playerRatings, 'player:p0': 9 } }));
    const u20 = matchesFor(U20, roster, 3);
    const { game, season } = worldFor(roster, [...league, ...u20]);
    const result = computeTeamOfTournament(game, season);

    expect(result[LEAGUE].players.find((entry) => entry.playerId === 'player:p0')?.score).toBe(9);
    expect(result[U20].players.find((entry) => entry.playerId === 'player:p0')?.score).toBe(7);
    expect(result[LEAGUE].seasonId).toBe(season.id);
  });

  it('picks the formation whose slots fit the available players best', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const { game, season } = worldFor(roster, matchesFor(LEAGUE, roster, 3));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.formation).toBe('4-3-3');
    expect(xi.players).toHaveLength(11);
    expect(xi.players.map((entry) => entry.position)).toEqual(FORMATION_SLOTS['4-3-3']);
  });

  it('credits goals and penalty goals, with assists from relatedPlayerId', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const [scorer, assister] = roster;
    const events: Match['events'] = [
      { id: 'e1', minute: 10, type: 'goal', playerId: scorer.id, relatedPlayerId: assister.id },
      { id: 'e2', minute: 20, type: 'penalty_goal', playerId: scorer.id },
    ];
    const { game, season } = worldFor(roster, matchesWithRatings(LEAGUE, flatRatings(roster), events));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.players.find((entry) => entry.playerId === scorer.id)?.detail)
      .toBe('7.00 avg rating · 2 goals · 0 assists');
    expect(xi.players.find((entry) => entry.playerId === assister.id)?.detail)
      .toBe('7.00 avg rating · 0 goals · 1 assists');
    expect(xi.players.map((entry) => entry.position)).toEqual(FORMATION_SLOTS[xi.formation]);
  });

  it('ignores own goals, shootout goals and penalty misses like awards do', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const [scorer, assister] = roster;
    const events: Match['events'] = [
      { id: 'e1', minute: 10, type: 'own_goal', playerId: scorer.id },
      { id: 'e2', minute: 20, type: 'penalty_shootout_goal', playerId: scorer.id },
      { id: 'e3', minute: 30, type: 'penalty_miss', playerId: scorer.id, relatedPlayerId: assister.id },
    ];
    const { game, season } = worldFor(roster, matchesWithRatings(LEAGUE, flatRatings(roster), events));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.players.find((entry) => entry.playerId === scorer.id)?.detail)
      .toBe('7.00 avg rating · 0 goals · 0 assists');
    expect(xi.players.find((entry) => entry.playerId === assister.id)?.detail)
      .toBe('7.00 avg rating · 0 goals · 0 assists');
  });

  it('ranks by average rating before goals, assists and playerId', () => {
    expect(xiOrder(samePositionWorld({ 'player:p0': 9 }))[0]).toBe('player:p0');
  });

  it('breaks rating ties with goals', () => {
    const world = samePositionWorld({}, [
      { id: 'e1', minute: 10, type: 'goal', playerId: 'player:p0' },
    ]);
    expect(xiOrder(world)[0]).toBe('player:p0');
  });

  it('breaks goal ties with assists', () => {
    const world = samePositionWorld({}, [
      { id: 'e1', minute: 10, type: 'goal', playerId: 'player:outside', relatedPlayerId: 'player:p0' },
    ]);
    expect(xiOrder(world)[0]).toBe('player:p0');
  });

  it('breaks final ties by playerId ascending', () => {
    const world = samePositionWorld();
    expect(xiOrder(world)).toEqual(world.roster.map((player) => player.id).sort((a, b) => a.localeCompare(b)).slice(0, 2));
  });

  it('skips players rated in matches but missing from state.players', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const missing = 'player:missing';
    const ratings = flatRatings(roster, { [missing]: 10 });
    const events: Match['events'] = [{ id: 'e1', minute: 10, type: 'goal', playerId: missing }];
    const { game, season } = worldFor(roster, matchesWithRatings(LEAGUE, ratings, events));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.players).toHaveLength(11);
    expect(xi.players.map((entry) => entry.playerId).sort()).toEqual(roster.map((player) => player.id).sort());
    expect(xi.players.map((entry) => entry.position)).toEqual(FORMATION_SLOTS[xi.formation]);
  });

  it('fills only available slots when fewer than 11 players qualify', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3'].slice(0, 5));
    const { game, season } = worldFor(roster, matchesWithRatings(LEAGUE, flatRatings(roster)));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.competitionId).toBe(LEAGUE);
    expect(xi.players.map((entry) => [entry.playerId, entry.position])).toEqual([
      ['player:p0', 'GK'],
      ['player:p1', 'LB'],
      ['player:p2', 'CB'],
      ['player:p3', 'CB'],
      ['player:p4', 'RB'],
    ]);
  });

  it('produces identical results for repeated calls with the same state', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const { game, season } = worldFor(roster, matchesFor(LEAGUE, roster, 3));
    expect(computeTeamOfTournament(game, season)).toEqual(computeTeamOfTournament(game, season));
  });

  const HISTORICAL_CLUB = 'club:old-team';
  const CURRENT_CLUB = 'club:new-team';

  function clubMatches(competitionId: string, sideId: string, roster: Player[]): Match[] {
    return Array.from({ length: TEAM_XI_MIN_APPEARANCES }, (_, week) => makeMatch({
      id: `match:${competitionId}:club:${week}`,
      competitionId,
      homeClubId: sideId,
      awayClubId: 'club:opponent',
      homeLineup: {
        formation: '4-3-3',
        starters: roster.map((player) => player.id),
        bench: [],
        captainId: roster[0].id,
      },
      playerRatings: Object.fromEntries(roster.map((player) => [player.id, 7])),
    }));
  }

  function withClubs<T extends { clubs: Record<string, ReturnType<typeof makeClub>> }>(game: T): T {
    game.clubs = {
      [HISTORICAL_CLUB]: makeClub({ id: HISTORICAL_CLUB, name: 'Old Team' }),
      [CURRENT_CLUB]: makeClub({ id: CURRENT_CLUB, name: 'New Team' }),
    };
    return game;
  }

  it('records the club that fielded the player in this competition, not his current club', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']).map((player) => ({
      ...player,
      clubId: CURRENT_CLUB,
      clubHistory: [{
        seasonId: 'season:2025-26', clubId: CURRENT_CLUB, appearances: 30, goals: 0, assists: 0,
      }],
    }));
    const { game, season } = worldFor(roster, clubMatches(LEAGUE, HISTORICAL_CLUB, roster));
    const xi = computeTeamOfTournament(withClubs(game), season)[LEAGUE];

    expect(xi.players.every((entry) => entry.clubId === HISTORICAL_CLUB)).toBe(true);
  });

  it('falls back to that season club history for international competitions', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']).map((player) => ({
      ...player,
      clubId: CURRENT_CLUB,
      clubHistory: [
        { seasonId: 'season:2025-26', clubId: HISTORICAL_CLUB, appearances: 20, goals: 0, assists: 0 },
        { seasonId: 'season:2024-25', clubId: CURRENT_CLUB, appearances: 30, goals: 0, assists: 0 },
      ],
    }));
    const { game, season } = worldFor(roster, clubMatches(U20, 'nt:senior:country:eng', roster));
    const xi = computeTeamOfTournament(withClubs(game), season)[U20];

    expect(xi.players.every((entry) => entry.clubId === HISTORICAL_CLUB)).toBe(true);
  });

  it('awards bestPlayer and bestGoalkeeper from Best XI and bestYoungPlayer across all U21 competition participants', () => {
    const seniorRoster = playersFor(FORMATION_SLOTS['4-3-3']).map((p) => ({
      ...p,
      birthDate: '1998-05-01', // 26 years old in 2025
    }));
    // A U21 striker who is very good (8.0) but loses the sole ST spot in Best XI to senior ST (9.2)
    const youngStriker = makePlayer({
      id: 'player:young-st',
      displayName: 'Young Star',
      position: 'ST',
      birthDate: '2005-06-15', // 19 years old on 2025-01-01
    });
    const allPlayers = [...seniorRoster, youngStriker];
    const ratings = flatRatings(allPlayers, {
      'player:p0': 8.4, // GK
      'player:p10': 9.2, // Senior ST -> Best Player
      [youngStriker.id]: 8.0, // Not in Best XI (only 1 ST slot in 4-3-3)
    });
    const { game, season } = worldFor(allPlayers, matchesWithRatings(LEAGUE, ratings));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.awards?.bestPlayer?.playerId).toBe('player:p10');
    expect(xi.awards?.bestGoalkeeper?.playerId).toBe('player:p0');
    expect(xi.awards?.bestYoungPlayer?.playerId).toBe(youngStriker.id);
    expect(xi.awards?.bestYoungPlayer?.score).toBe(8);
  });

  it('falls back to the top U21 meeting minApps when no U21 averages 6.8 or higher', () => {
    const seniorRoster = playersFor(FORMATION_SLOTS['4-3-3']).map((p) => ({
      ...p,
      birthDate: '1998-05-01',
    }));
    const youngMid = makePlayer({
      id: 'player:young-mid',
      displayName: 'Young Mid',
      position: 'CM',
      birthDate: '2004-02-10', // 20 years old on 2025-01-01
    });
    const allPlayers = [...seniorRoster, youngMid];
    const ratings = flatRatings(seniorRoster, { [youngMid.id]: 6.5 });
    const { game, season } = worldFor(allPlayers, matchesWithRatings(LEAGUE, ratings));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.awards?.bestYoungPlayer?.playerId).toBe(youngMid.id);
    expect(xi.awards?.bestYoungPlayer?.score).toBe(6.5);
  });

  it('selects 11 highest-rated players and all 3 awards for single-match Super Cups even with ratings below 6.8', () => {
    const teamA = playersFor(FORMATION_SLOTS['4-3-3']).map((p, idx) => ({
      ...p,
      id: `player:a${idx}`,
      birthDate: idx === 9 ? '2005-01-10' : '1997-01-10',
    }));
    const teamB = playersFor(FORMATION_SLOTS['4-3-3']).map((p, idx) => ({
      ...p,
      id: `player:b${idx}`,
      birthDate: '1996-01-10',
    }));
    const all = [...teamA, ...teamB];
    const ratings: Record<string, number> = {
      ...Object.fromEntries(teamA.map((p, idx) => [p.id, idx === 10 ? 8.6 : idx === 0 ? 7.9 : 6.4])),
      ...Object.fromEntries(teamB.map((p) => [p.id, 6.1])),
    };
    const match = makeMatch({
      id: 'match:supercup:final',
      competitionId: SUPER_CUP,
      playerRatings: ratings,
    });
    const { game, season } = worldFor(all, [match]);
    const xi = computeTeamOfTournament(game, season)[SUPER_CUP];

    expect(xi.players).toHaveLength(11);
    expect(xi.players.map((entry) => entry.playerId).sort()).toEqual(teamA.map((p) => p.id).sort());
    expect(xi.awards?.bestPlayer?.playerId).toBe('player:a10');
    expect(xi.awards?.bestGoalkeeper?.playerId).toBe('player:a0');
    expect(xi.awards?.bestYoungPlayer?.playerId).toBe('player:a9');
  });

  it('derives tournament awards deterministically for legacy snapshots lacking xi.awards and passes Zod schema', () => {
    const seniorRoster = playersFor(FORMATION_SLOTS['4-3-3']).map((p) => ({
      ...p,
      birthDate: '1998-05-01',
    }));
    const youngWinger = makePlayer({
      id: 'player:young-lw',
      displayName: 'Young Wing',
      position: 'LW',
      birthDate: '2005-03-01',
    });
    const all = [...seniorRoster, youngWinger];
    const ratings = flatRatings(all, { 'player:p10': 8.9, 'player:p0': 8.1, [youngWinger.id]: 7.6 });
    const { game, season } = worldFor(all, matchesWithRatings(LEAGUE, ratings));
    const computed = computeTeamOfTournament(game, season)[LEAGUE];

    // Validate schema with awards
    const withAwardsState = makeGameState({
      ...game,
      teamOfTournament: { [season.id]: { [LEAGUE]: computed } },
    });
    expect(gameStateSchema.safeParse(withAwardsState).success).toBe(true);

    // Strip awards to simulate a legacy snapshot
    const legacyXi = { ...computed, awards: undefined };
    delete legacyXi.awards;
    const legacyState = makeGameState({
      ...game,
      teamOfTournament: { [season.id]: { [LEAGUE]: legacyXi } },
    });
    expect(gameStateSchema.safeParse(legacyState).success).toBe(true);

    const derived = deriveTournamentAwards(legacyState, season, legacyXi);
    expect(derived?.bestPlayer?.playerId).toBe('player:p10');
    expect(derived?.bestGoalkeeper?.playerId).toBe('player:p0');
    expect(derived?.bestYoungPlayer?.playerId).toBe(youngWinger.id);

    expect(deriveTournamentAwards(legacyState, season, { ...legacyXi, players: [] })).toBeNull();
  });
});
