import type { NationalTeamId, Standing } from '../../domain/types';

export interface QualifiedThird {
  group: string;
  teamId: NationalTeamId;
}

/**
 * Official UEFA Euro 2024 15-combination third-place assignment table (Article 21.05).
 * Key: sorted 4 group letters of the advancing third-place teams (e.g. 'ABCD').
 * Value: [opponent for 1B, opponent for 1C, opponent for 1E, opponent for 1F].
 */
const UEFA_24_THIRD_PLACE_TABLE: Readonly<Record<string, readonly [string, string, string, string]>> = {
  ABCD: ['A', 'D', 'B', 'C'],
  ABCE: ['A', 'E', 'B', 'C'],
  ABCF: ['A', 'F', 'B', 'C'],
  ABDE: ['D', 'E', 'A', 'B'],
  ABDF: ['D', 'F', 'A', 'B'],
  ABEF: ['E', 'F', 'B', 'A'],
  ACDE: ['E', 'D', 'C', 'A'],
  ACDF: ['F', 'D', 'C', 'A'],
  ACEF: ['E', 'F', 'C', 'A'],
  ADEF: ['E', 'F', 'D', 'A'],
  BCDE: ['E', 'D', 'B', 'C'],
  BCDF: ['F', 'D', 'C', 'B'],
  BCEF: ['F', 'E', 'C', 'B'],
  BDEF: ['F', 'E', 'D', 'B'],
  CDEF: ['F', 'E', 'D', 'C'],
};

/**
 * FIFA World Cup 32-team Round of 16 bracket (8 groups A-H).
 * Top half (SF1): QF1 (1A-2B vs 1C-2D), QF2 (1E-2F vs 1G-2H).
 * Bottom half (SF2): QF3 (1B-2A vs 1D-2C), QF4 (1F-2E vs 1H-2G).
 * Same-group 1st and 2nd place teams sit on opposite halves and cannot meet until the Final.
 */
export function buildWorldCup32Bracket(
  sortedGroups: readonly Standing[][],
): Array<[NationalTeamId, NationalTeamId]> {
  const w = (i: number) => sortedGroups[i][0].clubId;
  const r = (i: number) => sortedGroups[i][1].clubId;
  return [
    // Top half
    [w(0), r(1)], // 1A vs 2B
    [w(2), r(3)], // 1C vs 2D
    [w(4), r(5)], // 1E vs 2F
    [w(6), r(7)], // 1G vs 2H
    // Bottom half
    [w(1), r(0)], // 1B vs 2A
    [w(3), r(2)], // 1D vs 2C
    [w(5), r(4)], // 1F vs 2E
    [w(7), r(6)], // 1H vs 2G
  ];
}

function assignThirdsFallback(
  winnerGroups: readonly [string, string, string, string],
  qualifiedThirds: readonly QualifiedThird[],
): [
  NationalTeamId | undefined,
  NationalTeamId | undefined,
  NationalTeamId | undefined,
  NationalTeamId | undefined,
] {
  const slots = qualifiedThirds.slice(0, 4);
  for (let i = 0; i < slots.length; i += 1) {
    if (slots[i].group === winnerGroups[i]) {
      const swapIdx = slots.findIndex(
        (candidate, j) => j !== i
          && candidate.group !== winnerGroups[i]
          && slots[i].group !== winnerGroups[j],
      );
      if (swapIdx >= 0) {
        [slots[i], slots[swapIdx]] = [slots[swapIdx], slots[i]];
      }
    }
  }
  return [slots[0]?.teamId, slots[1]?.teamId, slots[2]?.teamId, slots[3]?.teamId];
}

/**
 * UEFA Euro / 24-team Round of 16 bracket (6 groups A-F, top 2 + 4 best 3rd-place).
 * Top half (SF1): QF1 (1B-3rd vs 1A-2C), QF2 (1F-3rd vs 2D-2E).
 * Bottom half (SF2): QF3 (1E-3rd vs 1D-2F), QF4 (1C-3rd vs 2A-2B).
 * All 6 groups' 1st & 2nd place teams are placed on opposite halves (cannot meet until Final).
 */
export function build24TeamBracket(
  sortedGroups: readonly Standing[][],
  qualifiedThirds: readonly QualifiedThird[],
): Array<[NationalTeamId, NationalTeamId]> {
  const w = (i: number) => sortedGroups[i][0].clubId;
  const r = (i: number) => sortedGroups[i][1].clubId;

  const effectiveThirds: QualifiedThird[] = [...qualifiedThirds];
  if (effectiveThirds.length < 4) {
    const used = new Set(effectiveThirds.map((t) => t.teamId));
    for (let i = 0; i < sortedGroups.length && effectiveThirds.length < 4; i += 1) {
      const thirdRow = sortedGroups[i][2];
      if (!thirdRow || used.has(thirdRow.clubId)) continue;
      used.add(thirdRow.clubId);
      effectiveThirds.push({
        group: thirdRow.group ?? String.fromCharCode(65 + i),
        teamId: thirdRow.clubId,
      });
    }
  }

  const byGroup = new Map<string, NationalTeamId>();
  for (const t of effectiveThirds) {
    byGroup.set(t.group, t.teamId);
  }

  const key = [...effectiveThirds]
    .map((t) => t.group)
    .sort()
    .join('');
  const tableRow = UEFA_24_THIRD_PLACE_TABLE[key];

  let thirdForB: NationalTeamId | undefined;
  let thirdForC: NationalTeamId | undefined;
  let thirdForE: NationalTeamId | undefined;
  let thirdForF: NationalTeamId | undefined;

  if (tableRow && tableRow.every((g) => byGroup.has(g))) {
    thirdForB = byGroup.get(tableRow[0])!;
    thirdForC = byGroup.get(tableRow[1])!;
    thirdForE = byGroup.get(tableRow[2])!;
    thirdForF = byGroup.get(tableRow[3])!;
  } else {
    const winnerGroupLetters: [string, string, string, string] = [
      sortedGroups[1][0].group ?? 'B',
      sortedGroups[2][0].group ?? 'C',
      sortedGroups[4][0].group ?? 'E',
      sortedGroups[5][0].group ?? 'F',
    ];
    [thirdForB, thirdForC, thirdForE, thirdForF] = assignThirdsFallback(
      winnerGroupLetters,
      effectiveThirds,
    );
  }

  const candidatePairs: Array<[NationalTeamId, NationalTeamId | undefined]> = [
    // Top half (QF1 + QF2 -> SF1)
    [w(1), thirdForB], // 1B vs 3rd(A/D/E/F)
    [w(0), r(2)],      // 1A vs 2C
    [w(5), thirdForF], // 1F vs 3rd(A/B/C)
    [r(3), r(4)],      // 2D vs 2E
    // Bottom half (QF3 + QF4 -> SF2)
    [w(4), thirdForE], // 1E vs 3rd(A/B/C/D)
    [w(3), r(5)],      // 1D vs 2F
    [w(2), thirdForC], // 1C vs 3rd(D/E/F)
    [r(0), r(1)],      // 2A vs 2B
  ];

  return candidatePairs.filter((pair): pair is [NationalTeamId, NationalTeamId] => Boolean(pair[1]));
}

/**
 * 16-team Quarter-final bracket (4 groups A-D, top 2 per group).
 * Top half (SF1): 1A-2B vs 1C-2D.
 * Bottom half (SF2): 1B-2A vs 1D-2C.
 * Same-group 1st and 2nd place teams cannot meet until the Final.
 */
export function build16TeamBracket(
  sortedGroups: readonly Standing[][],
): Array<[NationalTeamId, NationalTeamId]> {
  const w = (i: number) => sortedGroups[i][0].clubId;
  const r = (i: number) => sortedGroups[i][1].clubId;
  return [
    // Top half
    [w(0), r(1)], // 1A vs 2B
    [w(2), r(3)], // 1C vs 2D
    // Bottom half
    [w(1), r(0)], // 1B vs 2A
    [w(3), r(2)], // 1D vs 2C
  ];
}

/**
 * 12-team Semi-final bracket (3 groups A-C: 3 winners + best runner-up).
 * Guarantees the best runner-up never faces its own group winner in the Semi-finals.
 */
export function build12TeamBracket(
  sortedGroups: readonly Standing[][],
  bestRunner: QualifiedThird,
): Array<[NationalTeamId, NationalTeamId]> {
  const g0 = sortedGroups[0][0].group ?? 'A';
  const w0 = sortedGroups[0][0].clubId;
  const w1 = sortedGroups[1][0].clubId;
  const w2 = sortedGroups[2][0].clubId;

  if (bestRunner.group === g0) {
    return [
      [w1, bestRunner.teamId],
      [w0, w2],
    ];
  }
  return [
    [w0, bestRunner.teamId],
    [w1, w2],
  ];
}

/**
 * 2-group Semi-final bracket (8-team OFC/SAFF, 10-team Copa América/AFF, 12-team U20).
 * Top half: 1A vs 2B; Bottom half: 1B vs 2A.
 */
export function build2GroupBracket(
  sortedGroups: readonly Standing[][],
): Array<[NationalTeamId, NationalTeamId]> {
  return [
    [sortedGroups[0][0].clubId, sortedGroups[1][1].clubId],
    [sortedGroups[1][0].clubId, sortedGroups[0][1].clubId],
  ];
}

/**
 * 48-team Round of 32 bracket (12 groups A-L, top 2 per group + 8 best 3rd-place teams).
 * Top half (ties 0-7): winners of A-F & runners-up of G-L + 4 advancing 3rd-place teams.
 * Bottom half (ties 8-15): winners of G-L & runners-up of A-F + 4 advancing 3rd-place teams.
 * Guarantees zero same-group matchups in R32 and places every group's 1st & 2nd on opposite halves.
 */
export function build48TeamBracket(
  sortedGroups: readonly Standing[][],
  qualifiedThirds: readonly QualifiedThird[],
): Array<[NationalTeamId, NationalTeamId]> {
  const w = (i: number) => sortedGroups[i][0].clubId;
  const r = (i: number) => sortedGroups[i][1].clubId;
  const gLetter = (i: number) => sortedGroups[i][0].group ?? String.fromCharCode(65 + i);

  const effectiveThirds: QualifiedThird[] = [...qualifiedThirds];
  if (effectiveThirds.length < 8) {
    const used = new Set(effectiveThirds.map((t) => t.teamId));
    for (let i = 0; i < sortedGroups.length && effectiveThirds.length < 8; i += 1) {
      const thirdRow = sortedGroups[i][2];
      if (!thirdRow || used.has(thirdRow.clubId)) continue;
      used.add(thirdRow.clubId);
      effectiveThirds.push({
        group: thirdRow.group ?? String.fromCharCode(65 + i),
        teamId: thirdRow.clubId,
      });
    }
  }

  // 8 group winners facing the 8 advancing 3rd-place teams: 4 in top half (A-D), 4 in bottom half (G-J)
  const winnerIndices = [0, 1, 2, 3, 6, 7, 8, 9] as const;
  const winnerGroups = winnerIndices.map((idx) => gLetter(idx));
  const pool = effectiveThirds.slice(0, 8);
  const assigned: Array<QualifiedThird | null> = new Array(8).fill(null);
  const usedThird = new Array(pool.length).fill(false);

  const solve = (slotIdx: number): boolean => {
    if (slotIdx >= pool.length) return true;
    const forbiddenGroup = winnerGroups[slotIdx];
    for (let tIdx = 0; tIdx < pool.length; tIdx += 1) {
      if (usedThird[tIdx]) continue;
      if (pool[tIdx].group === forbiddenGroup) continue;
      assigned[slotIdx] = pool[tIdx];
      usedThird[tIdx] = true;
      if (solve(slotIdx + 1)) return true;
      assigned[slotIdx] = null;
      usedThird[tIdx] = false;
    }
    return false;
  };

  if (!solve(0)) {
    for (let i = 0; i < pool.length; i += 1) {
      assigned[i] = pool[i];
    }
  }

  const candidatePairs: Array<[NationalTeamId, NationalTeamId | undefined]> = [
    // Top half (ties 0-7): winners A-F + runners-up G-L
    [w(0), assigned[0]?.teamId],
    [w(4), r(6)],
    [w(1), assigned[1]?.teamId],
    [r(8), r(9)],
    [w(2), assigned[2]?.teamId],
    [w(5), r(7)],
    [w(3), assigned[3]?.teamId],
    [r(10), r(11)],
    // Bottom half (ties 8-15): winners G-L + runners-up A-F
    [w(6), assigned[4]?.teamId],
    [w(10), r(0)],
    [w(7), assigned[5]?.teamId],
    [r(2), r(3)],
    [w(8), assigned[6]?.teamId],
    [w(11), r(1)],
    [w(9), assigned[7]?.teamId],
    [r(4), r(5)],
  ];

  return candidatePairs.filter((pair): pair is [NationalTeamId, NationalTeamId] => Boolean(pair[1]));
}
