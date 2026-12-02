import type { Fixture, NationalTeamId, Standing } from '../../domain/types';
import { sortStandings } from '../season/standings';

export interface BestRankedRow extends Standing {
  group: string;
  qualified: boolean;
  playoff: boolean;
  excluded: boolean;
  /** True when results against bottom-placed team(s) in larger groups were discarded per FIFA rules. */
  adjustedForGroupSize: boolean;
}

/**
 * Standard FIFA cross-group ranking: Points -> Goal Difference -> Goals For -> clubId.
 * When groups have unequal sizes, pass the stage's completed fixtures to
 * `normalizeCrossGroupStandings` (or `getBestRankedTierRows` / `rankTeamsByGroupTier`)
 * so results against bottom-placed team(s) in larger groups are excluded first,
 * giving every team the exact same number of matches played.
 */
export function sortCrossGroupStandings(rows: readonly Standing[]): Standing[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const aGd = a.goalsFor - a.goalsAgainst;
    const bGd = b.goalsFor - b.goalsAgainst;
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
 * FIFA unequal-group normalization: when groups in a stage have different sizes
 * (e.g., 4-team vs 3-team or 6-team vs 5-team groups) and completed fixtures are
 * provided, discards matches against the bottom `(groupSize - minGroupSize)`
 * team(s) in larger groups so every team is compared over the same match count.
 */
export function normalizeCrossGroupStandings(
  standings: readonly Standing[],
  completedFixtures?: readonly Fixture[],
): { standings: Standing[]; adjusted: boolean } {
  if (standings.length === 0 || !completedFixtures || completedFixtures.length === 0) {
    return { standings: standings.map((r) => ({ ...r })), adjusted: false };
  }

  const grouped = groupSortedStandings(standings);
  if (grouped.length < 2) {
    return { standings: standings.map((r) => ({ ...r })), adjusted: false };
  }

  const sizes = grouped.map((g) => g.rows.length);
  const minSize = Math.min(...sizes);
  const maxSize = Math.max(...sizes);
  if (minSize === maxSize) {
    return { standings: standings.map((r) => ({ ...r })), adjusted: false };
  }

  const completedGroupFixtures = completedFixtures.filter(
    (f) => f.status === 'completed' && f.stage === 'group_stage' && f.homeScore !== null && f.awayScore !== null,
  );
  if (completedGroupFixtures.length === 0) {
    return { standings: standings.map((r) => ({ ...r })), adjusted: false };
  }

  const result: Standing[] = [];
  let anyAdjusted = false;

  for (const { group, rows } of grouped) {
    if (rows.length <= minSize) {
      for (const row of rows) result.push({ ...row });
      continue;
    }

    const excludedBottom = new Set(rows.slice(minSize).map((r) => r.clubId));
    const groupFixtures = completedGroupFixtures.filter((f) => f.group === group);
    if (groupFixtures.length === 0) {
      for (const row of rows) result.push({ ...row });
      continue;
    }

    anyAdjusted = true;
    const adjustedByClub = new Map<NationalTeamId, Standing>();
    for (const row of rows) {
      adjustedByClub.set(row.clubId, {
        ...row,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
      });
    }

    for (const f of groupFixtures) {
      if (excludedBottom.has(f.homeClubId) || excludedBottom.has(f.awayClubId)) continue;
      const homeRow = adjustedByClub.get(f.homeClubId);
      const awayRow = adjustedByClub.get(f.awayClubId);
      const hg = f.homeScore ?? 0;
      const ag = f.awayScore ?? 0;
      if (homeRow) {
        homeRow.played += 1;
        homeRow.goalsFor += hg;
        homeRow.goalsAgainst += ag;
        if (hg > ag) { homeRow.won += 1; homeRow.points += 3; }
        else if (hg === ag) { homeRow.drawn += 1; homeRow.points += 1; }
        else { homeRow.lost += 1; }
      }
      if (awayRow) {
        awayRow.played += 1;
        awayRow.goalsFor += ag;
        awayRow.goalsAgainst += hg;
        if (ag > hg) { awayRow.won += 1; awayRow.points += 3; }
        else if (ag === hg) { awayRow.drawn += 1; awayRow.points += 1; }
        else { awayRow.lost += 1; }
      }
    }

    for (const row of rows) {
      // Keep bottom-placed teams' original rows (they are never in top tiers anyway)
      if (excludedBottom.has(row.clubId)) {
        result.push({ ...row });
      } else {
        result.push(adjustedByClub.get(row.clubId)!);
      }
    }
  }

  return { standings: result, adjusted: anyAdjusted };
}

/**
 * Extracts the `tierIndex`-th team (0 = winner, 1 = runner-up, 2 = 3rd-place)
 * from each group (determined by full group standings), then compares them using
 * FIFA unequal-group normalization (if fixtures are provided) and strict
 * Points -> GD -> GF ordering.
 */
export function getBestRankedTierRows(
  standings: readonly Standing[],
  tierIndex: number,
  qualifyingCount: number,
  excludedTeamIds?: ReadonlySet<NationalTeamId>,
  completedFixtures?: readonly Fixture[],
  playoffCount = 0,
): BestRankedRow[] {
  const fullGrouped = groupSortedStandings(standings);
  const { standings: normalized, adjusted } = normalizeCrossGroupStandings(standings, completedFixtures);
  const normalizedByClub = new Map(normalized.map((r) => [r.clubId, r]));

  const tierRows: Standing[] = [];
  for (const { group, rows } of fullGrouped) {
    const candidate = rows[tierIndex];
    if (candidate) {
      const adjRow = normalizedByClub.get(candidate.clubId) ?? candidate;
      tierRows.push({ ...adjRow, group });
    }
  }

  const sorted = sortCrossGroupStandings(tierRows);
  let remainingDirect = Math.max(0, qualifyingCount);
  let remainingPlayoff = Math.max(0, playoffCount);

  return sorted.map((row) => {
    const excluded = Boolean(excludedTeamIds?.has(row.clubId));
    const qualified = !excluded && remainingDirect > 0;
    if (qualified) remainingDirect -= 1;
    const playoff = !excluded && !qualified && remainingPlayoff > 0;
    if (playoff) remainingPlayoff -= 1;
    return {
      ...row,
      group: row.group ?? 'A',
      qualified,
      playoff,
      excluded,
      adjustedForGroupSize: adjusted,
    };
  });
}

/**
 * Ranks all teams across groups by finishing position tier (all 1st-place
 * teams sorted by Points -> GD -> GF, then all 2nd-place teams, etc.),
 * using FIFA bottom-team exclusion when groups have unequal sizes and fixtures
 * are provided.
 */
export function rankTeamsByGroupTier(
  standings: readonly Standing[],
  completedFixtures?: readonly Fixture[],
): NationalTeamId[] {
  if (standings.length === 0) return [];
  const fullGrouped = groupSortedStandings(standings);
  const { standings: normalized } = normalizeCrossGroupStandings(standings, completedFixtures);
  const normalizedByClub = new Map(normalized.map((r) => [r.clubId, r]));

  const maxDepth = Math.max(...fullGrouped.map(({ rows }) => rows.length));
  const ordered: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();

  for (let pos = 0; pos < maxDepth; pos += 1) {
    const tierRows: Standing[] = [];
    for (const { rows } of fullGrouped) {
      if (rows[pos]) {
        tierRows.push(normalizedByClub.get(rows[pos].clubId) ?? rows[pos]);
      }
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
