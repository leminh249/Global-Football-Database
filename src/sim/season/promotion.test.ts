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
  getActivePromotionPairs,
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

    applyPromotionRelegation(game, season);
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

    simulatePromotionPlayoffs(game, createRng('promotion-playoffs'));

    const playoffs = season.fixtures.filter((fixture) => fixture.stage === 'playoff');
    expect(playoffs).toHaveLength(3);
    expect(playoffs.every((fixture) => fixture.status === 'completed')).toBe(true);
    const winner = getPromotionPlayoffWinner(game, second.id);
    expect(winner).not.toBeNull();

    applyPromotionRelegation(game, season);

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

  it('skips a seeded pair when the play-off final is missing', () => {
    const game = miniGame();
    const season = game.seasons[0];
    expect(() => applyPromotionRelegation(game, season)).not.toThrow();
    expect(game.clubs['club:second-0'].competitionId).toBe(second.id);
    expect(game.clubs['club:top-3'].competitionId).toBe(top.id);
  });
});

function buildLeagueWorld(
  configs: Array<{
    id: string;
    countryId?: string;
    tier: 1 | 2 | 3;
    count: number;
    createdSeasonId?: string;
    teamCount?: number;
    strength?: 'strong' | 'average' | 'weak';
    reputation?: number;
  }>,
) {
  const competitions: Record<string, ReturnType<typeof makeCompetition>> = {};
  const clubs: Record<string, ReturnType<typeof makeClub>> = {};
  const competitionClubs: Record<string, string[]> = {};
  const standings: Record<string, ReturnType<typeof makeStanding>[]> = {};

  for (const cfg of configs) {
    const comp = makeCompetition({
      id: cfg.id,
      name: cfg.id,
      shortName: cfg.id.slice(0, 4).toUpperCase(),
      countryId: cfg.countryId ?? 'country:eng',
      tier: cfg.tier,
      type: 'league',
      teamCount: cfg.teamCount ?? cfg.count,
      ...(cfg.createdSeasonId ? { createdSeasonId: cfg.createdSeasonId } : {}),
    });
    competitions[comp.id] = comp;
    const ids: string[] = [];
    const rows: ReturnType<typeof makeStanding>[] = [];
    for (let i = 0; i < cfg.count; i += 1) {
      const clubId = `club:${cfg.id}:${i}`;
      const club = makeClub({
        id: clubId,
        name: `${cfg.id} ${i}`,
        countryId: cfg.countryId ?? 'country:eng',
        competitionId: comp.id,
        tier: cfg.tier,
        ...(cfg.strength ? { strength: cfg.strength } : {}),
        ...(cfg.reputation !== undefined ? { reputation: cfg.reputation } : {}),
      });
      clubs[clubId] = club;
      ids.push(clubId);
      rows.push(makeStanding({ competitionId: comp.id, clubId, points: 100 - i }));
    }
    competitionClubs[comp.id] = ids;
    standings[comp.id] = rows;
  }

  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs,
    standings,
  });
  return makeGameState({
    competitions,
    clubs,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('dynamic promotion pyramid', () => {
  it('discovers seeded tier 1-2 pairs with 3 slots and play-offs', () => {
    const game = miniGame();
    const pairs = getActivePromotionPairs(game, game.seasons[0]);
    expect(pairs).toEqual([
      {
        countryId: 'country:eng',
        topCompetitionId: top.id,
        lowerCompetitionId: second.id,
        topTier: 1,
        lowerTier: 2,
        kind: 'seeded-playoff',
        slots: 3,
      },
    ]);
  });

  it('exchanges a custom Portuguese tier 2 automatically with seeded tier 1 without play-offs', () => {
    const game = buildLeagueWorld([
      { id: 'competition:prt-1', countryId: 'country:prt', tier: 1, count: 18 },
      {
        id: 'competition:custom:prt-2',
        countryId: 'country:prt',
        tier: 2,
        count: 10,
        createdSeasonId: 'season:2024-25',
      },
    ]);
    const season = game.seasons[0];
    const pairs = getActivePromotionPairs(game, season);
    expect(pairs).toEqual([
      {
        countryId: 'country:prt',
        topCompetitionId: 'competition:prt-1',
        lowerCompetitionId: 'competition:custom:prt-2',
        topTier: 1,
        lowerTier: 2,
        kind: 'automatic',
        slots: 3,
      },
    ]);

    simulatePromotionPlayoffs(game, createRng('prt-auto'));
    expect(season.fixtures.filter((f) => f.stage === 'playoff')).toHaveLength(0);

    applyPromotionRelegation(game, season);
    for (const i of [0, 1, 2]) {
      expect(game.clubs[`club:competition:custom:prt-2:${i}`].competitionId).toBe('competition:prt-1');
      expect(game.clubs[`club:competition:custom:prt-2:${i}`].tier).toBe(1);
    }
    for (const i of [15, 16, 17]) {
      expect(game.clubs[`club:competition:prt-1:${i}`].competitionId).toBe('competition:custom:prt-2');
      expect(game.clubs[`club:competition:prt-1:${i}`].tier).toBe(2);
    }
  });

  it('supports tier 2-3 custom pairs with correct tier assignment', () => {
    const game = buildLeagueWorld([
      { id: 'competition:t2', countryId: 'country:esp', tier: 2, count: 6 },
      {
        id: 'competition:custom:t3',
        countryId: 'country:esp',
        tier: 3,
        count: 6,
        createdSeasonId: 'season:2024-25',
      },
    ]);
    const season = game.seasons[0];
    const pairs = getActivePromotionPairs(game, season);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({
      topTier: 2,
      lowerTier: 3,
      kind: 'automatic',
      slots: 3,
    });

    applyPromotionRelegation(game, season);
    expect(game.clubs['club:competition:custom:t3:0'].competitionId).toBe('competition:t2');
    expect(game.clubs['club:competition:custom:t3:0'].tier).toBe(2);
    expect(game.clubs['club:competition:t2:5'].competitionId).toBe('competition:custom:t3');
    expect(game.clubs['club:competition:t2:5'].tier).toBe(3);
  });

  it('computes adaptive slot count max(1, min(3, topEligible - 2, lowerEligible - 2))', () => {
    const game3x3 = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 3, createdSeasonId: 'season:2024-25' },
      { id: 'competition:t2', tier: 2, count: 3, createdSeasonId: 'season:2024-25' },
    ]);
    expect(getActivePromotionPairs(game3x3, game3x3.seasons[0])[0].slots).toBe(1);

    const game4x6 = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 4, createdSeasonId: 'season:2024-25' },
      { id: 'competition:t2', tier: 2, count: 6, createdSeasonId: 'season:2024-25' },
    ]);
    expect(getActivePromotionPairs(game4x6, game4x6.seasons[0])[0].slots).toBe(2);

    const game5x5 = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 5, createdSeasonId: 'season:2024-25' },
      { id: 'competition:t2', tier: 2, count: 5, createdSeasonId: 'season:2024-25' },
    ]);
    expect(getActivePromotionPairs(game5x5, game5x5.seasons[0])[0].slots).toBe(3);
  });

  it('falls back to automatic when a seeded lower division has fewer than 6 eligible clubs', () => {
    const game = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 6 },
      { id: 'competition:t2', tier: 2, count: 5 },
    ]);
    const season = game.seasons[0];
    const pairs = getActivePromotionPairs(game, season);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ kind: 'automatic', slots: 3 });

    simulatePromotionPlayoffs(game, createRng('fallback-auto'));
    expect(season.fixtures.filter((f) => f.stage === 'playoff')).toHaveLength(0);

    applyPromotionRelegation(game, season);
    expect(game.clubs['club:competition:t2:2'].competitionId).toBe('competition:t1');
    expect(game.clubs['club:competition:t1:3'].competitionId).toBe('competition:t2');
  });

  it('skips deleted, dormant, or re-tiered pairs without throwing', () => {
    const game = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 6 },
      { id: 'competition:t3', tier: 3, count: 6 },
    ]);
    expect(getActivePromotionPairs(game, game.seasons[0])).toEqual([]);
    expect(() => applyPromotionRelegation(game, game.seasons[0])).not.toThrow();

    const dormantGame = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 6 },
      { id: 'competition:t2', tier: 2, count: 0 },
    ]);
    expect(getActivePromotionPairs(dormantGame, dormantGame.seasons[0])).toEqual([]);
  });

  it('excludes pending movers (nextCompetitionId) from automatic promotion and relegation', () => {
    const game = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 6, createdSeasonId: 'season:2024-25' },
      { id: 'competition:t2', tier: 2, count: 6, createdSeasonId: 'season:2024-25' },
      { id: 'competition:other', countryId: 'country:fra', tier: 1, count: 4 },
    ]);
    game.clubs['club:competition:t2:0'].nextCompetitionId = 'competition:other';
    game.clubs['club:competition:t1:5'].nextCompetitionId = 'competition:other';

    const season = game.seasons[0];
    applyPromotionRelegation(game, season);

    expect(game.clubs['club:competition:t2:0'].competitionId).toBe('competition:t2');
    expect(game.clubs['club:competition:t2:1'].competitionId).toBe('competition:t1');
    expect(game.clubs['club:competition:t2:2'].competitionId).toBe('competition:t1');
    expect(game.clubs['club:competition:t2:3'].competitionId).toBe('competition:t1');

    expect(game.clubs['club:competition:t1:5'].competitionId).toBe('competition:t1');
    expect(game.clubs['club:competition:t1:4'].competitionId).toBe('competition:t2');
    expect(game.clubs['club:competition:t1:3'].competitionId).toBe('competition:t2');
    expect(game.clubs['club:competition:t1:2'].competitionId).toBe('competition:t2');
  });

  it('excludes pending movers from seeded play-offs and replaces a moving play-off winner', () => {
    const game = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 6 },
      { id: 'competition:t2', tier: 2, count: 7 },
      { id: 'competition:other', countryId: 'country:fra', tier: 1, count: 4 },
    ]);
    // 3rd-placed club (index 2) is leaving, so positions 3–6 eligible become indices 3, 4, 5, 6.
    game.clubs['club:competition:t2:2'].nextCompetitionId = 'competition:other';
    const semis = generatePromotionSemifinals(game, 'competition:t2');
    expect(semis.map((f) => [f.homeClubId, f.awayClubId])).toEqual([
      ['club:competition:t2:3', 'club:competition:t2:6'],
      ['club:competition:t2:4', 'club:competition:t2:5'],
    ]);

    const season = game.seasons[0];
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
    const final = generatePromotionFinal(game, 'competition:t2')!;
    const finalMatch = makeMatch({
      id: 'match:final',
      fixtureId: final.id,
      homeClubId: final.homeClubId,
      awayClubId: final.awayClubId,
      homeScore: 1,
      awayScore: 0,
    });
    final.status = 'completed';
    final.matchId = finalMatch.id;
    season.matches[finalMatch.id] = finalMatch;

    // Play-off winner gets a pending move after the final -> highest-ranked eligible non-promoted club (index 4) replaces it.
    game.clubs[final.homeClubId].nextCompetitionId = 'competition:other';
    applyPromotionRelegation(game, season);

    expect(game.clubs[final.homeClubId].competitionId).toBe('competition:t2');
    expect(game.clubs['club:competition:t2:0'].competitionId).toBe('competition:t1');
    expect(game.clubs['club:competition:t2:1'].competitionId).toBe('competition:t1');
    expect(game.clubs['club:competition:t2:4'].competitionId).toBe('competition:t1');
  });

  it('downgrades strength on relegation and never upgrades strength on promotion', () => {
    const game = buildLeagueWorld([
      { id: 'competition:t1', tier: 1, count: 4, createdSeasonId: 'season:2024-25', strength: 'strong', reputation: 86 },
      { id: 'competition:t2', tier: 2, count: 4, createdSeasonId: 'season:2024-25', strength: 'average', reputation: 65 },
      { id: 'competition:t3', tier: 3, count: 4, createdSeasonId: 'season:2024-25', strength: 'weak', reputation: 45 },
    ]);
    // Set specific clubs to test weak->t1 promotion and average->t3 relegation
    game.clubs['club:competition:t2:0'].strength = 'weak';
    game.clubs['club:competition:t2:0'].reputation = 45;

    applyPromotionRelegation(game, game.seasons[0]);

    // t1:3 (strong, 86) relegated to tier 2 -> downgraded to average, rep <= 79
    expect(game.clubs['club:competition:t1:3'].tier).toBe(2);
    expect(game.clubs['club:competition:t1:3'].strength).toBe('average');
    expect(game.clubs['club:competition:t1:3'].reputation).toBeLessThanOrEqual(79);

    // t2:3 (average, 65) relegated to tier 3 -> downgraded to weak, rep <= 54
    expect(game.clubs['club:competition:t2:3'].tier).toBe(3);
    expect(game.clubs['club:competition:t2:3'].strength).toBe('weak');
    expect(game.clubs['club:competition:t2:3'].reputation).toBeLessThanOrEqual(54);

    // t2:0 (weak, 45) promoted to tier 1 -> strength stays weak
    expect(game.clubs['club:competition:t2:0'].tier).toBe(1);
    expect(game.clubs['club:competition:t2:0'].strength).toBe('weak');
  });
});
