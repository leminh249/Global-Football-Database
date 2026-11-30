import { INTERNATIONAL_BREAK_WEEKS, SANCTIONED_COUNTRIES } from '../../domain/constants';
import type {
  CompetitionId,
  Confederation,
  CountryId,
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
  HOST_CAPABLE_COUNTRY_IDS,
  pickHostCount,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20Q_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import { rankTeamsByGroupTier } from './crossGroup';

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

export interface FootballInfraIndex {
  hasClubs: boolean;
  clubsByCountry: Map<CountryId, Array<{ reputation: number; capacity: number; stadium: string }>>;
  leaguesByCountry: Map<CountryId, number>;
}

export function buildFootballInfraIndex(state: GameState): FootballInfraIndex {
  const clubsByCountry = new Map<CountryId, Array<{ reputation: number; capacity: number; stadium: string }>>();
  let clubTotal = 0;
  for (const club of Object.values(state.clubs ?? {})) {
    clubTotal += 1;
    const list = clubsByCountry.get(club.countryId);
    const entry = {
      reputation: club.reputation ?? 0,
      capacity: club.capacity ?? 0,
      stadium: club.stadium ?? '',
    };
    if (list) list.push(entry);
    else clubsByCountry.set(club.countryId, [entry]);
  }
  const leaguesByCountry = new Map<CountryId, number>();
  for (const comp of Object.values(state.competitions ?? {})) {
    if (comp.type === 'league' && comp.countryId) {
      leaguesByCountry.set(comp.countryId, (leaguesByCountry.get(comp.countryId) ?? 0) + 1);
    }
  }
  return { hasClubs: clubTotal > 0, clubsByCountry, leaguesByCountry };
}

/**
 * Evaluates how developed or actively developing a country's football ecosystem is
 * using live national-team rankings & momentum, country strength, proven hosting
 * pedigree, domestic league pyramid depth, club reputation, and distinct stadium capacity.
 */
export function computeFootballDevelopmentScore(
  state: GameState,
  countryId: CountryId,
  infra?: FootballInfraIndex,
): number {
  const country = state.countries[countryId];
  if (!country) return 0;

  const seniorNt = state.nationalTeams?.[`nt:senior:${countryId}`];
  const u20Nt = state.nationalTeams?.[`nt:u20:${countryId}`];
  const seniorRank = seniorNt?.fifaRank ?? country.fifaRank ?? 211;
  const u20Rank = u20Nt?.fifaRank ?? seniorRank;
  const effectiveRank = Math.round(seniorRank * 0.6 + u20Rank * 0.4);
  const rankPts = Math.max(0, Math.round(((170 - effectiveRank) / 170) * 40));

  const seniorGain = seniorNt ? Math.max(0, seniorNt.previousFifaRank - seniorNt.fifaRank) : 0;
  const u20Gain = u20Nt ? Math.max(0, u20Nt.previousFifaRank - u20Nt.fifaRank) : 0;
  const climbPts = Math.min(4, Math.floor((seniorGain + u20Gain) / 3));
  const recentWins =
    (seniorNt?.form.filter((r) => r === 'W').length ?? 0)
    + (u20Nt?.form.filter((r) => r === 'W').length ?? 0);
  const formPts = Math.min(4, Math.floor(recentWins / 2));

  const strengthPts = (country.strength - 1) * 7;
  const hostPts = HOST_CAPABLE_COUNTRY_IDS.has(countryId) ? 10 : 0;

  const index = infra ?? buildFootballInfraIndex(state);
  const countryClubs = index.clubsByCountry.get(countryId) ?? [];
  let clubPts = 0;
  if (countryClubs.length > 0) {
    const topClubs = [...countryClubs]
      .sort((a, b) => b.reputation - a.reputation)
      .slice(0, 8);
    const avgRep = topClubs.reduce((sum, c) => sum + c.reputation, 0) / topClubs.length;
    const repPts = Math.max(0, Math.min(25, Math.round((avgRep - 35) * 0.65)));

    const leagueCount = index.leaguesByCountry.get(countryId) ?? 0;
    const pyramidPts = leagueCount >= 2 ? 6 : countryClubs.length >= 14 ? 3 : 0;

    // Deduplicate stadium names so multiple clubs sharing one venue do not inflate venue count.
    const distinct15k = new Set(
      countryClubs
        .filter((c) => c.capacity >= 15000 && c.stadium.trim().length > 0)
        .map((c) => c.stadium.trim().toLowerCase()),
    ).size;
    const maxCap = Math.max(0, ...countryClubs.map((c) => c.capacity));
    const venuePts =
      distinct15k >= 4 ? 8
        : distinct15k >= 2 ? 5
          : (distinct15k >= 1 || maxCap >= 10000) ? 2
            : 0;
    clubPts = repPts + pyramidPts + venuePts;
  }

  return rankPts + climbPts + formPts + strengthPts + hostPts + clubPts;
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
 * Picks 1-4 active U-20 host nations weighted by live football development (rankings,
 * momentum, club reputation, league depth, and stadium infrastructure) rather than
 * selecting undeveloped football nations blindly.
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

  const infra = buildFootballInfraIndex(state);
  const scored = candidatePool.map((team) => ({
    team,
    score: computeFootballDevelopmentScore(state, team.countryId, infra),
  }));

  const primaryMin = infra.hasClubs ? 24 : 14;
  const regionalFallbackMin = infra.hasClubs ? 7 : 5;

  let eligible = scored.filter((entry) => entry.score >= primaryMin);
  if (eligible.length < 2) {
    const regional = scored.filter((entry) => entry.score >= regionalFallbackMin);
    if (regional.length > eligible.length) eligible = regional;
  }
  if (eligible.length === 0) {
    eligible = [...scored]
      .sort((a, b) => b.score - a.score || a.team.fifaRank - b.team.fifaRank)
      .slice(0, Math.max(1, Math.ceil(scored.length / 2)));
  }

  const maxHosts = Math.min(4, Math.max(1, Math.floor(targetTeams / 2)), eligible.length);
  const count = Math.min(pickHostCount(rng), maxHosts);
  return pickWeightedU20Hosts(eligible, count, rng);
}

export function getU20QualifierTargetSlots(
  _state: GameState,
  season: Season,
  conf: Confederation,
): number {
  const summerYear = season.year + 1;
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
  if (summerYear % 2 !== 0) return;
  if (!state.nationalTeams) return;
  // Mid-season pre-update saves past Week 4 skip initializing past-week U-20 qualifiers.
  if (season.phase !== 'regular' || season.currentWeek > 4) return;

  const cycle = ensureCycleU20Map(state, summerYear);
  season.tournamentHosts = season.tournamentHosts ?? {};
  const slots = getBreakSlots();
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

  for (const conf of CONFEDERATIONS) {
    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
    const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
    if (!state.competitions[qCompId] || !state.competitions[finalsCompId]) continue;

    // Idempotent: skip if already scheduled or resolved for this season.
    const qualKey = `${conf}:${summerYear}`;
    if (
      season.fixtures.some((f) => f.competitionId === qCompId)
      || (cycle.u20ContinentalQualifiers?.[qualKey]?.length ?? 0) > 0
    ) {
      continue;
    }

    const activeConf = getActiveU20ForConfederation(state, conf);
    if (activeConf.length < 4) continue;

    const targetTeams = getContinentalTargetTeams(conf, summerYear);

    let hosts = season.tournamentHosts[finalsCompId]?.filter(
      (id) => state.nationalTeams?.[id]?.active && state.countries[state.nationalTeams[id].countryId]?.confederation === conf,
    );
    if (!hosts || hosts.length === 0) {
      hosts = selectContinentalU20Hosts(
        state,
        conf,
        activeConf,
        targetTeams,
        createRng(`${state.seed}:${season.id}:${finalsCompId}:hosts`),
      );
      if (hosts.length > 0) season.tournamentHosts[finalsCompId] = hosts;
    }

    const hostSet = new Set(hosts);
    const nonHosts = activeConf.filter((t) => !hostSet.has(t.id)).map((t) => t.id);
    const slotsNeeded = Math.max(0, targetTeams - hosts.length);

    if (nonHosts.length <= slotsNeeded) {
      cycle.u20ContinentalQualifiers![qualKey] = [...hosts, ...nonHosts].slice(0, targetTeams);
      season.continentalStages[qCompId] = 'complete';
      continue;
    }

    // OFC: only the weakest excess teams contest the final berth; stronger teams receive direct byes.
    if (conf === 'OFC') {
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

    // UEFA, AFC, CAF, CONCACAF, CONMEBOL: seeded pot groups, single round-robin (<= 5 matchdays).
    const groupCount = conf === 'CONMEBOL'
      ? Math.min(2, Math.max(1, Math.floor(nonHosts.length / 3)))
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
  if (summerYear % 2 !== 0 || !state.nationalTeams) return;

  const cycle = ensureCycleU20Map(state, summerYear);

  for (const conf of CONFEDERATIONS) {
    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
    const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
    const qualKey = `${conf}:${summerYear}`;
    if ((cycle.u20ContinentalQualifiers?.[qualKey]?.length ?? 0) > 0) continue;

    const compFixtures = season.fixtures.filter((f) => f.competitionId === qCompId);
    if (compFixtures.length === 0) continue;
    if (compFixtures.some((f) => f.status !== 'completed')) continue;

    const targetTeams = getContinentalTargetTeams(conf, summerYear);
    const hosts = (season.tournamentHosts?.[finalsCompId] ?? []).filter(
      (id) => state.nationalTeams?.[id]?.active,
    );
    const hostSet = new Set(hosts);
    const slotsNeeded = Math.max(0, targetTeams - hosts.length);

    if (conf === 'OFC') {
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
    cycle.u20ContinentalQualifiers![qualKey] = qualified;
    season.continentalStages[qCompId] = 'complete';
  }
}

export function getU20QualifierQualifiedTeams(
  state: GameState,
  season: Season,
  conf: Confederation,
): NationalTeamId[] {
  const summerYear = season.year + 1;
  return state.internationalCycle?.u20ContinentalQualifiers?.[`${conf}:${summerYear}`] ?? [];
}
