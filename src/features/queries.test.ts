import { describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeFixture, makeGameState, makePlayer,
  makeSeason, makeStanding,
} from '../test/fixtures';
import {
  getCompetitionProgress, getCompetitionTable, getFeaturedFixtures,
  getTopAssists, getTopScorers, getTransferWindowStatus, getUpcomingFixtures,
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

  it('orders upcoming and featured fixtures by date and reputation', () => {
    expect(getUpcomingFixtures(season, 2).map((fixture) => fixture.id)).toEqual(['fixture:2', 'fixture:3']);
    expect(getFeaturedFixtures(game, season, 2, 1)[0].id).toBe('fixture:2');
  });

  it('reports the transfer window', () => {
    expect(getTransferWindowStatus(season)).toEqual({ open: false, label: 'Window closed' });
    expect(getTransferWindowStatus({ ...season, currentWeek: 18 })).toEqual({ open: true, label: 'Mid-season window open' });
    expect(getTransferWindowStatus({ ...season, phase: 'offseason', offseasonWeek: 3 })).toEqual({ open: true, label: 'Off-season window open' });
  });
});
