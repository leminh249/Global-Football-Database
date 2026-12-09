import { INTERNATIONAL_BREAK_WEEKS, SANCTIONED_COUNTRIES } from '../../domain/constants';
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
} from '../../domain/types';
import { createRng, type Rng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';
import { generateRoundRobin } from '../schedule/roundRobin';
import {
  getSummerTournamentsForYear,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20_WORLD_CUP_SLOTS,
  U20Q_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import {
  buildFootballInfraIndex,
  computeFootballDevelopmentScore,
  selectQualifiedTournamentHosts,
  type FootballInfraIndex,
} from './hosting';
import { rankTeamsByGroupTier } from './crossGroup';

export { buildFootballInfraIndex, computeFootballDevelopmentScore, type FootballInfraIndex };

const CONFEDERATIONS: readonly Confederation[] = [
  'UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC',
];

const GROUP_LETTERS = 'ABCDEFGHIJKLMNOP';

const U20Q_CONFEDERATION_BY_COMPETITION = Object.fromEntries(
  Object.entries(U20Q_COMPETITION_BY_CONFEDERATION).map(([conf, compId]) => [compId, conf as Confederation]),
) as Record<CompetitionId, Confederation>;

export function isU20QualifierCompetition(competitionId: CompetitionId): boolean {
  return Boolean(U20Q_CONFEDERATION_BY_COMPETITION[competitionId]);
}

/**
 * In worlds starting on an odd-summer U-20 World Cup season (2022/23 -> Summer 2023),
 * no prior even-summer U-20 continental championships occurred, so the 6 `u20q-*`
 * competitions qualify teams directly for the 48-team FIFA U-20 World Cup.
 */
export function isInauguralU20WcQualifierSeason(state: GameState, season: Season): boolean {
  const startYear = state.seasons[0]?.year ?? season.year;
  return (season.year + 1) % 2 === 1 && season.year <= 2022 && season.year === startYear;
}

function getInauguralU20WcConfHosts(
  state: GameState,
  season: Season,
  conf: Confederation,
): NationalTeamId[] {
  return (season.tournamentHosts?.['competition:fifa-u20-world-cup'] ?? []).filter(
    (id) => state.nationalTeams?.[id]?.active && state.countries[state.nationalTeams[id].countryId]?.confederation === conf,
  );
}

function getActiveU20ForConfederation(state: GameState, conf: Confederation): NationalTeam[] {
  if (!state.nationalTeams) return [];
  return Object.values(state.nationalTeams)
    .filter((t) =>
      t.tier === 'u20'
      && t.active
      && !SANCTIONED_COUNTRIES.has(t.countryId)
      && state.countries[t.countryId]?.confederation === conf,
    )
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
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

function partitionSeededGroups(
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
  for (let offset = 0; offset < teams.length; offset += count) {
    const pot = rng.shuffle(teams.slice(offset, offset + count));
    const targets = pot.length === count ? groupIndices : rng.shuffle(groupIndices);
    for (let i = 0; i < pot.length; i += 1) {
      groups[GROUP_LETTERS[targets[i]]].push(pot[i]);
    }
  }
  return groups;
}

function ensureCycleU20Map(state: GameState, summerYear: number): InternationalCycleState {
  if (!state.internationalCycle) {
    const rem = ((summerYear % 4) + 4) % 4;
    const offset = (2 - rem + 4) % 4;
    state.internationalCycle = {
      targetWorldCupYear: summerYear + offset,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: -1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
      u20Qualifiers: {},
      u20ContinentalQualifiers: {},
    };
  }
  state.internationalCycle.u20ContinentalQualifiers =
    state.internationalCycle.u20ContinentalQualifiers ?? {};
  return state.internationalCycle;
}

function getContinentalTargetTeams(conf: Confederation, evenSummerYear: number): number {
  const spec = getSummerTournamentsForYear(evenSummerYear).find(
    (s) => s.kind === 'u20_continental' && s.confederation === conf,
  );
  return spec?.targetTeams ?? 8;
}

export function pickWeightedU20Hosts(
  candidates: readonly { team: NationalTeam; score: number }[],
  count: number,
  rng: Rng,
): NationalTeamId[] {
  const pool = [...candidates];
  const picked: NationalTeamId[] = [];
  const target = Math.min(count, pool.length);
  for (let i = 0; i < target; i += 1) {
    const chosen = rng.weighted(
      pool.map((entry) => ({ value: entry, weight: Math.max(1, entry.score) })),
    );
    picked.push(chosen.team.id);
    const idx = pool.indexOf(chosen);
    if (idx >= 0) pool.splice(idx, 1);
  }
  return picked;
}

/**
 * Picks active U-20 continental host nations using hosting eligibility criteria
 * (stadium capacity + football development + geographic co-host clustering).
 * For OFC when more teams exist than finals spots, keeps the bottom weakest teams
 * eligible for the preliminary qualifier instead of granting them host byes.
 */
export function selectContinentalU20Hosts(
  state: GameState,
  conf: Confederation,
  activeConfU20: readonly NationalTeam[],
  targetTeams: number,
  rng: Rng,
): NationalTeamId[] {
  if (activeConfU20.length === 0) return [];
  const sorted = [...activeConfU20].sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));

  let candidatePool = sorted;
  if (conf === 'OFC' && sorted.length > targetTeams) {
    const excess = sorted.length - targetTeams;
    const prelimCount = Math.min(sorted.length - 1, excess + 1);
    const nonPrelim = sorted.slice(0, Math.max(1, sorted.length - prelimCount));
    if (nonPrelim.length > 0) candidatePool = nonPrelim;
  }

  const maxHosts = Math.min(4, Math.max(1, Math.floor(targetTeams / 2)), candidatePool.length);
  const compId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
  return selectQualifiedTournamentHosts(state, compId, candidatePool, rng, { maxHosts });
}

export function getU20QualifierTargetSlots(
  state: GameState,
  season: Season,
  conf: Confederation,
): number {
  const summerYear = season.year + 1;
  if (isInauguralU20WcQualifierSeason(state, season)) {
    const hosts = getInauguralU20WcConfHosts(state, season, conf);
    return Math.max(0, U20_WORLD_CUP_SLOTS[conf] - hosts.length);
  }
  if (summerYear % 2 !== 0) return 0;
  const targetTeams = getContinentalTargetTeams(conf, summerYear);
  const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
  const hosts = season.tournamentHosts?.[finalsCompId] ?? [];
  return Math.max(0, targetTeams - hosts.length);
}

function getBreakSlots(): Array<{ week: number; matchday: 1 | 2 }> {
  const slots: Array<{ week: number; matchday: 1 | 2 }> = [];
  for (const w of INTERNATIONAL_BREAK_WEEKS) {
    slots.push({ week: w, matchday: 1 }, { week: w, matchday: 2 });
  }
  return slots;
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

export function initializeU20QualifiersForSeason(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  const summerYear = season.year + 1;
  const inaugural = isInauguralU20WcQualifierSeason(state, season);
  if (summerYear % 2 !== 0 && !inaugural) return;
  if (!state.nationalTeams) return;
  // Mid-season pre-update saves past Week 4 skip initializing past-week U-20 qualifiers.
  if (season.phase !== 'regular' || season.currentWeek > 4) return;

  const cycle = ensureCycleU20Map(state, summerYear);
  cycle.u20Qualifiers = cycle.u20Qualifiers ?? {};
  season.tournamentHosts = season.tournamentHosts ?? {};
  const slots = getBreakSlots();
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

  for (const conf of CONFEDERATIONS) {
    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
    const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
    if (!state.competitions[qCompId]) continue;
    if (!inaugural && !state.competitions[finalsCompId]) continue;

    // Idempotent: skip if already scheduled or resolved for this season.
    const qualKey = `${conf}:${summerYear}`;
    const alreadyLocked = inaugural
      ? (cycle.u20Qualifiers?.[qualKey]?.length ?? 0) > 0
      : (cycle.u20ContinentalQualifiers?.[qualKey]?.length ?? 0) > 0;
    if (season.fixtures.some((f) => f.competitionId === qCompId) || alreadyLocked) {
      continue;
    }

    const activeConf = getActiveU20ForConfederation(state, conf);
    if (activeConf.length < 4) continue;

    const targetTeams = inaugural ? U20_WORLD_CUP_SLOTS[conf] : getContinentalTargetTeams(conf, summerYear);

    let hosts: NationalTeamId[];
    if (inaugural) {
      hosts = getInauguralU20WcConfHosts(state, season, conf);
    } else {
      hosts = season.tournamentHosts[finalsCompId]?.filter(
        (id) => state.nationalTeams?.[id]?.active && state.countries[state.nationalTeams[id].countryId]?.confederation === conf,
      ) ?? [];
      if (hosts.length === 0) {
        hosts = selectContinentalU20Hosts(
          state,
          conf,
          activeConf,
          targetTeams,
          createRng(`${state.seed}:${season.id}:${finalsCompId}:hosts`),
        );
        if (hosts.length > 0) season.tournamentHosts[finalsCompId] = hosts;
      }
    }

    const hostSet = new Set(hosts);
    const nonHosts = activeConf.filter((t) => !hostSet.has(t.id)).map((t) => t.id);
    const slotsNeeded = Math.max(0, targetTeams - hosts.length);

    if (nonHosts.length <= slotsNeeded) {
      const locked = [...hosts, ...nonHosts].slice(0, targetTeams);
      if (inaugural) cycle.u20Qualifiers![qualKey] = locked;
      else cycle.u20ContinentalQualifiers![qualKey] = locked;
      season.continentalStages[qCompId] = 'complete';
      continue;
    }

    // OFC continental finals: only the weakest excess teams contest the final berth; stronger teams receive direct byes.
    if (!inaugural && conf === 'OFC') {
      const excess = nonHosts.length - slotsNeeded;
      const prelimCount = excess + 1;
      const prelimTeams = nonHosts.slice(nonHosts.length - prelimCount);
      season.competitionClubs[qCompId] = prelimTeams;

      if (excess === 1 && prelimTeams.length === 2) {
        // 2 weakest teams play a 2-legged home & away play-off in Week 4.
        const [teamA, teamB] = prelimTeams;
        const week = INTERNATIONAL_BREAK_WEEKS[0];
        const leg1Id = `fixture:${season.id}:${qCompId}:playoff:t1:l1:${teamA}:${teamB}`;
        const leg2Id = `fixture:${season.id}:${qCompId}:playoff:t1:l2:${teamB}:${teamA}`;
        if (!existingFixtureIds.has(leg1Id)) {
          existingFixtureIds.add(leg1Id);
          season.fixtures.push({
            id: leg1Id,
            seasonId: season.id,
            competitionId: qCompId,
            week,
            round: 1,
            date: getInternationalBreakDate(season.year, week, 1),
            homeClubId: teamA,
            awayClubId: teamB,
            status: 'scheduled',
            homeScore: null,
            awayScore: null,
            matchId: null,
            stage: 'playoff',
            leg: 1,
            isInternational: true,
            isNeutralVenue: false,
          });
        }
        if (!existingFixtureIds.has(leg2Id)) {
          existingFixtureIds.add(leg2Id);
          season.fixtures.push({
            id: leg2Id,
            seasonId: season.id,
            competitionId: qCompId,
            week,
            round: 1,
            date: getInternationalBreakDate(season.year, week, 2),
            homeClubId: teamB,
            awayClubId: teamA,
            status: 'scheduled',
            homeScore: null,
            awayScore: null,
            matchId: null,
            stage: 'playoff',
            leg: 2,
            isInternational: true,
            isNeutralVenue: false,
          });
        }
        season.standings[qCompId] = [];
        season.continentalStages[qCompId] = 'playoff';
        continue;
      }

      // 3-4 weakest teams play a single round-robin preliminary group for 1 berth.
      season.standings[qCompId] = prelimTeams.map((id) => createEmptyStanding(qCompId, id, 'A'));
      season.continentalStages[qCompId] = 'group_stage';
      const doubleRounds = generateRoundRobin(prelimTeams, createRng(`${state.seed}:u20q:${summerYear}:${qCompId}:A`));
      const rounds = doubleRounds.slice(0, Math.ceil(doubleRounds.length / 2));
      for (let r = 0; r < rounds.length && r < slots.length; r += 1) {
        const slot = slots[r];
        const date = getInternationalBreakDate(season.year, slot.week, slot.matchday);
        for (const pair of rounds[r]) {
          const id = `fixture:${season.id}:${qCompId}:A:${r + 1}:${pair.homeClubId}:${pair.awayClubId}`;
          if (existingFixtureIds.has(id)) continue;
          existingFixtureIds.add(id);
          season.fixtures.push({
            id,
            seasonId: season.id,
            competitionId: qCompId,
            week: slot.week,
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
            group: 'A',
            isInternational: true,
            isNeutralVenue: false,
          });
        }
      }
      continue;
    }

    // UEFA, AFC, CAF, CONCACAF, CONMEBOL (and inaugural OFC): seeded pot groups, single round-robin (<= 5 matchdays).
    const groupCount = conf === 'CONMEBOL'
      ? Math.min(2, Math.max(1, Math.floor(nonHosts.length / 3)))
      : conf === 'OFC'
        ? Math.min(2, Math.max(1, Math.floor(nonHosts.length / 4)))
        : Math.min(10, Math.max(2, Math.ceil(nonHosts.length / 5)));
    const groups = partitionSeededGroups(
      nonHosts,
      groupCount,
      createRng(`${state.seed}:u20q-draw:${summerYear}:${qCompId}:${rng.int(0, 1_000_000)}`),
    );

    season.competitionClubs[qCompId] = Object.values(groups).flat();
    season.standings[qCompId] = Object.entries(groups).flatMap(([groupName, members]) =>
      members.map((id) => createEmptyStanding(qCompId, id, groupName)),
    );
    season.continentalStages[qCompId] = 'group_stage';

    for (const [groupName, members] of Object.entries(groups)) {
      if (members.length < 2) continue;
      const doubleRounds = generateRoundRobin(
        members,
        createRng(`${state.seed}:u20q:${summerYear}:${qCompId}:${groupName}`),
      );
      const rounds = doubleRounds.slice(0, Math.ceil(doubleRounds.length / 2));

      for (let r = 0; r < rounds.length && r < slots.length; r += 1) {
        const slot = slots[r];
        const date = getInternationalBreakDate(season.year, slot.week, slot.matchday);
        for (const pair of rounds[r]) {
          const id = `fixture:${season.id}:${qCompId}:${groupName}:${r + 1}:${pair.homeClubId}:${pair.awayClubId}`;
          if (existingFixtureIds.has(id)) continue;
          existingFixtureIds.add(id);
          season.fixtures.push({
            id,
            seasonId: season.id,
            competitionId: qCompId,
            week: slot.week,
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
            isNeutralVenue: false,
          });
        }
      }
    }
  }
}

export function advanceU20Qualifiers(
  state: GameState,
  season: Season,
  _completedWeek: number,
): void {
  const summerYear = season.year + 1;
  const inaugural = isInauguralU20WcQualifierSeason(state, season);
  if ((summerYear % 2 !== 0 && !inaugural) || !state.nationalTeams) return;

  const cycle = ensureCycleU20Map(state, summerYear);
  cycle.u20Qualifiers = cycle.u20Qualifiers ?? {};

  for (const conf of CONFEDERATIONS) {
    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
    const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
    const qualKey = `${conf}:${summerYear}`;
    const alreadyLocked = inaugural
      ? (cycle.u20Qualifiers?.[qualKey]?.length ?? 0) > 0
      : (cycle.u20ContinentalQualifiers?.[qualKey]?.length ?? 0) > 0;
    if (alreadyLocked) continue;

    const compFixtures = season.fixtures.filter((f) => f.competitionId === qCompId);
    if (compFixtures.length === 0) continue;
    if (compFixtures.some((f) => f.status !== 'completed')) continue;

    const targetTeams = inaugural ? U20_WORLD_CUP_SLOTS[conf] : getContinentalTargetTeams(conf, summerYear);
    const hosts = inaugural
      ? getInauguralU20WcConfHosts(state, season, conf)
      : (season.tournamentHosts?.[finalsCompId] ?? []).filter(
        (id) => state.nationalTeams?.[id]?.active,
      );
    const hostSet = new Set(hosts);
    const slotsNeeded = Math.max(0, targetTeams - hosts.length);

    if (!inaugural && conf === 'OFC') {
      const activeOfc = getActiveU20ForConfederation(state, 'OFC')
        .filter((t) => !hostSet.has(t.id))
        .map((t) => t.id);
      const prelimSet = new Set(season.competitionClubs[qCompId] ?? []);
      const directByes = activeOfc.filter((id) => !prelimSet.has(id));

      let prelimRanked: NationalTeamId[] = [];
      if (compFixtures.every((f) => f.stage === 'playoff')) {
        const winner = getTwoLeggedWinner(season, compFixtures);
        if (winner) prelimRanked = [winner];
      } else {
        const standings = season.standings[qCompId] ?? [];
        prelimRanked = rankTeamsByGroupTier(standings, compFixtures);
      }

      const prelimEarnedCount = Math.max(1, slotsNeeded - directByes.length);
      const prelimQualified = prelimRanked.slice(0, prelimEarnedCount);
      const byeBudget = Math.max(0, slotsNeeded - prelimQualified.length);
      const combined = [...hosts, ...directByes.slice(0, byeBudget), ...prelimQualified];
      const unique = [...new Set(combined)].slice(0, targetTeams);
      cycle.u20ContinentalQualifiers![qualKey] = unique;
      season.continentalStages[qCompId] = 'complete';
      continue;
    }

    const standings = season.standings[qCompId] ?? [];
    const rankedNonHosts = rankTeamsByGroupTier(standings, compFixtures)
      .filter((id) => !hostSet.has(id));
    const qualified = [...hosts, ...rankedNonHosts.slice(0, slotsNeeded)].slice(0, targetTeams);
    if (inaugural) {
      cycle.u20Qualifiers![qualKey] = qualified;
    } else {
      cycle.u20ContinentalQualifiers![qualKey] = qualified;
    }
    season.continentalStages[qCompId] = 'complete';
  }
}

export function getU20QualifierQualifiedTeams(
  state: GameState,
  season: Season,
  conf: Confederation,
): NationalTeamId[] {
  const summerYear = season.year + 1;
  if (isInauguralU20WcQualifierSeason(state, season)) {
    return state.internationalCycle?.u20Qualifiers?.[`${conf}:${summerYear}`] ?? [];
  }
  return state.internationalCycle?.u20ContinentalQualifiers?.[`${conf}:${summerYear}`] ?? [];
}
