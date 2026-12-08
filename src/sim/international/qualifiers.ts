import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import type {
  CompetitionId,
  Confederation,
  Fixture,
  GameState,
  InternationalCycleState,
  NationalTeam,
  NationalTeamId,
  Season,
  Standing,
  WcqCycleSnapshot,
  WcqStage,
} from '../../domain/types';
import { createRng, type Rng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';
import { getMatchWinner } from '../match/knockout';
import { generateRoundRobin } from '../schedule/roundRobin';
import { sortStandings } from '../season/standings';
import {
  WCQ_COMPETITION_BY_CONFEDERATION,
  WORLD_CUP_SLOTS,
} from './competitions';
import {
  getPrimaryHostConfederation,
  selectQualifiedTournamentHosts,
} from './hosting';
import {
  getBestRankedTierRows,
  normalizeCrossGroupStandings,
  rankTeamsByGroupTier,
  sortCrossGroupStandings,
} from './crossGroup';

const CONFEDERATIONS: readonly Confederation[] = [
  'UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC',
];

const GROUP_LETTERS = 'ABCDEFGHIJKLMNOP';
const PLAYOFF_COMPETITION_ID: CompetitionId = 'competition:wcq-intercontinental-playoff';
export const WCQ_PRE_PLAYOFF_WEEK = 23;
const OVERFLOW_DEDUCTION_ORDER: readonly Confederation[] = [
  'UEFA', 'CAF', 'AFC', 'CONMEBOL', 'CONCACAF',
];

const WCQ_CONFEDERATION_BY_COMPETITION = Object.fromEntries(
  Object.entries(WCQ_COMPETITION_BY_CONFEDERATION).map(([conf, compId]) => [compId, conf as Confederation]),
) as Record<CompetitionId, Confederation>;

export const CONTINENTAL_CUP_QUOTA: Record<Confederation, { targetTeams: number; label: string }> = {
  UEFA: { targetTeams: 24, label: 'Euro' },
  AFC: { targetTeams: 24, label: 'Asian Cup' },
  CAF: { targetTeams: 24, label: 'AFCON' },
  CONCACAF: { targetTeams: 16, label: 'Gold Cup' },
  CONMEBOL: { targetTeams: 10, label: 'Copa América' },
  OFC: { targetTeams: 8, label: 'OFC Cup' },
};

export interface QualifierStatusDetail {
  wcStatus: 'host' | 'qualified' | 'round2' | 'playoff' | null;
  continentalQualified: boolean;
  continentalLabel: string | null;
}

export interface WcqBestRankedSpec {
  title: string;
  tierIndex: number;
  qualifyingCount: number;
  qualificationLabel: string;
  playoffCount?: number;
  playoffLabel?: string;
  excludedTeamIds: ReadonlySet<NationalTeamId>;
}

interface Round1Format {
  usesTwoRounds: boolean;
  singleRoundRobin: boolean;
  groupCount: number;
  maxGroupSize?: number;
}

function nextWorldCupYearForSeason(seasonYear: number): number {
  const summerYear = seasonYear + 1;
  const rem = ((summerYear % 4) + 4) % 4;
  // World Cup summers satisfy summerYear % 4 === 2 (2026, 2030, 2034...)
  const offset = (2 - rem + 4) % 4;
  return summerYear + offset;
}

function getActiveSeniorTeams(state: GameState): NationalTeam[] {
  if (!state.nationalTeams) return [];
  return Object.values(state.nationalTeams)
    .filter((t) => t.tier === 'senior' && t.active)
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
}

export function getWorldCupHostIds(state: GameState): NationalTeamId[] {
  const cycle = state.internationalCycle;
  if (!cycle) return [];
  if (cycle.worldCupHostIds && cycle.worldCupHostIds.length > 0) {
    return cycle.worldCupHostIds;
  }
  return cycle.worldCupHostId ? [cycle.worldCupHostId] : [];
}

function getPreviousWorldCupHostIds(
  state: GameState,
  targetWorldCupYear: number,
): NationalTeamId[] {
  const prevSeasons = [...(state.seasons ?? [])]
    .filter(
      (s) =>
        s.year + 1 < targetWorldCupYear
        && (s.tournamentHosts?.['competition:fifa-world-cup']?.length ?? 0) > 0,
    )
    .sort((a, b) => b.year - a.year);
  return prevSeasons[0]?.tournamentHosts?.['competition:fifa-world-cup'] ?? [];
}

export function selectWorldCupHosts(
  state: GameState,
  targetWorldCupYear: number,
  rng: Rng,
): NationalTeamId[] {
  const active = getActiveSeniorTeams(state);
  if (active.length === 0) return [];

  const lastIdx = state.internationalCycle?.lastHostConfederationIndex ?? -1;
  const isFreshSave = lastIdx < 0;
  // A fresh save opens outside UEFA so Europe is not the default host every time.
  const firstIdx = isFreshSave
    ? 1 + Math.floor(rng.next() * (CONFEDERATIONS.length - 1))
    : (lastIdx + 1) % CONFEDERATIONS.length;
  const previousHostIds = getPreviousWorldCupHostIds(state, targetWorldCupYear);
  const excludeConfederations: Confederation[] = isFreshSave ? ['UEFA'] : [];

  for (let attempt = 0; attempt < CONFEDERATIONS.length; attempt += 1) {
    const confIdx = (firstIdx + attempt) % CONFEDERATIONS.length;
    const conf = CONFEDERATIONS[confIdx];
    if (isFreshSave && conf === 'UEFA') continue;

    const hosts = selectQualifiedTournamentHosts(
      state,
      'competition:fifa-world-cup',
      active,
      rng,
      {
        targetConfederation: conf,
        previousHostIds,
        excludeConfederations,
      },
    );
    if (hosts.length === 0) continue;

    if (state.internationalCycle) {
      state.internationalCycle.lastHostConfederationIndex = confIdx;
      state.internationalCycle.targetWorldCupYear = targetWorldCupYear;
      state.internationalCycle.worldCupHostId = hosts[0] ?? null;
      state.internationalCycle.worldCupHostIds = hosts;
    }
    return hosts;
  }

  // Fallback for minimal/unusual custom worlds where strict rotation found no bid.
  const fallbackHosts = selectQualifiedTournamentHosts(
    state,
    'competition:fifa-world-cup',
    active,
    rng,
    { previousHostIds, excludeConfederations },
  );
  const resolved = fallbackHosts.length > 0 ? fallbackHosts : [active[0].id];
  const resolvedConf = getPrimaryHostConfederation(state, resolved);
  const resolvedIdx = resolvedConf ? CONFEDERATIONS.indexOf(resolvedConf) : -1;
  if (state.internationalCycle) {
    if (resolvedIdx >= 0) state.internationalCycle.lastHostConfederationIndex = resolvedIdx;
    state.internationalCycle.targetWorldCupYear = targetWorldCupYear;
    state.internationalCycle.worldCupHostId = resolved[0] ?? null;
    state.internationalCycle.worldCupHostIds = resolved;
  }
  return resolved;
}

function cloneGroupsMap(
  groups?: Record<CompetitionId, Record<string, NationalTeamId[]>>,
): Record<CompetitionId, Record<string, NationalTeamId[]>> {
  const out: Record<CompetitionId, Record<string, NationalTeamId[]>> = {};
  if (!groups) return out;
  for (const [compId, gMap] of Object.entries(groups)) {
    out[compId] = Object.fromEntries(
      Object.entries(gMap).map(([g, ids]) => [g, [...ids]]),
    );
  }
  return out;
}

function cloneStandingsMap(
  standings?: Record<CompetitionId, Standing[]>,
): Record<CompetitionId, Standing[]> {
  const out: Record<CompetitionId, Standing[]> = {};
  if (!standings) return out;
  for (const [compId, rows] of Object.entries(standings)) {
    out[compId] = rows.map((r) => ({ ...r, form: [...r.form] }));
  }
  return out;
}

export function buildWcqCycleSnapshot(cycle: InternationalCycleState): WcqCycleSnapshot {
  const hostIds = cycle.worldCupHostIds && cycle.worldCupHostIds.length > 0
    ? [...cycle.worldCupHostIds]
    : (cycle.worldCupHostId ? [cycle.worldCupHostId] : []);
  return {
    targetWorldCupYear: cycle.targetWorldCupYear,
    worldCupHostIds: hostIds,
    isCompressed: cycle.targetWorldCupYear <= 2026,
    qualifierStage: { ...(cycle.qualifierStage ?? {}) },
    qualifierRound1Groups: cloneGroupsMap(cycle.qualifierRound1Groups ?? cycle.qualifierGroups),
    qualifierRound1Standings: cloneStandingsMap(cycle.qualifierRound1Standings ?? cycle.qualifierStandings),
    qualifierRound2Groups: cloneGroupsMap(cycle.qualifierRound2Groups),
    qualifierRound2Standings: cloneStandingsMap(cycle.qualifierRound2Standings),
    qualifierDirectQualified: Object.fromEntries(
      Object.entries(cycle.qualifierDirectQualified ?? {}).map(([c, ids]) => [c, [...(ids ?? [])]]),
    ) as Partial<Record<Confederation, NationalTeamId[]>>,
    qualifierPlayoffCandidate: { ...(cycle.qualifierPlayoffCandidate ?? {}) },
    continentalQualifiers: Object.fromEntries(
      Object.entries(cycle.continentalQualifiers ?? {}).map(([c, ids]) => [c, [...(ids ?? [])]]),
    ) as Partial<Record<Confederation, NationalTeamId[]>>,
    qualifierByeTeams: Object.fromEntries(
      Object.entries(cycle.qualifierByeTeams ?? {}).map(([c, ids]) => [c, [...(ids ?? [])]]),
    ) as Partial<Record<CompetitionId, NationalTeamId[]>>,
  };
}

function saveCycleSnapshot(cycle: InternationalCycleState): void {
  const hasAnyGroups =
    Object.keys(cycle.qualifierRound1Groups ?? {}).length > 0
    || Object.keys(cycle.qualifierGroups ?? {}).length > 0;
  if (!hasAnyGroups) return;
  cycle.wcqCycleSnapshots = cycle.wcqCycleSnapshots ?? {};
  cycle.wcqCycleSnapshots[String(cycle.targetWorldCupYear)] = buildWcqCycleSnapshot(cycle);
}

function ensureCycleState(
  state: GameState,
  seasonYear: number,
  rng: Rng,
): InternationalCycleState {
  const targetWcYear = nextWorldCupYearForSeason(seasonYear);
  if (
    !state.internationalCycle ||
    state.internationalCycle.targetWorldCupYear !== targetWcYear
  ) {
    if (state.internationalCycle) {
      saveCycleSnapshot(state.internationalCycle);
    }
    const prevLastConf = state.internationalCycle?.lastHostConfederationIndex ?? -1;
    const prevCompleted = state.internationalCycle?.completedTournaments ?? {};
    const prevU20Qualifiers = state.internationalCycle?.u20Qualifiers ?? {};
    const prevU20ContinentalQualifiers = state.internationalCycle?.u20ContinentalQualifiers ?? {};
    const prevContinentalQualifiers = state.internationalCycle?.continentalQualifiers ?? {};
    const prevNationsLeagueTiers = state.internationalCycle?.nationsLeagueTiers ?? {};
    const prevSnapshots = state.internationalCycle?.wcqCycleSnapshots ?? {};
    state.internationalCycle = {
      targetWorldCupYear: targetWcYear,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: prevLastConf,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierStage: {},
      qualifierRound1Groups: {},
      qualifierRound1Standings: {},
      qualifierRound2Groups: {},
      qualifierRound2Standings: {},
      qualifierByeTeams: {},
      qualifierDirectQualified: {},
      qualifierPlayoffCandidate: {},
      continentalQualifiers: { ...prevContinentalQualifiers },
      wcqCycleSnapshots: { ...prevSnapshots },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: { ...prevCompleted },
      u20Qualifiers: { ...prevU20Qualifiers },
      u20ContinentalQualifiers: { ...prevU20ContinentalQualifiers },
      nationsLeagueTiers: { ...prevNationsLeagueTiers },
    };
    selectWorldCupHosts(state, targetWcYear, rng);
  } else {
    state.internationalCycle.qualifierStage = state.internationalCycle.qualifierStage ?? {};
    state.internationalCycle.qualifierRound1Groups = state.internationalCycle.qualifierRound1Groups ?? {};
    state.internationalCycle.qualifierRound1Standings = state.internationalCycle.qualifierRound1Standings ?? {};
    state.internationalCycle.qualifierRound2Groups = state.internationalCycle.qualifierRound2Groups ?? {};
    state.internationalCycle.qualifierRound2Standings = state.internationalCycle.qualifierRound2Standings ?? {};
    state.internationalCycle.qualifierByeTeams = state.internationalCycle.qualifierByeTeams ?? {};
    state.internationalCycle.qualifierDirectQualified = state.internationalCycle.qualifierDirectQualified ?? {};
    state.internationalCycle.qualifierPlayoffCandidate = state.internationalCycle.qualifierPlayoffCandidate ?? {};
    state.internationalCycle.continentalQualifiers = state.internationalCycle.continentalQualifiers ?? {};
    state.internationalCycle.wcqCycleSnapshots = state.internationalCycle.wcqCycleSnapshots ?? {};
    if (getWorldCupHostIds(state).length === 0) {
      selectWorldCupHosts(state, targetWcYear, rng);
    }
  }
  return state.internationalCycle;
}

function getHostConfederationCounts(state: GameState): Map<Confederation, number> {
  const counts = new Map<Confederation, number>();
  for (const hostId of getWorldCupHostIds(state)) {
    const host = state.nationalTeams?.[hostId];
    if (!host?.active) continue;
    const conf = state.countries[host.countryId]?.confederation;
    if (conf) counts.set(conf, (counts.get(conf) ?? 0) + 1);
  }
  return counts;
}

export function getConfederationDirectSlots(
  conf: Confederation,
  hostConfCounts: ReadonlyMap<Confederation, number>,
  primaryHostConf?: Confederation,
): number {
  let totalHosts = 0;
  for (const count of hostConfCounts.values()) totalHosts += count;
  if (totalHosts === 0) return WORLD_CUP_SLOTS[conf].direct;

  // Exactly one host uses the reserved base host berth; every additional co-host
  // deducts one direct slot from its own confederation so total berths stay 32.
  let baseBerthConf: Confederation | undefined;
  for (const c of CONFEDERATIONS) {
    if ((hostConfCounts.get(c) ?? 0) > 0 && WORLD_CUP_SLOTS[c].direct === 0) {
      baseBerthConf = c;
      break;
    }
  }
  if (!baseBerthConf) {
    if (primaryHostConf && (hostConfCounts.get(primaryHostConf) ?? 0) > 0) {
      baseBerthConf = primaryHostConf;
    } else {
      baseBerthConf = CONFEDERATIONS.find((c) => (hostConfCounts.get(c) ?? 0) > 0);
    }
  }

  const directByConf: Record<Confederation, number> = {
    UEFA: WORLD_CUP_SLOTS.UEFA.direct,
    CONMEBOL: WORLD_CUP_SLOTS.CONMEBOL.direct,
    CONCACAF: WORLD_CUP_SLOTS.CONCACAF.direct,
    CAF: WORLD_CUP_SLOTS.CAF.direct,
    AFC: WORLD_CUP_SLOTS.AFC.direct,
    OFC: WORLD_CUP_SLOTS.OFC.direct,
  };

  for (const c of CONFEDERATIONS) {
    const hostsInConf = hostConfCounts.get(c) ?? 0;
    if (hostsInConf === 0) continue;
    const deducted = c === baseBerthConf ? Math.max(0, hostsInConf - 1) : hostsInConf;
    directByConf[c] = Math.max(0, WORLD_CUP_SLOTS[c].direct - deducted);
  }

  // Guard for multi-host edge cases where a 0-direct confederation (e.g. 2+ OFC hosts)
  // cannot absorb all extra co-host deductions: balance overflow cleanly from largest quotas.
  let sumDirect = CONFEDERATIONS.reduce((sum, c) => sum + directByConf[c], 0);
  let overflow = totalHosts + sumDirect + 2 - 32;
  while (overflow > 0) {
    let deductedAny = false;
    for (const c of OVERFLOW_DEDUCTION_ORDER) {
      if (overflow <= 0) break;
      if (directByConf[c] > 0) {
        directByConf[c] -= 1;
        sumDirect -= 1;
        overflow -= 1;
        deductedAny = true;
      }
    }
    if (!deductedAny) break;
  }

  return directByConf[conf];
}

function getPreliminaryTargetGroupTeams(conf: Confederation): number | null {
  if (conf === 'AFC') return 40;
  if (conf === 'CAF') return 40;
  if (conf === 'OFC') return 8;
  return null;
}

function buildPreliminarySplit(
  confTeams: readonly NationalTeamId[],
  hostSet: ReadonlySet<NationalTeamId>,
  targetGroupTeams: number,
): { byeTeams: NationalTeamId[]; prelimTeams: NationalTeamId[] } {
  if (confTeams.length <= targetGroupTeams) {
    return { byeTeams: [...confTeams], prelimTeams: [] };
  }
  const nonHosts = confTeams.filter((id) => !hostSet.has(id));
  const excess = Math.min(confTeams.length - targetGroupTeams, Math.floor(nonHosts.length / 2));
  if (excess <= 0) {
    return { byeTeams: [...confTeams], prelimTeams: [] };
  }
  const prelimCount = excess * 2;
  const prelimTeams = nonHosts.slice(nonHosts.length - prelimCount);
  const prelimSet = new Set(prelimTeams);
  const byeTeams = confTeams.filter((id) => !prelimSet.has(id));
  return { byeTeams, prelimTeams };
}

function schedulePreliminaryTies(
  season: Season,
  compId: CompetitionId,
  prelimTeams: readonly NationalTeamId[],
  week: number,
  rng: Rng,
): void {
  const tieCount = Math.floor(prelimTeams.length / 2);
  if (tieCount <= 0) return;
  const seeded = prelimTeams.slice(0, tieCount);
  const unseeded = rng.shuffle(prelimTeams.slice(tieCount, tieCount * 2));
  const date1 = getInternationalBreakDate(season.year, week, 1);
  const date2 = getInternationalBreakDate(season.year, week, 2);
  const existing = new Set(season.fixtures.map((f) => f.id));

  for (let i = 0; i < tieCount; i += 1) {
    const home = seeded[i];
    const away = unseeded[i];
    if (!home || !away || home === away) continue;
    const tieRound = i + 1;
    const id1 = `fixture:${season.id}:${compId}:r1:prelim:t${tieRound}:l1:${home}:${away}`;
    if (!existing.has(id1)) {
      existing.add(id1);
      season.fixtures.push({
        id: id1,
        seasonId: season.id,
        competitionId: compId,
        week,
        round: tieRound,
        date: date1,
        homeClubId: home,
        awayClubId: away,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: 'preliminary',
        leg: 1,
        wcqRound: 1,
        isInternational: true,
        isNeutralVenue: false,
      });
    }
    const id2 = `fixture:${season.id}:${compId}:r1:prelim:t${tieRound}:l2:${away}:${home}`;
    if (!existing.has(id2)) {
      existing.add(id2);
      season.fixtures.push({
        id: id2,
        seasonId: season.id,
        competitionId: compId,
        week,
        round: tieRound,
        date: date2,
        homeClubId: away,
        awayClubId: home,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: 'preliminary',
        leg: 2,
        wcqRound: 1,
        isInternational: true,
        isNeutralVenue: false,
      });
    }
  }
}

function getRound1Format(
  conf: Confederation,
  teamCount: number,
  nonHostCount: number,
  isCompressed: boolean,
): Round1Format {
  if (isCompressed) {
    if (conf === 'CONMEBOL') {
      return {
        usesTwoRounds: false,
        singleRoundRobin: true,
        groupCount: 1,
      };
    }
    if (conf === 'UEFA') {
      return {
        usesTwoRounds: false,
        singleRoundRobin: true,
        groupCount: teamCount >= 40 ? 10 : Math.min(10, Math.max(1, Math.ceil(teamCount / 5))),
      };
    }
    if (conf === 'AFC') {
      return {
        usesTwoRounds: false,
        singleRoundRobin: true,
        groupCount: teamCount >= 32 ? 8 : Math.min(8, Math.max(1, Math.ceil(teamCount / 5))),
      };
    }
    if (conf === 'CAF') {
      return {
        usesTwoRounds: nonHostCount >= 16,
        singleRoundRobin: true,
        groupCount: teamCount >= 32 ? 10 : Math.min(10, Math.max(1, Math.ceil(teamCount / 4))),
      };
    }
    if (conf === 'CONCACAF') {
      return {
        usesTwoRounds: false,
        singleRoundRobin: true,
        groupCount: teamCount >= 24 ? 6 : Math.min(6, Math.max(1, Math.ceil(teamCount / 5))),
      };
    }
    if (conf === 'OFC') {
      return {
        usesTwoRounds: nonHostCount >= 4,
        singleRoundRobin: true,
        groupCount: teamCount >= 6 ? 2 : 1,
      };
    }
    return {
      usesTwoRounds: false,
      singleRoundRobin: true,
      groupCount: Math.max(1, Math.min(GROUP_LETTERS.length, Math.ceil(teamCount / 5))),
    };
  }

  if (conf === 'CONMEBOL') {
    return {
      usesTwoRounds: false,
      singleRoundRobin: false,
      groupCount: 1,
    };
  }

  if (conf === 'AFC' && nonHostCount >= 14) {
    return {
      usesTwoRounds: true,
      singleRoundRobin: false,
      groupCount: teamCount >= 32 ? 8 : Math.min(8, Math.max(4, Math.ceil(teamCount / 5))),
    };
  }

  if (conf === 'UEFA' && nonHostCount >= 18) {
    return {
      usesTwoRounds: true,
      singleRoundRobin: false,
      groupCount: teamCount >= 40 ? 10 : Math.min(10, Math.max(4, Math.ceil(teamCount / 6))),
    };
  }

  if (conf === 'CAF' && nonHostCount >= 16) {
    return {
      usesTwoRounds: true,
      singleRoundRobin: false,
      groupCount: teamCount >= 32 ? 10 : Math.min(10, Math.max(5, Math.ceil(teamCount / 4))),
    };
  }

  if (conf === 'CONCACAF' && nonHostCount >= 12) {
    return {
      usesTwoRounds: true,
      singleRoundRobin: true,
      groupCount: Math.min(6, Math.max(4, Math.ceil(teamCount / 5))),
    };
  }

  if (conf === 'OFC' && nonHostCount >= 6) {
    return {
      usesTwoRounds: true,
      singleRoundRobin: false,
      groupCount: 2,
    };
  }

  return {
    usesTwoRounds: false,
    singleRoundRobin: false,
    groupCount: Math.max(1, Math.min(GROUP_LETTERS.length, Math.round(teamCount / 4))),
  };
}

function partitionIntoFixedGroups(
  teams: NationalTeamId[],
  groupCount: number,
  rng: Rng,
): Record<string, NationalTeamId[]> {
  const count = Math.max(1, Math.min(GROUP_LETTERS.length, groupCount, teams.length));
  const groups: Record<string, NationalTeamId[]> = {};
  for (let g = 0; g < count; g += 1) {
    groups[GROUP_LETTERS[g]] = [];
  }
  const groupIndices = Array.from({ length: count }, (_, g) => g);
  // Pot-based seeded draw: teams are already ordered by FIFA rank, so each
  // pot of `count` teams is shuffled and dealt 1-per-group (keeping top seeds
  // separated while randomizing pairings across different world seeds).
  for (let offset = 0; offset < teams.length; offset += count) {
    const pot = rng.shuffle(teams.slice(offset, offset + count));
    const targets = pot.length === count ? groupIndices : rng.shuffle(groupIndices);
    for (let i = 0; i < pot.length; i += 1) {
      groups[GROUP_LETTERS[targets[i]]].push(pot[i]);
    }
  }
  return groups;
}

function createEmptyStanding(
  competitionId: CompetitionId,
  teamId: NationalTeamId,
  group: string,
): Standing {
  return {
    competitionId,
    clubId: teamId,
    group,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  };
}

function roundWindow(
  totalRounds: number,
  seasonIndex: number,
  seasonCount: number,
): { start: number; end: number } {
  const capacities = seasonCount === 3 ? [8, 8, 6] : [8, 8];
  const allocations = new Array<number>(seasonCount).fill(0);
  let remaining = totalRounds;
  for (let index = 0; index < seasonCount; index += 1) {
    const seasonsLeft = seasonCount - index;
    const share = Math.ceil(remaining / seasonsLeft);
    allocations[index] = Math.max(0, Math.min(capacities[index], share));
    remaining -= allocations[index];
  }
  for (let index = seasonCount - 1; index >= 0 && remaining > 0; index -= 1) {
    const spare = capacities[index] - allocations[index];
    const moved = Math.min(spare, remaining);
    allocations[index] += moved;
    remaining -= moved;
  }

  const start = allocations.slice(0, seasonIndex).reduce((sum, value) => sum + value, 0);
  return { start, end: start + (allocations[seasonIndex] ?? 0) };
}

function getBreakSlotsForSeason(
  seasonYear: number,
  targetYear: number,
  afterWeek = 0,
  includePrePlayoff = false,
): Array<{ week: number; matchday: 1 | 2 }> {
  const isWcSummerSeason = seasonYear + 1 === targetYear;
  const breakWeeks: number[] = isWcSummerSeason
    ? [...INTERNATIONAL_BREAK_WEEKS.slice(0, 3), ...(includePrePlayoff ? [WCQ_PRE_PLAYOFF_WEEK] : [])]
    : [...INTERNATIONAL_BREAK_WEEKS];
  const slots: Array<{ week: number; matchday: 1 | 2 }> = [];
  for (const w of breakWeeks) {
    if (w <= afterWeek) continue;
    slots.push({ week: w, matchday: 1 }, { week: w, matchday: 2 });
  }
  return slots;
}

function getNextBreakWeek(
  seasonYear: number,
  targetYear: number,
  afterWeek: number,
  includePrePlayoff = false,
): number | null {
  const isWcSummerSeason = seasonYear + 1 === targetYear;
  const breakWeeks: number[] = isWcSummerSeason
    ? [...INTERNATIONAL_BREAK_WEEKS.slice(0, 3), ...(includePrePlayoff ? [WCQ_PRE_PLAYOFF_WEEK] : [])]
    : [...INTERNATIONAL_BREAK_WEEKS];
  for (const w of breakWeeks) {
    if (w > afterWeek) return w;
  }
  return null;
}

function generateGroupRounds(
  members: NationalTeamId[],
  seed: string,
  singleRoundRobin: boolean,
): Array<Array<{ homeClubId: NationalTeamId; awayClubId: NationalTeamId }>> {
  const doubleRounds = generateRoundRobin(members, createRng(seed));
  return singleRoundRobin
    ? doubleRounds.slice(0, Math.ceil(doubleRounds.length / 2))
    : doubleRounds;
}

function getCycleSeasons(state: GameState, targetYear: number): Season[] {
  const firstQualifyingYear = targetYear - 3;
  return state.seasons.filter(
    (s) => s.year >= firstQualifyingYear && s.year < targetYear,
  );
}

export function getWcqRound1Fixtures(
  state: GameState,
  compId: CompetitionId,
): Fixture[] {
  const targetYear = state.internationalCycle?.targetWorldCupYear;
  const seasons = targetYear ? getCycleSeasons(state, targetYear) : state.seasons;
  const fixtures: Fixture[] = [];
  for (const s of seasons) {
    for (const f of s.fixtures) {
      if (
        f.competitionId === compId
        && (f.wcqRound ?? 1) === 1
        && f.stage === 'group_stage'
        && f.status === 'completed'
      ) {
        fixtures.push(f);
      }
    }
  }
  return fixtures;
}

function scheduleRound2GroupBatch(
  state: GameState,
  season: Season,
  compId: CompetitionId,
  targetYear: number,
  afterWeek: number,
): void {
  const cycle = state.internationalCycle;
  const groups = cycle?.qualifierRound2Groups?.[compId];
  if (!cycle || !groups) return;

  const slots = getBreakSlotsForSeason(season.year, targetYear, afterWeek);
  if (slots.length === 0) return;

  const cycleSeasons = getCycleSeasons(state, targetYear);
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

  for (const [groupName, members] of Object.entries(groups)) {
    if (members.length < 2) continue;
    const rounds = generateGroupRounds(
      members,
      `${state.seed}:wcq-r2:${targetYear}:${compId}:${groupName}`,
      false,
    );

    const alreadyScheduledRounds = new Set<number>();
    for (const s of cycleSeasons) {
      for (const f of s.fixtures) {
        if (
          f.competitionId === compId
          && f.wcqRound === 2
          && f.stage === 'group_stage'
          && f.group === groupName
        ) {
          alreadyScheduledRounds.add(f.round);
        }
      }
    }

    const pendingRoundIndices: number[] = [];
    for (let r = 0; r < rounds.length; r += 1) {
      if (!alreadyScheduledRounds.has(r + 1)) pendingRoundIndices.push(r);
    }

    const toSchedule = pendingRoundIndices.slice(0, slots.length);
    for (let i = 0; i < toSchedule.length; i += 1) {
      const r = toSchedule[i];
      const slot = slots[i];
      const roundNumber = r + 1;
      const date = getInternationalBreakDate(season.year, slot.week, slot.matchday);
      for (const pair of rounds[r]) {
        const id = `fixture:${season.id}:${compId}:r2:${groupName}:${roundNumber}:${pair.homeClubId}:${pair.awayClubId}`;
        if (existingFixtureIds.has(id)) continue;
        existingFixtureIds.add(id);
        season.fixtures.push({
          id,
          seasonId: season.id,
          competitionId: compId,
          week: slot.week,
          round: roundNumber,
          date,
          homeClubId: pair.homeClubId,
          awayClubId: pair.awayClubId,
          status: 'scheduled',
          homeScore: null,
          awayScore: null,
          matchId: null,
          stage: 'group_stage',
          leg: null,
          group: groupName,
          wcqRound: 2,
          isInternational: true,
          isNeutralVenue: false,
        });
      }
    }
  }
}

export function initializeWorldCupQualifiersForSeason(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  const cycle = ensureCycleState(state, season.year, rng);
  const targetYear = cycle.targetWorldCupYear;
  const firstQualifyingYear = targetYear - 3;
  const seasonIndex = season.year - firstQualifyingYear;

  if (seasonIndex < 0 || seasonIndex > 2) return;
  const isInauguralCompressed = targetYear <= 2026;
  const slots = getBreakSlotsForSeason(season.year, targetYear, 0);
  const activeSenior = getActiveSeniorTeams(state);
  const hostIds = new Set(getWorldCupHostIds(state));

  for (const conf of CONFEDERATIONS) {
    const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
    if (!state.competitions[compId]) continue;

    const currentStage: WcqStage = cycle.qualifierStage?.[compId] ?? 'round1';

    if (currentStage === 'complete') {
      const displayStandings =
        cycle.qualifierRound2Standings?.[compId]
        ?? cycle.qualifierRound1Standings?.[compId]
        ?? cycle.qualifierStandings[compId]
        ?? [];
      season.standings[compId] = displayStandings.map((r) => ({ ...r, form: [...r.form] }));
      season.competitionClubs[compId] = displayStandings.map((r) => r.clubId);
      continue;
    }

    if (currentStage === 'preliminary') {
      const hasPrelimFixtures = season.fixtures.some(
        (f) => f.competitionId === compId && f.stage === 'preliminary',
      );
      if (!hasPrelimFixtures) {
        const confTeams = activeSenior
          .filter((t) => state.countries[t.countryId]?.confederation === conf)
          .map((t) => t.id);
        const targetGroupTeams = getPreliminaryTargetGroupTeams(conf);
        if (targetGroupTeams !== null) {
          const { byeTeams, prelimTeams } = buildPreliminarySplit(confTeams, hostIds, targetGroupTeams);
          cycle.qualifierByeTeams![compId] = byeTeams;
          season.competitionClubs[compId] = confTeams;
          schedulePreliminaryTies(
            season,
            compId,
            prelimTeams,
            INTERNATIONAL_BREAK_WEEKS[0],
            createRng(`${state.seed}:wcq-prelim-draw:${targetYear}:${compId}`),
          );
        }
      }
      continue;
    }

    if (currentStage === 'round2' || currentStage === 'round3' || currentStage === 'playoff') {
      const r2Groups = cycle.qualifierRound2Groups?.[compId];
      if (r2Groups && Object.keys(r2Groups).length > 0) {
        const r2Standings = cycle.qualifierRound2Standings?.[compId] ?? [];
        season.standings[compId] = r2Standings.map((r) => ({ ...r, form: [...r.form] }));
        season.competitionClubs[compId] = Object.values(r2Groups).flat();
        if (currentStage === 'round2' || currentStage === 'round3') {
          scheduleRound2GroupBatch(state, season, compId, targetYear, 0);
        }
      } else {
        const r1Standings = cycle.qualifierRound1Standings?.[compId] ?? cycle.qualifierStandings[compId] ?? [];
        season.standings[compId] = r1Standings.map((r) => ({ ...r, form: [...r.form] }));
        season.competitionClubs[compId] = r1Standings.map((r) => r.clubId);
      }
      continue;
    }

    // Opening stage: all active senior teams of this confederation.
    const confTeams = activeSenior
      .filter((t) => state.countries[t.countryId]?.confederation === conf)
      .map((t) => t.id);

    if (confTeams.length < 2) continue;

    let groups = cycle.qualifierRound1Groups?.[compId] ?? cycle.qualifierGroups[compId];
    const hasExistingGroups = Boolean(groups && Object.keys(groups).length > 0);

    // AFC (46->40), CAF (54->40), OFC (11->8): run 2022 Round 1 preliminary two-legged knockout
    if (!hasExistingGroups) {
      const targetGroupTeams = getPreliminaryTargetGroupTeams(conf);
      if (targetGroupTeams !== null && confTeams.length > targetGroupTeams) {
        const { byeTeams, prelimTeams } = buildPreliminarySplit(confTeams, hostIds, targetGroupTeams);
        if (prelimTeams.length >= 2) {
          cycle.qualifierStage![compId] = 'preliminary';
          cycle.qualifierByeTeams![compId] = byeTeams;
          season.competitionClubs[compId] = confTeams;
          schedulePreliminaryTies(
            season,
            compId,
            prelimTeams,
            INTERNATIONAL_BREAK_WEEKS[0],
            createRng(`${state.seed}:wcq-prelim-draw:${targetYear}:${compId}`),
          );
          continue;
        }
      }
    }

    // CONCACAF full cycle (2022 format): World Cup hosts skip WCQ (credited directly for Gold Cup);
    // top 5 non-hosts receive Octagonal byes; remaining non-hosts play 6 groups (A-F) single RR.
    let groupPool = confTeams;
    if (!hasExistingGroups && conf === 'CONCACAF' && !isInauguralCompressed) {
      const nonHosts = confTeams.filter((id) => !hostIds.has(id));
      if (nonHosts.length >= 14) {
        const top5Byes = nonHosts.slice(0, 5);
        cycle.qualifierByeTeams![compId] = top5Byes;
        groupPool = nonHosts.slice(5);
      }
    }

    const nonHostCount = groupPool.filter((id) => !hostIds.has(id)).length;
    const format = getRound1Format(conf, groupPool.length, nonHostCount, isInauguralCompressed);
    const hasPreliminaryStage = Boolean((cycle.qualifierByeTeams?.[compId]?.length ?? 0) > 0 && getPreliminaryTargetGroupTeams(conf) !== null);
    const groupWcqRound: 1 | 2 = hasPreliminaryStage ? 2 : 1;

    if (!hasExistingGroups) {
      groups = partitionIntoFixedGroups(
        groupPool,
        format.groupCount,
        createRng(`${state.seed}:wcq-r1-draw:${targetYear}:${compId}`),
      );
      cycle.qualifierGroups[compId] = groups;
      cycle.qualifierRound1Groups![compId] = groups;
      cycle.qualifierStage![compId] = 'round1';
    }

    const allInComp = Object.values(groups!).flat();
    season.competitionClubs[compId] = [
      ...new Set([...(cycle.qualifierByeTeams?.[compId] ?? []), ...allInComp]),
    ];

    if (!cycle.qualifierStandings[compId] || cycle.qualifierStandings[compId].length === 0) {
      const initialRows = Object.entries(groups!).flatMap(([groupName, members]) =>
        members.map((teamId) => createEmptyStanding(compId, teamId, groupName)),
      );
      cycle.qualifierStandings[compId] = initialRows;
      cycle.qualifierRound1Standings![compId] = initialRows.map((r) => ({ ...r, form: [...r.form] }));
    }
    season.standings[compId] = cycle.qualifierStandings[compId].map((row) => ({ ...row, form: [...row.form] }));

    const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));
    const cycleSeasons = getCycleSeasons(state, targetYear);

    for (const [groupName, members] of Object.entries(groups!)) {
      if (members.length < 2) continue;
      const rounds = generateGroupRounds(
        members,
        `${state.seed}:wcq:${targetYear}:${compId}:${groupName}`,
        format.singleRoundRobin,
      );

      let toScheduleIndices: number[] = [];
      if (isInauguralCompressed) {
        const alreadyScheduled = new Set<number>();
        for (const f of season.fixtures) {
          if (f.competitionId === compId && f.stage === 'group_stage' && f.group === groupName) {
            alreadyScheduled.add(f.round);
          }
        }
        const pending: number[] = [];
        for (let r = 0; r < rounds.length; r += 1) {
          if (!alreadyScheduled.has(r + 1)) pending.push(r);
        }
        toScheduleIndices = pending.slice(0, slots.length);
      } else if (format.usesTwoRounds) {
        // Schedule any unscheduled rounds across available slots in Season 0 / Season 1
        // (supports both direct-start UEFA/CONCACAF and post-prelim AFC/CAF/OFC rollovers).
        if (seasonIndex <= 1) {
          const alreadyScheduled = new Set<number>();
          for (const s of cycleSeasons) {
            for (const f of s.fixtures) {
              if (
                f.competitionId === compId
                && f.stage === 'group_stage'
                && (f.wcqRound ?? 1) === groupWcqRound
                && f.group === groupName
              ) {
                alreadyScheduled.add(f.round);
              }
            }
          }
          const pending: number[] = [];
          for (let r = 0; r < rounds.length; r += 1) {
            if (!alreadyScheduled.has(r + 1)) pending.push(r);
          }
          toScheduleIndices = pending.slice(0, slots.length);
        }
      } else {
        const totalRounds = rounds.length;
        const seasonCount = totalRounds > 16 ? 3 : 2;
        if (seasonIndex >= seasonCount) continue;
        const window = roundWindow(totalRounds, seasonIndex, seasonCount);
        const end = Math.min(window.end, rounds.length, window.start + slots.length);
        for (let r = window.start; r < end; r += 1) toScheduleIndices.push(r);
      }

      for (let i = 0; i < toScheduleIndices.length; i += 1) {
        const r = toScheduleIndices[i];
        const slot = slots[i];
        if (!slot) break;
        const roundNumber = r + 1;
        const date = getInternationalBreakDate(season.year, slot.week, slot.matchday);
        for (const pair of rounds[r]) {
          const id = `fixture:${season.id}:${compId}:${groupName}:${roundNumber}:${pair.homeClubId}:${pair.awayClubId}`;
          if (existingFixtureIds.has(id)) continue;
          existingFixtureIds.add(id);
          season.fixtures.push({
            id,
            seasonId: season.id,
            competitionId: compId,
            week: slot.week,
            round: roundNumber,
            date,
            homeClubId: pair.homeClubId,
            awayClubId: pair.awayClubId,
            status: 'scheduled',
            homeScore: null,
            awayScore: null,
            matchId: null,
            stage: 'group_stage',
            leg: null,
            group: groupName,
            wcqRound: groupWcqRound,
            isInternational: true,
            isNeutralVenue: false,
          });
        }
      }
    }
  }

  // Schedule any Round 2 knockout ties that rolled over from the previous season
  advanceWorldCupQualifiers(state, season, 0, rng);
}

function getSingleMatchWinner(season: Season, fixture: Fixture): NationalTeamId | null {
  if (fixture.status !== 'completed') return null;
  const match = fixture.matchId ? season.matches[fixture.matchId] : undefined;
  const hScore = match?.homeScore ?? fixture.homeScore ?? 0;
  const aScore = match?.awayScore ?? fixture.awayScore ?? 0;
  if (hScore > aScore) return fixture.homeClubId;
  if (aScore > hScore) return fixture.awayClubId;
  if ((match?.homePenaltyScore ?? 0) >= (match?.awayPenaltyScore ?? 0)) {
    return fixture.homeClubId;
  }
  return fixture.awayClubId;
}

function getTwoLeggedWinner(season: Season, fixtures: Fixture[]): NationalTeamId | null {
  if (fixtures.length < 2 || fixtures.some((f) => f.status !== 'completed')) return null;
  const leg1 = fixtures.find((f) => f.leg === 1) ?? fixtures[0];
  const leg2 = fixtures.find((f) => f.leg === 2) ?? fixtures[1];
  const teamA = leg1.homeClubId;
  const teamB = leg1.awayClubId;
  const aggA = (leg1.homeScore ?? 0) + (leg2.awayScore ?? 0);
  const aggB = (leg1.awayScore ?? 0) + (leg2.homeScore ?? 0);
  if (aggA > aggB) return teamA;
  if (aggB > aggA) return teamB;
  const m2 = leg2.matchId ? season.matches[leg2.matchId] : undefined;
  if ((m2?.homePenaltyScore ?? 0) >= (m2?.awayPenaltyScore ?? 0)) {
    return leg2.homeClubId;
  }
  return leg2.awayClubId;
}

function scheduleWcqKnockoutTies(
  season: Season,
  compId: CompetitionId,
  stage: 'semi_final' | 'final' | 'playoff',
  pairs: Array<[NationalTeamId, NationalTeamId]>,
  week: number,
  twoLegged: boolean,
): void {
  const date1 = getInternationalBreakDate(season.year, week, 1);
  const date2 = getInternationalBreakDate(season.year, week, 2);
  const existing = new Set(season.fixtures.map((f) => f.id));

  for (let i = 0; i < pairs.length; i += 1) {
    const [home, away] = pairs[i];
    const tieRound = i + 1;
    const id1 = `fixture:${season.id}:${compId}:r2:${stage}:t${tieRound}:l1:${home}:${away}`;
    if (!existing.has(id1)) {
      existing.add(id1);
      season.fixtures.push({
        id: id1,
        seasonId: season.id,
        competitionId: compId,
        week,
        round: tieRound,
        date: date1,
        homeClubId: home,
        awayClubId: away,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage,
        leg: twoLegged ? 1 : null,
        wcqRound: 2,
        isInternational: true,
        isNeutralVenue: !twoLegged && stage === 'playoff',
      });
    }
    if (twoLegged) {
      const id2 = `fixture:${season.id}:${compId}:r2:${stage}:t${tieRound}:l2:${away}:${home}`;
      if (!existing.has(id2)) {
        existing.add(id2);
        season.fixtures.push({
          id: id2,
          seasonId: season.id,
          competitionId: compId,
          week,
          round: tieRound,
          date: date2,
          homeClubId: away,
          awayClubId: home,
          status: 'scheduled',
          homeScore: null,
          awayScore: null,
          matchId: null,
          stage,
          leg: 2,
          wcqRound: 2,
          isInternational: true,
          isNeutralVenue: false,
        });
      }
    }
  }
}

function isGroupStageComplete(
  groups: Record<string, NationalTeamId[]>,
  standings: readonly Standing[],
  singleRoundRobin: boolean,
): boolean {
  const byClub = new Map(standings.map((r) => [r.clubId, r]));
  for (const members of Object.values(groups)) {
    if (members.length < 2) continue;
    const expectedMatches = singleRoundRobin
      ? members.length - 1
      : 2 * (members.length - 1);
    for (const id of members) {
      const row = byClub.get(id);
      if (!row || row.played < expectedMatches) return false;
    }
  }
  return true;
}

function pickGroupWinnersSkippingHosts(
  standings: readonly Standing[],
  hostSet: ReadonlySet<NationalTeamId>,
  completedFixtures?: readonly Fixture[],
): NationalTeamId[] {
  const byGroup = new Map<string, Standing[]>();
  for (const row of standings) {
    const g = row.group ?? 'A';
    const list = byGroup.get(g) ?? [];
    list.push(row);
    byGroup.set(g, list);
  }
  const { standings: normalized } = normalizeCrossGroupStandings(standings, completedFixtures);
  const normalizedByClub = new Map(normalized.map((r) => [r.clubId, r]));
  const winners: Standing[] = [];
  for (const rows of byGroup.values()) {
    const sorted = sortStandings(rows);
    const eligible = sorted.find((r) => !hostSet.has(r.clubId));
    if (eligible) winners.push(normalizedByClub.get(eligible.clubId) ?? eligible);
  }
  return sortCrossGroupStandings(winners).map((r) => r.clubId);
}

function getUefaNationsLeaguePlayoffCandidates(
  state: GameState,
  targetYear: number,
  excluded: ReadonlySet<NationalTeamId>,
): NationalTeamId[] {
  const nlCompId: CompetitionId = 'competition:uefa-nations-league';
  const nlSeason = [...state.seasons]
    .filter(
      (s) =>
        s.year < targetYear
        && (s.standings[nlCompId]?.length ?? 0) > 0
        && (s.continentalStages[nlCompId] === 'complete' || s.year < targetYear - 1),
    )
    .sort((a, b) => b.year - a.year)[0];
  if (!nlSeason) return [];

  const nlStandings = nlSeason.standings[nlCompId] ?? [];
  const byGroup = new Map<string, Standing[]>();
  for (const row of nlStandings) {
    const g = row.group ?? 'A1';
    const list = byGroup.get(g) ?? [];
    list.push(row);
    byGroup.set(g, list);
  }

  // Overall Nations League group-winner ranking: League A winners -> B -> C -> D,
  // ordered within each league by cross-group points -> GD -> GF.
  const orderedWinners: NationalTeamId[] = [];
  for (const tier of ['A', 'B', 'C', 'D'] as const) {
    const tierWinnerRows: Standing[] = [];
    for (const [groupName, rows] of byGroup.entries()) {
      if (!groupName.startsWith(tier)) continue;
      const winner = sortStandings(rows)[0];
      if (winner) tierWinnerRows.push(winner);
    }
    for (const row of sortCrossGroupStandings(tierWinnerRows)) {
      if (
        !excluded.has(row.clubId)
        && state.nationalTeams?.[row.clubId]?.active
        && !orderedWinners.includes(row.clubId)
      ) {
        orderedWinners.push(row.clubId);
      }
    }
  }
  return orderedWinners;
}

function buildUefaPlayoffPool(
  state: GameState,
  r1Standings: readonly Standing[],
  r1Fixtures: readonly Fixture[],
  hostSet: ReadonlySet<NationalTeamId>,
  directFromR1: readonly NationalTeamId[],
  playoffCount: number,
  targetYear: number,
): NationalTeamId[] {
  if (playoffCount <= 0) return [];
  const excluded = new Set<NationalTeamId>([...hostSet, ...directFromR1]);
  const pool: NationalTeamId[] = [];
  const add = (id: NationalTeamId) => {
    if (!excluded.has(id) && pool.length < playoffCount) {
      excluded.add(id);
      pool.push(id);
    }
  };

  // 1. All group runners-up (normalized across 5-team vs 6-team groups per FIFA/UEFA 2022 rule)
  for (const row of getBestRankedTierRows(r1Standings, 1, playoffCount, excluded, r1Fixtures)) {
    if (!row.excluded) add(row.clubId);
  }

  // 2. Remaining play-off berths (2 in standard 10-group 2022 format):
  //    best UEFA Nations League group winners outside top 2 of their WCQ group.
  if (pool.length < playoffCount) {
    for (const id of getUefaNationsLeaguePlayoffCandidates(state, targetYear, excluded)) {
      add(id);
    }
  }

  // 3. Fallback when no completed Nations League season exists: next best R1 teams by tier.
  if (pool.length < playoffCount) {
    for (const id of rankTeamsByGroupTier(r1Standings, r1Fixtures)) {
      add(id);
    }
  }

  return pool;
}

function buildUefaPlayoffPairs(
  pool: readonly NationalTeamId[],
  pathCount: number,
  rng: Rng,
): Array<[NationalTeamId, NationalTeamId]> {
  const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
  const effectivePaths = Math.min(pathCount, Math.floor(pool.length / 4));
  if (effectivePaths <= 0) return pairs;
  const pot1 = pool.slice(0, effectivePaths);
  const pot2 = rng.shuffle(pool.slice(effectivePaths, effectivePaths * 2));
  const pot3 = rng.shuffle(pool.slice(effectivePaths * 2, effectivePaths * 3));
  const pot4 = rng.shuffle(pool.slice(effectivePaths * 3, effectivePaths * 4));
  for (let p = 0; p < effectivePaths; p += 1) {
    if (pot1[p] && pot4[p]) pairs.push([pot1[p], pot4[p]]);
    if (pot2[p] && pot3[p]) pairs.push([pot2[p], pot3[p]]);
  }
  return pairs;
}

export function advanceWorldCupQualifiers(
  state: GameState,
  season: Season,
  completedWeek: number,
  _rng: Rng,
): void {
  const cycle = state.internationalCycle;
  if (!cycle) return;
  const targetYear = cycle.targetWorldCupYear;
  const firstQualifyingYear = targetYear - 3;
  const seasonIndex = season.year - firstQualifyingYear;
  if (seasonIndex < 0 || seasonIndex > 2) return;

  syncQualifierStandingsToCycle(state, season);

  const isCompressed = targetYear <= 2026;
  const hostIds = getWorldCupHostIds(state);
  const hostSet = new Set(hostIds);
  const hostConfCounts = getHostConfederationCounts(state);
  const primaryHostConf = getPrimaryHostConfederation(state, hostIds);
  const cycleSeasons = getCycleSeasons(state, targetYear);

  for (const conf of CONFEDERATIONS) {
    const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
    if (!state.competitions[compId]) continue;

    const stage: WcqStage = cycle.qualifierStage?.[compId] ?? 'round1';
    if (stage === 'complete') continue;

    const r1Groups = cycle.qualifierRound1Groups?.[compId] ?? cycle.qualifierGroups[compId];
    if (!r1Groups || Object.keys(r1Groups).length === 0) continue;

    const allR1Teams = Object.values(r1Groups).flat();
    const nonHostCount = allR1Teams.filter((id) => !hostSet.has(id)).length;
    const format = getRound1Format(conf, allR1Teams.length, nonHostCount, isCompressed);
    const directSlots = getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf);

    if (stage === 'round1') {
      const r1Standings = season.standings[compId] ?? cycle.qualifierRound1Standings?.[compId] ?? [];
      const hasIncompleteR1 = season.fixtures.some(
        (f) => f.competitionId === compId && (f.wcqRound ?? 1) === 1 && f.status !== 'completed',
      );
      if (hasIncompleteR1) continue;

      const finishedAllR1 = isCompressed
        ? season.fixtures.some((f) => f.competitionId === compId && f.status === 'completed')
        : isGroupStageComplete(r1Groups, r1Standings, format.singleRoundRobin);
      if (!finishedAllR1) continue;

      // Archive Round 1 standings and lock Continental Cup qualifiers
      const r1Fixtures = getWcqRound1Fixtures(state, compId);
      const archivedR1 = r1Standings.map((r) => ({ ...r, form: [...r.form] }));
      cycle.qualifierRound1Standings![compId] = archivedR1;
      const rankedR1All = rankTeamsByGroupTier(archivedR1, r1Fixtures);
      cycle.continentalQualifiers![conf] = rankedR1All;

      if (!format.usesTwoRounds) {
        const nonHostRanked = rankedR1All.filter((id) => !hostSet.has(id));
        cycle.qualifierDirectQualified![conf] = nonHostRanked.slice(0, directSlots);
        if (WORLD_CUP_SLOTS[conf].playoff > 0 && nonHostRanked[directSlots]) {
          cycle.qualifierPlayoffCandidate![conf] = nonHostRanked[directSlots];
        }
        cycle.qualifierStage![compId] = 'complete';
        continue;
      }

      // Transition into Round 2 per confederation
      if (conf === 'AFC') {
        const r2Target = nonHostCount >= 18 ? 12 : 8;
        const selected: NationalTeamId[] = [];
        const picked = new Set<NationalTeamId>();
        const add = (id: NationalTeamId) => {
          if (!hostSet.has(id) && !picked.has(id) && selected.length < r2Target) {
            picked.add(id);
            selected.push(id);
          }
        };
        for (const id of pickGroupWinnersSkippingHosts(archivedR1, hostSet, r1Fixtures)) add(id);
        const neededRunners = Math.max(0, r2Target - selected.length);
        for (const row of getBestRankedTierRows(archivedR1, 1, neededRunners, new Set([...hostSet, ...picked]), r1Fixtures)) {
          if (row.qualified) add(row.clubId);
        }
        for (const id of rankedR1All) add(id);

        const r2Groups = partitionIntoFixedGroups(
          selected,
          2,
          createRng(`${state.seed}:wcq-r2-draw:${targetYear}:${compId}`),
        );
        const r2Standings = Object.entries(r2Groups).flatMap(([g, members]) =>
          members.map((id) => createEmptyStanding(compId, id, g)),
        );
        cycle.qualifierRound2Groups![compId] = r2Groups;
        cycle.qualifierRound2Standings![compId] = r2Standings;
        cycle.qualifierStandings[compId] = r2Standings.map((r) => ({ ...r, form: [...r.form] }));
        season.standings[compId] = r2Standings.map((r) => ({ ...r, form: [...r.form] }));
        season.competitionClubs[compId] = selected;
        cycle.qualifierStage![compId] = 'round2';
        scheduleRound2GroupBatch(state, season, compId, targetYear, completedWeek);
        continue;
      }

      if (conf === 'CONCACAF') {
        const r2Target = Math.min(8, nonHostCount);
        const selected: NationalTeamId[] = [];
        const picked = new Set<NationalTeamId>();
        const add = (id: NationalTeamId) => {
          if (!hostSet.has(id) && !picked.has(id) && selected.length < r2Target) {
            picked.add(id);
            selected.push(id);
          }
        };
        for (const id of pickGroupWinnersSkippingHosts(archivedR1, hostSet, r1Fixtures)) add(id);
        const neededRunners = Math.max(0, r2Target - selected.length);
        for (const row of getBestRankedTierRows(archivedR1, 1, neededRunners, new Set([...hostSet, ...picked]), r1Fixtures)) {
          if (row.qualified) add(row.clubId);
        }
        for (const id of rankedR1All) add(id);

        const r2Groups: Record<string, NationalTeamId[]> = { A: selected };
        const r2Standings = selected.map((id) => createEmptyStanding(compId, id, 'A'));
        cycle.qualifierRound2Groups![compId] = r2Groups;
        cycle.qualifierRound2Standings![compId] = r2Standings;
        cycle.qualifierStandings[compId] = r2Standings.map((r) => ({ ...r, form: [...r.form] }));
        season.standings[compId] = r2Standings.map((r) => ({ ...r, form: [...r.form] }));
        season.competitionClubs[compId] = selected;
        cycle.qualifierStage![compId] = 'round2';
        scheduleRound2GroupBatch(state, season, compId, targetYear, completedWeek);
        continue;
      }

      if (conf === 'UEFA') {
        const groupWinners = pickGroupWinnersSkippingHosts(archivedR1, hostSet, r1Fixtures);
        const directFromR1 = groupWinners.slice(0, directSlots);
        cycle.qualifierDirectQualified!.UEFA = directFromR1;

        const remainingDirect = Math.max(0, directSlots - directFromR1.length);
        if (remainingDirect === 0) {
          cycle.qualifierStage![compId] = 'complete';
          continue;
        }

        const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
        cycle.qualifierStage![compId] = 'round2';
        if (nextWeek !== null) {
          const pool = buildUefaPlayoffPool(
            state,
            archivedR1,
            r1Fixtures,
            hostSet,
            directFromR1,
            remainingDirect * 4,
            targetYear,
          );
          const pairs = buildUefaPlayoffPairs(
            pool,
            remainingDirect,
            createRng(`${state.seed}:wcq-playoff-draw:${targetYear}:${compId}`),
          );
          if (pairs.length > 0) {
            scheduleWcqKnockoutTies(season, compId, 'semi_final', pairs, nextWeek, false);
          }
        }
        continue;
      }

      if (conf === 'CAF') {
        const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
        cycle.qualifierStage![compId] = 'playoff';
        if (nextWeek !== null) {
          const tieCount = Math.max(1, directSlots);
          const poolSize = tieCount * 2;
          const selected: NationalTeamId[] = [];
          const picked = new Set<NationalTeamId>();
          const add = (id: NationalTeamId) => {
            if (!hostSet.has(id) && !picked.has(id) && selected.length < poolSize) {
              picked.add(id);
              selected.push(id);
            }
          };
          for (const id of pickGroupWinnersSkippingHosts(archivedR1, hostSet, r1Fixtures)) add(id);
          for (const id of rankedR1All) add(id);

          const playoffRng = createRng(`${state.seed}:wcq-playoff-draw:${targetYear}:${compId}`);
          const seeded = selected.slice(0, tieCount);
          const unseeded = playoffRng.shuffle(selected.slice(tieCount));
          const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
          for (let i = 0; i < tieCount; i += 1) {
            const home = seeded[i];
            const away = unseeded[i];
            if (home && away && home !== away) pairs.push([home, away]);
          }
          if (pairs.length > 0) {
            scheduleWcqKnockoutTies(season, compId, 'playoff', pairs, nextWeek, true);
          }
        }
        continue;
      }

      if (conf === 'OFC') {
        const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
        cycle.qualifierStage![compId] = 'round2';
        if (nextWeek !== null) {
          const byGroup = new Map<string, Standing[]>();
          for (const row of archivedR1) {
            const g = row.group ?? 'A';
            const list = byGroup.get(g) ?? [];
            list.push(row);
            byGroup.set(g, list);
          }
          const groupA = sortStandings(byGroup.get('A') ?? []).filter((r) => !hostSet.has(r.clubId));
          const groupB = sortStandings(byGroup.get('B') ?? []).filter((r) => !hostSet.has(r.clubId));
          const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
          if (groupA[0] && groupB[1]) pairs.push([groupA[0].clubId, groupB[1].clubId]);
          if (groupB[0] && groupA[1]) pairs.push([groupB[0].clubId, groupA[1].clubId]);
          if (pairs.length > 0) {
            scheduleWcqKnockoutTies(season, compId, 'semi_final', pairs, nextWeek, false);
          }
        }
        continue;
      }
    }

    if (stage === 'round2') {
      // AFC / CONCACAF group-stage Round 2
      const r2Groups = cycle.qualifierRound2Groups?.[compId];
      if (r2Groups && Object.keys(r2Groups).length > 0) {
        const r2Standings = season.standings[compId] ?? cycle.qualifierRound2Standings?.[compId] ?? [];
        const hasIncompleteR2 = season.fixtures.some(
          (f) => f.competitionId === compId && f.wcqRound === 2 && f.stage === 'group_stage' && f.status !== 'completed',
        );
        if (hasIncompleteR2) continue;
        if (!isGroupStageComplete(r2Groups, r2Standings, false)) continue;

        const rankedR2 = rankTeamsByGroupTier(r2Standings).filter((id) => !hostSet.has(id));
        cycle.qualifierDirectQualified![conf] = rankedR2.slice(0, directSlots);

        if (conf === 'CONCACAF') {
          if (rankedR2[directSlots]) {
            cycle.qualifierPlayoffCandidate!.CONCACAF = rankedR2[directSlots];
          }
          cycle.qualifierStage![compId] = 'complete';
        } else if (conf === 'AFC') {
          // AFC 4th-round single-leg play-off between the two 3rd-place teams
          const thirdA = rankedR2[directSlots];
          const thirdB = rankedR2[directSlots + 1];
          if (thirdA && thirdB) {
            const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
            cycle.qualifierStage![compId] = 'playoff';
            if (nextWeek !== null) {
              scheduleWcqKnockoutTies(season, compId, 'playoff', [[thirdA, thirdB]], nextWeek, false);
            }
          } else {
            if (thirdA) cycle.qualifierPlayoffCandidate!.AFC = thirdA;
            cycle.qualifierStage![compId] = 'complete';
          }
        }
        continue;
      }

      // UEFA / OFC knockout Round 2 (SF -> Final)
      const allR2Fixtures = cycleSeasons.flatMap((s) =>
        s.fixtures.filter((f) => f.competitionId === compId && f.wcqRound === 2),
      );
      const sfFixtures = allR2Fixtures.filter((f) => f.stage === 'semi_final');
      const finalFixtures = allR2Fixtures.filter((f) => f.stage === 'final');

      if (sfFixtures.length === 0) {
        // Rolled over from previous season: schedule SF now
        const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
        if (nextWeek === null) continue;
        const archivedR1 = cycle.qualifierRound1Standings?.[compId] ?? [];
        const r1Fixtures = getWcqRound1Fixtures(state, compId);
        if (conf === 'UEFA') {
          const directFromR1 = cycle.qualifierDirectQualified?.UEFA ?? [];
          const remainingDirect = Math.max(0, directSlots - directFromR1.length);
          const pool = buildUefaPlayoffPool(
            state,
            archivedR1,
            r1Fixtures,
            hostSet,
            directFromR1,
            remainingDirect * 4,
            targetYear,
          );
          const pairs = buildUefaPlayoffPairs(
            pool,
            remainingDirect,
            createRng(`${state.seed}:wcq-playoff-draw:${targetYear}:${compId}`),
          );
          if (pairs.length > 0) {
            scheduleWcqKnockoutTies(season, compId, 'semi_final', pairs, nextWeek, false);
          }
        } else if (conf === 'OFC') {
          const byGroup = new Map<string, Standing[]>();
          for (const row of archivedR1) {
            const g = row.group ?? 'A';
            const list = byGroup.get(g) ?? [];
            list.push(row);
            byGroup.set(g, list);
          }
          const groupA = sortStandings(byGroup.get('A') ?? []).filter((r) => !hostSet.has(r.clubId));
          const groupB = sortStandings(byGroup.get('B') ?? []).filter((r) => !hostSet.has(r.clubId));
          const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
          if (groupA[0] && groupB[1]) pairs.push([groupA[0].clubId, groupB[1].clubId]);
          if (groupB[0] && groupA[1]) pairs.push([groupB[0].clubId, groupA[1].clubId]);
          if (pairs.length > 0) {
            scheduleWcqKnockoutTies(season, compId, 'semi_final', pairs, nextWeek, false);
          }
        }
        continue;
      }

      if (sfFixtures.some((f) => f.status !== 'completed')) continue;

      if (finalFixtures.length === 0) {
        const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
        if (nextWeek === null) continue;
        const sortedSfs = [...sfFixtures].sort((a, b) => a.round - b.round);
        const sfWinners: NationalTeamId[] = [];
        for (const sf of sortedSfs) {
          const ownerSeason = cycleSeasons.find((s) => s.id === sf.seasonId) ?? season;
          const winner = getSingleMatchWinner(ownerSeason, sf);
          if (winner) sfWinners.push(winner);
        }
        const finalPairs: Array<[NationalTeamId, NationalTeamId]> = [];
        for (let i = 0; i + 1 < sfWinners.length; i += 2) {
          finalPairs.push([sfWinners[i], sfWinners[i + 1]]);
        }
        if (finalPairs.length > 0) {
          scheduleWcqKnockoutTies(season, compId, 'final', finalPairs, nextWeek, false);
        }
        continue;
      }

      if (finalFixtures.some((f) => f.status !== 'completed')) continue;

      const sortedFinals = [...finalFixtures].sort((a, b) => a.round - b.round);
      const finalWinners: NationalTeamId[] = [];
      for (const fin of sortedFinals) {
        const ownerSeason = cycleSeasons.find((s) => s.id === fin.seasonId) ?? season;
        const winner = getSingleMatchWinner(ownerSeason, fin);
        if (winner) finalWinners.push(winner);
      }

      if (conf === 'UEFA') {
        const existing = cycle.qualifierDirectQualified?.UEFA ?? [];
        cycle.qualifierDirectQualified!.UEFA = [...existing, ...finalWinners.filter((id) => !existing.includes(id))];
      } else if (conf === 'OFC' && finalWinners[0]) {
        cycle.qualifierPlayoffCandidate!.OFC = finalWinners[0];
      }
      cycle.qualifierStage![compId] = 'complete';
      continue;
    }

    if (stage === 'playoff') {
      const playoffFixtures = cycleSeasons.flatMap((s) =>
        s.fixtures.filter((f) => f.competitionId === compId && f.wcqRound === 2 && f.stage === 'playoff'),
      );

      if (playoffFixtures.length === 0) {
        const nextWeek = getNextBreakWeek(season.year, targetYear, completedWeek);
        if (nextWeek === null) continue;
        if (conf === 'CAF') {
          const archivedR1 = cycle.qualifierRound1Standings?.[compId] ?? [];
          const r1Fixtures = getWcqRound1Fixtures(state, compId);
          const rankedR1All = rankTeamsByGroupTier(archivedR1, r1Fixtures);
          const tieCount = Math.max(1, directSlots);
          const poolSize = tieCount * 2;
          const selected: NationalTeamId[] = [];
          const picked = new Set<NationalTeamId>();
          const add = (id: NationalTeamId) => {
            if (!hostSet.has(id) && !picked.has(id) && selected.length < poolSize) {
              picked.add(id);
              selected.push(id);
            }
          };
          for (const id of pickGroupWinnersSkippingHosts(archivedR1, hostSet, r1Fixtures)) add(id);
          for (const id of rankedR1All) add(id);
          const playoffRng = createRng(`${state.seed}:wcq-playoff-draw:${targetYear}:${compId}`);
          const seeded = selected.slice(0, tieCount);
          const unseeded = playoffRng.shuffle(selected.slice(tieCount));
          const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
          for (let i = 0; i < tieCount; i += 1) {
            const home = seeded[i];
            const away = unseeded[i];
            if (home && away && home !== away) pairs.push([home, away]);
          }
          if (pairs.length > 0) {
            scheduleWcqKnockoutTies(season, compId, 'playoff', pairs, nextWeek, true);
          }
        } else if (conf === 'AFC') {
          const r2Standings = cycle.qualifierRound2Standings?.[compId] ?? [];
          const rankedR2 = rankTeamsByGroupTier(r2Standings).filter((id) => !hostSet.has(id));
          const thirdA = rankedR2[directSlots];
          const thirdB = rankedR2[directSlots + 1];
          if (thirdA && thirdB) {
            scheduleWcqKnockoutTies(season, compId, 'playoff', [[thirdA, thirdB]], nextWeek, false);
          }
        }
        continue;
      }

      if (playoffFixtures.some((f) => f.status !== 'completed')) continue;

      if (conf === 'CAF') {
        const byTie = new Map<number, Fixture[]>();
        for (const f of playoffFixtures) {
          const list = byTie.get(f.round) ?? [];
          list.push(f);
          byTie.set(f.round, list);
        }
        const winners: NationalTeamId[] = [];
        for (const roundKey of [...byTie.keys()].sort((a, b) => a - b)) {
          const tieFixtures = byTie.get(roundKey)!;
          const ownerSeason = cycleSeasons.find((s) => s.id === tieFixtures[0].seasonId) ?? season;
          const winner = getTwoLeggedWinner(ownerSeason, tieFixtures);
          if (winner) winners.push(winner);
        }
        cycle.qualifierDirectQualified!.CAF = winners;
        cycle.qualifierStage![compId] = 'complete';
      } else if (conf === 'AFC') {
        const f = playoffFixtures[0];
        const ownerSeason = cycleSeasons.find((s) => s.id === f.seasonId) ?? season;
        const winner = getSingleMatchWinner(ownerSeason, f);
        if (winner) cycle.qualifierPlayoffCandidate!.AFC = winner;
        cycle.qualifierStage![compId] = 'complete';
      }
    }
  }
}

function rankConfederationQualifiers(
  state: GameState,
  season: Season,
  conf: Confederation,
): NationalTeamId[] {
  const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
  const hostSet = new Set(getWorldCupHostIds(state));
  const cycle = state.internationalCycle;

  // If this confederation already locked direct/playoff results, respect them first
  const lockedDirect = (cycle?.qualifierDirectQualified?.[conf] ?? []).filter(
    (id) => state.nationalTeams?.[id]?.active && !hostSet.has(id),
  );
  const lockedPlayoff = cycle?.qualifierPlayoffCandidate?.[conf];
  if (lockedDirect.length > 0 || lockedPlayoff) {
    const ordered: NationalTeamId[] = [];
    const seen = new Set<NationalTeamId>();
    const add = (id?: NationalTeamId) => {
      if (id && !seen.has(id) && !hostSet.has(id) && state.nationalTeams?.[id]?.active) {
        seen.add(id);
        ordered.push(id);
      }
    };
    for (const id of lockedDirect) add(id);
    add(lockedPlayoff);
    const fallbackStandings = (
      cycle?.qualifierRound2Standings?.[compId]
      ?? season.standings[compId]
      ?? cycle?.qualifierStandings[compId]
      ?? []
    ).filter((row) => state.nationalTeams?.[row.clubId]?.active);
    const fallbackFixtures = !cycle?.qualifierRound2Standings?.[compId]
      ? getWcqRound1Fixtures(state, compId)
      : undefined;
    for (const id of rankTeamsByGroupTier(fallbackStandings, fallbackFixtures)) add(id);
    return ordered;
  }

  const standings = (
    cycle?.qualifierRound2Standings?.[compId]
    ?? season.standings[compId]
    ?? cycle?.qualifierStandings[compId]
    ?? []
  ).filter((row) => state.nationalTeams?.[row.clubId]?.active);

  if (standings.length === 0) {
    return getActiveSeniorTeams(state)
      .filter(
        (t) =>
          state.countries[t.countryId]?.confederation === conf &&
          !hostSet.has(t.id),
      )
      .map((t) => t.id);
  }

  const r1Fixtures = !cycle?.qualifierRound2Standings?.[compId] ? getWcqRound1Fixtures(state, compId) : undefined;
  return rankTeamsByGroupTier(standings, r1Fixtures).filter((id) => !hostSet.has(id));
}

export function getQualifierDetailedStatuses(
  state: GameState,
  season: Season,
  competitionId: CompetitionId,
  round?: 1 | 2,
): Map<NationalTeamId, QualifierStatusDetail> {
  const statuses = new Map<NationalTeamId, QualifierStatusDetail>();
  const conf = WCQ_CONFEDERATION_BY_COMPETITION[competitionId];
  if (!conf) return statuses;

  const cycle = state.internationalCycle;
  const hostIds = getWorldCupHostIds(state);
  const hostSet = new Set(hostIds);
  const hostConfCounts = getHostConfederationCounts(state);
  const direct = getConfederationDirectSlots(
    conf,
    hostConfCounts,
    getPrimaryHostConfederation(state, hostIds),
  );
  const playoffSlots = WORLD_CUP_SLOTS[conf].playoff;
  const continentalMeta = CONTINENTAL_CUP_QUOTA[conf];

  const r2Groups = cycle?.qualifierRound2Groups?.[competitionId];
  const hasRound2Groups = Boolean(r2Groups && Object.keys(r2Groups).length > 0);
  const r1Standings = hasRound2Groups
    ? (cycle?.qualifierRound1Standings?.[competitionId] ?? [])
    : (season.standings[competitionId] ?? cycle?.qualifierRound1Standings?.[competitionId] ?? []);
  const stage: WcqStage = cycle?.qualifierStage?.[competitionId] ?? 'round1';
  const effectiveRound: 1 | 2 = round ?? (stage === 'round1' ? 1 : 2);

  // Continental qualification always derives from Round 1 rankings
  const r1Fixtures = getWcqRound1Fixtures(state, competitionId);
  const continentalRanked = cycle?.continentalQualifiers?.[conf] ?? rankTeamsByGroupTier(r1Standings, r1Fixtures);
  const continentalSet = new Set(continentalRanked.slice(0, continentalMeta.targetTeams));

  const ensureEntry = (id: NationalTeamId): QualifierStatusDetail => {
    let entry = statuses.get(id);
    if (!entry) {
      entry = {
        wcStatus: hostSet.has(id) ? 'host' : null,
        continentalQualified: continentalSet.has(id),
        continentalLabel: continentalSet.has(id) ? continentalMeta.label : null,
      };
      statuses.set(id, entry);
    }
    return entry;
  };

  for (const id of continentalRanked) {
    ensureEntry(id);
  }

  if (effectiveRound === 1 && hasRound2Groups) {
    const r2TeamSet = new Set(Object.values(r2Groups!).flat());
    for (const id of r2TeamSet) {
      const entry = ensureEntry(id);
      if (entry.wcStatus !== 'host') entry.wcStatus = 'round2';
    }
    return statuses;
  }

  // Check if this confederation uses 2 rounds in Round 1 live preview (before R2 is generated)
  const r1Groups = cycle?.qualifierRound1Groups?.[competitionId] ?? cycle?.qualifierGroups[competitionId] ?? {};
  const allR1Teams = Object.values(r1Groups).flat();
  const nonHostCount = allR1Teams.filter((id) => !hostSet.has(id)).length;
  const isCompressed = (cycle?.targetWorldCupYear ?? 2026) <= 2026;
  const format = getRound1Format(conf, allR1Teams.length, nonHostCount, isCompressed);

  if (
    effectiveRound === 1
    && stage !== 'complete'
    && format.usesTwoRounds
    && (conf === 'AFC' || conf === 'CONCACAF' || conf === 'CAF' || conf === 'OFC')
  ) {
    const r2Target =
      conf === 'AFC'
        ? (nonHostCount >= 18 ? 12 : 8)
        : conf === 'CONCACAF'
          ? Math.min(8, nonHostCount)
          : conf === 'CAF'
            ? Math.max(1, direct) * 2
            : 4;
    const advancing: NationalTeamId[] = [];
    const seen = new Set<NationalTeamId>();
    const add = (id: NationalTeamId) => {
      if (!hostSet.has(id) && !seen.has(id) && advancing.length < r2Target) {
        seen.add(id);
        advancing.push(id);
      }
    };
    if (conf === 'OFC') {
      const byGroup = new Map<string, Standing[]>();
      for (const row of r1Standings) {
        const g = row.group ?? 'A';
        const list = byGroup.get(g) ?? [];
        list.push(row);
        byGroup.set(g, list);
      }
      for (const g of ['A', 'B']) {
        const eligible = sortStandings(byGroup.get(g) ?? []).filter((r) => !hostSet.has(r.clubId));
        for (const row of eligible.slice(0, 2)) add(row.clubId);
      }
    } else {
      for (const id of pickGroupWinnersSkippingHosts(r1Standings, hostSet, r1Fixtures)) add(id);
      for (const id of rankTeamsByGroupTier(r1Standings, r1Fixtures)) add(id);
    }
    for (const id of advancing) {
      const entry = ensureEntry(id);
      if (entry.wcStatus !== 'host') entry.wcStatus = 'round2';
    }
    return statuses;
  }

  // Direct + Play-off statuses (Round 2 or single-round confederations or UEFA R1)
  if (effectiveRound === 1 && stage !== 'complete' && format.usesTwoRounds && conf === 'UEFA') {
    const lockedDirect = stage === 'round2' ? (cycle?.qualifierDirectQualified?.UEFA ?? []) : [];
    const directFromR1 = lockedDirect.length > 0
      ? lockedDirect
      : pickGroupWinnersSkippingHosts(r1Standings, hostSet, r1Fixtures).slice(0, direct);
    for (const id of directFromR1) {
      const entry = ensureEntry(id);
      if (entry.wcStatus !== 'host') entry.wcStatus = 'qualified';
    }
    const remaining = Math.max(0, direct - directFromR1.length);
    const targetYear = cycle?.targetWorldCupYear ?? (season.year + 1);
    const playoffPool = buildUefaPlayoffPool(
      state,
      r1Standings,
      r1Fixtures,
      hostSet,
      directFromR1,
      remaining * 4,
      targetYear,
    );
    for (const id of playoffPool) {
      const entry = ensureEntry(id);
      if (entry.wcStatus !== 'host') entry.wcStatus = 'playoff';
    }
    return statuses;
  }

  const ranked = rankConfederationQualifiers(state, season, conf);
  for (let i = 0; i < direct && i < ranked.length; i += 1) {
    const entry = ensureEntry(ranked[i]);
    if (entry.wcStatus !== 'host') entry.wcStatus = 'qualified';
  }
  for (let i = 0; i < playoffSlots && direct + i < ranked.length; i += 1) {
    const entry = ensureEntry(ranked[direct + i]);
    if (entry.wcStatus !== 'host') entry.wcStatus = 'playoff';
  }
  // AFC Round 2 also sends two 3rd-place teams to the AFC 4th-round play-off (while still in progress)
  if (effectiveRound === 2 && conf === 'AFC' && format.usesTwoRounds && stage !== 'complete') {
    const r2Standings = cycle?.qualifierRound2Standings?.[competitionId] ?? season.standings[competitionId] ?? [];
    const rankedR2 = rankTeamsByGroupTier(r2Standings).filter((id) => !hostSet.has(id));
    for (let i = direct; i < direct + 2 && i < rankedR2.length; i += 1) {
      const entry = ensureEntry(rankedR2[i]);
      if (entry.wcStatus !== 'host') entry.wcStatus = 'playoff';
    }
  }
  return statuses;
}

/** Only guaranteed group places count; equal points still leave the tie-break open. */
function getSecuredGroupBerths(
  groups: Record<string, NationalTeamId[]>,
  standings: Standing[],
  quota: number,
  singleRoundRobin: boolean,
  excluded: ReadonlySet<string> = new Set(),
): NationalTeamId[] {
  const entries = Object.values(groups).filter((members) => members.some((id) => !excluded.has(id)));
  if (entries.length === 0) return [];
  const rows = new Map(standings.map((row) => [row.clubId, row]));
  const minGroupSize = Math.min(...entries.map((members) => members.length));
  return entries.flatMap((members) => {
    const eligible = members.filter((id) => !excluded.has(id));
    const matches = (members.length - 1) * (singleRoundRobin ? 1 : 2);
    return eligible.filter((id) => {
      const row = rows.get(id);
      if (!row) return false;
      const worstPlace = 1 + members.filter((other) => {
        if (other === id) return false;
        const rival = rows.get(other);
        return !rival || rival.points + Math.max(0, matches - rival.played) * 3 >= row.points;
      }).length;
      // Group-tier ranking puts every higher tier ahead, then compares the same tier.
      const minimumPoints = Math.max(0, row.points - (members.length - minGroupSize) * (singleRoundRobin ? 1 : 2) * 3);
      const worstOverallPlace = entries.reduce((sum, group) => {
        const rivals = group.filter((team) => !excluded.has(team));
        let ahead = Math.min(worstPlace, rivals.length);
        if (group !== members && rivals.length >= worstPlace) {
          const totalMatches = (group.length - 1) * (singleRoundRobin ? 1 : 2);
          const canMatchPoints = rivals.some((id) => {
            const rival = rows.get(id);
            return !rival || rival.points + Math.max(0, totalMatches - rival.played) * 3 >= minimumPoints;
          });
          if (!canMatchPoints) ahead -= 1;
        }
        return sum + ahead;
      }, 0);
      return worstOverallPlace <= quota;
    });
  });
}

export function getConfirmedQualifierTeams(
  state: GameState,
  season: Season,
  conf: Confederation,
  continental = false,
  tournamentHosts: readonly NationalTeamId[] = [],
): NationalTeamId[] {
  const cycle = state.internationalCycle;
  if (!cycle) return [];
  const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
  const r1Groups = cycle.qualifierRound1Groups?.[compId] ?? cycle.qualifierGroups[compId] ?? {};
  const hostSet = new Set(getWorldCupHostIds(state));
  const teams = Object.values(r1Groups).flat();
  const format = getRound1Format(conf, teams.length, teams.filter((id) => !hostSet.has(id)).length, cycle.targetWorldCupYear <= 2026);
  const stage = cycle.qualifierStage?.[compId] ?? 'round1';
  if (continental) {
    const quota = Math.max(0, CONTINENTAL_CUP_QUOTA[conf].targetTeams - tournamentHosts.length);
    const excluded = new Set(tournamentHosts);
    const locked = cycle.continentalQualifiers?.[conf];
    if (locked) return locked.filter((id) => !excluded.has(id)).slice(0, quota);
    const rows = stage === 'round1' ? season.standings[compId] ?? cycle.qualifierRound1Standings?.[compId] ?? [] : cycle.qualifierRound1Standings?.[compId] ?? [];
    return getSecuredGroupBerths(r1Groups, rows, quota, format.singleRoundRobin, excluded);
  }
  const confirmed = cycle.qualifierDirectQualified?.[conf] ?? [];
  const direct = getConfederationDirectSlots(
    conf,
    getHostConfederationCounts(state),
    getPrimaryHostConfederation(state, getWorldCupHostIds(state)),
  );
  const r2Groups = cycle.qualifierRound2Groups?.[compId];
  if (stage === 'round2' && r2Groups && Object.keys(r2Groups).length > 0) {
    return [...new Set([...confirmed, ...getSecuredGroupBerths(r2Groups, season.standings[compId] ?? cycle.qualifierRound2Standings?.[compId] ?? [], direct, false, hostSet)])];
  }
  if (stage !== 'round1' || (format.usesTwoRounds && conf !== 'UEFA')) return confirmed;
  const rows = season.standings[compId] ?? cycle.qualifierRound1Standings?.[compId] ?? [];
  // UEFA group winners qualify directly; other multiround groups only advance.
  const groupCount = Object.keys(r1Groups).length;
  const quota = format.usesTwoRounds ? Math.min(direct, groupCount) : direct;
  if (format.usesTwoRounds && quota >= groupCount) {
    const byId = new Map(rows.map((row) => [row.clubId, row]));
    const securedWinners = Object.values(r1Groups).flatMap((members) => {
      const matches = (members.length - 1) * (format.singleRoundRobin ? 1 : 2);
      const eligible = members.filter((id) => !hostSet.has(id));
      return eligible.filter((id) => {
        const row = byId.get(id);
        return row && eligible.every((other) => {
          if (other === id) return true;
          const rival = byId.get(other);
          return rival && row.points > rival.points + Math.max(0, matches - rival.played) * 3;
        });
      });
    });
    return [...new Set([...confirmed, ...securedWinners])];
  }
  return [...new Set([...confirmed, ...getSecuredGroupBerths(r1Groups, rows, quota, format.singleRoundRobin, hostSet)])];
}

export function getQualifierTeamStatuses(
  state: GameState,
  season: Season,
  competitionId: CompetitionId,
): Map<NationalTeamId, 'qualified' | 'playoff'> {
  const detailed = getQualifierDetailedStatuses(state, season, competitionId);
  const statuses = new Map<NationalTeamId, 'qualified' | 'playoff'>();
  for (const [id, detail] of detailed.entries()) {
    if (detail.wcStatus === 'qualified' || detail.wcStatus === 'round2') {
      statuses.set(id, 'qualified');
    } else if (detail.wcStatus === 'playoff') {
      statuses.set(id, 'playoff');
    }
  }
  return statuses;
}

export function getWcqBestRankedSpecs(
  state: GameState,
  competitionId: CompetitionId,
  round: 1 | 2,
): WcqBestRankedSpec[] {
  const conf = WCQ_CONFEDERATION_BY_COMPETITION[competitionId];
  if (!conf) return [];
  const cycle = state.internationalCycle;
  if (!cycle) return [];

  const hostIds = getWorldCupHostIds(state);
  const hostSet = new Set(hostIds);
  const hostConfCounts = getHostConfederationCounts(state);
  const direct = getConfederationDirectSlots(
    conf,
    hostConfCounts,
    getPrimaryHostConfederation(state, hostIds),
  );
  const playoffSlots = WORLD_CUP_SLOTS[conf].playoff;

  if (round === 2) {
    const r2Groups = cycle.qualifierRound2Groups?.[competitionId];
    if (!r2Groups) return [];
    const r2GroupCount = Object.keys(r2Groups).length;
    if (r2GroupCount < 2) return [];
    const specs: WcqBestRankedSpec[] = [];
    const winnersDirect = Math.min(r2GroupCount, direct);
    const winnersPlayoff = direct < r2GroupCount && conf === 'AFC'
      ? Math.min(r2GroupCount - winnersDirect, 2)
      : 0;
    specs.push({
      title: 'Group winners ranking (World Cup qualification)',
      tierIndex: 0,
      qualifyingCount: winnersDirect,
      qualificationLabel: 'Qualified',
      ...(winnersPlayoff > 0 ? { playoffCount: winnersPlayoff, playoffLabel: 'Play-off' } : {}),
      excludedTeamIds: hostSet,
    });
    if (conf === 'AFC' && direct === 3) {
      specs.push({
        title: 'Best runners-up (World Cup qualification)',
        tierIndex: 1,
        qualifyingCount: 1,
        qualificationLabel: 'Qualified',
        playoffCount: 1,
        playoffLabel: 'Play-off',
        excludedTeamIds: hostSet,
      });
    }
    return specs;
  }

  const r1Groups = cycle.qualifierRound1Groups?.[competitionId] ?? cycle.qualifierGroups[competitionId];
  if (!r1Groups) return [];
  const groupCount = Object.keys(r1Groups).length;
  if (groupCount < 2) return [];

  const allR1Teams = Object.values(r1Groups).flat();
  const nonHostCount = allR1Teams.filter((id) => !hostSet.has(id)).length;
  const isCompressed = cycle.targetWorldCupYear <= 2026;
  const format = getRound1Format(conf, allR1Teams.length, nonHostCount, isCompressed);

  const r2Groups = cycle.qualifierRound2Groups?.[competitionId];
  const hasRound2Groups = Boolean(r2Groups && Object.keys(r2Groups).length > 0);
  const activeSeason = state.seasons.find((s) => s.id === state.currentSeasonId);
  const r1Standings = hasRound2Groups
    ? (cycle.qualifierRound1Standings?.[competitionId] ?? [])
    : (activeSeason?.standings[competitionId] ?? cycle.qualifierRound1Standings?.[competitionId] ?? cycle.qualifierStandings[competitionId] ?? []);
  const r1Fixtures = getWcqRound1Fixtures(state, competitionId);
  const promotedGroupWinners = pickGroupWinnersSkippingHosts(r1Standings, hostSet, r1Fixtures);
  const runnerUpExcluded = new Set<NationalTeamId>([...hostSet, ...promotedGroupWinners]);

  if (format.usesTwoRounds && conf === 'AFC') {
    const r2Target = nonHostCount >= 18 ? 12 : 8;
    const neededRunners = Math.max(1, r2Target - groupCount);
    return [
      {
        title: 'Group winners ranking (Round 2 qualification)',
        tierIndex: 0,
        qualifyingCount: groupCount,
        qualificationLabel: 'Round 2',
        excludedTeamIds: hostSet,
      },
      {
        title: 'Best runners-up (Round 2 qualification)',
        tierIndex: 1,
        qualifyingCount: neededRunners,
        qualificationLabel: 'Round 2',
        excludedTeamIds: runnerUpExcluded,
      },
    ];
  }

  if (format.usesTwoRounds && conf === 'CONCACAF') {
    const r2Target = Math.min(8, nonHostCount);
    const neededRunners = Math.max(1, r2Target - groupCount);
    return [
      {
        title: 'Group winners ranking (Final Round qualification)',
        tierIndex: 0,
        qualifyingCount: groupCount,
        qualificationLabel: 'Round 2',
        excludedTeamIds: hostSet,
      },
      {
        title: 'Best runners-up (Final Round qualification)',
        tierIndex: 1,
        qualifyingCount: neededRunners,
        qualificationLabel: 'Round 2',
        excludedTeamIds: runnerUpExcluded,
      },
    ];
  }

  if (format.usesTwoRounds && conf === 'UEFA') {
    const r1Direct = Math.min(groupCount, direct);
    const remainingDirect = Math.max(0, direct - r1Direct);
    const continentalTarget = CONTINENTAL_CUP_QUOTA.UEFA.targetTeams;
    const neededThirds = Math.max(1, continentalTarget - groupCount * 2);
    const specs: WcqBestRankedSpec[] = [
      {
        title: 'Group winners ranking (World Cup qualification)',
        tierIndex: 0,
        qualifyingCount: r1Direct,
        qualificationLabel: 'Qualified',
        excludedTeamIds: hostSet,
      },
    ];
    if (remainingDirect > 0) {
      specs.push({
        title: 'Best runners-up (Round 2 Play-offs)',
        tierIndex: 1,
        qualifyingCount: 0,
        qualificationLabel: 'Play-off',
        playoffCount: Math.min(groupCount, remainingDirect * 4),
        playoffLabel: 'Play-off',
        excludedTeamIds: runnerUpExcluded,
      });
    }
    specs.push({
      title: `Best third-placed teams (${CONTINENTAL_CUP_QUOTA.UEFA.label} qualification)`,
      tierIndex: 2,
      qualifyingCount: neededThirds,
      qualificationLabel: CONTINENTAL_CUP_QUOTA.UEFA.label,
      excludedTeamIds: new Set<NationalTeamId>(),
    });
    return specs;
  }

  if (format.usesTwoRounds && conf === 'CAF') {
    const playoffPool = Math.max(1, direct) * 2;
    const continentalTarget = CONTINENTAL_CUP_QUOTA.CAF.targetTeams;
    const neededThirds = Math.max(1, continentalTarget - groupCount * 2);
    return [
      {
        title: 'Group winners ranking (Round 2 Play-offs)',
        tierIndex: 0,
        qualifyingCount: Math.min(groupCount, playoffPool),
        qualificationLabel: 'Round 2',
        excludedTeamIds: hostSet,
      },
      {
        title: `Best third-placed teams (${CONTINENTAL_CUP_QUOTA.CAF.label} qualification)`,
        tierIndex: 2,
        qualifyingCount: neededThirds,
        qualificationLabel: CONTINENTAL_CUP_QUOTA.CAF.label,
        excludedTeamIds: new Set<NationalTeamId>(),
      },
    ];
  }

  if (format.usesTwoRounds && conf === 'OFC') {
    return [
      {
        title: 'Group winners ranking (Round 2 Semi-finals)',
        tierIndex: 0,
        qualifyingCount: Math.min(2, groupCount),
        qualificationLabel: 'Round 2',
        excludedTeamIds: hostSet,
      },
    ];
  }

  // Compressed or single-round multi-group qualifiers: rank group leaders first,
  // splitting direct World Cup berths from intercontinental play-off berths.
  const totalSlots = direct + playoffSlots;
  if (totalSlots <= 0) return [];

  const winnerRows = getBestRankedTierRows(r1Standings, 0, 0, hostSet, r1Fixtures);
  const nonHostWinners = winnerRows.length > 0
    ? winnerRows.filter((row) => !row.excluded).length
    : groupCount;
  const winnersDirect = Math.min(nonHostWinners, direct);
  const winnersPlayoff = Math.min(Math.max(0, nonHostWinners - winnersDirect), playoffSlots);

  const specs: WcqBestRankedSpec[] = [
    {
      title: 'Best group winners (World Cup qualification)',
      tierIndex: 0,
      qualifyingCount: winnersDirect,
      qualificationLabel: 'Qualified',
      ...(winnersPlayoff > 0 ? { playoffCount: winnersPlayoff, playoffLabel: 'Play-off' } : {}),
      excludedTeamIds: hostSet,
    },
  ];

  if (totalSlots > nonHostWinners) {
    const remDirect = Math.max(0, direct - winnersDirect);
    const remPlayoff = Math.max(0, playoffSlots - winnersPlayoff);
    const runnersDirect = Math.min(groupCount, remDirect);
    const runnersPlayoff = Math.min(Math.max(0, groupCount - runnersDirect), remPlayoff);
    specs.push({
      title: 'Best runners-up (World Cup qualification)',
      tierIndex: 1,
      qualifyingCount: runnersDirect,
      qualificationLabel: 'Qualified',
      ...(runnersPlayoff > 0 ? { playoffCount: runnersPlayoff, playoffLabel: 'Play-off' } : {}),
      excludedTeamIds: hostSet,
    });
  }

  return specs;
}

export function getWcqBestRankedSpec(
  state: GameState,
  competitionId: CompetitionId,
  round: 1 | 2,
): WcqBestRankedSpec | null {
  const conf = WCQ_CONFEDERATION_BY_COMPETITION[competitionId];
  if (!conf || round !== 1) return null;
  const specs = getWcqBestRankedSpecs(state, competitionId, round);
  if (specs.length === 0) return null;

  const cycle = state.internationalCycle;
  if (!cycle) return null;
  const r1Groups = cycle.qualifierRound1Groups?.[competitionId] ?? cycle.qualifierGroups[competitionId];
  if (!r1Groups) return null;
  const groupCount = Object.keys(r1Groups).length;
  const hostSet = new Set(getWorldCupHostIds(state));
  const allR1Teams = Object.values(r1Groups).flat();
  const nonHostCount = allR1Teams.filter((id) => !hostSet.has(id)).length;
  const format = getRound1Format(conf, allR1Teams.length, nonHostCount, cycle.targetWorldCupYear <= 2026);

  if (format.usesTwoRounds) {
    if (conf === 'AFC' || conf === 'CONCACAF') {
      return specs.find((s) => s.tierIndex === 1) ?? specs[0];
    }
    if (conf === 'UEFA' || conf === 'CAF') {
      return specs.find((s) => s.tierIndex === 2) ?? specs[0];
    }
    return specs[0];
  }

  const direct = getConfederationDirectSlots(
    conf,
    getHostConfederationCounts(state),
    getPrimaryHostConfederation(state, getWorldCupHostIds(state)),
  );
  const playoff = WORLD_CUP_SLOTS[conf].playoff;
  const totalSlots = direct + playoff;
  if (totalSlots < groupCount) {
    const primary = specs[0];
    if (direct === 0 && playoff > 0) {
      return {
        ...primary,
        qualifyingCount: playoff,
        qualificationLabel: 'Play-off',
        playoffCount: 0,
      };
    }
    return primary;
  }
  if (totalSlots > groupCount) {
    return specs.find((s) => s.tierIndex === 1) ?? specs[0];
  }
  return specs[0];
}

function getPlayoffCandidates(state: GameState, season: Season): NationalTeamId[] {
  const playoffTeams: NationalTeamId[] = [];
  const hostConfCounts = getHostConfederationCounts(state);
  const primaryHostConf = getPrimaryHostConfederation(state, getWorldCupHostIds(state));
  const cycle = state.internationalCycle;
  for (const conf of CONFEDERATIONS) {
    const slots = WORLD_CUP_SLOTS[conf];
    if (slots.playoff <= 0) continue;
    const locked = cycle?.qualifierPlayoffCandidate?.[conf];
    if (locked && state.nationalTeams?.[locked]?.active) {
      playoffTeams.push(locked);
      continue;
    }
    const ranked = rankConfederationQualifiers(state, season, conf);
    const direct = getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf);
    const candidate = ranked[direct];
    if (candidate) playoffTeams.push(candidate);
  }
  return playoffTeams;
}

export function areConfederationQualifiersComplete(
  state: GameState,
  season: Season,
): boolean {
  const wcqCompIds = new Set(Object.values(WCQ_COMPETITION_BY_CONFEDERATION));
  for (const f of season.fixtures) {
    if (wcqCompIds.has(f.competitionId) && f.status !== 'completed') {
      return false;
    }
  }
  // If any confederation has an active multi-round stage still in round2/playoff with
  // unscheduled knockout matches pending, qualifiers are not complete yet.
  const stages = state.internationalCycle?.qualifierStage;
  if (stages) {
    for (const compId of wcqCompIds) {
      const s = stages[compId];
      if (s === 'round2' || s === 'playoff') return false;
    }
  }
  return true;
}

export function isWorldCupQualificationComplete(
  state: GameState,
  season: Season,
): boolean {
  if (!areConfederationQualifiersComplete(state, season)) return false;

  const playoffFixtures = season.fixtures.filter((f) => f.competitionId === PLAYOFF_COMPETITION_ID);
  if (playoffFixtures.some((f) => f.status !== 'completed')) return false;

  const wcqCompIds = new Set(Object.values(WCQ_COMPETITION_BY_CONFEDERATION));
  const hasWcqFixtures = season.fixtures.some((f) => wcqCompIds.has(f.competitionId));
  if (
    hasWcqFixtures &&
    state.competitions[PLAYOFF_COMPETITION_ID] &&
    playoffFixtures.length === 0 &&
    getPlayoffCandidates(state, season).length >= 2
  ) {
    return false;
  }

  return true;
}

export function scheduleIntercontinentalPlayoffs(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): void {
  const cycle = state.internationalCycle;
  if (!cycle || season.year + 1 !== cycle.targetWorldCupYear) return;
  if (week !== 25) return;
  if (!areConfederationQualifiersComplete(state, season)) return;

  if (!state.competitions[PLAYOFF_COMPETITION_ID]) return;
  if (season.fixtures.some((f) => f.competitionId === PLAYOFF_COMPETITION_ID)) return;

  const playoffTeams = getPlayoffCandidates(state, season);
  if (playoffTeams.length === 0) return;

  cycle.playoffParticipants = [...playoffTeams];
  cycle.playoffWinners = [];
  season.competitionClubs[PLAYOFF_COMPETITION_ID] = [...playoffTeams];

  let pool = playoffTeams;
  if (playoffTeams.length % 2 === 1) {
    const byRank = [...playoffTeams].sort(
      (a, b) =>
        (state.nationalTeams?.[a]?.fifaRank ?? 211) - (state.nationalTeams?.[b]?.fifaRank ?? 211) ||
        a.localeCompare(b),
    );
    const byeTeam = byRank[0];
    cycle.playoffWinners.push(byeTeam);
    pool = byRank.slice(1);
  }

  if (pool.length < 2) return;

  // 2022 FIFA pairings: AFC v CONMEBOL and CONCACAF v OFC. RNG only decides
  // nominal home side; an unmatched world falls back to a shuffled pairing.
  const candidateByConf = new Map<Confederation, NationalTeamId>();
  for (const id of pool) {
    const countryId = state.nationalTeams?.[id]?.countryId;
    const conf = countryId ? state.countries[countryId]?.confederation : undefined;
    if (conf && !candidateByConf.has(conf)) candidateByConf.set(conf, id);
  }
  const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
  const paired = new Set<NationalTeamId>();
  for (const [left, right] of [
    ['AFC', 'CONMEBOL'],
    ['CONCACAF', 'OFC'],
  ] as Array<[Confederation, Confederation]>) {
    const a = candidateByConf.get(left);
    const b = candidateByConf.get(right);
    if (!a || !b) continue;
    pairs.push(rng.next() < 0.5 ? [a, b] : [b, a]);
    paired.add(a);
    paired.add(b);
  }
  const leftovers = rng.shuffle(pool.filter((id) => !paired.has(id)));
  for (let i = 0; i + 1 < leftovers.length; i += 2) {
    pairs.push([leftovers[i], leftovers[i + 1]]);
  }

  const date = getInternationalBreakDate(season.year, week, 1);
  pairs.forEach(([home, away], index) => {
    season.fixtures.push({
      id: `fixture:${season.id}:${PLAYOFF_COMPETITION_ID}:${index + 1}:${home}:${away}`,
      seasonId: season.id,
      competitionId: PLAYOFF_COMPETITION_ID,
      week,
      round: index + 1,
      date,
      homeClubId: home,
      awayClubId: away,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'playoff',
      leg: null,
      isInternational: true,
      isNeutralVenue: true,
    });
  });
}

export function recordIntercontinentalPlayoffWinners(
  state: GameState,
  season: Season,
): NationalTeamId[] {
  const winners: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();
  const add = (id: NationalTeamId | null | undefined) => {
    if (!id || seen.has(id)) return;
    if (!state.nationalTeams?.[id]?.active) return;
    seen.add(id);
    winners.push(id);
  };

  for (const existing of state.internationalCycle?.playoffWinners ?? []) {
    add(existing);
  }

  const playoffFixtures = season.fixtures.filter(
    (f) => f.competitionId === PLAYOFF_COMPETITION_ID && f.status === 'completed',
  );
  for (const f of playoffFixtures) {
    const match = f.matchId ? season.matches[f.matchId] : undefined;
    const winner = match
      ? (getMatchWinner(match) ?? getSingleMatchWinner(season, f))
      : getSingleMatchWinner(season, f);
    add(winner);
  }

  if (state.internationalCycle) {
    state.internationalCycle.playoffWinners = winners;
  }
  return winners;
}

export function resolveWorldCupQualifiedTeams(
  state: GameState,
  season: Season,
  targetCount = 32,
): NationalTeamId[] {
  const qualified: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();
  const add = (id: NationalTeamId | null | undefined) => {
    if (!id || seen.has(id)) return;
    if (!state.nationalTeams?.[id]?.active) return;
    seen.add(id);
    qualified.push(id);
  };

  // 1. Hosts auto-qualify
  const hostIds = getWorldCupHostIds(state);
  const hostConfCounts = getHostConfederationCounts(state);
  const primaryHostConf = getPrimaryHostConfederation(state, hostIds);
  for (const hostId of hostIds) {
    add(hostId);
  }

  // 2. Direct confederation slots
  for (const conf of CONFEDERATIONS) {
    const ranked = rankConfederationQualifiers(state, season, conf);
    const direct = getConfederationDirectSlots(conf, hostConfCounts, primaryHostConf);
    for (let i = 0; i < direct && i < ranked.length; i += 1) {
      add(ranked[i]);
    }
  }

  // 3. Intercontinental play-off winners (including any bye winner)
  for (const winner of recordIntercontinentalPlayoffWinners(state, season)) {
    add(winner);
    const cycle = state.internationalCycle;
    if (cycle && !cycle.playoffWinners.includes(winner)) cycle.playoffWinners.push(winner);
  }

  // 4. Fill any remaining slots up to targetCount from highest FIFA-ranked active senior nations
  const activeSenior = getActiveSeniorTeams(state);
  for (const team of activeSenior) {
    if (qualified.length >= targetCount) break;
    add(team.id);
  }

  return qualified.slice(0, targetCount);
}

export function syncQualifierStandingsToCycle(state: GameState, season: Season): void {
  const cycle = state.internationalCycle;
  if (!cycle) return;
  cycle.qualifierRound1Standings = cycle.qualifierRound1Standings ?? {};
  cycle.qualifierRound2Standings = cycle.qualifierRound2Standings ?? {};

  for (const compId of Object.values(WCQ_COMPETITION_BY_CONFEDERATION)) {
    const rows = season.standings[compId];
    if (!rows) continue;
    const copy = rows.map((r) => ({ ...r, form: [...r.form] }));
    const stage: WcqStage = cycle.qualifierStage?.[compId] ?? 'round1';
    if (stage === 'round1') {
      cycle.qualifierStandings[compId] = copy;
      cycle.qualifierRound1Standings[compId] = copy.map((r) => ({ ...r, form: [...r.form] }));
    } else if (stage === 'round2' && cycle.qualifierRound2Groups?.[compId]) {
      cycle.qualifierStandings[compId] = copy;
      cycle.qualifierRound2Standings[compId] = copy.map((r) => ({ ...r, form: [...r.form] }));
    }
  }
}
