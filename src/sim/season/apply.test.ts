import { describe, expect, it } from 'vitest';
import { makeFixture, makeGameState, makeMatch, makeReferee, makeSeason, makeStanding } from '../../test/fixtures';
import { applyMatchResult } from './apply';

describe('applyMatchResult', () => {
  it('updates the fixture, match map, standings, players, and referee', () => {
    const fixture = makeFixture({ id: 'fixture:1', homeClubId: 'club:a', awayClubId: 'club:b', competitionId: 'competition:eng-premier-league', week: 1, date: '2025-08-09' });
    const season = makeSeason({ id: 'season:2025-26', currentWeek: 1, fixtures: [fixture], standings: { 'competition:eng-premier-league': [] } });
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    const match = makeMatch({ id: 'match:1', fixtureId: fixture.id, homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    const referee = makeReferee({ id: 'referee:1', matches: 1 });
    applyMatchResult(game, fixture, { match, playerUpdates: {}, refereeUpdate: referee });
    expect(fixture.status).toBe('completed');
    expect(fixture.matchId).toBe('match:1');
    expect(season.matches['match:1']).toEqual(match);
    expect(game.referees['referee:1']).toEqual(referee);
  });

  it('does not corrupt Round 2 WCQ standings when a Round 1 fixture result is applied', () => {
    const compId = 'competition:wcq-afc';
    const r1Fixture = makeFixture({
      id: 'fixture:r1',
      homeClubId: 'nt:senior:country:jpn',
      awayClubId: 'nt:senior:country:vie',
      competitionId: compId,
      stage: 'group_stage',
      wcqRound: 1,
      week: 4,
      date: '2027-09-05',
      isInternational: true,
    });
    const r2Fixture = makeFixture({
      id: 'fixture:r2',
      homeClubId: 'nt:senior:country:jpn',
      awayClubId: 'nt:senior:country:vie',
      competitionId: compId,
      stage: 'group_stage',
      wcqRound: 2,
      week: 8,
      date: '2027-10-10',
      isInternational: true,
    });
    const season = makeSeason({
      id: 'season:2027-28',
      year: 2027,
      currentWeek: 8,
      fixtures: [r1Fixture, r2Fixture],
      standings: {
        [compId]: [
          makeStanding({ competitionId: compId, clubId: 'nt:senior:country:jpn', group: 'A', played: 0, points: 0 }),
          makeStanding({ competitionId: compId, clubId: 'nt:senior:country:vie', group: 'A', played: 0, points: 0 }),
        ],
      },
    });
    const game = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      internationalCycle: {
        targetWorldCupYear: 2030,
        worldCupHostId: null,
        lastHostConfederationIndex: 0,
        qualifierStandings: {},
        qualifierGroups: {},
        qualifierStage: { [compId]: 'round2' },
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
      },
    });
    const referee = makeReferee({ id: 'referee:1', matches: 1 });

    applyMatchResult(game, r1Fixture, {
      match: makeMatch({ id: 'match:r1', fixtureId: r1Fixture.id, competitionId: compId, homeClubId: 'nt:senior:country:jpn', awayClubId: 'nt:senior:country:vie', homeScore: 3, awayScore: 0 }),
      playerUpdates: {},
      refereeUpdate: referee,
    });
    expect(season.standings[compId][0].played).toBe(0);
    expect(season.standings[compId][0].points).toBe(0);

    applyMatchResult(game, r2Fixture, {
      match: makeMatch({ id: 'match:r2', fixtureId: r2Fixture.id, competitionId: compId, homeClubId: 'nt:senior:country:jpn', awayClubId: 'nt:senior:country:vie', homeScore: 2, awayScore: 1 }),
      playerUpdates: {},
      refereeUpdate: referee,
    });
    expect(season.standings[compId][0].played).toBe(1);
    expect(season.standings[compId][0].points).toBe(3);
  });

  it('does not corrupt AFC Round 3 standings when an archived Round 2 group fixture is applied', () => {
    const compId = 'competition:wcq-afc';
    const r2Fixture = makeFixture({
      id: 'fixture:afc-r2',
      homeClubId: 'nt:senior:country:jpn',
      awayClubId: 'nt:senior:country:vie',
      competitionId: compId,
      stage: 'group_stage',
      wcqRound: 2,
      week: 8,
      date: '2027-10-10',
      isInternational: true,
    });
    const r3Fixture = makeFixture({
      id: 'fixture:afc-r3',
      homeClubId: 'nt:senior:country:jpn',
      awayClubId: 'nt:senior:country:vie',
      competitionId: compId,
      stage: 'group_stage',
      wcqRound: 3,
      week: 14,
      date: '2028-11-10',
      isInternational: true,
    });
    const season = makeSeason({
      id: 'season:2028-29',
      year: 2028,
      currentWeek: 14,
      fixtures: [r2Fixture, r3Fixture],
      standings: {
        [compId]: [
          makeStanding({ competitionId: compId, clubId: 'nt:senior:country:jpn', group: 'A', played: 0, points: 0 }),
          makeStanding({ competitionId: compId, clubId: 'nt:senior:country:vie', group: 'A', played: 0, points: 0 }),
        ],
      },
    });
    const game = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      internationalCycle: {
        targetWorldCupYear: 2030,
        worldCupHostId: null,
        lastHostConfederationIndex: 0,
        qualifierStandings: {},
        qualifierGroups: {},
        qualifierStage: { [compId]: 'round3' },
        qualifierRound2Groups: { [compId]: { A: ['nt:senior:country:jpn', 'nt:senior:country:vie'] } },
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
      },
    });
    const referee = makeReferee({ id: 'referee:1', matches: 1 });

    applyMatchResult(game, r2Fixture, {
      match: makeMatch({ id: 'match:r2', fixtureId: r2Fixture.id, competitionId: compId, homeClubId: 'nt:senior:country:jpn', awayClubId: 'nt:senior:country:vie', homeScore: 4, awayScore: 0 }),
      playerUpdates: {},
      refereeUpdate: referee,
    });
    expect(season.standings[compId][0].played).toBe(0);

    applyMatchResult(game, r3Fixture, {
      match: makeMatch({ id: 'match:r3', fixtureId: r3Fixture.id, competitionId: compId, homeClubId: 'nt:senior:country:jpn', awayClubId: 'nt:senior:country:vie', homeScore: 1, awayScore: 0 }),
      playerUpdates: {},
      refereeUpdate: referee,
    });
    expect(season.standings[compId][0].played).toBe(1);
    expect(season.standings[compId][0].points).toBe(3);
  });

  it('still updates Round 3 standings for legacy pre-update :r2: fixtures tagged with wcqRound 2', () => {
    const compId = 'competition:wcq-afc';
    const legacyR2Fixture = makeFixture({
      id: 'fixture:season:2028-29:competition:wcq-afc:r2:A:1:nt:senior:country:jpn:nt:senior:country:vie',
      homeClubId: 'nt:senior:country:jpn',
      awayClubId: 'nt:senior:country:vie',
      competitionId: compId,
      stage: 'group_stage',
      wcqRound: 2,
      week: 14,
      date: '2028-11-10',
      isInternational: true,
    });
    const season = makeSeason({
      id: 'season:2028-29',
      year: 2028,
      currentWeek: 14,
      fixtures: [legacyR2Fixture],
      standings: {
        [compId]: [
          makeStanding({ competitionId: compId, clubId: 'nt:senior:country:jpn', group: 'A', played: 0, points: 0 }),
          makeStanding({ competitionId: compId, clubId: 'nt:senior:country:vie', group: 'A', played: 0, points: 0 }),
        ],
      },
    });
    const game = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      internationalCycle: {
        targetWorldCupYear: 2030,
        worldCupHostId: null,
        lastHostConfederationIndex: 0,
        qualifierStandings: {},
        qualifierGroups: {},
        qualifierStage: { [compId]: 'round3' },
        qualifierRound2Groups: { [compId]: { A: ['nt:senior:country:jpn', 'nt:senior:country:vie'] } },
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
      },
    });

    applyMatchResult(game, legacyR2Fixture, {
      match: makeMatch({
        id: 'match:legacy-r2',
        fixtureId: legacyR2Fixture.id,
        competitionId: compId,
        homeClubId: 'nt:senior:country:jpn',
        awayClubId: 'nt:senior:country:vie',
        homeScore: 2,
        awayScore: 0,
      }),
      playerUpdates: {},
      refereeUpdate: makeReferee({ id: 'referee:1', matches: 1 }),
    });

    expect(season.standings[compId][0].played).toBe(1);
    expect(season.standings[compId][0].points).toBe(3);
  });
});
