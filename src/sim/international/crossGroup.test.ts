import { describe, expect, it } from 'vitest';
import type { Fixture, Standing } from '../../domain/types';
import {
  getBestRankedTierRows,
  normalizeCrossGroupStandings,
  rankTeamsByGroupTier,
  sortCrossGroupStandings,
} from './crossGroup';

function row(
  clubId: string,
  group: string,
  played: number,
  points: number,
  goalsFor: number,
  goalsAgainst: number,
): Standing {
  const won = Math.floor(points / 3);
  const drawn = points % 3;
  const lost = Math.max(0, played - won - drawn);
  return {
    competitionId: 'competition:wcq-afc',
    clubId,
    group,
    played,
    won,
    drawn,
    lost,
    goalsFor,
    goalsAgainst,
    points,
    form: [],
  };
}

function makeGroupFixture(
  group: string,
  homeClubId: string,
  awayClubId: string,
  homeScore: number,
  awayScore: number,
): Fixture {
  return {
    id: `fix:${group}:${homeClubId}:${awayClubId}`,
    seasonId: '2025-26',
    competitionId: 'competition:wcq-caf',
    week: 4,
    round: 1,
    date: '2025-09-04',
    homeClubId,
    awayClubId,
    status: 'completed',
    homeScore,
    awayScore,
    matchId: `m:${group}:${homeClubId}:${awayClubId}`,
    stage: 'group_stage',
    leg: null,
    group,
    wcqRound: 1,
    isInternational: true,
    isNeutralVenue: false,
  };
}

describe('sim/international/crossGroup', () => {
  it('sorts strictly by Points -> GD -> GF without PPG inversion', () => {
    const teamA = row('nt:senior:country:gha', 'K', 6, 16, 16, 3); // 16 pts, +13 GD
    const teamB = row('nt:senior:country:mar', 'A', 4, 12, 14, 1); // 12 pts, +13 GD
    const teamC = row('nt:senior:country:egy', 'C', 6, 18, 24, 0); // 18 pts, +24 GD

    const sorted = sortCrossGroupStandings([teamB, teamA, teamC]);

    expect(sorted.map((r) => r.clubId)).toEqual([
      'nt:senior:country:egy',
      'nt:senior:country:gha',
      'nt:senior:country:mar',
    ]);
  });

  it('excludes results against bottom-placed teams in larger groups per FIFA rules so every team plays the same count', () => {
    // Group A (3 teams, 4 matches each): Morocco wins all 4 -> 12 pts, +10 GD
    // Group C (4 teams, 6 matches each): Egypt wins 2 vs minnow (6-0, 5-0) but draws 2 vs 2nd/3rd -> 14 pts overall, only 8 pts vs top 3!
    const standings: Standing[] = [
      row('mar', 'A', 4, 12, 12, 2),
      row('a2', 'A', 4, 6, 6, 6),
      row('a3', 'A', 4, 0, 2, 12),
      row('egy', 'C', 6, 14, 19, 4),
      row('c2', 'C', 6, 10, 10, 8),
      row('c3', 'C', 6, 8, 8, 10),
      row('c4-minnow', 'C', 6, 0, 1, 20),
    ];

    const fixtures: Fixture[] = [
      // Group C matches involving top 3 only (4 matches for Egypt: 2W 2D = 8 pts, +2 GD)
      makeGroupFixture('C', 'egy', 'c2', 1, 0),
      makeGroupFixture('C', 'c2', 'egy', 1, 1),
      makeGroupFixture('C', 'egy', 'c3', 2, 1),
      makeGroupFixture('C', 'c3', 'egy', 1, 1),
      // Group C matches against bottom-placed c4-minnow (must be discarded!)
      makeGroupFixture('C', 'egy', 'c4-minnow', 6, 0),
      makeGroupFixture('C', 'c4-minnow', 'egy', 0, 5),
    ];

    const { adjusted } = normalizeCrossGroupStandings(standings, fixtures);
    expect(adjusted).toBe(true);

    const winners = getBestRankedTierRows(standings, 0, 1, undefined, fixtures);
    expect(winners.map((r) => ({ id: r.clubId, played: r.played, points: r.points }))).toEqual([
      { id: 'mar', played: 4, points: 12 },
      { id: 'egy', played: 4, points: 8 },
    ]);
    expect(winners[0].adjustedForGroupSize).toBe(true);
    expect(winners[0].qualified).toBe(true);
    expect(winners[1].qualified).toBe(false);
  });

  it('matches raw points/GD/GF order when all teams played the same number of matches', () => {
    const t1 = row('nt:u20:country:a', 'A', 3, 4, 4, 3);
    const t2 = row('nt:u20:country:b', 'B', 3, 4, 5, 3);
    const t3 = row('nt:u20:country:c', 'C', 3, 6, 3, 2);

    const sorted = sortCrossGroupStandings([t1, t2, t3]);
    expect(sorted.map((r) => r.clubId)).toEqual([
      'nt:u20:country:c',
      'nt:u20:country:b',
      'nt:u20:country:a',
    ]);
  });

  it('selects top 4 best third-placed teams across 6 groups (U-20 World Cup / 24-team format)', () => {
    const standings: Standing[] = [];
    const thirdPoints = [6, 4, 5, 3, 4, 2]; // Groups A..F 3rd-place points
    const thirdGfs = [5, 4, 6, 3, 6, 2];
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

    for (let i = 0; i < 6; i += 1) {
      const g = letters[i];
      standings.push(row(`t:${g}1`, g, 3, 9, 8, 1));
      standings.push(row(`t:${g}2`, g, 3, 6, 5, 3));
      standings.push(row(`t:${g}3`, g, 3, thirdPoints[i], thirdGfs[i], 3));
      standings.push(row(`t:${g}4`, g, 3, 0, 1, 8));
    }

    const bestThirds = getBestRankedTierRows(standings, 2, 4);
    expect(bestThirds).toHaveLength(6);
    expect(bestThirds.map((r) => r.clubId)).toEqual([
      't:A3', // 6 pts
      't:C3', // 5 pts
      't:E3', // 4 pts, +3 GD
      't:B3', // 4 pts, +1 GD
      't:D3', // 3 pts
      't:F3', // 2 pts
    ]);
    expect(bestThirds.filter((r) => r.qualified).map((r) => r.clubId)).toEqual([
      't:A3', 't:C3', 't:E3', 't:B3',
    ]);
    expect(bestThirds[4].qualified).toBe(false);
    expect(bestThirds[5].qualified).toBe(false);
  });

  it('skips excluded teams (e.g. WC host) and passes the advancing slot to the next eligible team', () => {
    const standings: Standing[] = [
      row('t:A1', 'A', 8, 20, 18, 4),
      row('t:host', 'A', 8, 18, 14, 5), // runner-up A is WC host
      row('t:B1', 'B', 8, 22, 20, 3),
      row('t:B2', 'B', 8, 16, 12, 6),
      row('t:C1', 'C', 8, 19, 15, 5),
      row('t:C2', 'C', 8, 15, 11, 7),
    ];

    const runnersUp = getBestRankedTierRows(standings, 1, 1, new Set(['t:host']));
    expect(runnersUp.find((r) => r.clubId === 't:host')).toMatchObject({
      excluded: true,
      qualified: false,
    });
    expect(runnersUp.find((r) => r.clubId === 't:B2')).toMatchObject({
      excluded: false,
      qualified: true,
    });
    expect(runnersUp.find((r) => r.clubId === 't:C2')).toMatchObject({
      excluded: false,
      qualified: false,
    });
  });

  it('ranks teams across all tiers strictly by Points -> GD -> GF', () => {
    const standings: Standing[] = [
      row('a1', 'A', 8, 20, 16, 4),
      row('a2', 'A', 8, 14, 10, 6),
      row('b1', 'B', 8, 22, 18, 6),
      row('b2', 'B', 8, 16, 12, 8),
    ];

    expect(rankTeamsByGroupTier(standings)).toEqual(['b1', 'a1', 'b2', 'a2']);
  });

  it('distinguishes direct qualifying slots from play-off slots while skipping excluded hosts', () => {
    const standings: Standing[] = [
      row('host', 'A', 6, 18, 15, 2),
      row('a2', 'A', 6, 9, 8, 7),
      row('b1', 'B', 6, 16, 12, 3),
      row('b2', 'B', 6, 8, 7, 8),
      row('c1', 'C', 6, 15, 11, 4),
      row('c2', 'C', 6, 7, 6, 8),
      row('d1', 'D', 6, 12, 9, 5),
      row('d2', 'D', 6, 6, 5, 9),
      row('e1', 'E', 6, 10, 7, 6),
      row('e2', 'E', 6, 5, 4, 9),
    ];

    // 2 direct + 1 play-off among non-host group winners
    const rows = getBestRankedTierRows(standings, 0, 2, new Set(['host']), undefined, 1);
    expect(rows.map((r) => ({ id: r.clubId, excluded: r.excluded, qualified: r.qualified, playoff: r.playoff }))).toEqual([
      { id: 'host', excluded: true, qualified: false, playoff: false },
      { id: 'b1', excluded: false, qualified: true, playoff: false },
      { id: 'c1', excluded: false, qualified: true, playoff: false },
      { id: 'd1', excluded: false, qualified: false, playoff: true },
      { id: 'e1', excluded: false, qualified: false, playoff: false },
    ]);
  });
});
