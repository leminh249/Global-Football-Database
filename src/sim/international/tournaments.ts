import { SANCTIONED_COUNTRIES, SEASON_WEEKS, STANDARD_NT_SQUAD } from '../../domain/constants';
import type {
  CompetitionId,
  Confederation,
  Fixture,
  FixtureStage,
  GameState,
  NationalTeam,
  NationalTeamId,
  NationalTeamTier,
  PlayerId,
  Season,
  Standing,
  TournamentDraw,
} from '../../domain/types';
import { nationalTeamIdFor } from '../../domain/teams';
import { createRng, type Rng } from '../rng';
import { getInternationalBreakDate, getOffseasonDate } from '../schedule/calendar';
import { generateRoundRobin } from '../schedule/roundRobin';
import { sortStandings } from '../season/standings';
import {
  getMidseasonTournamentsForYear,
  getSummerTournamentsForYear,
  isDrawnTournament,
  REGIONAL_MEMBERSHIP,
  U20_WORLD_CUP_SLOTS,
  type SummerTournamentSpec,
  type TournamentSpec,
} from './competitions';
import {
  buildFootballInfraIndex,
  computeFootballDevelopmentScore,
  getHostingRequirementSpec,
  getVenuePoolOptionsForCompetition,
  selectQualifiedTournamentHosts,
} from './hosting';
import { getContinentalQualifiersForSummer } from './nationsLeague';
import {
  getWorldCupHostIds,
  isWorldCupQualificationComplete,
  resolveWorldCupQualifiedTeams,
  selectWorldCupHosts,
} from './qualifiers';
import { getBestRankedTierRows, rankTeamsByGroupTier, sortCrossGroupStandings } from './crossGroup';
import {
  build12TeamBracket,
  build16TeamBracket,
  build24TeamBracket,
  build2GroupBracket,
  build48TeamBracket,
  buildWorldCup32Bracket,
} from './knockoutBracket';
import { buildEligiblePlayerBuckets, selectNationalSquad } from './squads';
import { selectContinentalU20Hosts } from './u20Qualifiers';
import { pickFixtureVenue } from './venues';

const GROUP_LETTERS = 'ABCDEFGHIJKLMNOP';
const ARAB_CUP_COMPETITION_ID: CompetitionId = 'competition:fifa-arab-cup';
const DEFAULT_ARAB_CUP_CHAMPION: NationalTeamId = 'nt:senior:country:alg';

type TournamentScheduleMode = 'summer' | 'midseason';

function activeTeamsForTier(state: GameState, tier: 'senior' | 'u20'): NationalTeam[] {
  if (!state.nationalTeams) return [];
  return Object.values(state.nationalTeams)
    .filter((t) => t.tier === tier && t.active && !SANCTIONED_COUNTRIES.has(t.countryId))
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
}

function activeArabSeniorTeams(state: GameState): NationalTeam[] {
  const members = new Set(REGIONAL_MEMBERSHIP.arab);
  return activeTeamsForTier(state, 'senior').filter((t) => members.has(t.countryId));
}

function getPreviousCompetitionHostIds(
  state: GameState,
  competitionId: CompetitionId,
  beforeSeasonYear: number,
): NationalTeamId[] {
  const prevSeasons = [...(state.seasons ?? [])]
    .filter((s) => s.year < beforeSeasonYear && (s.tournamentHosts?.[competitionId]?.length ?? 0) > 0)
    .sort((a, b) => b.year - a.year);
  return prevSeasons[0]?.tournamentHosts?.[competitionId] ?? [];
}

/**
 * Selects a single FIFA Arab Cup host from Arab nations that meet Arab Cup
 * stadium & infrastructure requirements, avoiding consecutive repeats.
 */
export function selectArabCupHost(
  state: GameState,
  activeArab: readonly NationalTeam[],
  seasonYear: number,
  rng: Rng,
): NationalTeamId[] {
  if (activeArab.length === 0) return [];
  const previousHostIds = getPreviousCompetitionHostIds(state, ARAB_CUP_COMPETITION_ID, seasonYear);
  const rankedPool = activeArab.filter((t) => t.fifaRank <= 85);
  const candidates = rankedPool.length > 0 ? rankedPool : activeArab;
  return selectQualifiedTournamentHosts(state, ARAB_CUP_COMPETITION_ID, candidates, rng, {
    previousHostIds,
    maxHosts: 1,
  });
}

/**
 * Resolves the defending FIFA Arab Cup champion for a given edition year.
 * Uses the latest prior in-game winner, falling back to real-life 2021 champion
 * Algeria (`nt:senior:country:alg`) for the inaugural edition.
 */
export function resolveArabCupDefendingChampion(
  state: GameState,
  seasonYear: number,
): NationalTeamId | null {
  const isEligible = (id: NationalTeamId | undefined): id is NationalTeamId => {
    if (!id) return false;
    const nt = state.nationalTeams?.[id];
    return Boolean(nt && nt.tier === 'senior' && nt.active && !SANCTIONED_COUNTRIES.has(nt.countryId));
  };

  const completed = state.internationalCycle?.completedTournaments ?? {};
  let bestYear = -Infinity;
  let bestWinner: NationalTeamId | null = null;
  const prefix = `${ARAB_CUP_COMPETITION_ID}:`;
  for (const [key, winnerId] of Object.entries(completed)) {
    if (!key.startsWith(prefix)) continue;
    const year = Number(key.slice(prefix.length));
    if (Number.isFinite(year) && year < seasonYear && year > bestYear && isEligible(winnerId)) {
      bestYear = year;
      bestWinner = winnerId;
    }
  }
  if (bestWinner) return bestWinner;

  for (const nt of Object.values(state.nationalTeams ?? {})) {
    if (!isEligible(nt.id)) continue;
    for (const honor of nt.honors) {
      if (
        honor.competitionId === ARAB_CUP_COMPETITION_ID
        && honor.placement === 'winner'
        && honor.year < seasonYear
        && honor.year > bestYear
      ) {
        bestYear = honor.year;
        bestWinner = nt.id;
      }
    }
  }
  if (bestWinner) return bestWinner;

  return isEligible(DEFAULT_ARAB_CUP_CHAMPION) ? DEFAULT_ARAB_CUP_CHAMPION : null;
}

const U20_CONFEDERATION_ORDER: readonly Confederation[] = [
  'UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC',
];

function getPreviousU20HostConfederation(
  state: GameState,
  summerYear: number,
): Confederation | null {
  const prevSeasons = [...state.seasons]
    .filter((s) => s.year + 1 < summerYear && (s.tournamentHosts?.['competition:fifa-u20-world-cup']?.length ?? 0) > 0)
    .sort((a, b) => b.year - a.year);
  const lastHostId = prevSeasons[0]?.tournamentHosts?.['competition:fifa-u20-world-cup']?.[0];
  if (!lastHostId) return null;
  const nt = state.nationalTeams?.[lastHostId];
  return nt ? (state.countries[nt.countryId]?.confederation ?? null) : null;
}

function selectU20WorldCupHosts(
  state: GameState,
  activeU20: readonly NationalTeam[],
  summerYear: number,
  rng: Rng,
): NationalTeamId[] {
  if (activeU20.length === 0) return [];

  const infra = buildFootballInfraIndex(state);
  const byConfScore = new Map<Confederation, number>();
  for (const team of activeU20) {
    const conf = state.countries[team.countryId]?.confederation;
    if (!conf) continue;
    const score = computeFootballDevelopmentScore(state, team.countryId, infra);
    byConfScore.set(conf, (byConfScore.get(conf) ?? 0) + Math.max(1, score));
  }

  const allConfs = [...byConfScore.keys()];
  if (allConfs.length === 0) return [];

  const prevConf = getPreviousU20HostConfederation(state, summerYear);
  const previousHostIds = getPreviousCompetitionHostIds(
    state,
    'competition:fifa-u20-world-cup',
    summerYear - 1,
  );
  const nonRepeatConfs = prevConf && allConfs.length > 1
    ? allConfs.filter((conf) => conf !== prevConf)
    : allConfs;

  const remaining = [...nonRepeatConfs];
  while (remaining.length > 0) {
    const chosenConf = rng.weighted(
      remaining.map((conf) => ({
        value: conf,
        weight: Math.max(1, Math.round(Math.sqrt(byConfScore.get(conf) ?? 1))),
      })),
    );
    const confQuota = U20_WORLD_CUP_SLOTS[chosenConf] ?? 4;
    const hosts = selectQualifiedTournamentHosts(
      state,
      'competition:fifa-u20-world-cup',
      activeU20,
      rng,
      {
        targetConfederation: chosenConf,
        previousHostIds,
        maxHosts: Math.min(4, confQuota),
      },
    );
    if (hosts.length > 0) return hosts;
    const idx = remaining.indexOf(chosenConf);
    if (idx >= 0) remaining.splice(idx, 1);
  }

  return selectQualifiedTournamentHosts(
    state,
    'competition:fifa-u20-world-cup',
    activeU20,
    rng,
    { previousHostIds, maxHosts: 4 },
  );
}

export function resolveU20WorldCupParticipants(
  state: GameState,
  summerYear: number,
  rng: Rng,
): { participants: NationalTeamId[]; hostIds: NationalTeamId[] } {
  const activeU20 = activeTeamsForTier(state, 'u20');
  const target =
    activeU20.length >= 48 ? 48
      : activeU20.length >= 32 ? 32
        : activeU20.length >= 24 ? 24
          : activeU20.length >= 16 ? 16
            : activeU20.length >= 12 ? 12
              : activeU20.length >= 8 ? 8
                : activeU20.length >= 4 ? 4
                  : 0;
  if (target === 0) return { participants: [], hostIds: [] };

  const activeSet = new Set(activeU20.map((t) => t.id));
  const summerSeason = state.seasons.find((season) => season.year + 1 === summerYear);
  const hostIds = summerSeason?.tournamentHosts?.['competition:fifa-u20-world-cup']
    ?? selectU20WorldCupHosts(state, activeU20, summerYear, rng);
  const selected: NationalTeamId[] = [];
  const selectedSet = new Set<NationalTeamId>();

  for (const hostId of hostIds) {
    if (!activeSet.has(hostId) || selectedSet.has(hostId) || selected.length >= target) continue;
    selected.push(hostId);
    selectedSet.add(hostId);
  }

  // Allocate each confederation's FIFA U-20 World Cup berths from continental youth qualifiers first.
  const u20Qualifiers = state.internationalCycle?.u20Qualifiers ?? {};
  for (const conf of U20_CONFEDERATION_ORDER) {
    const quota = U20_WORLD_CUP_SLOTS[conf];
    const confQualified = u20Qualifiers[`${conf}:${summerYear}`] ?? [];
    const confActive = activeU20
      .filter((t) => state.countries[t.countryId]?.confederation === conf)
      .map((t) => t.id);

    let addedForConf = hostIds.filter((id) =>
      selectedSet.has(id) && state.countries[state.nationalTeams![id].countryId]?.confederation === conf,
    ).length;
    for (const id of confQualified) {
      if (addedForConf >= quota || selected.length >= target) break;
      if (!activeSet.has(id) || selectedSet.has(id)) continue;
      selected.push(id);
      selectedSet.add(id);
      addedForConf += 1;
    }
    for (const id of confActive) {
      if (addedForConf >= quota || selected.length >= target) break;
      if (selectedSet.has(id)) continue;
      selected.push(id);
      selectedSet.add(id);
      addedForConf += 1;
    }
  }

  // Fallback for sparse worlds where some confederations have fewer active U20 teams than their quota.
  for (const team of activeU20) {
    if (selected.length >= target) break;
    if (selectedSet.has(team.id)) continue;
    selected.push(team.id);
    selectedSet.add(team.id);
  }

  return { participants: selected.slice(0, target), hostIds };
}

function selectParticipantsWithoutHosts(
  state: GameState,
  season: Season,
  spec: SummerTournamentSpec,
): NationalTeamId[] {
  if (spec.kind === 'world_cup') {
    const activeCount = activeTeamsForTier(state, 'senior').length;
    const target =
      activeCount >= 32 ? 32 : activeCount >= 24 ? 24 : activeCount >= 16 ? 16 : activeCount >= 8 ? 8 : activeCount >= 4 ? 4 : 0;
    if (target === 0) return [];
    return resolveWorldCupQualifiedTeams(state, season, target);
  }

  if (spec.kind === 'u20_continental' && spec.confederation) {
    const activeConfU20 = activeTeamsForTier(state, 'u20')
      .filter((t) => state.countries[t.countryId]?.confederation === spec.confederation)
      .map((t) => t.id);
    if (activeConfU20.length < 4) return [];
    const activeSet = new Set(activeConfU20);
    const qualified = (
      state.internationalCycle?.u20ContinentalQualifiers?.[`${spec.confederation}:${season.year + 1}`] ?? []
    ).filter((id) => activeSet.has(id));
    const seen = new Set(qualified);
    const pool = [...qualified, ...activeConfU20.filter((id) => !seen.has(id))];
    const maxAllowed = Math.min(spec.targetTeams, pool.length);
    if (spec.groupSize === 5 && maxAllowed >= 10) return pool.slice(0, 10);
    const scaled =
      maxAllowed >= 16 ? 16 : maxAllowed >= 12 ? 12 : maxAllowed >= 8 ? 8 : maxAllowed >= 6 ? 6 : 4;
    return pool.slice(0, scaled);
  }

  if (spec.kind === 'continental' && spec.confederation) {
    const activeSenior = activeTeamsForTier(state, 'senior');
    const activeSet = new Set(activeSenior.map((t) => t.id));

    const buildConfPool = (conf: Confederation): NationalTeamId[] => {
      const qualified = getContinentalQualifiersForSummer(state, conf, season.year + 1).filter(
        (id) => activeSet.has(id) && state.countries[state.nationalTeams?.[id]?.countryId ?? '']?.confederation === conf,
      );
      const seen = new Set(qualified);
      const fallback = activeSenior
        .filter((t) => state.countries[t.countryId]?.confederation === conf && !seen.has(t.id))
        .map((t) => t.id);
      return [...qualified, ...fallback];
    };

    let pool = buildConfPool(spec.confederation);
    if (spec.allowGuestsFrom && pool.length < spec.targetTeams) {
      const guests = buildConfPool(spec.allowGuestsFrom);
      const seen = new Set(pool);
      pool = [...pool, ...guests.filter((id) => !seen.has(id))].slice(0, spec.targetTeams);
    }
    const maxAllowed = Math.min(spec.targetTeams, pool.length);
    if (spec.groupSize === 5 && maxAllowed >= 10) return pool.slice(0, 10);
    const scaled =
      maxAllowed >= 24 ? 24 : maxAllowed >= 16 ? 16 : maxAllowed >= 12 ? 12 : maxAllowed >= 8 ? 8 : maxAllowed >= 4 ? 4 : 0;
    return pool.slice(0, scaled);
  }

  if (spec.kind === 'regional' && spec.regionalZone) {
    const members = new Set(REGIONAL_MEMBERSHIP[spec.regionalZone]);
    // World Cup nations remain eligible for overlapping regional cups and field a disjoint alternate squad.
    const activeRegional = activeTeamsForTier(state, 'senior')
      .filter((t) => members.has(t.countryId))
      .map((t) => t.id);
    if (activeRegional.length < 4) return [];
    if (spec.roundRobinOnly) return activeRegional.slice(0, Math.min(4, activeRegional.length));
    if (activeRegional.length >= spec.targetTeams) return activeRegional.slice(0, spec.targetTeams);
    if (activeRegional.length >= 10 && spec.groupSize === 5) return activeRegional.slice(0, 10);
    if (activeRegional.length >= 8) return activeRegional.slice(0, 8);
    if (activeRegional.length >= 6) return activeRegional.slice(0, 6);
    return activeRegional.slice(0, 4);
  }

  return [];
}

export function getTournamentHostIds(
  state: GameState,
  season: Season,
  spec: TournamentSpec,
): NationalTeamId[] {
  const stored = season.tournamentHosts?.[spec.competitionId];
  if (stored) return stored.filter((id) => state.nationalTeams?.[id]?.active);
  const draw = season.tournamentDraws?.[spec.competitionId];
  if (draw) return draw.hosts;
  if (season.fixtures.some((fixture) => fixture.competitionId === spec.competitionId)) return [];
  if (!state.competitions[spec.competitionId]) return [];
  if (spec.kind === 'world_cup') {
    return season.year + 1 === state.internationalCycle?.targetWorldCupYear ? getWorldCupHostIds(state) : [];
  }
  const rng = createRng(`${state.seed}:${season.id}:${spec.competitionId}:hosts`);
  if (spec.competitionId === ARAB_CUP_COMPETITION_ID) {
    const activeArab = activeArabSeniorTeams(state);
    return activeArab.length >= 4 ? selectArabCupHost(state, activeArab, season.year, rng) : [];
  }
  if (spec.kind === 'u20_world_cup') {
    return selectU20WorldCupHosts(state, activeTeamsForTier(state, 'u20'), season.year + 1, rng);
  }
  if (spec.kind === 'u20_continental' && spec.confederation) {
    const activeConfU20 = activeTeamsForTier(state, 'u20')
      .filter((team) => state.countries[team.countryId]?.confederation === spec.confederation);
    return activeConfU20.length >= 4
      ? selectContinentalU20Hosts(state, spec.confederation, activeConfU20, spec.targetTeams, rng)
      : [];
  }
  if (spec.kind === 'continental' && spec.confederation) {
    const activeConfSenior = activeTeamsForTier(state, 'senior')
      .filter((team) => state.countries[team.countryId]?.confederation === spec.confederation)
      .map((team) => team.id);
    return activeConfSenior.length >= 4
      ? pickTournamentHosts(state, activeConfSenior, spec, season.year, rng)
      : [];
  }
  const candidates = selectParticipantsWithoutHosts(state, season, spec);
  return candidates.length >= 4 ? pickTournamentHosts(state, candidates, spec, season.year, rng) : [];
}

export function getSummerTournamentHostIds(
  state: GameState,
  season: Season,
  spec: SummerTournamentSpec,
): NationalTeamId[] {
  return getTournamentHostIds(state, season, spec);
}

export function ensureMidseasonTournamentHosts(state: GameState, season: Season): void {
  season.tournamentHosts ??= {};
  for (const spec of getMidseasonTournamentsForYear(season.year)) {
    if (!state.competitions[spec.competitionId] || season.tournamentHosts[spec.competitionId]) continue;
    const draw = season.tournamentDraws?.[spec.competitionId];
    if (!draw && season.fixtures.some((fixture) => fixture.competitionId === spec.competitionId)) continue;
    const hosts = draw?.hosts ?? getTournamentHostIds(state, season, spec);
    if (hosts.length > 0) season.tournamentHosts[spec.competitionId] = hosts;
  }
}

export function ensureSummerTournamentHosts(state: GameState, season: Season): void {
  season.tournamentHosts ??= {};
  for (const spec of getSummerTournamentsForYear(season.year + 1)) {
    if (!state.competitions[spec.competitionId]) continue;
    // The 2025/26 World Cup hosts are fixed (New Zealand + Australia), so
    // refresh any previously stored hosts instead of keeping stale ones.
    if (spec.kind === 'world_cup' && season.year + 1 === 2026) {
      const hosts = getWorldCupHostIds(state);
      if (hosts.length > 0) season.tournamentHosts[spec.competitionId] = hosts;
      continue;
    }
    if (season.tournamentHosts[spec.competitionId]) continue;
    const draw = season.tournamentDraws?.[spec.competitionId];
    // Existing fixtures retain their recorded hosts when loading older careers.
    if (!draw && season.fixtures.some((fixture) => fixture.competitionId === spec.competitionId)) continue;
    const hosts = draw?.hosts ?? getTournamentHostIds(state, season, spec);
    if (hosts.length > 0) season.tournamentHosts[spec.competitionId] = hosts;
  }
}

export function getDirectTournamentParticipants(state: GameState, season: Season, spec: SummerTournamentSpec): NationalTeamId[] {
  return selectParticipants(state, season, spec);
}

function selectParticipants(
  state: GameState,
  season: Season,
  spec: SummerTournamentSpec,
): NationalTeamId[] {
  const participants = selectParticipantsWithoutHosts(state, season, spec);
  const hosts = getSummerTournamentHostIds(state, season, spec);
  return [...hosts, ...participants.filter((id) => !hosts.includes(id))].slice(0, participants.length);
}

function confedOf(state: GameState, teamId: NationalTeamId): string {
  const nt = state.nationalTeams?.[teamId];
  return nt ? (state.countries[nt.countryId]?.confederation ?? 'UEFA') : 'UEFA';
}

function canPlaceInWorldCupGroup(
  state: GameState,
  groupMembers: NationalTeamId[],
  teamId: NationalTeamId,
): boolean {
  const conf = confedOf(state, teamId);
  const existing = groupMembers.filter((id) => confedOf(state, id) === conf).length;
  return conf === 'UEFA' ? existing < 2 : existing < 1;
}

interface BuiltDraw {
  groups: Record<string, NationalTeamId[]>;
  pots: NationalTeamId[][];
}

function randomizeNonPot1Slots(
  groups: Record<string, NationalTeamId[]>,
  rng: Rng,
): void {
  for (const key of Object.keys(groups)) {
    const members = groups[key];
    if (members.length <= 2) continue;
    groups[key] = [members[0], ...rng.shuffle(members.slice(1))];
  }
}

function drawWorldCupGroups(
  state: GameState,
  teams: NationalTeamId[],
  rng: Rng,
  drawnHosts: readonly NationalTeamId[] = [],
): BuiltDraw {
  const groupKeys = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const groups: Record<string, NationalTeamId[]> = Object.fromEntries(
    groupKeys.map((k) => [k, [] as NationalTeamId[]]),
  );

  const hostIds = (drawnHosts.length > 0 ? drawnHosts : getWorldCupHostIds(state))
    .filter((id) => teams.includes(id))
    .slice(0, 4);
  const hostSet = new Set(hostIds);
  const rankOf = (id: NationalTeamId) => state.nationalTeams?.[id]?.fifaRank ?? 211;
  const remaining = teams
    .filter((id) => !hostSet.has(id))
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b));

  // Hosts are seeded into separate groups; the rest of Pot 1 fills the
  // remaining groups before Pots 2-4 are drawn.
  const pot1Rest = remaining.slice(0, 8 - hostIds.length);
  const pot1 = [...hostIds, ...pot1Rest];
  const pot1Offset = 8 - hostIds.length;
  const pot2 = remaining.slice(pot1Offset, pot1Offset + 8);
  const pot3 = remaining.slice(pot1Offset + 8, pot1Offset + 16);
  const pot4 = remaining.slice(pot1Offset + 16, pot1Offset + 24);
  const pots = [pot1, pot2, pot3, pot4].filter((p) => p.length > 0);

  hostIds.forEach((hostId, index) => {
    groups[groupKeys[index]].push(hostId);
  });
  const shuffledP1 = rng.shuffle(pot1Rest);
  for (let i = 0; i < shuffledP1.length; i += 1) {
    groups[groupKeys[hostIds.length + i]].push(shuffledP1[i]);
  }

  const remainingPots = [pot2, pot3, pot4];
  const totalUefaCount = teams.filter((id) => confedOf(state, id) === 'UEFA').length;
  const enforceMinOneUefa = totalUefaCount >= 8;

  // Draw Pots 2, 3, 4 with backtracking to satisfy FIFA confederation constraints
  // (max 1 per non-UEFA confederation; min 1 and max 2 UEFA per group when >= 8 UEFA teams qualify)
  for (let potIdx = 0; potIdx < remainingPots.length; potIdx += 1) {
    const pot = remainingPots[potIdx];
    const futureUefa = remainingPots
      .slice(potIdx + 1)
      .reduce((sum, p) => sum + p.filter((id) => confedOf(state, id) === 'UEFA').length, 0);
    const shuffledPot = rng.shuffle(pot);
    const uefaSuffix = new Array<number>(shuffledPot.length + 1).fill(0);
    for (let i = shuffledPot.length - 1; i >= 0; i -= 1) {
      uefaSuffix[i] = uefaSuffix[i + 1] + (confedOf(state, shuffledPot[i]) === 'UEFA' ? 1 : 0);
    }
    const assignment: Array<NationalTeamId | null> = new Array(8).fill(null);
    const initialZeroUefa = groupKeys.filter(
      (k) => !groups[k].some((id) => confedOf(state, id) === 'UEFA'),
    ).length;

    const solve = (teamIdx: number, zeroUefaGroups: number): boolean => {
      if (teamIdx >= shuffledPot.length) {
        return !enforceMinOneUefa || futureUefa >= zeroUefaGroups;
      }
      const teamId = shuffledPot[teamIdx];
      const isUefa = confedOf(state, teamId) === 'UEFA';
      const remainingUefaAfter = futureUefa + uefaSuffix[teamIdx + 1];
      for (let gIdx = 0; gIdx < 8; gIdx += 1) {
        if (assignment[gIdx] !== null) continue;
        const groupMembers = groups[groupKeys[gIdx]];
        if (!canPlaceInWorldCupGroup(state, groupMembers, teamId)) continue;
        const groupHasUefa = groupMembers.some((id) => confedOf(state, id) === 'UEFA');
        const nextZeroUefa = isUefa && !groupHasUefa ? zeroUefaGroups - 1 : zeroUefaGroups;
        if (enforceMinOneUefa && remainingUefaAfter < nextZeroUefa) continue;
        assignment[gIdx] = teamId;
        if (solve(teamIdx + 1, nextZeroUefa)) return true;
        assignment[gIdx] = null;
      }
      return false;
    };

    if (solve(0, initialZeroUefa)) {
      for (let gIdx = 0; gIdx < 8; gIdx += 1) {
        if (assignment[gIdx]) groups[groupKeys[gIdx]].push(assignment[gIdx]!);
      }
    } else {
      // Fallback for exotic custom worlds: place each team in the lowest-conflict available group
      const usedGroups = new Set<number>();
      for (const teamId of shuffledPot) {
        let bestG = -1;
        let bestPenalty = Infinity;
        for (let gIdx = 0; gIdx < 8; gIdx += 1) {
          if (usedGroups.has(gIdx)) continue;
          const conf = confedOf(state, teamId);
          const same = groups[groupKeys[gIdx]].filter((id) => confedOf(state, id) === conf).length;
          const penalty = conf === 'UEFA' ? Math.max(0, same - 1) : same;
          if (penalty < bestPenalty) {
            bestPenalty = penalty;
            bestG = gIdx;
          }
        }
        if (bestG >= 0) {
          usedGroups.add(bestG);
          groups[groupKeys[bestG]].push(teamId);
        }
      }
    }
  }

  randomizeNonPot1Slots(groups, rng);
  return { groups, pots };
}

function drawU20WorldCupGroups(
  state: GameState,
  teams: NationalTeamId[],
  rng: Rng,
  hostId?: NationalTeamId,
): Record<string, NationalTeamId[]> {
  const groupKeys = ['A', 'B', 'C', 'D', 'E', 'F'];
  const groups: Record<string, NationalTeamId[]> = Object.fromEntries(
    groupKeys.map((k) => [k, [] as NationalTeamId[]]),
  );

  const rankOf = (id: NationalTeamId) => state.nationalTeams?.[id]?.fifaRank ?? 211;
  const effectiveHost = hostId && teams.includes(hostId) ? hostId : null;
  const remaining = teams
    .filter((id) => id !== effectiveHost)
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b));

  const pot1RestCount = effectiveHost ? 5 : 6;
  const pot1Rest = remaining.slice(0, pot1RestCount);
  const pot2 = remaining.slice(pot1RestCount, pot1RestCount + 6);
  const pot3 = remaining.slice(pot1RestCount + 6, pot1RestCount + 12);
  const pot4 = remaining.slice(pot1RestCount + 12, pot1RestCount + 18);

  if (effectiveHost) {
    groups.A.push(effectiveHost);
  }
  const shuffledP1 = rng.shuffle(pot1Rest);
  const p1Start = effectiveHost ? 1 : 0;
  for (let i = 0; i < shuffledP1.length; i += 1) {
    groups[groupKeys[p1Start + i]].push(shuffledP1[i]);
  }

  for (const pot of [pot2, pot3, pot4]) {
    const shuffledPot = rng.shuffle(pot);
    const assignment: Array<NationalTeamId | null> = new Array(6).fill(null);

    const solve = (teamIdx: number): boolean => {
      if (teamIdx >= shuffledPot.length) return true;
      const teamId = shuffledPot[teamIdx];
      const conf = confedOf(state, teamId);
      for (let gIdx = 0; gIdx < 6; gIdx += 1) {
        if (assignment[gIdx] !== null) continue;
        const sameConf = groups[groupKeys[gIdx]].some((id) => confedOf(state, id) === conf);
        if (sameConf) continue;
        assignment[gIdx] = teamId;
        if (solve(teamIdx + 1)) return true;
        assignment[gIdx] = null;
      }
      return false;
    };

    if (solve(0)) {
      for (let gIdx = 0; gIdx < 6; gIdx += 1) {
        if (assignment[gIdx]) groups[groupKeys[gIdx]].push(assignment[gIdx]!);
      }
    } else {
      const usedGroups = new Set<number>();
      for (const teamId of shuffledPot) {
        let bestG = -1;
        let bestPenalty = Infinity;
        const conf = confedOf(state, teamId);
        for (let gIdx = 0; gIdx < 6; gIdx += 1) {
          if (usedGroups.has(gIdx)) continue;
          const same = groups[groupKeys[gIdx]].filter((id) => confedOf(state, id) === conf).length;
          if (same < bestPenalty) {
            bestPenalty = same;
            bestG = gIdx;
          }
        }
        if (bestG >= 0) {
          usedGroups.add(bestG);
          groups[groupKeys[bestG]].push(teamId);
        }
      }
    }
  }

  return groups;
}

export function drawWorldCup48Groups(
  state: GameState,
  teams: NationalTeamId[],
  rng: Rng,
  drawnHosts: readonly NationalTeamId[] = [],
): BuiltDraw {
  const groupKeys = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  const groups: Record<string, NationalTeamId[]> = Object.fromEntries(
    groupKeys.map((k) => [k, [] as NationalTeamId[]]),
  );

  const hostIds = drawnHosts.filter((id) => teams.includes(id)).slice(0, 4);
  const hostSet = new Set(hostIds);
  const rankOf = (id: NationalTeamId) => state.nationalTeams?.[id]?.fifaRank ?? 211;
  const remaining = teams
    .filter((id) => !hostSet.has(id))
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b));

  const pot1RestCount = 12 - hostIds.length;
  const pot1Rest = remaining.slice(0, pot1RestCount);
  const pot1 = [...hostIds, ...pot1Rest];
  const pot2 = remaining.slice(pot1RestCount, pot1RestCount + 12);
  const pot3 = remaining.slice(pot1RestCount + 12, pot1RestCount + 24);
  const pot4 = remaining.slice(pot1RestCount + 24, pot1RestCount + 36);
  const pots = [pot1, pot2, pot3, pot4].filter((p) => p.length > 0);

  hostIds.forEach((hostId, index) => {
    groups[groupKeys[index]].push(hostId);
  });
  const shuffledP1 = rng.shuffle(pot1Rest);
  for (let i = 0; i < shuffledP1.length; i += 1) {
    groups[groupKeys[hostIds.length + i]].push(shuffledP1[i]);
  }

  for (const pot of [pot2, pot3, pot4]) {
    const shuffledPot = rng.shuffle(pot);
    const assignment: Array<NationalTeamId | null> = new Array(12).fill(null);
    const assignedTeam = new Array(shuffledPot.length).fill(false);
    let steps = 0;
    const MAX_STEPS = 4000;

    const solve = (placedCount: number): boolean => {
      if (placedCount >= shuffledPot.length) return true;
      if (steps >= MAX_STEPS) return false;
      steps += 1;

      // MRV + forward checking: pick the unassigned team with fewest valid groups (0 => immediate prune).
      let bestTeamIdx = -1;
      let bestOptions: number[] | null = null;
      for (let tIdx = 0; tIdx < shuffledPot.length; tIdx += 1) {
        if (assignedTeam[tIdx]) continue;
        const conf = confedOf(state, shuffledPot[tIdx]);
        const options: number[] = [];
        for (let gIdx = 0; gIdx < 12; gIdx += 1) {
          if (assignment[gIdx] !== null) continue;
          const sameConf = groups[groupKeys[gIdx]].some((id) => confedOf(state, id) === conf);
          if (!sameConf) options.push(gIdx);
        }
        if (options.length === 0) return false;
        if (bestOptions === null || options.length < bestOptions.length) {
          bestTeamIdx = tIdx;
          bestOptions = options;
          if (options.length === 1) break;
        }
      }

      if (bestTeamIdx < 0 || !bestOptions) return false;
      assignedTeam[bestTeamIdx] = true;
      for (const gIdx of bestOptions) {
        assignment[gIdx] = shuffledPot[bestTeamIdx];
        if (solve(placedCount + 1)) return true;
        assignment[gIdx] = null;
        if (steps >= MAX_STEPS) break;
      }
      assignedTeam[bestTeamIdx] = false;
      return false;
    };

    if (solve(0)) {
      for (let gIdx = 0; gIdx < 12; gIdx += 1) {
        if (assignment[gIdx]) groups[groupKeys[gIdx]].push(assignment[gIdx]!);
      }
    } else {
      const usedGroups = new Set<number>();
      for (const teamId of shuffledPot) {
        let bestG = -1;
        let bestPenalty = Infinity;
        const conf = confedOf(state, teamId);
        for (let gIdx = 0; gIdx < 12; gIdx += 1) {
          if (usedGroups.has(gIdx)) continue;
          const same = groups[groupKeys[gIdx]].filter((id) => confedOf(state, id) === conf).length;
          if (same < bestPenalty) {
            bestPenalty = same;
            bestG = gIdx;
          }
        }
        if (bestG >= 0) {
          usedGroups.add(bestG);
          groups[groupKeys[bestG]].push(teamId);
        }
      }
    }
  }

  randomizeNonPot1Slots(groups, rng);
  return { groups, pots };
}

function buildGroups(
  state: GameState,
  teams: NationalTeamId[],
  preferredGroupSize: number,
  isU20WorldCup: boolean,
  isWorldCup32: boolean,
  rng: Rng,
  drawnHosts: readonly NationalTeamId[] = [],
  randomizeSlots = false,
): BuiltDraw {
  if (isWorldCup32 && teams.length === 32) {
    return drawWorldCupGroups(state, teams, rng, drawnHosts);
  }
  if (isU20WorldCup && teams.length === 48) {
    return drawWorldCup48Groups(state, teams, rng, drawnHosts);
  }
  if (isU20WorldCup && teams.length === 24) {
    return { groups: drawU20WorldCupGroups(state, teams, rng, drawnHosts[0]), pots: [] };
  }
  let groupCount: number;
  if (preferredGroupSize === 5 && teams.length === 10) {
    groupCount = 2;
  } else if (teams.length <= 4) {
    groupCount = 1;
  } else if (teams.length === 6) {
    groupCount = 2;
  } else {
    groupCount = Math.max(1, Math.round(teams.length / preferredGroupSize));
  }

  const groups: Record<string, NationalTeamId[]> = {};
  for (let g = 0; g < groupCount; g += 1) {
    groups[GROUP_LETTERS[g]] = [];
  }
  const groupIndices = Array.from({ length: groupCount }, (_, g) => g);
  // Pot-based seeded draw: place up to groupCount tournament hosts into separate Pot 1 groups,
  // then shuffle each rank-ordered pot so top seeds stay separated while draws
  // vary naturally across world seeds.
  const hostIds = drawnHosts.filter((id) => teams.includes(id)).slice(0, groupCount);
  const hostSet = new Set(hostIds);
  const rankOf = (id: NationalTeamId) => state.nationalTeams?.[id]?.fifaRank ?? 211;
  const remaining = teams
    .filter((id) => !hostSet.has(id))
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b));

  hostIds.forEach((hostId, index) => {
    groups[GROUP_LETTERS[index]].push(hostId);
  });
  const pot1RestCount = Math.max(0, groupCount - hostIds.length);
  const pot1Slice = remaining.slice(0, pot1RestCount);
  const pots: NationalTeamId[][] = [[...hostIds, ...pot1Slice]];
  const pot1Rest = rng.shuffle(pot1Slice);
  for (let i = 0; i < pot1Rest.length; i += 1) {
    groups[GROUP_LETTERS[hostIds.length + i]].push(pot1Rest[i]);
  }
  for (let offset = pot1RestCount; offset < remaining.length; offset += groupCount) {
    const rawPot = remaining.slice(offset, offset + groupCount);
    pots.push(rawPot);
    const pot = rng.shuffle(rawPot);
    const targets = pot.length === groupCount ? groupIndices : rng.shuffle(groupIndices);
    for (let i = 0; i < pot.length; i += 1) {
      groups[GROUP_LETTERS[targets[i]]].push(pot[i]);
    }
  }
  if (randomizeSlots) {
    randomizeNonPot1Slots(groups, rng);
  }
  return { groups, pots };
}

function createStanding(competitionId: CompetitionId, teamId: NationalTeamId, group: string): Standing {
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

function singleRoundRobin(teams: NationalTeamId[], rng: Rng): Array<Array<{ homeClubId: NationalTeamId; awayClubId: NationalTeamId }>> {
  const doubleRounds = generateRoundRobin(teams, rng);
  return doubleRounds.slice(0, Math.ceil(doubleRounds.length / 2));
}

function generateFixedSlotGroupRounds(
  members: NationalTeamId[],
): Array<Array<{ homeClubId: NationalTeamId; awayClubId: NationalTeamId }>> | null {
  if (members.length === 4) {
    const [t1, t2, t3, t4] = members;
    return [
      [{ homeClubId: t1, awayClubId: t2 }, { homeClubId: t3, awayClubId: t4 }],
      [{ homeClubId: t1, awayClubId: t3 }, { homeClubId: t2, awayClubId: t4 }],
      [{ homeClubId: t4, awayClubId: t1 }, { homeClubId: t2, awayClubId: t3 }],
    ];
  }
  if (members.length === 5) {
    const [t1, t2, t3, t4, t5] = members;
    return [
      [{ homeClubId: t1, awayClubId: t2 }, { homeClubId: t3, awayClubId: t4 }],
      [{ homeClubId: t1, awayClubId: t3 }, { homeClubId: t2, awayClubId: t5 }],
      [{ homeClubId: t4, awayClubId: t1 }, { homeClubId: t3, awayClubId: t5 }],
      [{ homeClubId: t1, awayClubId: t5 }, { homeClubId: t2, awayClubId: t4 }],
      [{ homeClubId: t2, awayClubId: t3 }, { homeClubId: t4, awayClubId: t5 }],
    ];
  }
  return null;
}

/** Fixed hosts for the first edition of each senior continental cup in a career. */
const FIRST_EDITION_HOST_COUNTRY_IDS: Readonly<Partial<Record<string, string>>> = {
  'competition:uefa-euro': 'country:aut',
  'competition:afc-asian-cup': 'country:qat',
  'competition:caf-afcon': 'country:civ',
  'competition:concacaf-gold-cup': 'country:crc',
  'competition:conmebol-copa-america': 'country:chi',
};

function pickTournamentHosts(
  state: GameState,
  participants: NationalTeamId[],
  spec: SummerTournamentSpec,
  seasonYear: number,
  rng: Rng,
): NationalTeamId[] {
  const eligibleTeams: NationalTeam[] = [];
  for (const id of participants) {
    const nt = state.nationalTeams?.[id];
    if (!nt) continue;
    const country = state.countries[nt.countryId];
    if (!country) continue;
    if (spec.confederation && country.confederation !== spec.confederation) continue;
    if (spec.regionalZone && !REGIONAL_MEMBERSHIP[spec.regionalZone].includes(nt.countryId)) {
      continue;
    }
    eligibleTeams.push(nt);
  }
  if (eligibleTeams.length === 0) return [];

  const firstEditionHostCountryId = FIRST_EDITION_HOST_COUNTRY_IDS[spec.competitionId];
  if (firstEditionHostCountryId) {
    // The first edition of a career goes to its fixed host; later editions rotate.
    const isFirstEdition = !state.seasons.some(
      (s) => s.year < seasonYear && (s.tournamentHosts?.[spec.competitionId]?.length ?? 0) > 0,
    );
    if (isFirstEdition) {
      const fixedHost = eligibleTeams.find((team) => team.countryId === firstEditionHostCountryId);
      if (fixedHost) return [fixedHost.id];
    }
  }

  const previousHostIds = getPreviousCompetitionHostIds(state, spec.competitionId, seasonYear);
  return selectQualifiedTournamentHosts(state, spec.competitionId, eligibleTeams, rng, {
    previousHostIds,
  });
}

/** Keeps a revealed field in sync if a drawn nation deactivates before summer. */
function revalidateDraw(
  state: GameState,
  draw: TournamentDraw,
  tier: NationalTeamTier = 'senior',
): TournamentDraw {
  const groups = Object.fromEntries(
    Object.entries(draw.groups).map(([name, members]) => [name, [...members]]),
  );
  if (Object.values(groups).flat().every((id) => state.nationalTeams?.[id]?.active)) {
    return draw;
  }

  const used = new Set(Object.values(groups).flat());
  const replacements = activeTeamsForTier(state, tier)
    .filter((team) => !used.has(team.id))
    .map((team) => team.id);
  const replacedBy = new Map<NationalTeamId, NationalTeamId>();
  let cursor = 0;
  for (const name of Object.keys(groups)) {
    groups[name] = groups[name].map((id) => {
      if (state.nationalTeams?.[id]?.active) return id;
      const existing = replacedBy.get(id);
      if (existing) return existing;
      const next = replacements[cursor++] ?? id;
      replacedBy.set(id, next);
      return next;
    });
  }
  const pots = draw.pots?.map((pot) => pot.map((id) => replacedBy.get(id) ?? id));
  return {
    hosts: draw.hosts.filter((id) => state.nationalTeams?.[id]?.active),
    ...(pots ? { pots } : {}),
    groups,
  };
}

/** Reveals hosts and groups before any summer fixtures exist. Idempotent. */
export function revealSummerTournamentDraws(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  ensureSummerTournamentHosts(state, season);
  const summerYear = season.year + 1;
  season.tournamentDraws = season.tournamentDraws ?? {};
  season.tournamentHosts = season.tournamentHosts ?? {};

  for (const spec of getSummerTournamentsForYear(summerYear)) {
    if (!isDrawnTournament(spec.competitionId)) continue;
    if (!state.competitions[spec.competitionId]) continue;
    if (season.tournamentDraws[spec.competitionId]) continue;
    if (spec.kind === 'world_cup' && !isWorldCupQualificationComplete(state, season)) continue;

    let participants: NationalTeamId[];
    let hosts: NationalTeamId[];
    if (spec.kind === 'u20_world_cup') {
      const resolved = resolveU20WorldCupParticipants(state, summerYear, rng);
      participants = resolved.participants;
      if (participants.length < 4) continue;
      hosts = resolved.hostIds.filter((id) => participants.includes(id));
    } else {
      if (spec.kind === 'world_cup') {
        hosts = getWorldCupHostIds(state).filter((id) => state.nationalTeams?.[id]?.active);
        if (hosts.length === 0) {
          hosts = selectWorldCupHosts(state, summerYear, rng)
            .filter((id) => state.nationalTeams?.[id]?.active);
        }
        participants = selectParticipants(state, season, spec);
        if (participants.length < 4) continue;
        const hostSet = new Set(hosts);
        participants = [...hosts, ...participants.filter((id) => !hostSet.has(id))]
          .slice(0, participants.length);
        hosts = hosts.filter((id) => participants.includes(id));
      } else {
        participants = selectParticipants(state, season, spec);
        if (participants.length < 4) continue;
        hosts = getSummerTournamentHostIds(state, season, spec);
      }
    }

    const { groups, pots } = buildGroups(
      state,
      participants,
      spec.groupSize,
      spec.kind === 'u20_world_cup',
      spec.kind === 'world_cup',
      rng,
      hosts,
      true,
    );
    season.tournamentDraws[spec.competitionId] = { hosts, pots, groups };
    season.tournamentHosts[spec.competitionId] = hosts;
  }
}

function buildArabCupGroups(
  state: GameState,
  finalists: NationalTeamId[],
  hosts: readonly NationalTeamId[],
  championId: NationalTeamId | null,
  rng: Rng,
): BuiltDraw {
  if (finalists.length !== 16) {
    return buildGroups(state, finalists, 4, false, false, rng, hosts, true);
  }
  const groupKeys = ['A', 'B', 'C', 'D'];
  const groups: Record<string, NationalTeamId[]> = Object.fromEntries(
    groupKeys.map((k) => [k, [] as NationalTeamId[]]),
  );
  const rankOf = (id: NationalTeamId) => state.nationalTeams?.[id]?.fifaRank ?? 211;
  const hostId = hosts.find((id) => finalists.includes(id)) ?? null;
  const champ = championId && championId !== hostId && finalists.includes(championId) ? championId : null;
  const remaining = finalists
    .filter((id) => id !== hostId && id !== champ)
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b));

  const pot1RestNeeded = Math.max(0, 4 - (hostId ? 1 : 0) - (champ ? 1 : 0));
  const pot1Rest = remaining.slice(0, pot1RestNeeded);
  const pot1 = [...(hostId ? [hostId] : []), ...(champ ? [champ] : []), ...pot1Rest];
  const pot2 = remaining.slice(pot1RestNeeded, pot1RestNeeded + 4);
  const pot3 = remaining.slice(pot1RestNeeded + 4, pot1RestNeeded + 8);
  const pot4 = remaining.slice(pot1RestNeeded + 8, pot1RestNeeded + 12);
  const pots = [pot1, pot2, pot3, pot4].filter((p) => p.length > 0);

  if (hostId) {
    groups.A.push(hostId);
  }
  const pot1DrawPool = rng.shuffle([...(champ ? [champ] : []), ...pot1Rest]);
  const pot1Start = hostId ? 1 : 0;
  for (let i = 0; i < pot1DrawPool.length && pot1Start + i < groupKeys.length; i += 1) {
    groups[groupKeys[pot1Start + i]].push(pot1DrawPool[i]);
  }
  for (const pot of [pot2, pot3, pot4]) {
    const shuffled = rng.shuffle(pot);
    for (let i = 0; i < shuffled.length && i < groupKeys.length; i += 1) {
      groups[groupKeys[i]].push(shuffled[i]);
    }
  }
  randomizeNonPot1Slots(groups, rng);
  return { groups, pots };
}

function scheduleGroupStageForSpec(
  state: GameState,
  season: Season,
  spec: TournamentSpec,
  participants: NationalTeamId[],
  groups: Record<string, NationalTeamId[]>,
  pots: NationalTeamId[][] | undefined,
  hosts: NationalTeamId[],
  mode: TournamentScheduleMode,
  startWeek: number,
  rng: Rng,
  storedDraw?: TournamentDraw,
): void {
  const isDrawn = isDrawnTournament(spec.competitionId);
  if (isDrawn || spec.kind === 'u20_world_cup' || mode === 'midseason') {
    season.tournamentHosts = season.tournamentHosts ?? {};
    season.tournamentHosts[spec.competitionId] = hosts;
  }
  if (isDrawn && !storedDraw) {
    season.tournamentDraws = season.tournamentDraws ?? {};
    season.tournamentDraws[spec.competitionId] = { hosts, ...(pots ? { pots } : {}), groups };
  }
  season.competitionClubs[spec.competitionId] = participants;
  season.continentalStages[spec.competitionId] = 'group_stage';
  season.standings[spec.competitionId] = Object.entries(groups).flatMap(([groupName, members]) =>
    members.map((id) => createStanding(spec.competitionId, id, groupName)),
  );

  const isNeutral = !spec.twoLeggedKnockout;
  const isArabCupMidseason = mode === 'midseason' && spec.competitionId === ARAB_CUP_COMPETITION_ID;
  const hostingSpec = getHostingRequirementSpec(spec.competitionId);
  const poolOptions = getVenuePoolOptionsForCompetition(spec.competitionId);
  let groupFixtureIndex = 0;

  for (const [groupName, members] of Object.entries(groups)) {
    const rounds = (isDrawn ? generateFixedSlotGroupRounds(members) : null) ?? singleRoundRobin(members, rng);
    const compactIntoThreeWeeks = spec.groupSize === 5 && rounds.length > 3;

    for (let r = 0; r < rounds.length; r += 1) {
      let week: number;
      let date: string;
      if (mode === 'summer') {
        const offWeek = compactIntoThreeWeeks ? Math.floor(r / 2) + 1 : r + 1;
        const matchday: 1 | 2 = compactIntoThreeWeeks ? ((r % 2 === 0 ? 1 : 2) as 1 | 2) : 1;
        week = SEASON_WEEKS + offWeek;
        date = getOffseasonDate(season.year, offWeek, matchday);
      } else {
        let weekOffset: number;
        let matchday: 1 | 2;
        if (isArabCupMidseason && rounds.length === 3) {
          // Compact Arab Cup group stage into 2 weeks: W18 MD1 & MD2, W19 MD3.
          weekOffset = r < 2 ? 0 : 1;
          matchday = r === 1 ? 2 : 1;
        } else if (compactIntoThreeWeeks) {
          weekOffset = Math.floor(r / 2);
          matchday = (r % 2 === 0 ? 1 : 2) as 1 | 2;
        } else {
          weekOffset = r;
          matchday = 1;
        }
        week = Math.min(SEASON_WEEKS, startWeek + weekOffset);
        date = getInternationalBreakDate(season.year, week, matchday);
      }

      for (let pairIdx = 0; pairIdx < rounds[r].length; pairIdx += 1) {
        const pair = rounds[r][pairIdx];
        const fixtureId = `fixture:${season.id}:${spec.competitionId}:${groupName}:r${r + 1}:${pair.homeClubId}:${pair.awayClubId}`;
        const isOpeningMatch = groupName === 'A' && r === 0 && pairIdx === 0;
        const venue = pickFixtureVenue(
          state,
          hosts,
          pair.homeClubId,
          pair.awayClubId,
          createRng(`${fixtureId}:venue`),
          {
            stage: 'group_stage',
            isOpeningMatch,
            fixtureIndex: groupFixtureIndex,
            poolOptions,
            marqueeMinCapacity: hostingSpec.marqueeMinCapacity,
            semiFinalMinCapacity: hostingSpec.semiFinalMinCapacity,
          },
        );
        groupFixtureIndex += 1;
        const fixture: Fixture = {
          id: fixtureId,
          seasonId: season.id,
          competitionId: spec.competitionId,
          week,
          round: r + 1,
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
          isInternational: true,
          isNeutralVenue: isNeutral,
          venueHostId: venue?.venueHostId,
          venueStadium: venue?.venueStadium,
          venueCity: venue?.venueCity,
        };
        season.fixtures.push(fixture);
      }
    }
  }
}

export function initializeSummerTournaments(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  ensureSummerTournamentHosts(state, season);
  const summerYear = season.year + 1;
  const specs = getSummerTournamentsForYear(summerYear);

  for (const spec of specs) {
    if (!state.competitions[spec.competitionId]) continue;
    // Skip if already initialized this season
    if (season.fixtures.some((f) => f.competitionId === spec.competitionId)) continue;
    if (spec.kind === 'world_cup' && !isWorldCupQualificationComplete(state, season)) continue;

    const isDrawn = isDrawnTournament(spec.competitionId);
    const storedDraw = season.tournamentDraws?.[spec.competitionId];
    let participants: NationalTeamId[];
    let groups: Record<string, NationalTeamId[]>;
    let pots: NationalTeamId[][] | undefined;
    let hosts: NationalTeamId[];

    if (storedDraw) {
      const drawTier: NationalTeamTier =
        spec.kind === 'u20_world_cup' || spec.kind === 'u20_continental' ? 'u20' : 'senior';
      const draw = revalidateDraw(state, storedDraw, drawTier);
      season.tournamentDraws![spec.competitionId] = draw;
      groups = draw.groups;
      pots = draw.pots;
      participants = Object.values(groups).flat();
      hosts = draw.hosts;
    } else {
      let u20HostIds: NationalTeamId[] = [];
      if (spec.kind === 'u20_world_cup') {
        const resolved = resolveU20WorldCupParticipants(state, summerYear, rng);
        participants = resolved.participants;
        u20HostIds = resolved.hostIds;
      } else if (spec.kind === 'world_cup') {
        const existingHosts = getWorldCupHostIds(state).filter((id) => state.nationalTeams?.[id]?.active);
        if (existingHosts.length === 0) {
          selectWorldCupHosts(state, summerYear, rng);
        }
        participants = selectParticipants(state, season, spec);
      } else {
        participants = selectParticipants(state, season, spec);
      }
      if (participants.length < 4) continue;

      if (spec.kind === 'u20_world_cup') {
        hosts = u20HostIds.filter((id) => participants.includes(id));
      } else if (!isDrawn) {
        hosts = getTournamentHostIds(state, season, spec);
      } else if (spec.kind === 'world_cup') {
        hosts = getWorldCupHostIds(state)
          .filter((id) => state.nationalTeams?.[id]?.active);
        if (hosts.length === 0) {
          hosts = selectWorldCupHosts(state, summerYear, rng)
            .filter((id) => state.nationalTeams?.[id]?.active);
        }
        const hostSet = new Set(hosts);
        participants = [...hosts, ...participants.filter((id) => !hostSet.has(id))]
          .slice(0, participants.length);
        hosts = hosts.filter((id) => participants.includes(id));
      } else {
        hosts = getTournamentHostIds(state, season, spec);
      }

      const built = buildGroups(
        state,
        participants,
        spec.groupSize,
        spec.kind === 'u20_world_cup',
        spec.kind === 'world_cup',
        rng,
        hosts,
        isDrawn,
      );
      groups = built.groups;
      pots = built.pots;
    }

    if (participants.length < 4) continue;
    scheduleGroupStageForSpec(state, season, spec, participants, groups, pots, hosts, 'summer', 1, rng, storedDraw);
  }

  buildRegionalAlternateSquadsForSeason(state, season);
}

function resolveArabCupEntrySplit(
  state: GameState,
  season: Season,
  activeArab: readonly NationalTeam[],
  hosts: readonly NationalTeamId[],
  targetTeams: number,
): {
  autoTeams: NationalTeamId[];
  playoffTeams: NationalTeamId[];
  playoffPairs: Array<[NationalTeamId, NationalTeamId]>;
} {
  const activeIds = activeArab.map((t) => t.id);
  const activeSet = new Set(activeIds);
  const champion = resolveArabCupDefendingChampion(state, season.year);

  const prioritized: NationalTeamId[] = [];
  const pushUnique = (id: NationalTeamId | null | undefined) => {
    if (id && activeSet.has(id) && !prioritized.includes(id)) prioritized.push(id);
  };
  for (const h of hosts) pushUnique(h);
  pushUnique(champion);
  for (const id of activeIds) pushUnique(id);

  if (prioritized.length <= targetTeams) {
    const scaled =
      prioritized.length >= 16 ? 16
        : prioritized.length >= 12 ? 12
          : prioritized.length >= 8 ? 8
            : prioritized.length >= 6 ? 6
              : 4;
    return { autoTeams: prioritized.slice(0, scaled), playoffTeams: [], playoffPairs: [] };
  }

  const playoffCount = Math.min(prioritized.length, 2 * (prioritized.length - targetTeams));
  const autoCount = prioritized.length - playoffCount;
  const autoTeams = prioritized.slice(0, autoCount);
  const autoSet = new Set(autoTeams);
  // Keep play-off entrants sorted strictly by FIFA rank ascending for seeded high-vs-low pairings.
  const playoffTeams = activeIds.filter((id) => !autoSet.has(id));
  const playoffPairs: Array<[NationalTeamId, NationalTeamId]> = [];
  const half = Math.floor(playoffTeams.length / 2);
  for (let i = 0; i < half; i += 1) {
    playoffPairs.push([playoffTeams[i], playoffTeams[playoffTeams.length - 1 - i]]);
  }
  return { autoTeams, playoffTeams, playoffPairs };
}

/**
 * Initializes mid-season regional tournaments (FIFA Arab Cup in Week 17 preliminary /
 * Week 18 direct, and AFF/WAFF/SAFF/EAFF/CAFA in Week 18) and builds disjoint alternate
 * squads for every participating nation. Idempotent per competition.
 */
export function initializeMidseasonTournaments(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): void {
  ensureMidseasonTournamentHosts(state, season);
  const specs = getMidseasonTournamentsForYear(season.year);
  if (specs.length === 0) return;

  let initializedAny = false;

  for (const spec of specs) {
    if (!state.competitions[spec.competitionId]) continue;
    if (season.fixtures.some((f) => f.competitionId === spec.competitionId)) continue;

    if (spec.hasPreliminaryPlayoff && spec.regionalZone) {
      const activeArab = activeArabSeniorTeams(state);
      if (activeArab.length < 4) continue;

      if (activeArab.length > spec.targetTeams) {
        if (week !== (spec.startWeek ?? 17)) continue;
        const hosts = getTournamentHostIds(state, season, spec);
        season.tournamentHosts = season.tournamentHosts ?? {};
        season.tournamentHosts[spec.competitionId] = hosts;
        const { autoTeams, playoffTeams, playoffPairs } = resolveArabCupEntrySplit(
          state,
          season,
          activeArab,
          hosts,
          spec.targetTeams,
        );
        season.competitionClubs[spec.competitionId] = [...autoTeams, ...playoffTeams];
        season.continentalStages[spec.competitionId] = 'preliminary';
        scheduleKnockoutRound(state, season, spec, 'preliminary', playoffPairs, week, false, 'midseason');
        initializedAny = true;
      } else {
        // <= 16 active Arab teams: skip preliminary and start directly at Week 18.
        if (week !== 18) continue;
        const hosts = getTournamentHostIds(state, season, spec);
        const { autoTeams } = resolveArabCupEntrySplit(state, season, activeArab, hosts, spec.targetTeams);
        if (autoTeams.length < 4) continue;
        const built = buildArabCupGroups(
          state,
          autoTeams,
          hosts,
          resolveArabCupDefendingChampion(state, season.year),
          rng,
        );
        scheduleGroupStageForSpec(
          state,
          season,
          spec,
          autoTeams,
          built.groups,
          built.pots,
          hosts,
          'midseason',
          week,
          rng,
        );
        initializedAny = true;
      }
      continue;
    }

    if (week !== (spec.startWeek ?? 18)) continue;
    const participants = selectParticipants(state, season, spec);
    if (participants.length < 4) continue;
    const hosts = getTournamentHostIds(state, season, spec);
    const built = buildGroups(state, participants, spec.groupSize, false, false, rng, hosts, false);
    scheduleGroupStageForSpec(
      state,
      season,
      spec,
      participants,
      built.groups,
      built.pots,
      hosts,
      'midseason',
      week,
      rng,
    );
    initializedAny = true;
  }

  if (initializedAny) {
    buildRegionalAlternateSquadsForSeason(state, season, getInternationalBreakDate(season.year, week, 1));
  }
}

/**
 * Builds disjoint alternate squads for national teams competing in regional cups
 * (FIFA Arab Cup, AFF, WAFF, SAFF, EAFF, CAFA). Keeps the primary first-choice
 * squad untouched on `nt.squadPlayerIds`.
 */
export function buildRegionalAlternateSquadsForSeason(
  state: GameState,
  season: Season,
  onDateOverride?: string,
): void {
  if (!state.nationalTeams) return;

  const regionalTeams = new Set<NationalTeamId>();
  for (const [compId, participants] of Object.entries(season.competitionClubs)) {
    if (state.competitions[compId]?.type !== 'international_regional') continue;
    for (const teamId of participants) {
      regionalTeams.add(teamId);
    }
  }
  if (regionalTeams.size === 0) return;

  const onDate = onDateOverride ?? `${season.year + 1}-06-01`;
  const eligibleBuckets = buildEligiblePlayerBuckets(state.players, 'senior', onDate);

  // Track players called up by any active U-20 team in an active summer tournament.
  const u20InSummer = new Set<NationalTeamId>();
  for (const [compId, participants] of Object.entries(season.competitionClubs)) {
    if (state.competitions[compId]?.type === 'international_u20') {
      for (const teamId of participants) u20InSummer.add(teamId);
    }
  }

  season.regionalAlternateSquads = season.regionalAlternateSquads ?? {};
  const claimedAlt = new Set<PlayerId>();
  for (const existingSquad of Object.values(season.regionalAlternateSquads)) {
    for (const pid of existingSquad) claimedAlt.add(pid);
  }

  const wcLineupsByTeam = new Map<NationalTeamId, Set<PlayerId>>();
  for (const matchId in season.matches) {
    const match = season.matches[matchId];
    if (match.competitionId !== 'competition:fifa-world-cup') continue;
    if (regionalTeams.has(match.homeClubId)) {
      let set = wcLineupsByTeam.get(match.homeClubId);
      if (!set) {
        set = new Set<PlayerId>();
        wcLineupsByTeam.set(match.homeClubId, set);
      }
      for (const pid of match.homeLineup.starters) set.add(pid);
      for (const pid of match.homeLineup.bench) set.add(pid);
    }
    if (regionalTeams.has(match.awayClubId)) {
      let set = wcLineupsByTeam.get(match.awayClubId);
      if (!set) {
        set = new Set<PlayerId>();
        wcLineupsByTeam.set(match.awayClubId, set);
      }
      for (const pid of match.awayLineup.starters) set.add(pid);
      for (const pid of match.awayLineup.bench) set.add(pid);
    }
  }

  for (const teamId of [...regionalTeams].sort()) {
    if ((season.regionalAlternateSquads[teamId]?.length ?? 0) > 0) continue;
    const nt = state.nationalTeams[teamId];
    if (!nt?.active) continue;

    // Hard exclusion: never reuse any primary squad player (starters, bench, or reserves)
    // or any player called up by another country.
    const hardExcluded = new Set<PlayerId>(nt.squadPlayerIds);
    const wcLineups = wcLineupsByTeam.get(teamId);
    if (wcLineups) {
      for (const pid of wcLineups) hardExcluded.add(pid);
    }
    for (const pid of claimedAlt) hardExcluded.add(pid);
    for (const other of Object.values(state.nationalTeams)) {
      if (!other.active || other.countryId === nt.countryId) continue;
      for (const pid of other.squadPlayerIds) hardExcluded.add(pid);
    }

    const ownU20Id = nationalTeamIdFor(nt.countryId, 'u20');
    const ownU20 = state.nationalTeams[ownU20Id];
    const softExcluded = new Set<PlayerId>(hardExcluded);
    if (ownU20?.active && u20InSummer.has(ownU20Id)) {
      for (const pid of ownU20.squadPlayerIds) softExcluded.add(pid);
    }

    const pool = eligibleBuckets.get(nt.countryId) ?? [];
    const regionalCoach =
      (nt.assistantCoachId ? state.staff?.[nt.assistantCoachId] : undefined)
      ?? (nt.headCoachId ? state.staff?.[nt.headCoachId] : undefined);
    const context = { tier: 'senior' as const, coachYouth: regionalCoach?.attributes.youth, onDate };

    let squad = selectNationalSquad(pool, STANDARD_NT_SQUAD, softExcluded, context);
    const hasGk = squad.some((id) => state.players[id]?.position === 'GK');
    if (squad.length < 18 || !hasGk) {
      // Allow calling up own U-20 players when non-U20 reserves are thin, while still keeping primary squad disjoint.
      squad = selectNationalSquad(pool, STANDARD_NT_SQUAD, hardExcluded, context);
    }

    if (squad.length > 0) {
      season.regionalAlternateSquads[teamId] = squad;
      for (const pid of squad) claimedAlt.add(pid);
    }
  }
}

function getTieWinnerAndLoser(
  season: Season,
  fixtures: Fixture[],
): { winner: NationalTeamId; loser: NationalTeamId } | null {
  if (fixtures.length === 0 || fixtures.some((f) => f.status !== 'completed')) return null;

  if (fixtures.length === 1) {
    const f = fixtures[0];
    const match = f.matchId ? season.matches[f.matchId] : undefined;
    const hScore = f.homeScore ?? 0;
    const aScore = f.awayScore ?? 0;
    if (hScore > aScore) return { winner: f.homeClubId, loser: f.awayClubId };
    if (aScore > hScore) return { winner: f.awayClubId, loser: f.homeClubId };
    if ((match?.homePenaltyScore ?? 0) >= (match?.awayPenaltyScore ?? 0)) {
      return { winner: f.homeClubId, loser: f.awayClubId };
    }
    return { winner: f.awayClubId, loser: f.homeClubId };
  }

  // Two-legged tie
  const leg1 = fixtures.find((f) => f.leg === 1) ?? fixtures[0];
  const leg2 = fixtures.find((f) => f.leg === 2) ?? fixtures[1];
  const teamA = leg1.homeClubId;
  const teamB = leg1.awayClubId;
  const aggA = (leg1.homeScore ?? 0) + (leg2.awayScore ?? 0);
  const aggB = (leg1.awayScore ?? 0) + (leg2.homeScore ?? 0);
  if (aggA > aggB) return { winner: teamA, loser: teamB };
  if (aggB > aggA) return { winner: teamB, loser: teamA };
  const m2 = leg2.matchId ? season.matches[leg2.matchId] : undefined;
  if ((m2?.homePenaltyScore ?? 0) > (m2?.awayPenaltyScore ?? 0)) {
    return { winner: leg2.homeClubId, loser: leg2.awayClubId };
  }
  return { winner: leg2.awayClubId, loser: leg2.homeClubId };
}

function scheduleKnockoutRound(
  state: GameState,
  season: Season,
  spec: TournamentSpec,
  stage: FixtureStage,
  pairs: Array<[NationalTeamId, NationalTeamId]>,
  targetWeek: number,
  twoLegged: boolean,
  mode: TournamentScheduleMode = 'summer',
): void {
  const week1 = mode === 'summer'
    ? SEASON_WEEKS + Math.min(8, targetWeek)
    : Math.min(SEASON_WEEKS, targetWeek);
  const date1 = mode === 'summer'
    ? getOffseasonDate(season.year, Math.min(8, targetWeek), 1)
    : getInternationalBreakDate(season.year, week1, 1);
  const hosts = season.tournamentHosts?.[spec.competitionId] ?? [];
  const hostingSpec = getHostingRequirementSpec(spec.competitionId);
  const poolOptions = getVenuePoolOptionsForCompetition(spec.competitionId);

  for (let i = 0; i < pairs.length; i += 1) {
    const [home, away] = pairs[i];
    const id1 = `fixture:${season.id}:${spec.competitionId}:${stage}:t${i + 1}:l1:${home}:${away}`;
    const venue = pickFixtureVenue(state, hosts, home, away, createRng(`${id1}:venue`), {
      stage,
      fixtureIndex: i,
      poolOptions,
      marqueeMinCapacity: hostingSpec.marqueeMinCapacity,
      semiFinalMinCapacity: hostingSpec.semiFinalMinCapacity,
    });
    if (!season.fixtures.some((f) => f.id === id1)) {
      season.fixtures.push({
        id: id1,
        seasonId: season.id,
        competitionId: spec.competitionId,
        week: week1,
        round: i + 1,
        date: date1,
        homeClubId: home,
        awayClubId: away,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage,
        leg: twoLegged ? 1 : null,
        isInternational: true,
        isNeutralVenue: !twoLegged,
        venueHostId: venue?.venueHostId,
        venueStadium: venue?.venueStadium,
        venueCity: venue?.venueCity,
      });
    }

    if (twoLegged) {
      const week2 = mode === 'summer'
        ? SEASON_WEEKS + Math.min(8, targetWeek + 1)
        : Math.min(SEASON_WEEKS, targetWeek + 1);
      const date2 = mode === 'summer'
        ? getOffseasonDate(season.year, Math.min(8, targetWeek + 1), 1)
        : getInternationalBreakDate(season.year, week2, 1);
      const id2 = `fixture:${season.id}:${spec.competitionId}:${stage}:t${i + 1}:l2:${away}:${home}`;
      if (!season.fixtures.some((f) => f.id === id2)) {
        season.fixtures.push({
          id: id2,
          seasonId: season.id,
          competitionId: spec.competitionId,
          week: week2,
          round: i + 1,
          date: date2,
          homeClubId: away,
          awayClubId: home,
          status: 'scheduled',
          homeScore: null,
          awayScore: null,
          matchId: null,
          stage,
          leg: 2,
          isInternational: true,
          isNeutralVenue: false,
          venueHostId: venue?.venueHostId,
          venueStadium: venue?.venueStadium,
          venueCity: venue?.venueCity,
        });
      }
    }
  }
}

function recordHonor(
  state: GameState,
  season: Season,
  competitionId: CompetitionId,
  teamId: NationalTeamId,
  placement: 'winner' | 'runner_up' | 'third_place',
  year = season.year + 1,
): void {
  const team = state.nationalTeams?.[teamId];
  const comp = state.competitions[competitionId];
  if (!team || !comp) return;
  const already = team.honors.some(
    (h) => h.seasonId === season.id && h.competitionId === competitionId && h.placement === placement,
  );
  if (!already) {
    team.honors.push({
      seasonId: season.id,
      year,
      competitionId,
      competitionName: comp.name,
      placement,
    });
  }
}

function ensureInternationalCycleForRecord(state: GameState, referenceYear: number) {
  if (!state.internationalCycle) {
    state.internationalCycle = {
      targetWorldCupYear: referenceYear + ((2 - (referenceYear % 4) + 4) % 4),
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: -1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
      u20Qualifiers: {},
    };
  }
  return state.internationalCycle;
}

function advanceTournamentStagesForSpecs(
  state: GameState,
  season: Season,
  specs: readonly TournamentSpec[],
  nextWeek: number,
  rng: Rng,
  mode: TournamentScheduleMode,
): void {
  const editionYear = mode === 'midseason' ? season.year : season.year + 1;

  for (const spec of specs) {
    const compId = spec.competitionId;
    const currentStage = season.continentalStages[compId];
    if (!currentStage || currentStage === 'complete') continue;

    const compFixtures = season.fixtures.filter((f) => f.competitionId === compId);
    const stageFixtures = compFixtures.filter((f) => f.stage === currentStage);
    if (stageFixtures.length === 0 || stageFixtures.some((f) => f.status !== 'completed')) {
      continue;
    }

    if (currentStage === 'preliminary') {
      const tiesByRound = new Map<number, Fixture[]>();
      for (const f of stageFixtures) {
        const list = tiesByRound.get(f.round) ?? [];
        list.push(f);
        tiesByRound.set(f.round, list);
      }
      const sortedRounds = [...tiesByRound.keys()].sort((a, b) => a - b);
      const results = sortedRounds
        .map((r) => getTieWinnerAndLoser(season, tiesByRound.get(r)!))
        .filter((x): x is { winner: NationalTeamId; loser: NationalTeamId } => x !== null);
      if (results.length !== sortedRounds.length) continue;

      const prelimParticipants = new Set<NationalTeamId>(
        stageFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]),
      );
      const registered = season.competitionClubs[compId] ?? [];
      const autoTeams = registered.filter(
        (id) => !prelimParticipants.has(id) && state.nationalTeams?.[id]?.active,
      );
      const winners = results.map((r) => r.winner);
      const finalists = [...new Set([...autoTeams, ...winners])].slice(0, spec.targetTeams);
      if (finalists.length < 4) {
        season.continentalStages[compId] = 'complete';
        continue;
      }

      const hosts = (season.tournamentHosts?.[compId] ?? getTournamentHostIds(state, season, spec))
        .filter((id) => finalists.includes(id));
      const champion = compId === ARAB_CUP_COMPETITION_ID
        ? resolveArabCupDefendingChampion(state, season.year)
        : null;
      const built = compId === ARAB_CUP_COMPETITION_ID
        ? buildArabCupGroups(state, finalists, hosts, champion, rng)
        : buildGroups(state, finalists, spec.groupSize, false, false, rng, hosts, isDrawnTournament(compId));

      scheduleGroupStageForSpec(
        state,
        season,
        spec,
        finalists,
        built.groups,
        built.pots,
        hosts,
        mode,
        nextWeek,
        rng,
      );
      continue;
    }

    if (currentStage === 'group_stage') {
      const standings = season.standings[compId] ?? [];
      const byGroup = new Map<string, Standing[]>();
      for (const row of standings) {
        const g = row.group ?? 'A';
        const list = byGroup.get(g) ?? [];
        list.push(row);
        byGroup.set(g, list);
      }
      const groupNames = [...byGroup.keys()].sort();
      const sortedGroups = groupNames.map((g) => sortStandings(byGroup.get(g)!));

      // Round-robin-only regional cup (e.g. EAFF E-1)
      if (spec.roundRobinOnly) {
        const table = sortedGroups[0] ?? [];
        if (table[0]) recordHonor(state, season, compId, table[0].clubId, 'winner', editionYear);
        if (table[1]) recordHonor(state, season, compId, table[1].clubId, 'runner_up', editionYear);
        if (table[2]) recordHonor(state, season, compId, table[2].clubId, 'third_place', editionYear);
        if (table[0]) {
          ensureInternationalCycleForRecord(state, season.year + 1).completedTournaments[`${compId}:${editionYear}`] = table[0].clubId;
        }
        season.continentalStages[compId] = 'complete';
        continue;
      }

      const numGroups = sortedGroups.length;
      if (numGroups === 12) {
        // 48-team FIFA U-20 World Cup: top 2 per group (24) + 8 best 3rd-place teams -> Round of 32
        const qualifiedThirds = getBestRankedTierRows(standings, 2, 8)
          .filter((r) => r.qualified)
          .map((r) => ({ group: r.group, teamId: r.clubId }));
        const pairs = build48TeamBracket(sortedGroups, qualifiedThirds);
        scheduleKnockoutRound(state, season, spec, 'round_of_32', pairs, nextWeek, false, mode);
        season.continentalStages[compId] = 'round_of_32';
      } else if (numGroups === 8) {
        // 32-team World Cup: 8 group winners vs 8 runners-up -> R16 (opposite halves)
        const pairs = buildWorldCup32Bracket(sortedGroups);
        scheduleKnockoutRound(state, season, spec, 'round_of_16', pairs, nextWeek, false, mode);
        season.continentalStages[compId] = 'round_of_16';
      } else if (numGroups === 6) {
        // 24-team Euro / Asian Cup / AFCON / FIFA U-20 World Cup:
        // top 2 per group (12) + 4 best 3rd-place teams -> R16 (UEFA Euro opposite-half bracket)
        const qualifiedThirds = getBestRankedTierRows(standings, 2, 4)
          .filter((r) => r.qualified)
          .map((r) => ({ group: r.group, teamId: r.clubId }));
        const pairs = build24TeamBracket(sortedGroups, qualifiedThirds);
        scheduleKnockoutRound(state, season, spec, 'round_of_16', pairs, nextWeek, false, mode);
        season.continentalStages[compId] = 'round_of_16';
      } else if (numGroups === 4) {
        // 16-team Gold Cup / FIFA Arab Cup / U-20 AFC (4 groups of 4): top 2 -> QF (opposite halves)
        const pairs = build16TeamBracket(sortedGroups);
        scheduleKnockoutRound(state, season, spec, 'quarter_final', pairs, nextWeek, false, mode);
        season.continentalStages[compId] = 'quarter_final';
      } else if (numGroups === 3) {
        // 12-team WAFF / U-20 CAF & CONCACAF: 3 winners + best runner-up -> SF (no same-group SF)
        const bestRunnerRow = sortStandings(sortedGroups.map((g) => g[1]).filter(Boolean))[0];
        if (bestRunnerRow) {
          const pairs = build12TeamBracket(sortedGroups, {
            group: bestRunnerRow.group ?? 'A',
            teamId: bestRunnerRow.clubId,
          });
          scheduleKnockoutRound(state, season, spec, 'semi_final', pairs, nextWeek, Boolean(spec.twoLeggedKnockout), mode);
          season.continentalStages[compId] = 'semi_final';
        }
      } else if (numGroups === 2) {
        const groupSize = sortedGroups[0].length;
        if (groupSize <= 3) {
          // 6-team CAFA: winners play Final, runners-up play 3rd place
          scheduleKnockoutRound(state, season, spec, 'final', [[sortedGroups[0][0].clubId, sortedGroups[1][0].clubId]], nextWeek, false, mode);
          if (spec.hasThirdPlace && sortedGroups[0][1] && sortedGroups[1][1]) {
            scheduleKnockoutRound(state, season, spec, 'third_place', [[sortedGroups[0][1].clubId, sortedGroups[1][1].clubId]], nextWeek, false, mode);
          }
          season.continentalStages[compId] = 'final';
        } else {
          // 8-team OFC/SAFF, 10-team Copa América/AFF, or 12-team U20 (2 groups of 6): top 2 -> SF
          const pairs = build2GroupBracket(sortedGroups);
          scheduleKnockoutRound(state, season, spec, 'semi_final', pairs, nextWeek, Boolean(spec.twoLeggedKnockout), mode);
          season.continentalStages[compId] = 'semi_final';
        }
      } else {
        // Single group (e.g., 6-team sparse U20): top 2 -> Final
        const table = sortedGroups[0] ?? [];
        if (table.length >= 2) {
          scheduleKnockoutRound(state, season, spec, 'final', [[table[0].clubId, table[1].clubId]], nextWeek, false, mode);
          season.continentalStages[compId] = 'final';
        } else {
          season.continentalStages[compId] = 'complete';
        }
      }
      continue;
    }

    // Group ties by `round`
    const tiesByRound = new Map<number, Fixture[]>();
    for (const f of stageFixtures) {
      const list = tiesByRound.get(f.round) ?? [];
      list.push(f);
      tiesByRound.set(f.round, list);
    }
    const sortedRounds = [...tiesByRound.keys()].sort((a, b) => a - b);
    const results = sortedRounds
      .map((r) => getTieWinnerAndLoser(season, tiesByRound.get(r)!))
      .filter((x): x is { winner: NationalTeamId; loser: NationalTeamId } => x !== null);

    if (results.length !== sortedRounds.length) continue;

    if (currentStage === 'round_of_32') {
      const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
      for (let i = 0; i + 1 < results.length; i += 2) {
        pairs.push([results[i].winner, results[i + 1].winner]);
      }
      scheduleKnockoutRound(state, season, spec, 'round_of_16', pairs, nextWeek, false, mode);
      season.continentalStages[compId] = 'round_of_16';
    } else if (currentStage === 'round_of_16') {
      const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
      for (let i = 0; i + 1 < results.length; i += 2) {
        pairs.push([results[i].winner, results[i + 1].winner]);
      }
      scheduleKnockoutRound(state, season, spec, 'quarter_final', pairs, nextWeek, false, mode);
      season.continentalStages[compId] = 'quarter_final';
    } else if (currentStage === 'quarter_final') {
      const pairs: Array<[NationalTeamId, NationalTeamId]> = [];
      for (let i = 0; i + 1 < results.length; i += 2) {
        pairs.push([results[i].winner, results[i + 1].winner]);
      }
      scheduleKnockoutRound(state, season, spec, 'semi_final', pairs, nextWeek, Boolean(spec.twoLeggedKnockout), mode);
      season.continentalStages[compId] = 'semi_final';
    } else if (currentStage === 'semi_final') {
      if (results.length >= 2) {
        scheduleKnockoutRound(
          state,
          season,
          spec,
          'final',
          [[results[0].winner, results[1].winner]],
          nextWeek,
          Boolean(spec.twoLeggedKnockout),
          mode,
        );
        if (spec.hasThirdPlace) {
          scheduleKnockoutRound(
            state,
            season,
            spec,
            'third_place',
            [[results[0].loser, results[1].loser]],
            nextWeek,
            false,
            mode,
          );
        }
        season.continentalStages[compId] = 'final';
      }
    } else if (currentStage === 'final') {
      if (results[0]) {
        recordHonor(state, season, compId, results[0].winner, 'winner', editionYear);
        recordHonor(state, season, compId, results[0].loser, 'runner_up', editionYear);
        ensureInternationalCycleForRecord(state, season.year + 1).completedTournaments[`${compId}:${editionYear}`] = results[0].winner;
      }
      const thirdFix = compFixtures.filter((f) => f.stage === 'third_place');
      const thirdRes = getTieWinnerAndLoser(season, thirdFix);
      if (thirdRes) {
        recordHonor(state, season, compId, thirdRes.winner, 'third_place', editionYear);
      }

      if (spec.kind === 'u20_continental' && spec.confederation) {
        const summerYear = season.year + 1;
        const ordered: NationalTeamId[] = [];
        const addUnique = (id?: NationalTeamId) => {
          if (id && !ordered.includes(id)) ordered.push(id);
        };
        addUnique(results[0]?.winner);
        addUnique(results[0]?.loser);
        addUnique(thirdRes?.winner);
        addUnique(thirdRes?.loser);

        // Rank quarter-final losers ahead of group-stage exits using group-stage record.
        const qfFixtures = compFixtures.filter((f) => f.stage === 'quarter_final');
        if (qfFixtures.length > 0) {
          const qfByRound = new Map<number, Fixture[]>();
          for (const f of qfFixtures) {
            qfByRound.set(f.round, [...(qfByRound.get(f.round) ?? []), f]);
          }
          const qfLoserIds = new Set<NationalTeamId>();
          for (const tieFixtures of qfByRound.values()) {
            const res = getTieWinnerAndLoser(season, tieFixtures);
            if (res) qfLoserIds.add(res.loser);
          }
          const qfLoserRows = (season.standings[compId] ?? []).filter((row) => qfLoserIds.has(row.clubId));
          for (const row of sortCrossGroupStandings(qfLoserRows)) {
            addUnique(row.clubId);
          }
        }

        const groupStageFixtures = compFixtures.filter((f) => f.stage === 'group_stage');
        for (const id of rankTeamsByGroupTier(season.standings[compId] ?? [], groupStageFixtures)) {
          addUnique(id);
        }
        const cycle = ensureInternationalCycleForRecord(state, summerYear);
        cycle.u20Qualifiers = cycle.u20Qualifiers ?? {};
        cycle.u20Qualifiers[`${spec.confederation}:${summerYear + 1}`] = ordered;
      }

      season.continentalStages[compId] = 'complete';
    }
  }
}

export function advanceSummerTournamentStages(
  state: GameState,
  season: Season,
  completedOffseasonWeek: number,
  rng: Rng,
): void {
  const summerYear = season.year + 1;
  const specs = getSummerTournamentsForYear(summerYear);
  const nextOffWeek = Math.min(8, completedOffseasonWeek + 1);
  advanceTournamentStagesForSpecs(state, season, specs, nextOffWeek, rng, 'summer');
}

export function advanceMidseasonTournamentStages(
  state: GameState,
  season: Season,
  completedWeek: number,
  rng: Rng,
): void {
  const specs = getMidseasonTournamentsForYear(season.year);
  if (specs.length === 0) return;
  const nextWeek = Math.min(SEASON_WEEKS, completedWeek + 1);
  advanceTournamentStagesForSpecs(state, season, specs, nextWeek, rng, 'midseason');
}
