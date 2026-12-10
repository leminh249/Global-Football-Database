import { describe, expect, it } from 'vitest';
import type { GameState } from '../domain/types';
import { gameStateSchema } from '../domain/schema';
import {
  makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makePlayer,
  makeReferee, makeSeason, makeStaff, makeStanding,
} from '../test/fixtures';
import {
  findMatch, getClubHonors, getClubSeasonHistory, getCompetitionProgress,
  getCompetitionTable, getFeaturedFixtures, getFilteredFixtures,
  getMatchEventLabel, getPlayerInternationalHistory, getPlayerInternationalTotals, getPlayerNationalHonors,
  getPlayerNationalTeamIds, getPlayerRecentRatings, getRefereeStats,
  getStaffNationalHonors, getStaffNationalTeamIds, getTopAssists,
  getTopScorers, getTransferWindowStatus, getUpcomingFixtures,
} from './queries';

const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', teamCount: 4, tier: 1, type: 'league' });
const clubs = Array.from({ length: 4 }, (_, index) => makeClub({
  id: `club:${index}`, name: `Club ${index}`, competitionId: competition.id, reputation: 50 + index,
}));
const players = [
  makePlayer({ id: 'player:a', clubId: clubs[0].id, seasonStats: { appearances: 3, goals: 5, assists: 2, yellowCards: 0, redCards: 0, minutes: 270, ratingSum: 21 } }),
  makePlayer({ id: 'player:b', clubId: clubs[1].id, seasonStats: { appearances: 3, goals: 3, assists: 4, yellowCards: 0, redCards: 0, minutes: 270, ratingSum: 20 } }),
  makePlayer({ id: 'player:c', clubId: clubs[2].id, seasonStats: { appearances: 3, goals: 0, assists: 6, yellowCards: 0, redCards: 0, minutes: 270, ratingSum: 19 } }),
];
const fixtures = [
  makeFixture({ id: 'fixture:1', competitionId: competition.id, week: 1, date: '2025-08-09', homeClubId: clubs[0].id, awayClubId: clubs[1].id, status: 'completed', homeScore: 2, awayScore: 1, matchId: 'match:1' }),
  makeFixture({ id: 'fixture:2', competitionId: competition.id, week: 2, date: '2025-08-16', homeClubId: clubs[2].id, awayClubId: clubs[3].id }),
  makeFixture({ id: 'fixture:3', competitionId: competition.id, week: 2, date: '2025-08-16', homeClubId: clubs[1].id, awayClubId: clubs[0].id }),
];
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  currentWeek: 2,
  competitionClubs: { [competition.id]: clubs.map((club) => club.id) },
  fixtures,
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: clubs[0].id, points: 3, goalsFor: 2, goalsAgainst: 1, played: 1 }),
      makeStanding({ competitionId: competition.id, clubId: clubs[2].id, points: 0 }),
      makeStanding({ competitionId: competition.id, clubId: clubs[3].id, points: 0 }),
      makeStanding({ competitionId: competition.id, clubId: clubs[1].id, points: 0, goalsFor: 1, goalsAgainst: 2, played: 1 }),
    ],
  },
});
const game = makeGameState({
  competitions: { [competition.id]: competition },
  clubs: Object.fromEntries(clubs.map((club) => [club.id, club])),
  players: Object.fromEntries(players.map((player) => [player.id, player])),
  seasons: [season],
  currentSeasonId: season.id,
});

describe('read models', () => {
  it('sorts tables and reports progress', () => {
    expect(getCompetitionTable(season, competition.id).map((row) => row.clubId)).toEqual([
      'club:0', 'club:2', 'club:3', 'club:1',
    ]);
    expect(getCompetitionProgress(season, competition.id)).toEqual({ played: 1, total: 3 });
  });

  it('finds top scorers and assists', () => {
    expect(getTopScorers(game, season.id, competition.id).map((row) => row.playerId)).toEqual(['player:a', 'player:b', 'player:c']);
    expect(getTopScorers(game, season.id, competition.id)[0]).toMatchObject({ goals: 5, assists: 2 });
    expect(getTopAssists(game, season.id, competition.id).map((row) => row.playerId)).toEqual(['player:c', 'player:b', 'player:a']);
    expect(getTopAssists(game, season.id, competition.id)[0]).toMatchObject({ goals: 0, assists: 6 });
  });

  it('falls back to club history for archived past-season scorers', () => {
    const pastSeason = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: { [competition.id]: clubs.map((club) => club.id) },
      // Archived at rollover: club match events are dropped, ratings/scores kept.
      matches: {
        'match:archived': makeMatch({
          id: 'match:archived',
          competitionId: competition.id,
          homeClubId: clubs[0].id,
          awayClubId: clubs[1].id,
          events: [],
        }),
      },
    });
    const scorer = makePlayer({
      id: 'player:past-star',
      clubId: clubs[0].id,
      clubHistory: [
        { seasonId: pastSeason.id, clubId: clubs[0].id, appearances: 30, goals: 7, assists: 3 },
      ],
    });
    const archivedGame = makeGameState({
      competitions: { [competition.id]: competition },
      clubs: Object.fromEntries(clubs.map((club) => [club.id, club])),
      players: { [scorer.id]: scorer },
      seasons: [pastSeason, season],
      currentSeasonId: season.id,
    });
    const rows = getTopScorers(archivedGame, pastSeason.id, competition.id);
    expect(rows[0]).toMatchObject({ playerId: 'player:past-star', goals: 7, assists: 3 });
  });

  it('breaks ties identically by primary stat, secondary stat, displayName, then playerId across large player pools', () => {
    const bulkPlayers: Record<string, ReturnType<typeof makePlayer>> = {};
    for (let i = 0; i < 5_000; i += 1) {
      const id = `player:bulk-${String(i).padStart(4, '0')}`;
      bulkPlayers[id] = makePlayer({
        id,
        clubId: clubs[0].id,
        displayName: `Player ${String(5000 - i).padStart(4, '0')}`,
        seasonStats: { appearances: 10, goals: i % 4, assists: i % 3, yellowCards: 0, redCards: 0, minutes: 900, ratingSum: 70 },
      });
    }
    // Add explicit tie cases at the top
    bulkPlayers['player:tie-b'] = makePlayer({
      id: 'player:tie-b', clubId: clubs[0].id, displayName: 'Alex Smith',
      seasonStats: { appearances: 10, goals: 12, assists: 5, yellowCards: 0, redCards: 0, minutes: 900, ratingSum: 75 },
    });
    bulkPlayers['player:tie-a'] = makePlayer({
      id: 'player:tie-a', clubId: clubs[0].id, displayName: 'Alex Smith',
      seasonStats: { appearances: 10, goals: 12, assists: 5, yellowCards: 0, redCards: 0, minutes: 900, ratingSum: 75 },
    });
    bulkPlayers['player:tie-c'] = makePlayer({
      id: 'player:tie-c', clubId: clubs[0].id, displayName: 'Aaron Young',
      seasonStats: { appearances: 10, goals: 12, assists: 5, yellowCards: 0, redCards: 0, minutes: 900, ratingSum: 75 },
    });
    bulkPlayers['player:top'] = makePlayer({
      id: 'player:top', clubId: clubs[0].id, displayName: 'Zed Striker',
      seasonStats: { appearances: 10, goals: 12, assists: 6, yellowCards: 0, redCards: 0, minutes: 900, ratingSum: 78 },
    });

    const bulkGame = makeGameState({
      ...game,
      players: bulkPlayers,
      seasons: [season],
      currentSeasonId: season.id,
    });

    const top4 = getTopScorers(bulkGame, season.id, undefined, 4);
    expect(top4.map((r) => r.playerId)).toEqual([
      'player:top',
      'player:tie-c',
      'player:tie-a',
      'player:tie-b',
    ]);
    const topAssists2 = getTopAssists(bulkGame, season.id, undefined, 2);
    expect(topAssists2.map((r) => r.playerId)).toEqual(['player:top', 'player:tie-c']);
  });

  it('separates top scorers and assists per competition including Champions League and Europa League', () => {
    const ucl = makeCompetition({
      id: 'competition:uefa-champions-league',
      name: 'UEFA Champions League',
      type: 'continental',
      countryId: null,
      tier: null,
      teamCount: 36,
      format: 'continental_league_phase',
    });
    const uel = makeCompetition({
      id: 'competition:uefa-europa-league',
      name: 'UEFA Europa League',
      type: 'continental',
      countryId: null,
      tier: null,
      teamCount: 36,
      format: 'continental_league_phase',
    });
    const leagueMatch = makeMatch({
      id: 'match:league-1',
      fixtureId: 'fixture:1',
      competitionId: competition.id,
      homeClubId: clubs[0].id,
      awayClubId: clubs[1].id,
      homeScore: 3,
      awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: ['player:a'], bench: [], captainId: 'player:a' },
      awayLineup: { formation: '4-3-3', starters: ['player:b'], bench: [], captainId: 'player:b' },
      playerRatings: { 'player:a': 8.8, 'player:b': 7.1 },
      events: [
        { id: 'e1', minute: 10, type: 'goal', clubId: clubs[0].id, playerId: 'player:a', scoreAfter: { home: 1, away: 0 } },
        { id: 'e2', minute: 25, type: 'goal', clubId: clubs[0].id, playerId: 'player:a', scoreAfter: { home: 2, away: 0 } },
        { id: 'e3', minute: 50, type: 'penalty_goal', clubId: clubs[0].id, playerId: 'player:a', scoreAfter: { home: 3, away: 0 } },
        { id: 'e4', minute: 70, type: 'goal', clubId: clubs[1].id, playerId: 'player:b', scoreAfter: { home: 3, away: 1 } },
      ],
    });
    const uclMatch = makeMatch({
      id: 'match:ucl-1',
      fixtureId: 'fixture:ucl-1',
      competitionId: ucl.id,
      homeClubId: clubs[1].id,
      awayClubId: clubs[0].id,
      homeScore: 2,
      awayScore: 0,
      homeLineup: { formation: '4-3-3', starters: ['player:b'], bench: [], captainId: 'player:b' },
      awayLineup: { formation: '4-3-3', starters: ['player:a'], bench: [], captainId: 'player:a' },
      playerRatings: { 'player:b': 8.6, 'player:a': 6.4 },
      events: [
        { id: 'e5', minute: 15, type: 'goal', clubId: clubs[1].id, playerId: 'player:b', relatedPlayerId: 'player:b', scoreAfter: { home: 1, away: 0 } },
        { id: 'e6', minute: 80, type: 'goal', clubId: clubs[1].id, playerId: 'player:b', scoreAfter: { home: 2, away: 0 } },
      ],
    });

    const multiCompSeason = makeSeason({
      ...season,
      competitionClubs: {
        [competition.id]: [clubs[0].id, clubs[1].id],
        [ucl.id]: [clubs[0].id, clubs[1].id],
        [uel.id]: [clubs[2].id, clubs[3].id],
      },
      matches: {
        [leagueMatch.id]: leagueMatch,
        [uclMatch.id]: uclMatch,
      },
    });
    const multiCompGame = makeGameState({
      ...game,
      competitions: {
        [competition.id]: competition,
        [ucl.id]: ucl,
        [uel.id]: uel,
      },
      seasons: [multiCompSeason],
      currentSeasonId: multiCompSeason.id,
    });

    const leagueScorers = getTopScorers(multiCompGame, multiCompSeason.id, competition.id);
    expect(leagueScorers.map((r) => ({ id: r.playerId, goals: r.goals, apps: r.appearances }))).toEqual([
      { id: 'player:a', goals: 3, apps: 1 },
      { id: 'player:b', goals: 1, apps: 1 },
    ]);

    const uclScorers = getTopScorers(multiCompGame, multiCompSeason.id, ucl.id);
    expect(uclScorers.map((r) => ({ id: r.playerId, goals: r.goals, apps: r.appearances }))).toEqual([
      { id: 'player:b', goals: 2, apps: 1 },
      { id: 'player:a', goals: 0, apps: 1 },
    ]);

    const uelScorers = getTopScorers(multiCompGame, multiCompSeason.id, uel.id);
    expect(uelScorers).toEqual([]);
  });

  it('keeps the finished season scoring charts during the off-season', () => {
    const finishedSeason = makeSeason({
      ...season,
      phase: 'offseason',
      currentWeek: 34,
      offseasonWeek: 1,
    });
    const archivedPlayers = players.map((player) => makePlayer({
      id: player.id,
      clubId: player.clubId,
      displayName: player.displayName,
      seasonStats: {
        appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0,
        minutes: 0, ratingSum: 0,
      },
      clubHistory: [{
        seasonId: finishedSeason.id,
        clubId: player.clubId!,
        appearances: player.seasonStats.appearances,
        goals: player.seasonStats.goals,
        assists: player.seasonStats.assists,
      }],
    }));
    const finishedGame = makeGameState({
      ...game,
      seasons: [finishedSeason],
      currentSeasonId: finishedSeason.id,
      players: Object.fromEntries(archivedPlayers.map((player) => [player.id, player])),
    });

    expect(getTopScorers(finishedGame, finishedSeason.id, competition.id).map((row) => row.playerId))
      .toEqual(['player:a', 'player:b', 'player:c']);
    expect(getTopAssists(finishedGame, finishedSeason.id, competition.id)[0])
      .toMatchObject({ playerId: 'player:c', assists: 6 });
  });

  it('orders upcoming and featured fixtures by date and reputation', () => {
    expect(getUpcomingFixtures(season, 2).map((fixture) => fixture.id)).toEqual(['fixture:2', 'fixture:3']);
    expect(getFeaturedFixtures(game, season, 2, 1)[0].id).toBe('fixture:2');
  });

  it('reports the transfer window', () => {
    expect(getTransferWindowStatus(season)).toEqual({ open: false, label: 'Window closed' });
    expect(getTransferWindowStatus({ ...season, currentWeek: 18 })).toEqual({ open: true, label: 'Mid-season window open' });
    expect(getTransferWindowStatus({ ...season, phase: 'midseason', currentWeek: 17 })).toEqual({ open: true, label: 'Mid-season window open' });
    expect(getTransferWindowStatus({ ...season, phase: 'offseason', offseasonWeek: 3 })).toEqual({ open: true, label: 'Off-season window open' });
  });
});

describe('club, player, and referee read models', () => {
  const domestic = makeCompetition({
    id: 'competition:honor', name: 'Honor League', shortName: 'HL',
    teamCount: 2, tier: 1, type: 'league',
  });
  const continental = makeCompetition({
    id: 'competition:honor-cup', name: 'Honor Cup', shortName: 'HC',
    teamCount: 2, tier: null, type: 'continental', countryId: null,
    format: 'continental_league_phase',
  });
  const a = makeClub({ id: 'club:honor-a', name: 'Honor Alpha', competitionId: domestic.id });
  const b = makeClub({ id: 'club:honor-b', name: 'Honor Beta', competitionId: domestic.id });
  const player = makePlayer({ id: 'player:honor', clubId: a.id, displayName: 'H. Player' });
  const referee = makeReferee({
    id: 'referee:honor', matches: 10, yellowCards: 40, redCards: 4, penalties: 5,
  });
  const match = makeMatch({
    id: 'match:honor',
    fixtureId: 'fixture:honor',
    competitionId: domestic.id,
    homeClubId: a.id,
    awayClubId: b.id,
    homeScore: 2,
    awayScore: 0,
    homeLineup: { formation: '4-3-3', starters: [player.id], bench: [], captainId: player.id },
    awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: player.id },
    playerRatings: { [player.id]: 8.2 },
    refereeId: referee.id,
  });
  const finalMatch = makeMatch({
    id: 'match:honor-final',
    fixtureId: 'fixture:honor-final',
    competitionId: continental.id,
    homeClubId: a.id,
    awayClubId: b.id,
    homeScore: 1,
    awayScore: 0,
    playerRatings: {},
    refereeId: referee.id,
  });
  const domesticFixture = makeFixture({
    id: 'fixture:honor', competitionId: domestic.id, week: 1,
    homeClubId: a.id, awayClubId: b.id, status: 'completed',
    homeScore: 2, awayScore: 0, matchId: match.id,
  });
  const finalFixture = makeFixture({
    id: 'fixture:honor-final', competitionId: continental.id, week: 34,
    stage: 'final', homeClubId: a.id, awayClubId: b.id, status: 'completed',
    homeScore: 1, awayScore: 0, matchId: finalMatch.id,
  });
  const honorSeason = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [domestic.id]: [a.id, b.id], [continental.id]: [a.id, b.id] },
    continentalStages: { [continental.id]: 'complete' },
    fixtures: [domesticFixture, finalFixture],
    standings: {
      [domestic.id]: [
        makeStanding({ competitionId: domestic.id, clubId: a.id, points: 3, played: 1 }),
        makeStanding({ competitionId: domestic.id, clubId: b.id, points: 0, played: 1 }),
      ],
    },
    matches: { [match.id]: match, [finalMatch.id]: finalMatch },
  });
  const state = makeGameState({
    competitions: { [domestic.id]: domestic, [continental.id]: continental },
    clubs: { [a.id]: a, [b.id]: b },
    players: { [player.id]: player },
    referees: { [referee.id]: referee },
    seasons: [honorSeason],
    currentSeasonId: honorSeason.id,
  });

  it('reports club honors, season history, player ratings, and referee stats', () => {
    const honors = getClubHonors(state, a.id);
    expect(honors).toHaveLength(2);
    expect(honors.map((honor) => honor.competitionId).sort()).toEqual([domestic.id, continental.id]);
    expect(getClubHonors(state, b.id)).toEqual([]);

    expect(getClubSeasonHistory(state, a.id)).toEqual([{
      seasonId: honorSeason.id,
      seasonYear: 2025,
      competitionId: domestic.id,
      position: 1,
      points: 3,
      played: 1,
    }]);

    expect(getPlayerRecentRatings(state, player.id)).toEqual([{
      matchId: match.id,
      date: match.date,
      competitionId: domestic.id,
      rating: 8.2,
      opponentClubId: b.id,
    }]);

    expect(getRefereeStats(state, referee.id)).toEqual({
      matches: 10,
      yellowCards: 40,
      redCards: 4,
      penalties: 5,
      cardsPerMatch: 4.4,
    });
    expect(getRefereeStats(state, 'referee:missing')).toBeNull();
  });

  it('requires a completed domestic season before awarding a league honor', () => {
    const incompleteSeason = {
      ...honorSeason,
      fixtures: [{ ...domesticFixture, status: 'scheduled' as const, matchId: null }],
      matches: {},
    };
    const incomplete = makeGameState({
      competitions: state.competitions,
      clubs: state.clubs,
      players: state.players,
      referees: state.referees,
      seasons: [incompleteSeason],
      currentSeasonId: incompleteSeason.id,
    });

    expect(getClubHonors(incomplete, a.id)).toEqual([]);
  });
});

describe('match and fixture read models', () => {
  const competition = makeCompetition({
    id: 'competition:match', name: 'Match League', shortName: 'ML',
    teamCount: 2, tier: 1, type: 'league',
  });
  const home = makeClub({ id: 'club:match-home', name: 'Home Town', competitionId: competition.id });
  const away = makeClub({ id: 'club:match-away', name: 'Away Town', competitionId: competition.id });
  const neutral = makeClub({ id: 'club:match-neutral', name: 'Neutral Town', competitionId: competition.id });
  const scorer = makePlayer({
    id: 'player:scorer', clubId: home.id, displayName: 'Sam Scorer',
  });
  const match = makeMatch({
    id: 'match:read-model',
    competitionId: competition.id,
    homeClubId: home.id,
    awayClubId: away.id,
    playerRatings: {},
  });
  const firstFixture = makeFixture({
    id: 'fixture:read-1', seasonId: 'season:2025-26', competitionId: competition.id,
    week: 1, date: '2025-08-09', homeClubId: home.id, awayClubId: away.id,
    status: 'completed', homeScore: 2, awayScore: 1, matchId: match.id,
  });
  const secondFixture = makeFixture({
    id: 'fixture:read-2', seasonId: 'season:2025-26', competitionId: competition.id,
    week: 2, date: '2025-08-16', homeClubId: away.id, awayClubId: home.id,
  });
  const thirdFixture = makeFixture({
    id: 'fixture:read-3', seasonId: 'season:2025-26', competitionId: competition.id,
    week: 3, date: '2025-08-23', homeClubId: away.id, awayClubId: neutral.id,
  });
  const matchSeason = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [competition.id]: [home.id, away.id, neutral.id] },
    fixtures: [secondFixture, thirdFixture, firstFixture],
    matches: { [match.id]: match },
  });
  const state = makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [home.id]: home, [away.id]: away, [neutral.id]: neutral },
    players: { [scorer.id]: scorer },
    seasons: [matchSeason],
    currentSeasonId: matchSeason.id,
  });

  it('finds matches by id and reports missing ones', () => {
    expect(findMatch(state, match.id)).toEqual({ season: matchSeason, match });
    expect(findMatch(state, 'match:missing')).toBeNull();
  });

  it('filters fixtures by season, club, competition, and week', () => {
    expect(getFilteredFixtures(state, { seasonId: matchSeason.id }).map((fixture) => fixture.id))
      .toEqual(['fixture:read-1', 'fixture:read-2', 'fixture:read-3']);
    expect(getFilteredFixtures(state, { seasonId: matchSeason.id, clubId: home.id }).map((fixture) => fixture.id))
      .toEqual(['fixture:read-1', 'fixture:read-2']);
    expect(getFilteredFixtures(state, { seasonId: matchSeason.id, week: 2 }).map((fixture) => fixture.id))
      .toEqual(['fixture:read-2']);
    expect(getFilteredFixtures(state, { seasonId: 'season:missing' })).toEqual([]);
  });

  it('filters fixtures by stage and by free-text team or competition name', () => {
    const groupFixture = makeFixture({
      id: 'fixture:stage-group', seasonId: matchSeason.id, competitionId: competition.id,
      week: 1, date: '2025-08-09', homeClubId: home.id, awayClubId: away.id,
      stage: 'group_stage',
    });
    const knockoutFixture = makeFixture({
      id: 'fixture:stage-ko', seasonId: matchSeason.id, competitionId: competition.id,
      week: 2, date: '2025-08-16', homeClubId: home.id, awayClubId: neutral.id,
      stage: 'round_of_16',
    });
    const stagedState = makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [home.id]: home, [away.id]: away, [neutral.id]: neutral },
      seasons: [{ ...matchSeason, fixtures: [groupFixture, knockoutFixture] }],
      currentSeasonId: matchSeason.id,
    });

    expect(getFilteredFixtures(stagedState, { seasonId: matchSeason.id, stage: 'group_stage' }))
      .toEqual([groupFixture]);
    expect(getFilteredFixtures(stagedState, { seasonId: matchSeason.id, search: 'neutral' }))
      .toEqual([knockoutFixture]);
    expect(getFilteredFixtures(stagedState, { seasonId: matchSeason.id, search: 'MATCH LEAGUE' }))
      .toEqual([groupFixture, knockoutFixture]);
    expect(getFilteredFixtures(stagedState, {
      seasonId: matchSeason.id, stage: 'round_of_16', clubId: home.id, search: 'neutral',
    })).toEqual([knockoutFixture]);
  });

  it('labels goals with the scorer and the score after', () => {
    const label = getMatchEventLabel({
      id: 'event:goal', minute: 12, type: 'goal', clubId: home.id,
      playerId: scorer.id, scoreAfter: { home: 1, away: 0 },
    }, state);

    expect(label).toContain('Sam Scorer');
    expect(label).toMatch(/1[–-]0/);
  });
});

describe('international history and honors read models', () => {
  const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
  const france = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA', flagCode: 'fr' });
  const worldCup = makeCompetition({
    id: 'competition:fifa-world-cup',
    name: 'FIFA World Cup',
    shortName: 'WC',
    type: 'international_tournament',
    countryId: null,
    tier: null,
    format: 'world_cup_32',
  });
  const u20Cup = makeCompetition({
    id: 'competition:fifa-u20-world-cup',
    name: 'FIFA U-20 World Cup',
    shortName: 'U20 WC',
    type: 'international_u20',
    countryId: null,
    tier: null,
    format: 'u20_groups_of_6',
  });

  const star = makePlayer({
    id: 'player:star',
    displayName: 'Star Player',
    nationalityId: england.id,
    capTiedCountryId: england.id,
  });
  const teammate = makePlayer({
    id: 'player:mate',
    displayName: 'Mate Player',
    nationalityId: england.id,
  });
  const unusedBench = makePlayer({
    id: 'player:bench',
    displayName: 'Unused Bench',
    nationalityId: england.id,
  });
  const headCoach = makeStaff({
    id: 'staff:nt-head',
    clubId: null,
    nationalTeamId: 'nt:senior:country:eng',
    role: 'head_coach',
    nationalTeamHistory: [
      { seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
    ],
  });
  const assistantCoach = makeStaff({
    id: 'staff:nt-asst',
    clubId: null,
    nationalTeamId: 'nt:senior:country:eng',
    role: 'assistant',
    nationalTeamHistory: [
      { seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:eng', role: 'assistant' },
    ],
  });

  const seniorMatch2025 = makeMatch({
    id: 'match:intl-2025',
    fixtureId: 'fixture:intl-2025',
    competitionId: worldCup.id,
    date: '2025-10-12',
    homeClubId: 'nt:senior:country:eng',
    awayClubId: 'nt:senior:country:fra',
    homeScore: 2,
    awayScore: 1,
    homeCoachId: headCoach.id,
    awayCoachId: 'staff:fra-head',
    homeLineup: { formation: '4-3-3', starters: [star.id, teammate.id], bench: [unusedBench.id], captainId: star.id },
    awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
    playerRatings: { [star.id]: 8.4, [teammate.id]: 7.2 },
    events: [
      { id: 'e1', minute: 15, type: 'goal', clubId: 'nt:senior:country:eng', playerId: star.id, relatedPlayerId: teammate.id },
      { id: 'e2', minute: 60, type: 'penalty_goal', clubId: 'nt:senior:country:eng', playerId: star.id },
    ],
  });

  const seniorMatch2026 = makeMatch({
    id: 'match:intl-2026',
    fixtureId: 'fixture:intl-2026',
    competitionId: worldCup.id,
    date: '2026-06-20',
    homeClubId: 'nt:senior:country:fra',
    awayClubId: 'nt:senior:country:eng',
    homeScore: 0,
    awayScore: 1,
    homeCoachId: 'staff:fra-head',
    awayCoachId: headCoach.id,
    homeLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
    awayLineup: { formation: '4-3-3', starters: [star.id, teammate.id], bench: [], captainId: star.id },
    playerRatings: { [star.id]: 7.8, [teammate.id]: 7.6 },
    events: [
      { id: 'e3', minute: 77, type: 'goal', clubId: 'nt:senior:country:eng', playerId: teammate.id, relatedPlayerId: star.id },
    ],
  });

  const u20Match2025 = makeMatch({
    id: 'match:u20-2025',
    fixtureId: 'fixture:u20-2025',
    competitionId: u20Cup.id,
    date: '2025-09-05',
    homeClubId: 'nt:u20:country:eng',
    awayClubId: 'nt:u20:country:fra',
    homeScore: 1,
    awayScore: 0,
    homeCoachId: 'staff:u20-head',
    awayCoachId: 'staff:fra-u20',
    homeLineup: { formation: '4-3-3', starters: [star.id], bench: [], captainId: star.id },
    awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:opp' },
    playerRatings: { [star.id]: 8.0 },
    events: [
      { id: 'e4', minute: 30, type: 'goal', clubId: 'nt:u20:country:eng', playerId: star.id },
    ],
  });

  const intlSeason = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    matches: {
      [seniorMatch2025.id]: seniorMatch2025,
      [seniorMatch2026.id]: seniorMatch2026,
      [u20Match2025.id]: u20Match2025,
    },
  });

  const intlState = makeGameState({
    countries: { [england.id]: england, [france.id]: france },
    competitions: { [worldCup.id]: worldCup, [u20Cup.id]: u20Cup },
    nationalTeams: {
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: england.id,
        tier: 'senior',
        active: true,
        fifaPoints: 1800,
        fifaRank: 4,
        previousFifaRank: 5,
        strengthTier: 'strong',
        headCoachId: headCoach.id,
        assistantCoachId: assistantCoach.id,
        squadPlayerIds: [star.id, teammate.id, unusedBench.id],
        form: ['W', 'W'],
        honors: [
          {
            seasonId: 'season:2025-26',
            year: 2026,
            competitionId: worldCup.id,
            competitionName: worldCup.name,
            placement: 'winner',
          },
        ],
      },
      'nt:u20:country:eng': {
        id: 'nt:u20:country:eng',
        countryId: england.id,
        tier: 'u20',
        active: true,
        fifaPoints: 1500,
        fifaRank: 6,
        previousFifaRank: 6,
        strengthTier: 'strong',
        headCoachId: 'staff:u20-head',
        assistantCoachId: null,
        squadPlayerIds: [star.id],
        form: ['W'],
        honors: [
          {
            seasonId: 'season:2025-26',
            year: 2025,
            competitionId: u20Cup.id,
            competitionName: u20Cup.name,
            placement: 'third_place',
          },
        ],
      },
    },
    players: { [star.id]: star, [teammate.id]: teammate, [unusedBench.id]: unusedBench },
    staff: { [headCoach.id]: headCoach, [assistantCoach.id]: assistantCoach },
    seasons: [intlSeason],
    currentSeasonId: intlSeason.id,
  });

  it('aggregates player international history by calendar year and team tier', () => {
    expect(getPlayerInternationalHistory(intlState, star.id)).toEqual([
      {
        year: 2026,
        nationalTeamId: 'nt:senior:country:eng',
        tier: 'senior',
        appearances: 1,
        goals: 0,
        assists: 1,
        ratingSum: 7.8,
      },
      {
        year: 2025,
        nationalTeamId: 'nt:senior:country:eng',
        tier: 'senior',
        appearances: 1,
        goals: 2,
        assists: 0,
        ratingSum: 8.4,
      },
      {
        year: 2025,
        nationalTeamId: 'nt:u20:country:eng',
        tier: 'u20',
        appearances: 1,
        goals: 1,
        assists: 0,
        ratingSum: 8.0,
      },
    ]);
    // Unused bench player (not in playerRatings) has no appearances
    expect(getPlayerInternationalHistory(intlState, unusedBench.id)).toEqual([]);
  });

  it('recovers missing international counters from saved matches without double counting existing career totals', () => {
    expect(getPlayerInternationalTotals(intlState, star.id)).toEqual({
      internationalCaps: 2,
      internationalGoals: 2,
      internationalAssists: 1,
      u20Caps: 1,
      u20Goals: 1,
      u20Assists: 0,
      totalCaps: 3,
      totalGoals: 3,
      totalAssists: 1,
    });
    const imported = { ...intlState, players: { ...intlState.players, [star.id]: {
      ...star, internationalCaps: 112, internationalGoals: 68, internationalAssists: 41, u20Caps: 8, u20Goals: 3, u20Assists: 5,
    } } };
    expect(getPlayerInternationalTotals(imported, star.id)).toEqual({
      internationalCaps: 112,
      internationalGoals: 68,
      internationalAssists: 41,
      u20Caps: 8,
      u20Goals: 3,
      u20Assists: 5,
      totalCaps: 120,
      totalGoals: 71,
      totalAssists: 46,
    });
  });

  it('includes finals, qualifiers, regional cups, friendlies and U20 matches across saved seasons using match ratings', () => {
    const types = ['international_tournament', 'international_qualifier', 'international_regional', 'international_friendly', 'international_u20'] as const;
    const competitions = types.map((type, i) => makeCompetition({ id: `competition:intl:${i}`, type }));
    const matches = competitions.map((competition, i) => makeMatch({
      ...seniorMatch2026, id: `match:sync:${i}`, competitionId: competition.id,
      homeClubId: 'nt:senior:country:fra',
      awayClubId: i === 4 ? 'nt:u20:country:eng' : 'nt:senior:country:eng',
      playerRatings: { [star.id]: 7 + i / 10 },
    }));
    const oldSeason = makeSeason({ id: 'season:2024-25', year: 2024,
      matches: { old: { ...seniorMatch2025, id: 'match:old', date: '2024-10-01' } } });
    const state = makeGameState({ ...intlState,
      competitions: Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
      seasons: [oldSeason, { ...intlSeason, matches: Object.fromEntries(matches.map((match) => [match.id, match])) }],
    });
    const history = getPlayerInternationalHistory(state, star.id);
    expect(history.find((row) => row.year === 2026 && row.tier === 'senior'))
      .toMatchObject({ appearances: 4, assists: 4, ratingSum: 28.6 });
    expect(history.find((row) => row.year === 2026 && row.tier === 'u20'))
      .toMatchObject({ appearances: 1, ratingSum: 7.4 });
    expect(history.find((row) => row.year === 2024)).toMatchObject({ appearances: 1, goals: 2, ratingSum: 8.4 });
    expect(getPlayerInternationalHistory(state, unusedBench.id)).toEqual([]);
  });

  it('attributes national team honors only to players who appeared in the tournament', () => {
    expect(getPlayerNationalHonors(intlState, star.id)).toEqual([
      {
        seasonId: 'season:2025-26',
        year: 2026,
        competitionId: worldCup.id,
        competitionName: worldCup.name,
        placement: 'winner',
        nationalTeamId: 'nt:senior:country:eng',
      },
      {
        seasonId: 'season:2025-26',
        year: 2025,
        competitionId: u20Cup.id,
        competitionName: u20Cup.name,
        placement: 'third_place',
        nationalTeamId: 'nt:u20:country:eng',
      },
    ]);
    expect(getPlayerNationalHonors(intlState, unusedBench.id)).toEqual([]);
  });

  it('attributes national team honors to both head coach and assistant coach without duplicating', () => {
    const expected = [
      {
        seasonId: 'season:2025-26',
        year: 2026,
        competitionId: worldCup.id,
        competitionName: worldCup.name,
        placement: 'winner',
        nationalTeamId: 'nt:senior:country:eng',
      },
    ];
    expect(getStaffNationalHonors(intlState, headCoach.id)).toEqual(expected);
    expect(getStaffNationalHonors(intlState, assistantCoach.id)).toEqual(expected);
  });

  it('keeps summer assistant honors through save/load and departure without backdating employment history', () => {
    const state = structuredClone(intlState);
    const assistant = state.staff[assistantCoach.id];
    assistant.nationalTeamId = null;
    assistant.nationalTeamHistory = [];
    const match = state.seasons[0].matches[seniorMatch2025.id];
    Object.assign(match, { homeAssistantCoachId: assistant.id });
    state.seasons[0].matches = { [match.id]: { ...match, homeLineup: makeMatch().homeLineup, awayLineup: makeMatch().awayLineup } };
    const restored = gameStateSchema.parse(JSON.parse(JSON.stringify(state)));
    expect(getStaffNationalHonors(restored, assistant.id)).toEqual([
      expect.objectContaining({ competitionId: worldCup.id, seasonId: 'season:2025-26', placement: 'winner' }),
    ]);
    expect(assistant.nationalTeamHistory).toEqual([]);
    expect(getStaffNationalTeamIds(restored, assistant.id)).toContain('nt:senior:country:eng');
  });

  it('resolves national team IDs for players and staff', () => {
    expect(getPlayerNationalTeamIds(intlState, star.id)).toEqual([
      'nt:senior:country:eng',
      'nt:u20:country:eng',
    ]);
    expect(getStaffNationalTeamIds(intlState, headCoach.id)).toEqual(['nt:senior:country:eng']);
  });

  it('reuses the cached international index without rescanning seasons on each lookup', () => {
    let seasonReads = 0;
    const trackedState = Object.create(intlState) as GameState;
    Object.defineProperty(trackedState, 'seasons', {
      get() {
        seasonReads += 1;
        return intlState.seasons;
      },
    });

    getPlayerNationalTeamIds(trackedState, star.id);
    const readsAfterFirstLookup = seasonReads;
    getPlayerNationalTeamIds(trackedState, star.id);

    expect(seasonReads).toBe(readsAfterFirstLookup);
  });
});
