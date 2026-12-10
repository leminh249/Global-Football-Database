import { describe, expect, it } from 'vitest';
import { getAge } from '../../domain/format';
import { currentSeason } from '../../domain/selectors';
import { makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makePlayer, makeSeason, makeStanding } from '../../test/fixtures';
import { createNewGame } from '../generation/world';
import { getEuropeanDate, getWeekDate } from '../schedule/calendar';
import {
  advanceOffseasonWeek,
  applyPendingClubMoves,
  fillSquadsFromFreeAgents,
  startNextSeason,
} from './offseason';

const UCL = 'competition:uefa-champions-league';
const UEL = 'competition:uefa-europa-league';
const UECL = 'competition:uefa-conference-league';

const TOP_SIZES: Record<string, number> = {
  'competition:eng-premier-league': 20,
  'competition:esp-la-liga': 20,
  'competition:ita-serie-a': 20,
  'competition:ger-bundesliga': 18,
  'competition:fra-ligue-1': 18,
};
const SECOND_SIZES: Record<string, number> = {
  'competition:eng-championship': 24,
  'competition:esp-laliga-hypermotion': 22,
  'competition:ita-serie-b': 20,
  'competition:ger-2-bundesliga': 18,
  'competition:fra-ligue-2': 18,
};

function setOffseason(game: ReturnType<typeof createNewGame>): void {
  const season = currentSeason(game);
  season.phase = 'offseason';
  season.offseasonWeek = 0;
}

describe('off-season and season rollover', () => {
  it('leaves an unsuitable free agent available for a weaker club after a stronger club declines', () => {
    const strong = makeClub({ id: 'club:strong', reputation: 95 });
    const mid = makeClub({ id: 'club:mid', reputation: 72 });
    const player = makePlayer({ clubId: null, form: 9, attributes: {
      pace: 60, shooting: 60, passing: 60, dribbling: 60, defending: 60, physical: 60, goalkeeping: 60, potential: 70,
    } });
    player.seasonStats.appearances = 10;
    player.seasonStats.ratingSum = 90;
    const season = makeSeason({ freeAgentPlayerIds: [player.id] });
    const game = makeGameState({ clubs: { [strong.id]: strong, [mid.id]: mid }, players: { [player.id]: player }, seasons: [season], currentSeasonId: season.id });
    fillSquadsFromFreeAgents(game);
    expect(player.clubId).toBe(mid.id);
  });

  it.each([false, true])('keeps elite free agents away from weak clubs during squad filling (strong bidder: %s)', (strongBidder) => {
    const weak = makeClub({ id: 'club:a-weak', reputation: 35 });
    const strong = makeClub({ id: 'club:z-strong', reputation: 90 });
    const star = makePlayer({ id: 'player:star', clubId: null });
    const modest = makePlayer({ id: 'player:modest', clubId: null, attributes: {
      pace: 42, shooting: 42, passing: 42, dribbling: 42, defending: 42, physical: 42, goalkeeping: 42, potential: 45,
    } });
    const season = makeSeason({ freeAgentPlayerIds: [star.id, modest.id] });
    const game = makeGameState({
      clubs: { [weak.id]: weak, ...(strongBidder ? { [strong.id]: strong } : {}) },
      players: { [star.id]: star, [modest.id]: modest },
      seasons: [season], currentSeasonId: season.id,
    });
    fillSquadsFromFreeAgents(game);
    expect(star.clubId).toBe(strongBidder ? strong.id : null);
    if (!strongBidder) {
      expect(modest.clubId).toBe(weak.id);
      expect(season.freeAgentPlayerIds).toContain(star.id);
    }
  });

  it('runs eight explicit off-season weeks and then starts a new season', () => {
    const game = createNewGame('offseason-rollover');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const oldPlayer = Object.values(game.players)[0];
    const oldAge = getAge(oldPlayer.birthDate, '2022-08-09');

    for (let week = 0; week < 8; week += 1) {
      advanceOffseasonWeek(game);
      expect(oldSeason.offseasonWeek).toBe(week + 1);
      expect(oldSeason.phase).toBe('offseason');
    }

    expect(oldSeason.fixtures.filter((fixture) => fixture.stage === 'playoff')).toHaveLength(318);
    expect(() => advanceOffseasonWeek(game)).toThrow(/start next season/i);

    const oldMatchCount = Object.keys(oldSeason.matches).length;
    const nextSeason = startNextSeason(game);

    expect(game.awards?.[oldSeason.id]).toBeDefined();
    expect(game.awards?.[nextSeason.id]).toBeUndefined();
    expect(game.teamOfTournament?.[oldSeason.id]).toBeDefined();
    expect(game.teamOfTournament?.[nextSeason.id]).toBeUndefined();

    expect(game.seasons).toHaveLength(2);
    expect(nextSeason.id).toBe('season:2023-24');
    expect(nextSeason.year).toBe(2023);
    expect(nextSeason.phase).toBe('regular');
    expect(nextSeason.currentWeek).toBe(1);
    expect(game.currentSeasonId).toBe(nextSeason.id);
    expect(game.seasons[0]).toBe(oldSeason);
    // Rollover archives the outgoing season: domestic match records are
    // dropped, continental/international/final stubs are kept.
    expect(Object.keys(oldSeason.matches).length).toBeLessThan(oldMatchCount);
    expect(Object.keys(oldSeason.matches).length).toBeGreaterThan(0);
    expect(getAge(oldPlayer.birthDate, '2023-08-09')).toBe(oldAge + 1);
    expect(oldSeason.phase).toBe('offseason');
    expect(oldSeason.offseasonWeek).toBe(8);
    expect(() => startNextSeason(game)).toThrow(/Start next season is only available/);

    expect(nextSeason.fixtures.filter(f => !f.isInternational)).toHaveLength(35430);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === UCL)).toHaveLength(14);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === UEL)).toHaveLength(16);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === UECL)).toHaveLength(16);
    expect(
      nextSeason.fixtures
        .filter((fixture) => fixture.week === 1)
        .map((fixture) => fixture.date)
        .every((date) => (
          date === getWeekDate(2023, 1, 'weekend')
          || date === getWeekDate(2023, 1, 'midweek')
          || date === getEuropeanDate(2023, 1, 'mon')
        )),
    ).toBe(true);

    for (const [competitionId, size] of Object.entries(TOP_SIZES)) {
      expect(nextSeason.competitionClubs[competitionId]).toHaveLength(size);
    }
    for (const [competitionId, size] of Object.entries(SECOND_SIZES)) {
      expect(nextSeason.competitionClubs[competitionId]).toHaveLength(size);
    }
    const topEuropeanClubs = new Set([
      ...nextSeason.competitionClubs[UCL],
      ...nextSeason.competitionClubs[UEL],
    ]);
    const allEuropeanClubs = new Set([
      ...topEuropeanClubs,
      ...nextSeason.competitionClubs[UECL],
    ]);
    expect(topEuropeanClubs.size).toBe(80);
    expect(allEuropeanClubs.size).toBe(116);

    const relegated = new Set(Object.values(game.clubs)
      .filter((club) => club.promotionHistory.some((record) => (
        record.seasonId === oldSeason.id && record.type === 'relegated'
      )))
      .map((club) => club.id));
    expect(relegated.size).toBe(318);
    for (const clubId of relegated) {
      expect(allEuropeanClubs.has(clubId)).toBe(false);
    }
    for (const clubId of topEuropeanClubs) {
      expect(game.clubs[clubId].tier).toBe(1);
    }

    const seniorByClub = new Map<string, number>();
    const youthByClub = new Map<string, number>();
    const payrollByClub = new Map<string, number>();
    for (const player of Object.values(game.players)) {
      if (player.retired || !player.clubId) continue;
      if (player.squad === 'u19') {
        youthByClub.set(player.clubId, (youthByClub.get(player.clubId) ?? 0) + 1);
      } else {
        seniorByClub.set(player.clubId, (seniorByClub.get(player.clubId) ?? 0) + 1);
        payrollByClub.set(player.clubId, (payrollByClub.get(player.clubId) ?? 0) + player.salary);
      }
    }
    const staffByClub = new Map<string, number>();
    for (const member of Object.values(game.staff)) {
      if (member.retired || !member.clubId) continue;
      staffByClub.set(member.clubId, (staffByClub.get(member.clubId) ?? 0) + 1);
    }
    for (const club of Object.values(game.clubs)) {
      const squadCount = seniorByClub.get(club.id) ?? 0;
      expect(squadCount).toBeGreaterThanOrEqual(22);
      expect(squadCount).toBeLessThanOrEqual(26);
      expect(youthByClub.get(club.id) ?? 0).toBeGreaterThanOrEqual(15);
      expect(staffByClub.get(club.id) ?? 0).toBe(2);
      expect(club.transferBudget).toBeGreaterThanOrEqual(0);
      expect(club.wageBudget).toBeGreaterThanOrEqual(payrollByClub.get(club.id) ?? 0);
    }
    expect(Object.values(game.clubs).some((club) => club.promotionHistory.length > 0)).toBe(true);
    for (const id of nextSeason.freeAgentPlayerIds) {
      expect(game.players[id].clubId).toBeNull();
      expect(game.players[id].retired).toBe(false);
    }
  }, 240_000);

  it('archives the outgoing season at rollover: domestic matches dropped, continental stubbed, international kept', () => {
    const game = createNewGame('offseason-archive');
    const oldSeason = currentSeason(game);
    oldSeason.phase = 'offseason';
    oldSeason.offseasonWeek = 8;

    const homeClub = Object.values(game.clubs)[0];
    const homeStarters = Object.values(game.players)
      .filter((player) => player.clubId === homeClub.id && player.squad !== 'u19')
      .slice(0, 11)
      .map((player) => player.id);
    const clubMatch = makeMatch({
      id: 'match:archive-club',
      fixtureId: 'fixture:archive-club',
      competitionId: homeClub.competitionId,
      homeClubId: homeClub.id,
      awayClubId: Object.values(game.clubs)[1].id,
      homeLineup: { formation: '4-3-3', starters: homeStarters, bench: [], captainId: homeStarters[0] },
      events: [{ id: 'event:archive-1', minute: 12, type: 'goal', playerId: homeStarters[0] }],
      playerRatings: { [homeStarters[0]]: 8.1 },
    });
    const continentalMatch = makeMatch({
      id: 'match:archive-cont',
      fixtureId: 'fixture:archive-cont',
      competitionId: UCL,
      homeClubId: homeClub.id,
      awayClubId: Object.values(game.clubs)[1].id,
      homeLineup: { formation: '4-3-3', starters: homeStarters, bench: [], captainId: homeStarters[0] },
      events: [{ id: 'event:archive-3', minute: 30, type: 'goal', playerId: homeStarters[0] }],
      playerRatings: { [homeStarters[0]]: 8.4 },
    });
    const internationalMatch = makeMatch({
      id: 'match:archive-intl',
      fixtureId: 'fixture:archive-intl',
      competitionId: 'competition:fifa-world-cup',
      homeClubId: 'nt:senior:country:eng',
      awayClubId: 'nt:senior:country:fra',
      events: [{ id: 'event:archive-2', minute: 20, type: 'goal', playerId: homeStarters[1] }],
    });
    const veteran = makePlayer({
      id: 'player:veteran-cap',
      clubId: null,
      retired: true,
      clubHistory: Array.from({ length: 10 }, (_, i) => ({
        seasonId: `season:${2012 + i}-${13 + i}`,
        clubId: homeClub.id,
        appearances: 10,
        goals: 1,
        assists: 0,
      })),
      transferHistory: Array.from({ length: 10 }, (_, i) => ({
        transferId: `transfer:cap-${i}`,
        seasonId: `season:${2012 + i}-${13 + i}`,
        fromClubId: null,
        toClubId: homeClub.id,
        fee: 0,
      })),
    });
    game.players[veteran.id] = veteran;
    oldSeason.matches[clubMatch.id] = clubMatch;
    oldSeason.matches[continentalMatch.id] = continentalMatch;
    oldSeason.matches[internationalMatch.id] = internationalMatch;
    oldSeason.fixtures.push(makeFixture({
      id: 'fixture:archive-club',
      seasonId: oldSeason.id,
      competitionId: homeClub.competitionId,
      homeClubId: homeClub.id,
      awayClubId: clubMatch.awayClubId,
      status: 'completed',
      homeScore: clubMatch.homeScore,
      awayScore: clubMatch.awayScore,
      matchId: clubMatch.id,
    }));

    startNextSeason(game);

    expect(game.awards?.[oldSeason.id]).toBeDefined();
    expect(game.teamOfTournament?.[oldSeason.id]).toBeDefined();
    expect(oldSeason.matches[clubMatch.id]).toBeUndefined();
    expect(oldSeason.fixtures.some((fixture) => fixture.id === 'fixture:archive-club')).toBe(true);
    expect(oldSeason.matches[continentalMatch.id].events).toEqual([]);
    expect(oldSeason.matches[continentalMatch.id].playerRatings).toEqual({ [homeStarters[0]]: 8.4 });
    expect(oldSeason.matches[continentalMatch.id].homeScore).toBe(continentalMatch.homeScore);
    expect(oldSeason.matches[internationalMatch.id].events).toHaveLength(1);
    expect(veteran.clubHistory).toHaveLength(8);
    expect(veteran.clubHistory[0].seasonId).toBe('season:2014-15');
    expect(veteran.transferHistory).toHaveLength(8);
  }, 240_000);

  it('heals injuries across off-season weeks so they do not carry into the new season', () => {
    const injured = makePlayer({
      id: 'player:injured',
      injury: { type: 'Hamstring', weeksOut: 7, occurredWeek: 34 },
    });
    const season = makeSeason({ phase: 'offseason', offseasonWeek: 1 });
    const game = makeGameState({
      players: { [injured.id]: injured },
      seasons: [season],
      currentSeasonId: season.id,
    });

    for (let week = 0; week < 7; week += 1) {
      advanceOffseasonWeek(game);
      expect(injured.injury?.weeksOut ?? 0).toBe(6 - week);
    }

    expect(injured.injury).toBeNull();
  });

  it('fills a short squad from free agents before youth intake', () => {
    const competition = makeCompetition({ id: 'competition:mini', teamCount: 1, tier: 1 });
    const club = makeClub({ id: 'club:mini', name: 'Mini', competitionId: competition.id });
    const players = Array.from({ length: 21 }, (_, index) => makePlayer({
      id: `player:squad-${index}`,
      clubId: club.id,
      birthDate: '2002-01-01',
      contractUntilSeason: 2029,
    }));
    const freeAgent = makePlayer({
      id: 'player:free',
      clubId: null,
      birthDate: '2000-01-01',
      salary: 60_000,
    });
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      phase: 'offseason',
      offseasonWeek: 8,
      competitionClubs: { [competition.id]: [club.id] },
      freeAgentPlayerIds: [freeAgent.id],
    });
    const game = makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      players: Object.fromEntries([...players, freeAgent].map((player) => [player.id, player])),
      staff: {},
      seasons: [season],
      currentSeasonId: season.id,
    });

    const transfers = fillSquadsFromFreeAgents(game);

    expect(game.players[freeAgent.id].clubId).toBe(club.id);
    expect(game.players[freeAgent.id].salary).toBe(60_000);
    expect(game.players[freeAgent.id].contractUntilSeason).toBe(2027);
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({
      type: 'player',
      window: 'offseason',
      week: 8,
      playerId: freeAgent.id,
      fromClubId: null,
      toClubId: club.id,
      fee: 0,
    });
    expect(season.freeAgentPlayerIds).not.toContain(freeAgent.id);
  });

  it('returns a one-season loan to its parent club at rollover', () => {
    const game = createNewGame('loan-return');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const [parent, borrower] = Object.values(game.clubs);
    const loaned = Object.values(game.players).find(
      (p) => p.clubId === parent.id && !p.retired && (p.squad ?? 'senior') === 'senior'
        && getAge(p.birthDate, '2026-08-09') < 30 && p.contractUntilSeason > oldSeason.year + 1,
    )!;
    loaned.clubId = borrower.id;
    loaned.loan = {
      fromClubId: parent.id,
      untilSeason: oldSeason.year,
      transferId: 'transfer:loan-return-test',
    };

    for (let week = 0; week < 8; week += 1) advanceOffseasonWeek(game);
    startNextSeason(game);

    expect(loaned.clubId).toBe(parent.id);
    expect(loaned.loan).toBeUndefined();
    const returnRow = oldSeason.transfers.find(
      (t) => t.type === 'loan' && t.playerId === loaned.id && t.toClubId === parent.id,
    );
    expect(returnRow).toMatchObject({
      fromClubId: borrower.id,
      toClubId: parent.id,
      fee: 0,
      loanUntilSeason: oldSeason.year,
    });
    expect(loaned.transferHistory.some((entry) => entry.transferId === returnRow!.id)).toBe(true);
  }, 240_000);

  it('does not return a two-season loan early', () => {
    const game = createNewGame('loan-return-two-years');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const [parent, borrower] = Object.values(game.clubs);
    const loaned = Object.values(game.players).find(
      (p) => p.clubId === parent.id && !p.retired && (p.squad ?? 'senior') === 'senior'
        && getAge(p.birthDate, '2026-08-09') < 30 && p.contractUntilSeason > oldSeason.year + 1,
    )!;
    loaned.clubId = borrower.id;
    loaned.loan = {
      fromClubId: parent.id,
      untilSeason: oldSeason.year + 2,
      transferId: 'transfer:loan-two-year-test',
    };

    for (let week = 0; week < 8; week += 1) advanceOffseasonWeek(game);
    startNextSeason(game);

    expect(loaned.clubId).toBe(borrower.id);
    expect(loaned.loan).toBeDefined();
  }, 240_000);

  it('clears a stale loan left on a free agent at rollover', () => {
    const game = createNewGame('loan-free-agent-stale');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const [parent] = Object.values(game.clubs);
    const loaned = Object.values(game.players).find(
      (p) => p.clubId === parent.id && !p.retired && (p.squad ?? 'senior') === 'senior'
        && getAge(p.birthDate, '2026-08-09') < 30 && p.contractUntilSeason > oldSeason.year + 1,
    )!;
    // A lapsed contract at rollover can release a long-term loanee to free agency.
    loaned.clubId = null;
    loaned.loan = {
      fromClubId: parent.id,
      untilSeason: oldSeason.year + 2,
      transferId: 'transfer:loan-free-agent-stale-test',
    };

    for (let week = 0; week < 8; week += 1) advanceOffseasonWeek(game);
    startNextSeason(game);

    // A free agent must never carry a loan, due or not.
    expect(loaned.loan).toBeUndefined();
  }, 240_000);
});

function makeRolloverWorld(
  leagues: Array<{
    id: string;
    countryId?: string;
    tier?: 1 | 2 | 3;
    teamCount: number;
    nextTeamCount?: number;
    createdSeasonId?: string;
    clubCount: number;
  }>,
) {
  const competitions: Record<string, ReturnType<typeof makeCompetition>> = {};
  const clubs: Record<string, ReturnType<typeof makeClub>> = {};
  const competitionClubs: Record<string, string[]> = {};
  const standings: Record<string, ReturnType<typeof makeStanding>[]> = {};
  const players: Record<string, ReturnType<typeof makePlayer>> = {};

  for (const league of leagues) {
    const comp = makeCompetition({
      id: league.id,
      name: league.id,
      shortName: league.id.slice(0, 4).toUpperCase(),
      countryId: league.countryId ?? 'country:eng',
      tier: league.tier ?? 1,
      type: 'league',
      teamCount: league.teamCount,
      ...(league.nextTeamCount !== undefined ? { nextTeamCount: league.nextTeamCount } : {}),
      ...(league.createdSeasonId ? { createdSeasonId: league.createdSeasonId } : {}),
    });
    competitions[comp.id] = comp;

    const ids: string[] = [];
    const rows: ReturnType<typeof makeStanding>[] = [];
    for (let i = 0; i < league.clubCount; i += 1) {
      const clubId = `club:${league.id}:${i}`;
      clubs[clubId] = makeClub({
        id: clubId,
        name: `${league.id} ${i}`,
        countryId: league.countryId ?? 'country:eng',
        competitionId: comp.id,
        tier: league.tier ?? 1,
        reputation: 60,
      });
      ids.push(clubId);
      rows.push(makeStanding({ competitionId: comp.id, clubId, points: 50 - i }));
      const playerId = `player:${clubId}:0`;
      players[playerId] = makePlayer({
        id: playerId,
        clubId,
        birthDate: '2000-01-01',
        contractUntilSeason: 2028,
      });
    }
    competitionClubs[comp.id] = league.teamCount > 0 ? ids : [];
    if (league.teamCount > 0) {
      standings[comp.id] = rows;
    }
  }

  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    phase: 'offseason',
    offseasonWeek: 8,
    competitionClubs,
    standings,
  });

  return makeGameState({
    competitions,
    clubs,
    players,
    staff: {},
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('dynamic rollover and pending club moves', () => {
  it('schedules a custom league and clears nextTeamCount on rollover', () => {
    const game = makeRolloverWorld([
      {
        id: 'competition:custom:league',
        tier: 1,
        teamCount: 0,
        nextTeamCount: 4,
        createdSeasonId: 'season:2025-26',
        clubCount: 4,
      },
    ]);

    const nextSeason = startNextSeason(game);
    expect(game.competitions['competition:custom:league'].teamCount).toBe(4);
    expect(game.competitions['competition:custom:league'].nextTeamCount).toBeUndefined();
    expect(nextSeason.competitionClubs['competition:custom:league']).toHaveLength(4);
    expect(nextSeason.standings['competition:custom:league']).toHaveLength(4);
    expect(
      nextSeason.fixtures.filter((f) => f.competitionId === 'competition:custom:league'),
    ).toHaveLength(12);
  });

  it('keeps a dormant league dormant with empty competitionClubs and no fixtures or standings', () => {
    const game = makeRolloverWorld([
      { id: 'competition:active', tier: 1, teamCount: 4, clubCount: 4 },
      { id: 'competition:dormant', tier: 2, teamCount: 4, nextTeamCount: 0, clubCount: 0 },
    ]);

    const nextSeason = startNextSeason(game);
    expect(game.competitions['competition:dormant'].teamCount).toBe(0);
    expect(game.competitions['competition:dormant'].nextTeamCount).toBeUndefined();
    expect(nextSeason.competitionClubs['competition:dormant']).toEqual([]);
    expect(nextSeason.standings['competition:dormant']).toBeUndefined();
    expect(
      nextSeason.fixtures.filter((f) => f.competitionId === 'competition:dormant'),
    ).toHaveLength(0);
  });

  it('throws before mutating state when world readiness fails', () => {
    const game = makeRolloverWorld([
      { id: 'competition:bad', tier: 1, teamCount: 4, nextTeamCount: 6, clubCount: 4 },
    ]);
    const player = game.players['player:club:competition:bad:0:0'];
    const originalContract = player.contractUntilSeason;

    expect(() => startNextSeason(game)).toThrow();
    expect(game.seasons).toHaveLength(1);
    expect(game.currentSeasonId).toBe('season:2025-26');
    expect(player.contractUntilSeason).toBe(originalContract);
  });

  it('schedules a 19-team league with byes and no bye club IDs', () => {
    const game = makeRolloverWorld([
      { id: 'competition:nineteen', tier: 1, teamCount: 19, clubCount: 19 },
    ]);

    const nextSeason = startNextSeason(game);
    const fixtures = nextSeason.fixtures.filter((f) => f.competitionId === 'competition:nineteen');
    // 19 teams -> 38 rounds, 9 matches per round = 342 fixtures
    expect(fixtures).toHaveLength(342);
    expect(
      fixtures.every((f) => game.clubs[f.homeClubId] && game.clubs[f.awayClubId]),
    ).toBe(true);
  });

  it('applies pending club moves after promotion and reflects them in next season rosters', () => {
    const game = makeRolloverWorld([
      {
        id: 'competition:t1',
        tier: 1,
        teamCount: 4,
        nextTeamCount: 3,
        createdSeasonId: 'season:2024-25',
        clubCount: 4,
      },
      {
        id: 'competition:t2',
        tier: 2,
        teamCount: 4,
        nextTeamCount: 5,
        createdSeasonId: 'season:2024-25',
        clubCount: 4,
      },
    ]);
    // Top-placed club in t1 has a pending move to t2 -> excluded from promotion/relegation,
    // then moved to t2 after promotion/relegation runs.
    const mover = game.clubs['club:competition:t1:0'];
    mover.nextCompetitionId = 'competition:t2';

    const nextSeason = startNextSeason(game);

    expect(mover.competitionId).toBe('competition:t2');
    expect(mover.tier).toBe(2);
    expect(mover.nextCompetitionId).toBeUndefined();
    expect(nextSeason.competitionClubs['competition:t1']).toHaveLength(3);
    expect(nextSeason.competitionClubs['competition:t2']).toHaveLength(5);
    expect(nextSeason.competitionClubs['competition:t2']).toContain(mover.id);
    expect(nextSeason.competitionClubs['competition:t1']).not.toContain(mover.id);
  });

  it('applyPendingClubMoves updates competitionId, tier, and clears nextCompetitionId', () => {
    const game = makeRolloverWorld([
      { id: 'competition:t1', tier: 1, teamCount: 3, clubCount: 3 },
      { id: 'competition:t3', tier: 3, teamCount: 3, clubCount: 3 },
    ]);
    const club = game.clubs['club:competition:t1:0'];
    club.nextCompetitionId = 'competition:t3';

    applyPendingClubMoves(game);

    expect(club.competitionId).toBe('competition:t3');
    expect(club.tier).toBe(3);
    expect(club.nextCompetitionId).toBeUndefined();
  });
});
