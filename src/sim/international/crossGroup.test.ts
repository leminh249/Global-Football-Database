import { describe, expect, it } from 'vitest';
import type { Standing } from '../../domain/types';
import {
  getBestRankedTierRows,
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

describe('sim/international/crossGroup', () => {
  it('ranks unequal-size group teams fairly by PPG, then GD/game, then GF/game', () => {
    const fiveTeamGroupRunnerUp = row('nt:senior:country:vie', 'A', 8, 18, 16, 6); // 2.25 PPG, +1.25 GD/g
    const sixTeamGroupRunnerUp = row('nt:senior:country:tha', 'B', 10, 21, 20, 8); // 2.10 PPG, +1.20 GD/g
    const tiePpgHigherGd = row('nt:senior:country:irq', 'C', 8, 18, 18, 4); // 2.25 PPG, +1.75 GD/g

    const sorted = sortCrossGroupStandings([
      sixTeamGroupRunnerUp,
      fiveTeamGroupRunnerUp,
      tiePpgHigherGd,
    ]);

    expect(sorted.map((r) => r.clubId)).toEqual([
      'nt:senior:country:irq',
      'nt:senior:country:vie',
      'nt:senior:country:tha',
    ]);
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

  it('ranks teams across all tiers fairly with PPG normalization', () => {
    const standings: Standing[] = [
      row('a1', 'A', 8, 20, 16, 4),  // 2.5 PPG
      row('a2', 'A', 8, 14, 10, 6),  // 1.75 PPG
      row('b1', 'B', 10, 22, 18, 6), // 2.2 PPG
      row('b2', 'B', 10, 16, 12, 8), // 1.6 PPG
    ];

    expect(rankTeamsByGroupTier(standings)).toEqual(['a1', 'b1', 'a2', 'b2']);
  });
});
