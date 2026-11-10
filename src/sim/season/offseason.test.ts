import { describe, expect, it } from 'vitest';
import { getAge } from '../../domain/format';
import { currentSeason, getClubPayroll } from '../../domain/selectors';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { createNewGame } from '../generation/world';
import { getWeekDate } from '../schedule/calendar';
import { advanceOffseasonWeek, fillSquadsFromFreeAgents, startNextSeason } from './offseason';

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
  it('runs eight explicit off-season weeks and then starts a new season', () => {
    const game = createNewGame('offseason-rollover');
    setOffseason(game);
    const oldSeason = currentSeason(game);
    const oldPlayer = Object.values(game.players)[0];
    const oldAge = getAge(oldPlayer.birthDate, '2025-08-09');

    for (let week = 0; week < 8; week += 1) {
      advanceOffseasonWeek(game);
      expect(oldSeason.offseasonWeek).toBe(week + 1);
      expect(oldSeason.phase).toBe('offseason');
    }

    expect(oldSeason.fixtures.filter((fixture) => fixture.stage === 'playoff')).toHaveLength(15);
    expect(() => advanceOffseasonWeek(game)).toThrow(/start next season/i);

    const oldMatchCount = Object.keys(oldSeason.matches).length;
    const nextSeason = startNextSeason(game);

    expect(game.seasons).toHaveLength(2);
    expect(nextSeason.id).toBe('season:2026-27');
    expect(nextSeason.year).toBe(2026);
    expect(nextSeason.phase).toBe('regular');
    expect(nextSeason.currentWeek).toBe(1);
    expect(game.currentSeasonId).toBe(nextSeason.id);
    expect(game.seasons[0]).toBe(oldSeason);
    expect(Object.keys(oldSeason.matches)).toHaveLength(oldMatchCount);
    expect(getAge(oldPlayer.birthDate, '2026-08-09')).toBe(oldAge + 1);
    expect(oldSeason.phase).toBe('offseason');
    expect(oldSeason.offseasonWeek).toBe(8);
    expect(() => startNextSeason(game)).toThrow(/Start next season is only available/);

    expect(nextSeason.fixtures).toHaveLength(14917);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === UCL)).toHaveLength(144);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === UEL)).toHaveLength(144);
    expect(nextSeason.fixtures.filter((fixture) => fixture.competitionId === UECL)).toHaveLength(144);
    expect(
      nextSeason.fixtures
        .filter((fixture) => fixture.week === 1)
        .map((fixture) => fixture.date)
        .every((date) => date === getWeekDate(2026, 1, 'weekend') || date === getWeekDate(2026, 1, 'midweek')),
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
    expect(topEuropeanClubs.size).toBe(72);
    expect(allEuropeanClubs.size).toBe(108);

    const relegated = new Set(Object.values(game.clubs)
      .filter((club) => club.promotionHistory.some((record) => (
        record.seasonId === oldSeason.id && record.type === 'relegated'
      )))
      .map((club) => club.id));
    expect(relegated.size).toBe(15);
    for (const clubId of relegated) {
      expect(allEuropeanClubs.has(clubId)).toBe(false);
    }
    for (const clubId of topEuropeanClubs) {
      expect(game.clubs[clubId].tier).toBe(1);
    }

    const activePlayers = Object.values(game.players).filter((player) => !player.retired);
    const activeStaff = Object.values(game.staff).filter((member) => !member.retired);
    for (const club of Object.values(game.clubs)) {
      const squad = activePlayers.filter(
        (player) => player.clubId === club.id && (player.squad ?? 'senior') === 'senior',
      );
      expect(squad.length).toBeGreaterThanOrEqual(22);
      expect(squad.length).toBeLessThanOrEqual(26);
      const youthSquad = activePlayers.filter(
        (player) => player.clubId === club.id && player.squad === 'u19',
      );
      expect(youthSquad.length).toBeGreaterThanOrEqual(15);
      expect(activeStaff.filter((member) => member.clubId === club.id)).toHaveLength(2);
      expect(club.transferBudget).toBeGreaterThanOrEqual(0);
      expect(club.wageBudget).toBeGreaterThanOrEqual(getClubPayroll(game.players, club.id));
    }
    expect(Object.values(game.clubs).some((club) => club.promotionHistory.length > 0)).toBe(true);
    for (const id of nextSeason.freeAgentPlayerIds) {
      expect(game.players[id].clubId).toBeNull();
      expect(game.players[id].retired).toBe(false);
    }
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
});
