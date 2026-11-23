import type { NationalTeamId, Standing } from '../../domain/types';
import { sortStandings } from '../season/standings';

export interface BestRankedRow extends Standing {
  group: string;
  ppg: number;
  gdPerGame: number;
  gfPerGame: number;
  qualified: boolean;
  excluded: boolean;
}

const EPSILON = 1e-9;

function perGame(value: number, played: number): number {
  return played > 0 ? value / played : 0;
}

/**
 * Compares standings rows across groups fairly when groups can have different
 * numbers of teams/matches (e.g., 5-team vs 6-team groups).
 * When every team played the same number of matches, this produces the exact
 * same order as standard points -> GD -> GF -> clubId sorting.
 */
export function sortCrossGroupStandings(rows: readonly Standing[]): Standing[] {
  return [...rows].sort((a, b) => {
    const aPpg = perGame(a.points, a.played);
    const bPpg = perGame(b.points, b.played);
    if (Math.abs(bPpg - aPpg) > EPSILON) return bPpg - aPpg;

    const aGd = a.goalsFor - a.goalsAgainst;
    const bGd = b.goalsFor - b.goalsAgainst;
    const aGdPg = perGame(aGd, a.played);
    const bGdPg = perGame(bGd, b.played);
    if (Math.abs(bGdPg - aGdPg) > EPSILON) return bGdPg - aGdPg;

    const aGfPg = perGame(a.goalsFor, a.played);
    const bGfPg = perGame(b.goalsFor, b.played);
    if (Math.abs(bGfPg - aGfPg) > EPSILON) return bGfPg - aGfPg;

    if (b.points !== a.points) return b.points - a.points;
    if (bGd !== aGd) return bGd - aGd;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.clubId.localeCompare(b.clubId);
  });
}

function groupSortedStandings(standings: readonly Standing[]): Array<{ group: string; rows: Standing[] }> {
  const byGroup = new Map<string, Standing[]>();
  for (const row of standings) {
    const g = row.group ?? 'A';
    const list = byGroup.get(g) ?? [];
    list.push(row);
    byGroup.set(g, list);
  }
  return [...byGroup.keys()]
    .sort()
    .map((group) => ({ group, rows: sortStandings(byGroup.get(group)!) }));
}

/**
 * Extracts the `tierIndex`-th team (0 = winner, 1 = runner-up, 2 = 3rd-place)
 * from each group, sorts them fairly across groups, and marks the top
 * `qualifyingCount` non-excluded teams as `qualified`.
 */
export function getBestRankedTierRows(
  standings: readonly Standing[],
  tierIndex: number,
  qualifyingCount: number,
  excludedTeamIds?: ReadonlySet<NationalTeamId>,
): BestRankedRow[] {
  const grouped = groupSortedStandings(standings);
  const tierRows: Standing[] = [];
  for (const { group, rows } of grouped) {
    const candidate = rows[tierIndex];
    if (candidate) {
      tierRows.push({ ...candidate, group });
    }
  }

  const sorted = sortCrossGroupStandings(tierRows);
  let remaining = Math.max(0, qualifyingCount);

  return sorted.map((row) => {
    const excluded = Boolean(excludedTeamIds?.has(row.clubId));
    const qualified = !excluded && remaining > 0;
    if (qualified) remaining -= 1;
    const gd = row.goalsFor - row.goalsAgainst;
    return {
      ...row,
      group: row.group ?? 'A',
      ppg: perGame(row.points, row.played),
      gdPerGame: perGame(gd, row.played),
      gfPerGame: perGame(row.goalsFor, row.played),
      qualified,
      excluded,
    };
  });
}

/**
 * Ranks all teams across groups by finishing position tier (all 1st-place
 * teams fairly sorted, then all 2nd-place teams, then 3rd-place, etc.).
 */
export function rankTeamsByGroupTier(standings: readonly Standing[]): NationalTeamId[] {
  if (standings.length === 0) return [];
  const grouped = groupSortedStandings(standings);
  const maxDepth = Math.max(...grouped.map(({ rows }) => rows.length));
  const ordered: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();

  for (let pos = 0; pos < maxDepth; pos += 1) {
    const tierRows: Standing[] = [];
    for (const { rows } of grouped) {
      if (rows[pos]) tierRows.push(rows[pos]);
    }
    for (const row of sortCrossGroupStandings(tierRows)) {
      if (!seen.has(row.clubId)) {
        seen.add(row.clubId);
        ordered.push(row.clubId);
      }
    }
  }
  return ordered;
}
