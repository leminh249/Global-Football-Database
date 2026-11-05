import { describe, expect, it } from 'vitest';
import {
  makeClub,
  makeCompetition,
  makeGameState,
  makeMatch,
  makePlayer,
  makeSeason,
  makeStaff,
  makeStanding,
} from '../../test/fixtures';
import { createRng } from '../rng';
import { getWeekDate } from '../schedule/calendar';
import {
  applyPromotionRelegation,
  generatePromotionFinal,
  generatePromotionSemifinals,
  getFinalStandings,
  getPromotionPlayoffWinner,
  simulatePromotionPlayoffs,
} from './promotion';

const top = makeCompetition({ id: 'competition:top', name: 'Top', shortName: 'TOP', teamCount: 6, tier: 1, type: 'league' });
const second = makeCompetition({ id: 'competition:second', name: 'Second', shortName: 'SEC', teamCount: 6, tier: 2, type: 'league' });
const topClubs = Array.from({ length: 6 }, (_, i) => makeClub({ id: `club:top-${i}`, name: `Top ${i}`, competitionId: top.id, tier: 1 }));
const secondClubs = Array.from({ length: 6 }, (_, i) => makeClub({ id: `club:second-${i}`, name: `Second ${i}`, competitionId: second.id, tier: 2 }));

function miniGame() {
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [top.id]: topClubs.map((c) => c.id), [second.id]: secondClubs.map((c) => c.id) },
    standings: {
      [top.id]: topClubs.map((club, index) => makeStanding({ competitionId: top.id, clubId: club.id, points: 60 - index })),
      [second.id]: secondClubs.map((club, index) => makeStanding({ competitionId: second.id, clubId: club.id, points: 60 - index })),
    },
  });
  return makeGameState({
    competitions: { [top.id]: top, [second.id]: second },
    clubs: Object.fromEntries([...topClubs, ...secondClubs].map((club) => [club.id, structuredClone(club)])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function fullGame() {
  const game = miniGame();
  const positions = [
    'GK', 'GK', 'GK',
    'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB',
    'CM', 'CM', 'CM', 'DM', 'DM', 'AM', 'AM',
    'ST', 'ST', 'LW', 'RW',
  ] as const;
  const players: Record<string, ReturnType<typeof makePlayer>> = {};
  const staff: Record<string, ReturnType<typeof makeStaff>> = {};

  for (const club of [...topClubs, ...secondClubs]) {
    positions.forEach((position, index) => {
      const playerId = `player:${club.id}:${index}`;
      players[playerId] = makePlayer({
        id: playerId,
        clubId: club.id,
        position,
        form: 5,
        morale: 50,
        fitness: 100,
        ...(position === 'GK'
          ? { attributes: { ...makePlayer().attributes, goalkeeping: 85 } }
          : {}),
      });
    });
    const staffId = `staff:${club.id}`;
    staff[staffId] = makeStaff({ id: staffId, clubId: club.id });
  }

  game.players = players;
  game.staff = staff;
  return game;
}

describe('promotion and relegation', () => {
  it('creates two semifinals from positions 3–6', () => {
    const game = miniGame();
    const fixtures = generatePromotionSemifinals(game, second.id);
    expect(fixtures).toHaveLength(2);
    expect(fixtures.map((f) => [f.homeClubId, f.awayClubId])).toEqual([
      ['club:second-2', 'club:second-5'],
      ['club:second-3', 'club:second-4'],
    ]);
    expect(fixtures.every((f) => f.week === 35 && f.stage === 'playoff' && f.leg === null)).toBe(true);
    expect(fixtures.every((f) => f.date === getWeekDate(2025, 35, 'midweek'))).toBe(true);
  });

  it('does not duplicate semifinals when called twice', () => {
    const game = miniGame();
    const season = game.seasons[0];
    const first = generatePromotionSemifinals(game, second.id);
    const again = generatePromotionSemifinals(game, second.id);
    expect(again.map((fixture) => fixture.id)).toEqual(first.map((fixture) => fixture.id));
    expect(season.fixtures.filter((fixture) => (
      fixture.competitionId === second.id && fixture.stage === 'playoff'
    ))).toHaveLength(2);
  });

  it('creates a final from the semifinal winners and promotes the winner', () => {
    const game = miniGame();
    const season = game.seasons[0];
    const semis = generatePromotionSemifinals(game, second.id);
    for (const semi of semis) {
      const match = makeMatch({
        id: `match:${semi.id}`,
        fixtureId: semi.id,
        homeClubId: semi.homeClubId,
        awayClubId: semi.awayClubId,
        homeScore: 2,
        awayScore: 0,
      });
      semi.status = 'completed';
      semi.matchId = match.id;
      season.matches[match.id] = match;
    }
    const final = generatePromotionFinal(game, second.id)!;
    expect(final).toBeTruthy();
    expect(final.stage).toBe('playoff');
    expect([final.homeClubId, final.awayClubId].every((id) => ['club:second-2', 'club:second-3'].includes(id))).toBe(true);

    const finalMatch = makeMatch({ id: 'match:final', fixtureId: final.id, homeClubId: final.homeClubId, awayClubId: final.awayClubId, homeScore: 1, awayScore: 0 });
    final.status = 'completed';
    final.matchId = finalMatch.id;
    season.matches[finalMatch.id] = finalMatch;
    expect(getPromotionPlayoffWinner(game, second.id)).toBe(final.homeClubId);

    applyPromotionRelegation(game, [[top.id, second.id]]);
    expect(game.competitions[top.id]).toBeDefined();
    // The finished season keeps its historical participant list.
    expect(season.competitionClubs[top.id]).toEqual(topClubs.map((club) => club.id));
    expect(season.competitionClubs[second.id]).toEqual(secondClubs.map((club) => club.id));
    // Current club membership moves instead.
    expect(game.clubs['club:second-0'].competitionId).toBe(top.id);
    expect(game.clubs['club:second-0'].tier).toBe(1);
    expect(game.clubs['club:second-1'].competitionId).toBe(top.id);
    expect(game.clubs[final.homeClubId].competitionId).toBe(top.id);
    expect(game.clubs['club:top-3'].competitionId).toBe(second.id);
    expect(game.clubs['club:top-3'].tier).toBe(2);
    // Tier 2 is the floor: no bottom-three second-division club moves down.
    for (const clubId of ['club:second-3', 'club:second-4', 'club:second-5']) {
      expect(game.clubs[clubId].tier).toBe(2);
      expect(game.clubs[clubId].competitionId).toBe(second.id);
    }
  });

  it('sorts the final table', () => {
    const game = miniGame();
    const season = game.seasons[0];
    season.standings[second.id].reverse();
    expect(getFinalStandings(season, second.id).map((row) => row.clubId)).toEqual(
      secondClubs.map((club) => club.id),
    );
  });

  it('plays the semifinals and final, then promotes three clubs', () => {
    const game = fullGame();
    const season = game.seasons[0];

    simulatePromotionPlayoffs(game, createRng('promotion-playoffs'), [[top.id, second.id]]);

    const playoffs = season.fixtures.filter((fixture) => fixture.stage === 'playoff');
    expect(playoffs).toHaveLength(3);
    expect(playoffs.every((fixture) => fixture.status === 'completed')).toBe(true);
    const winner = getPromotionPlayoffWinner(game, second.id);
    expect(winner).not.toBeNull();

    applyPromotionRelegation(game, [[top.id, second.id]]);

    const promoted = secondClubs.filter((club) => game.clubs[club.id].competitionId === top.id);
    expect(promoted.map((club) => club.id)).toEqual(
      expect.arrayContaining(['club:second-0', 'club:second-1', winner!]),
    );
    expect(promoted).toHaveLength(3);
    expect(game.clubs[winner!].tier).toBe(1);
    for (const club of topClubs.slice(3)) {
      expect(game.clubs[club.id].competitionId).toBe(second.id);
      expect(game.clubs[club.id].tier).toBe(2);
    }
  });

  it('refuses to apply promotion before the final is complete', () => {
    const game = miniGame();
    expect(() => applyPromotionRelegation(game, [[top.id, second.id]])).toThrow();
    expect(game.clubs['club:second-0'].competitionId).toBe(second.id);
    expect(game.clubs['club:top-3'].competitionId).toBe(top.id);
  });
});
