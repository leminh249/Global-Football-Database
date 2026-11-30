import { describe, expect, it } from 'vitest';
import type { NationalTeamId, Standing } from '../../domain/types';
import {
  build12TeamBracket,
  build16TeamBracket,
  build24TeamBracket,
  build2GroupBracket,
  build48TeamBracket,
  buildWorldCup32Bracket,
  type QualifiedThird,
} from './knockoutBracket';

function makeGroupStandings(groupLetters: readonly string[], teamsPerGroup = 4): Standing[][] {
  return groupLetters.map((letter) =>
    Array.from({ length: teamsPerGroup }, (_, idx): Standing => ({
      competitionId: 'competition:test',
      clubId: `nt:${letter}${idx + 1}`,
      group: letter,
      played: teamsPerGroup - 1,
      won: teamsPerGroup - 1 - idx,
      drawn: 0,
      lost: idx,
      goalsFor: (teamsPerGroup - idx) * 2,
      goalsAgainst: idx,
      points: (teamsPerGroup - 1 - idx) * 3,
      form: [],
    })),
  );
}

function groupOf(teamId: NationalTeamId): string {
  return teamId.slice(3, 4);
}

function combinationsOfFour(items: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let a = 0; a < items.length; a += 1) {
    for (let b = a + 1; b < items.length; b += 1) {
      for (let c = b + 1; c < items.length; c += 1) {
        for (let d = c + 1; d < items.length; d += 1) {
          out.push([items[a], items[b], items[c], items[d]]);
        }
      }
    }
  }
  return out;
}

describe('sim/international/knockoutBracket', () => {
  it('builds FIFA World Cup 32-team R16 bracket with opposite halves for every group', () => {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
    const groups = makeGroupStandings(letters);
    const pairs = buildWorldCup32Bracket(groups);

    expect(pairs).toEqual([
      ['nt:A1', 'nt:B2'],
      ['nt:C1', 'nt:D2'],
      ['nt:E1', 'nt:F2'],
      ['nt:G1', 'nt:H2'],
      ['nt:B1', 'nt:A2'],
      ['nt:D1', 'nt:C2'],
      ['nt:F1', 'nt:E2'],
      ['nt:H1', 'nt:G2'],
    ]);

    const topHalf = new Set(pairs.slice(0, 4).flat());
    const bottomHalf = new Set(pairs.slice(4, 8).flat());
    for (const letter of letters) {
      const firstInTop = topHalf.has(`nt:${letter}1`);
      const secondInTop = topHalf.has(`nt:${letter}2`);
      expect(firstInTop).not.toBe(secondInTop);
      expect(topHalf.has(`nt:${letter}1`) || bottomHalf.has(`nt:${letter}1`)).toBe(true);
      expect(topHalf.has(`nt:${letter}2`) || bottomHalf.has(`nt:${letter}2`)).toBe(true);
    }
  });

  it('builds UEFA Euro 24-team R16 bracket cleanly for all 15 third-place combinations', () => {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
    const groups = makeGroupStandings(letters);
    const allCombos = combinationsOfFour(letters);
    expect(allCombos).toHaveLength(15);

    for (const combo of allCombos) {
      const thirds: QualifiedThird[] = combo.map((g) => ({ group: g, teamId: `nt:${g}3` }));
      const pairs = build24TeamBracket(groups, thirds);

      expect(pairs).toHaveLength(8);
      const flat = pairs.flat();
      expect(new Set(flat).size).toBe(16);

      // Zero same-group R16 rematches
      for (const [home, away] of pairs) {
        expect(groupOf(home), `combo ${combo.join('')}: ${home} vs ${away}`).not.toBe(groupOf(away));
      }

      // Every group's 1st and 2nd sit on opposite halves (cannot meet until Final)
      const topHalf = new Set(pairs.slice(0, 4).flat());
      for (const letter of letters) {
        expect(topHalf.has(`nt:${letter}1`), `combo ${combo.join('')} group ${letter}`).not.toBe(
          topHalf.has(`nt:${letter}2`),
        );
      }
    }
  });

  it('falls back safely when 24-team qualifiedThirds uses unexpected group keys', () => {
    const groups = makeGroupStandings(['A', 'B', 'C', 'D', 'E', 'F']);
    const exoticThirds: QualifiedThird[] = [
      { group: 'X', teamId: 'nt:X3' },
      { group: 'Y', teamId: 'nt:Y3' },
      { group: 'Z', teamId: 'nt:Z3' },
      { group: 'W', teamId: 'nt:W3' },
    ];
    const pairs = build24TeamBracket(groups, exoticThirds);
    expect(pairs).toHaveLength(8);
    expect(new Set(pairs.flat()).size).toBe(16);
    expect(pairs.flat().every(Boolean)).toBe(true);
  });

  it('handles fewer than 4 qualifiedThirds without throwing or emitting undefined IDs', () => {
    const fullGroups = makeGroupStandings(['A', 'B', 'C', 'D', 'E', 'F']);
    const partialPairs = build24TeamBracket(fullGroups, [
      { group: 'A', teamId: 'nt:A3' },
      { group: 'B', teamId: 'nt:B3' },
    ]);
    expect(partialPairs).toHaveLength(8);
    expect(new Set(partialPairs.flat()).size).toBe(16);
    expect(partialPairs.flat().every(Boolean)).toBe(true);

    // Extreme sparse world: groups have only 2 teams (no 3rd-place teams at all)
    const twoTeamGroups = makeGroupStandings(['A', 'B', 'C', 'D', 'E', 'F'], 2);
    const sparsePairs = build24TeamBracket(twoTeamGroups, []);
    expect(sparsePairs).toHaveLength(4);
    expect(sparsePairs.flat().every(Boolean)).toBe(true);
  });

  it('builds 16-team QF bracket with opposite halves for every group A-D', () => {
    const letters = ['A', 'B', 'C', 'D'] as const;
    const groups = makeGroupStandings(letters);
    const pairs = build16TeamBracket(groups);

    expect(pairs).toEqual([
      ['nt:A1', 'nt:B2'],
      ['nt:C1', 'nt:D2'],
      ['nt:B1', 'nt:A2'],
      ['nt:D1', 'nt:C2'],
    ]);

    const topHalf = new Set(pairs.slice(0, 2).flat());
    for (const letter of letters) {
      expect(topHalf.has(`nt:${letter}1`)).not.toBe(topHalf.has(`nt:${letter}2`));
    }
  });

  it('builds 12-team (3-group) SF bracket without same-group rematches regardless of bestRunner group', () => {
    const groups = makeGroupStandings(['A', 'B', 'C']);

    for (const runnerGroup of ['A', 'B', 'C'] as const) {
      const pairs = build12TeamBracket(groups, { group: runnerGroup, teamId: `nt:${runnerGroup}2` });
      expect(pairs).toHaveLength(2);
      expect(new Set(pairs.flat()).size).toBe(4);
      for (const [home, away] of pairs) {
        expect(groupOf(home), `runner ${runnerGroup}: ${home} vs ${away}`).not.toBe(groupOf(away));
      }
    }
  });

  it('builds 2-group SF bracket with opposite halves (1A vs 2B, 1B vs 2A)', () => {
    const groups = makeGroupStandings(['A', 'B']);
    expect(build2GroupBracket(groups)).toEqual([
      ['nt:A1', 'nt:B2'],
      ['nt:B1', 'nt:A2'],
    ]);
  });

  it('builds 48-team Round of 32 bracket (12 groups, top 2 + 8 best 3rd) with no same-group matchups and opposite halves', () => {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'] as const;
    const groups = makeGroupStandings(letters);
    const sampleCombos: string[][] = [
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
      ['E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
      ['A', 'B', 'D', 'E', 'G', 'H', 'J', 'K'],
      ['A', 'C', 'D', 'F', 'G', 'I', 'J', 'L'],
      ['B', 'C', 'E', 'F', 'H', 'I', 'K', 'L'],
      ['A', 'B', 'C', 'G', 'H', 'I', 'K', 'L'],
    ];

    for (const combo of sampleCombos) {
      const thirds: QualifiedThird[] = combo.map((g) => ({ group: g, teamId: `nt:${g}3` }));
      const pairs = build48TeamBracket(groups, thirds);

      expect(pairs).toHaveLength(16);
      const flat = pairs.flat();
      expect(new Set(flat).size).toBe(32);

      // Zero same-group rematches in Round of 32
      for (const [home, away] of pairs) {
        expect(groupOf(home), `combo ${combo.join('')}: ${home} vs ${away}`).not.toBe(groupOf(away));
      }

      // Every group's 1st and 2nd sit on opposite halves (ties 0..7 vs ties 8..15)
      const topHalf = new Set(pairs.slice(0, 8).flat());
      for (const letter of letters) {
        expect(topHalf.has(`nt:${letter}1`), `combo ${combo.join('')} group ${letter}`).not.toBe(
          topHalf.has(`nt:${letter}2`),
        );
      }
    }
  });
});
