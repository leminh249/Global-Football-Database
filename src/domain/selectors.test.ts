import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makePlayer, makeSeason, makeStaff } from '../test/fixtures';
import { backfillStaffHistoryFromMatches } from './selectors';
import { assertReferentialIntegrity } from './schema';
import {
  archivePastSeasons,
  archiveSeasonMatches,
  getAssistantCoach,
  getClub,
  getClubPlayers,
  getClubYouthPlayers,
  getClubPayroll,
  getCompetition,
  getFreeAgentPlayers,
  getHeadCoach,
  getPlayer,
  getReferee,
  getSeason,
  getStaffMember,
} from './selectors';

describe('selectors', () => {
  it('reads club players, staff, payroll, and free agents', () => {
    const squad = [
      makePlayer({ id: 'player:1', clubId: 'club:eng-arsenal', salary: 100, squad: 'senior' as const }),
      makePlayer({ id: 'player:2', clubId: 'club:eng-arsenal', salary: 200, squad: 'senior' as const }),
      makePlayer({ id: 'player:3', clubId: null, salary: 0 }),
      makePlayer({ id: 'player:u1', clubId: 'club:eng-arsenal', salary: 20, squad: 'u19' as const }),
    ];
    const staff = [
      makeStaff({ id: 'staff:1', clubId: 'club:eng-arsenal', role: 'head_coach' }),
      makeStaff({ id: 'staff:2', clubId: 'club:eng-arsenal', role: 'assistant' }),
    ];
    const game = makeGameState({
      players: Object.fromEntries(squad.map((player) => [player.id, player])),
      staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    });
    expect(getClubPlayers(game.players, 'club:eng-arsenal')).toHaveLength(2);
    expect(getClubPlayers(game.players, 'club:eng-arsenal', 'u19')).toHaveLength(1);
    expect(getClubYouthPlayers(game.players, 'club:eng-arsenal')).toHaveLength(1);
    expect(getClubYouthPlayers(game.players, 'club:eng-arsenal')[0].id).toBe('player:u1');
    expect(getClubPayroll(game.players, 'club:eng-arsenal')).toBe(300);
    expect(getFreeAgentPlayers(game)).toHaveLength(1);
    expect(getHeadCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:1');
    expect(getAssistantCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:2');
  });

  it('reads entities by id and returns null for unknown ids', () => {
    const game = makeGameState();
    expect(getSeason(game, game.currentSeasonId)?.id).toBe(game.currentSeasonId);
    expect(getCompetition(game, 'competition:eng-premier-league')?.name).toBe('Premier League');
    expect(getClub(game, 'club:eng-arsenal')?.name).toBe('Arsenal');
    expect(getPlayer(game, 'player:eng-001')?.displayName).toBe('Sam Green');
    expect(getStaffMember(game, 'staff:eng-001')?.displayName).toBe('Alex Morgan');
    expect(getReferee(game, 'referee:eng-001')?.displayName).toBe('Mark Cole');

    expect(getSeason(game, 'season:missing')).toBeNull();
    expect(getCompetition(game, 'competition:missing')).toBeNull();
    expect(getClub(game, 'club:missing')).toBeNull();
    expect(getPlayer(game, 'player:missing')).toBeNull();
    expect(getStaffMember(game, 'staff:missing')).toBeNull();
    expect(getReferee(game, 'referee:missing')).toBeNull();
  });

  it('excludes overage U19 players when an eligibility date is provided', () => {
    const players = {
      'player:u19-ok': makePlayer({
        id: 'player:u19-ok',
        clubId: 'club:eng-arsenal',
        squad: 'u19',
        birthDate: '2007-06-01',
      }),
      'player:u19-overage': makePlayer({
        id: 'player:u19-overage',
        clubId: 'club:eng-arsenal',
        squad: 'u19',
        birthDate: '2005-01-01',
      }),
    };
    const eligible = getClubYouthPlayers(players, 'club:eng-arsenal', '2026-09-01');
    expect(eligible.map((p) => p.id)).toEqual(['player:u19-ok']);
  });
});

describe('season archiving', () => {
  const goalEvent = { id: 'event:1', minute: 10, type: 'goal' as const, playerId: 'player:eng-001', relatedPlayerId: 'player:eng-002' };
  const league = makeCompetition({ id: 'competition:league', type: 'league' });
  const continental = makeCompetition({
    id: 'competition:continental',
    type: 'continental',
    format: 'continental_league_phase',
  });
  const clubWorldCup = makeCompetition({
    id: 'competition:fifa-club-world-cup',
    type: 'club_world_cup',
    format: 'world_cup_32',
  });

  function stateWith(season: ReturnType<typeof makeSeason>) {
    return makeGameState({
      competitions: { [league.id]: league, [continental.id]: continental, [clubWorldCup.id]: clubWorldCup },
      seasons: [season],
      currentSeasonId: season.id,
    });
  }

  it('drops domestic league match records but keeps their fixtures', () => {
    const season = makeSeason({
      fixtures: [makeFixture({
        id: 'fixture:league',
        competitionId: league.id,
        status: 'completed',
        homeScore: 2,
        awayScore: 1,
        matchId: 'match:league',
      })],
      matches: {
        'match:league': makeMatch({
          id: 'match:league',
          competitionId: league.id,
          events: [goalEvent],
        }),
      },
    });
    archiveSeasonMatches(stateWith(season), season);
    expect(season.matches['match:league']).toBeUndefined();
    expect(season.fixtures[0]).toMatchObject({ status: 'completed', homeScore: 2, awayScore: 1, matchId: null });
  });

  it('stubs continental matches: events cleared, ratings, scores, and lineups kept', () => {
    const season = makeSeason({
      matches: {
        'match:cont': makeMatch({
          id: 'match:cont',
          competitionId: continental.id,
          events: [goalEvent],
        }),
      },
    });
    archiveSeasonMatches(stateWith(season), season);
    const match = season.matches['match:cont'];
    expect(match.events).toEqual([]);
    expect(match.playerRatings).toEqual({ 'player:eng-001': 7.4 });
    expect(match.homeScore).toBe(2);
    expect(match.homeLineup.starters).toHaveLength(11);
  });

  it('stubs domestic final matches so champions stay resolvable', () => {
    const season = makeSeason({
      fixtures: [makeFixture({
        id: 'fixture:final',
        competitionId: league.id,
        stage: 'final',
        status: 'completed',
        matchId: 'match:final',
      })],
      matches: {
        'match:final': makeMatch({
          id: 'match:final',
          competitionId: league.id,
          homePenaltyScore: 4,
          awayPenaltyScore: 3,
          events: [goalEvent],
        }),
      },
    });
    archiveSeasonMatches(stateWith(season), season);
    const match = season.matches['match:final'];
    expect(match.events).toEqual([]);
    expect(match.homePenaltyScore).toBe(4);
    expect(match.awayPenaltyScore).toBe(3);
  });

  it('keeps Club World Cup match detail fully intact (events, lineups, ratings)', () => {
    const season = makeSeason({
      matches: {
        'match:cwc': makeMatch({
          id: 'match:cwc',
          competitionId: clubWorldCup.id,
          events: [goalEvent],
        }),
      },
    });
    archiveSeasonMatches(stateWith(season), season);
    const match = season.matches['match:cwc'];
    expect(match).toBeDefined();
    expect(match.events).toEqual([goalEvent]);
    expect(match.playerRatings).toEqual({ 'player:eng-001': 7.4 });
    expect(match.homeLineup.starters).toHaveLength(11);
    expect(match.awayLineup.starters).toHaveLength(11);
  });

  it('backfills staff history from retained matches of past seasons on load, without touching matches', () => {
    const coach = makeStaff({ id: 'staff:late-coach', clubId: null, role: 'head_coach', clubHistory: [] });
    const season = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      matches: {
        'match:cwc-final': makeMatch({
          id: 'match:cwc-final',
          competitionId: clubWorldCup.id,
          homeClubId: 'club:ger-bayern-munich',
          awayClubId: 'club:ita-atalanta',
          homeCoachId: coach.id,
          awayCoachId: 'staff:missing',
          homeScore: 3,
          awayScore: 7,
          events: [goalEvent],
        }),
      },
    });
    const current = makeSeason({ id: 'season:2025-26', year: 2025 });
    const game = makeGameState({
      competitions: { [clubWorldCup.id]: clubWorldCup },
      staff: { [coach.id]: coach },
      seasons: [season, current],
      currentSeasonId: current.id,
    });
    const matchBefore = JSON.stringify(season.matches['match:cwc-final']);

    archivePastSeasons(game);

    expect(game.staff[coach.id].clubHistory).toEqual([
      { seasonId: 'season:2024-25', clubId: 'club:ger-bayern-munich', role: 'head_coach' },
    ]);
    // Match record itself is untouched by the repair.
    expect(JSON.stringify(season.matches['match:cwc-final'])).toBe(matchBefore);
    // Idempotent on a second load.
    backfillStaffHistoryFromMatches(game);
    expect(game.staff[coach.id].clubHistory).toHaveLength(1);
  });

  it('keeps World Cup, continental finals, and U-20 finals detail fully intact', () => {
    const wc = makeCompetition({ id: 'competition:fifa-world-cup', type: 'international_tournament', format: 'world_cup_32' });
    const asianCup = makeCompetition({ id: 'competition:afc-asian-cup', type: 'international_tournament', format: 'group_knockout' });
    const u20Wc = makeCompetition({ id: 'competition:fifa-u20-world-cup', type: 'international_u20', format: 'world_cup_48' });
    const euroU19 = makeCompetition({ id: 'competition:uefa-u19-championship', type: 'international_u20', format: 'group_knockout' });
    const season = makeSeason({
      matches: {
        'match:wc': makeMatch({ id: 'match:wc', competitionId: wc.id, homeClubId: 'nt:senior:country:eng', awayClubId: 'nt:senior:country:fra', events: [goalEvent] }),
        'match:asian': makeMatch({ id: 'match:asian', competitionId: asianCup.id, homeClubId: 'nt:senior:country:jpn', awayClubId: 'nt:senior:country:kor', events: [goalEvent] }),
        'match:u20wc': makeMatch({ id: 'match:u20wc', competitionId: u20Wc.id, homeClubId: 'nt:u20:country:eng', awayClubId: 'nt:u20:country:fra', events: [goalEvent] }),
        'match:u19': makeMatch({ id: 'match:u19', competitionId: euroU19.id, homeClubId: 'nt:u20:country:eng', awayClubId: 'nt:u20:country:fra', events: [goalEvent] }),
      },
    });
    const game = makeGameState({
      competitions: { [wc.id]: wc, [asianCup.id]: asianCup, [u20Wc.id]: u20Wc, [euroU19.id]: euroU19 },
      seasons: [season],
      currentSeasonId: season.id,
    });
    archiveSeasonMatches(game, season);
    for (const id of ['match:wc', 'match:asian', 'match:u20wc', 'match:u19']) {
      expect(season.matches[id].events).toEqual([goalEvent]);
    }
  });

  it('stubs past qualifier, Nations League, friendly, and regional matches: goals/cards/subs/injuries kept, other timeline events cleared, ratings and lineups kept', () => {
    const wcq = makeCompetition({ id: 'competition:wcq-uefa', type: 'international_qualifier', format: 'wc_qualifier' });
    const nationsLeague = makeCompetition({ id: 'competition:uefa-nations-league', type: 'international_nations_league', format: 'nations_league' });
    const friendly = makeCompetition({ id: 'competition:international-friendlies', type: 'international_friendly', format: 'international_friendly' });
    const regional = makeCompetition({ id: 'competition:aff-championship', type: 'international_regional', format: 'group_knockout' });
    const u20q = makeCompetition({ id: 'competition:u20q-uefa', type: 'international_u20', format: 'u20_qualifier' });
    const u20Friendly = makeCompetition({ id: 'competition:u20-international-friendlies', type: 'international_u20', format: 'international_friendly' });
    const comps = [wcq, nationsLeague, friendly, regional, u20q, u20Friendly];
    const cardEvent = { id: 'event:card', minute: 55, type: 'yellow_card' as const, playerId: 'player:eng-001' };
    const redEvent = { id: 'event:red', minute: 80, type: 'red_card' as const, playerId: 'player:eng-003' };
    const subEvent = { id: 'event:sub', minute: 70, type: 'substitution' as const, playerId: 'player:eng-001', relatedPlayerId: 'player:eng-002' };
    const injuryEvent = { id: 'event:injury', minute: 33, type: 'injury' as const, playerId: 'player:eng-004' };
    const varEvent = { id: 'event:var', minute: 41, type: 'var_goal_awarded' as const, playerId: 'player:eng-001' };
    const season = makeSeason({
      matches: Object.fromEntries(comps.map((comp) => [`match:${comp.id}`, makeMatch({
        id: `match:${comp.id}`,
        competitionId: comp.id,
        homeClubId: 'nt:senior:country:eng',
        awayClubId: 'nt:senior:country:fra',
        events: [goalEvent, cardEvent, injuryEvent, subEvent, varEvent, redEvent],
      })])),
    });
    const game = makeGameState({
      competitions: Object.fromEntries(comps.map((comp) => [comp.id, comp])),
      seasons: [season],
      currentSeasonId: season.id,
    });
    archiveSeasonMatches(game, season);
    for (const comp of comps) {
      const match = season.matches[`match:${comp.id}`];
      expect(match, comp.id).toBeDefined();
      // Goals (with assists), cards, substitutions, and injuries survive so
      // past matches stay reviewable and scorer/TOT tallies stay derivable;
      // VAR and other timeline events are dropped.
      expect(match.events).toEqual([goalEvent, cardEvent, injuryEvent, subEvent, redEvent]);
      expect(match.playerRatings).toEqual({ 'player:eng-001': 7.4 });
      expect(match.homeLineup.starters).toHaveLength(11);
      expect(match.homeScore).toBe(2);
    }
  });

  it('archives only non-current seasons', () => {
    const past = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      matches: {
        'match:past': makeMatch({ id: 'match:past', competitionId: league.id, events: [goalEvent] }),
      },
    });
    const current = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      matches: {
        'match:current': makeMatch({ id: 'match:current', competitionId: league.id, events: [goalEvent] }),
      },
    });
    const game = makeGameState({
      competitions: { [league.id]: league, [continental.id]: continental },
      seasons: [past, current],
      currentSeasonId: current.id,
    });
    archivePastSeasons(game);
    expect(past.matches['match:past']).toBeUndefined();
    expect(current.matches['match:current'].events).toEqual([goalEvent]);
  });

  it('keeps third-place match stubs and passes referential integrity after archiving past seasons', () => {
    const prem = makeCompetition({ id: 'competition:eng-premier-league', type: 'league', teamCount: 2 });
    const arsenal = makeClub({ id: 'club:eng-arsenal', competitionId: prem.id });
    const chelsea = makeClub({ id: 'club:eng-chelsea', competitionId: prem.id });
    const past = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: { [prem.id]: [arsenal.id, chelsea.id] },
      fixtures: [
        makeFixture({
          id: 'fixture:past-league',
          seasonId: 'season:2024-25',
          competitionId: prem.id,
          homeClubId: arsenal.id,
          awayClubId: chelsea.id,
          status: 'completed',
          homeScore: 1,
          awayScore: 0,
          matchId: 'match:past-league',
        }),
        makeFixture({
          id: 'fixture:past-third',
          seasonId: 'season:2024-25',
          competitionId: prem.id,
          homeClubId: arsenal.id,
          awayClubId: chelsea.id,
          stage: 'third_place',
          status: 'completed',
          homeScore: 3,
          awayScore: 2,
          matchId: 'match:past-third',
        }),
      ],
      matches: {
        'match:past-league': makeMatch({
          id: 'match:past-league',
          fixtureId: 'fixture:past-league',
          competitionId: prem.id,
          homeClubId: arsenal.id,
          awayClubId: chelsea.id,
          events: [goalEvent],
        }),
        'match:past-third': makeMatch({
          id: 'match:past-third',
          fixtureId: 'fixture:past-third',
          competitionId: prem.id,
          homeClubId: arsenal.id,
          awayClubId: chelsea.id,
          homeCoachId: 'staff:eng-001',
          awayCoachId: 'staff:eng-001',
          homeLineup: { formation: '4-3-3', starters: ['player:eng-001'], bench: [], captainId: 'player:eng-001' },
          awayLineup: { formation: '4-3-3', starters: ['player:eng-001'], bench: [], captainId: 'player:eng-001' },
          homeScore: 3,
          awayScore: 2,
          events: [goalEvent],
        }),
      },
      standings: { [prem.id]: [] },
    });
    const current = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [prem.id]: [arsenal.id, chelsea.id] },
      fixtures: [],
      matches: {},
      standings: { [prem.id]: [] },
    });
    const game = makeGameState({
      competitions: { [prem.id]: prem },
      clubs: { [arsenal.id]: arsenal, [chelsea.id]: chelsea },
      seasons: [past, current],
      currentSeasonId: current.id,
    });

    archivePastSeasons(game);
    expect(past.matches['match:past-league']).toBeUndefined();
    expect(past.fixtures[0].matchId).toBeNull();
    expect(past.matches['match:past-third'].events).toEqual([]);
    expect(past.fixtures[1].matchId).toBe('match:past-third');
    expect(() => assertReferentialIntegrity(game)).not.toThrow();
  });
});
