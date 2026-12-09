import { SANCTIONED_COUNTRIES } from '../../domain/constants';
import type {
  CompetitionId,
  Confederation,
  Fixture,
  FixtureStage,
  GameState,
  NationalTeam,
  NationalTeamId,
  Season,
  Standing,
} from '../../domain/types';
import { aggregateBeforeSecondLeg, getMatchWinner } from '../match/knockout';
import { createRng, type Rng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';
import { generateRoundRobin } from '../schedule/roundRobin';
import { sortStandings } from '../season/standings';
import {
  CONTINENTAL_CUP_QUOTA,
  getSummerTournamentsForYear,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import { rankTeamsByGroupTier, sortCrossGroupStandings } from './crossGroup';
import { pickFixtureVenue } from './venues';

export type NationsLeagueTier = 'A' | 'B' | 'C' | 'D';

const TIER_ORDER: readonly NationsLeagueTier[] = ['A', 'B', 'C', 'D'];
const CONFEDERATIONS: readonly Confederation[] = [
  'UEFA', 'AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC',
];

const NON_WCQ_GROUP_SLOTS: ReadonlyArray<{ week: number; matchday: 1 | 2 }> = [
  { week: 4, matchday: 1 },
  { week: 4, matchday: 2 },
  { week: 8, matchday: 1 },
  { week: 8, matchday: 2 },
  { week: 14, matchday: 1 },
  { week: 14, matchday: 2 },
];

// Used in WCQ-overlapping even seasons (2028-29, 2032-33...) so Nations League
// runs in three 2-match in-season windows without colliding with FIFA break weeks [4, 8, 12, 16, 25, 31].
const WCQ_OVERLAP_GROUP_SLOTS: ReadonlyArray<{ week: number; matchday: 1 | 2 }> = [
  { week: 6, matchday: 1 },
  { week: 6, matchday: 2 },
  { week: 14, matchday: 1 },
  { week: 14, matchday: 2 },
  { week: 20, matchday: 1 },
  { week: 20, matchday: 2 },
];

const QF_PLAYOFF_LEG1_WEEK = 27;
const FINALS_SF_WEEK = 30;
const FINALS_FINAL_WEEK = 32;

export function isNationsLeagueSeason(seasonYear: number): boolean {
  return seasonYear % 2 === 0;
}

/** Maps a continental cup summer year to the even-numbered Nations League season that feeds it. */
export function getFeedingNationsLeagueYear(summerYear: number): number {
  return summerYear % 2 === 1 ? summerYear - 1 : summerYear - 2;
}

export function computeNationsLeagueContinentalQualifiers(
  tierGroups: Map<NationsLeagueTier, Array<{ group: string; rows: Standing[] }>>,
  nextTiers: Record<NationalTeamId, NationsLeagueTier>,
  compFixtures: readonly Fixture[],
): NationalTeamId[] {
  const presentTiers = TIER_ORDER.filter((t) => (tierGroups.get(t)?.length ?? 0) > 0);
  const tierIndex = new Map<NationsLeagueTier, number>(presentTiers.map((t, i) => [t, i]));
  const ordered: NationalTeamId[] = [];
  const seen = new Set<NationalTeamId>();
  const pushAll = (ids: readonly NationalTeamId[]) => {
    for (const id of ids) {
      if (!seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
  };

  for (let i = 0; i < presentTiers.length; i += 1) {
    const tier = presentTiers[i];
    const lowerTier = presentTiers[i + 1];
    const groups = tierGroups.get(tier) ?? [];
    const tierRows = groups.flatMap((g) => g.rows);
    const rankedInTier = rankTeamsByGroupTier(tierRows, compFixtures);
    const curIdx = tierIndex.get(tier) ?? i;

    const retained = rankedInTier.filter((id) => (tierIndex.get(nextTiers[id] ?? tier) ?? curIdx) <= curIdx);
    const relegated = rankedInTier.filter((id) => (tierIndex.get(nextTiers[id] ?? tier) ?? curIdx) > curIdx);

    // Direct-promoted group winners from the tier immediately below enter ahead of direct-relegated teams.
    const promotedFromLower = lowerTier
      ? sortCrossGroupStandings(
        (tierGroups.get(lowerTier) ?? [])
          .flatMap((g) => g.rows)
          .filter((row) => nextTiers[row.clubId] === tier),
      ).map((row) => row.clubId)
      : [];

    pushAll(retained);
    pushAll(promotedFromLower);
    pushAll(relegated);
  }

  return ordered;
}

export function getContinentalQualifiersForSummer(
  state: GameState,
  conf: Confederation,
  summerYear: number,
): NationalTeamId[] {
  const cycle = state.internationalCycle;
  if (!cycle) return [];
  const feedingYear = getFeedingNationsLeagueYear(summerYear);
  const editionKey = `${conf}:${feedingYear}`;
  const editionLocked = cycle.continentalQualifiersByEdition?.[editionKey];
  if (editionLocked && editionLocked.length > 0) return editionLocked;

  const nlCompId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf];
  const feedingSeason = state.seasons.find((s) => s.year === feedingYear);
  if (feedingSeason) {
    const nlStage = feedingSeason.continentalStages[nlCompId];
    const hasNlFixtures = feedingSeason.fixtures.some((f) => f.competitionId === nlCompId);
    if (nlStage === 'group_stage' || (hasNlFixtures && !nlStage)) {
      return [];
    }
  }

  return cycle.continentalQualifiers?.[conf] ?? [];
}

/** Returns the continental tournament fed by a Nations League edition, or null on non-qualifying editions (e.g. 2024/25 for quadrennial cups). */
export function getFedContinentalTournament(
  conf: Confederation,
  nlSeasonYear: number,
): { competitionId: CompetitionId; summerYear: number } | null {
  for (const summerYear of [nlSeasonYear + 1, nlSeasonYear + 2]) {
    const spec = getSummerTournamentsForYear(summerYear).find(
      (s) => s.kind === 'continental' && s.confederation === conf,
    );
    if (spec && getFeedingNationsLeagueYear(summerYear) === nlSeasonYear) {
      return { competitionId: spec.competitionId, summerYear };
    }
  }
  return null;
}

export function getNationsLeagueContinentalQualifiedSet(
  state: GameState,
  season: Season,
  conf: Confederation,
): ReadonlySet<NationalTeamId> {
  const fed = getFedContinentalTournament(conf, season.year);
  if (!fed) return new Set();
  const quota = CONTINENTAL_CUP_QUOTA[conf].targetTeams;
  const editionKey = `${conf}:${season.year}`;
  const ordered = state.internationalCycle?.continentalQualifiersByEdition?.[editionKey] ?? [];
  if (ordered.length === 0) return new Set();

  const hostSeason = state.seasons.find((s) => s.year + 1 === fed.summerYear);
  const hosts = hostSeason?.tournamentHosts?.[fed.competitionId] ?? [];
  const hostSet = new Set(hosts);
  const combined = [...hosts, ...ordered.filter((id) => !hostSet.has(id))].slice(0, quota);
  return new Set(combined);
}

export function getNationsLeagueTierSizes(teamCount: number): Array<{ tier: NationsLeagueTier; size: number }> {
  if (teamCount < 4) return [];
  if (teamCount >= 50) {
    return [
      { tier: 'A', size: 16 },
      { tier: 'B', size: 16 },
      { tier: 'C', size: 16 },
      { tier: 'D', size: teamCount - 48 },
    ];
  }
  if (teamCount >= 38) {
    return [
      { tier: 'A', size: 16 },
      { tier: 'B', size: 16 },
      { tier: 'C', size: teamCount - 32 },
    ];
  }
  if (teamCount >= 30) {
    return [
      { tier: 'A', size: 16 },
      { tier: 'B', size: 12 },
      { tier: 'C', size: teamCount - 28 },
    ];
  }
  if (teamCount >= 12) {
    return [
      { tier: 'A', size: 8 },
      { tier: 'B', size: teamCount - 8 },
    ];
  }
  if (teamCount >= 9) {
    const sizeA = teamCount <= 10 ? 6 : 8;
    return [
      { tier: 'A', size: sizeA },
      { tier: 'B', size: teamCount - sizeA },
    ];
  }
  return [{ tier: 'A', size: teamCount }];
}

function activeConfSeniorTeams(state: GameState, conf: Confederation): NationalTeam[] {
  if (!state.nationalTeams) return [];
  return Object.values(state.nationalTeams)
    .filter(
      (t) =>
        t.tier === 'senior'
        && t.active
        && !SANCTIONED_COUNTRIES.has(t.countryId)
        && state.countries[t.countryId]?.confederation === conf,
    )
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
}

function assignTeamsToTiers(
  teams: readonly NationalTeam[],
  tierSpecs: ReadonlyArray<{ tier: NationsLeagueTier; size: number }>,
  savedTiers?: Record<NationalTeamId, NationsLeagueTier>,
): Map<NationsLeagueTier, NationalTeamId[]> {
  const rankMap = new Map<NationalTeamId, number>();
  teams.forEach((t, idx) => rankMap.set(t.id, idx));
  const byRank = (a: NationalTeamId, b: NationalTeamId) => (rankMap.get(a) ?? 999) - (rankMap.get(b) ?? 999);

  const allowedTiers = tierSpecs.map((s) => s.tier);
  const lowestTier = allowedTiers[allowedTiers.length - 1];
  const buckets = new Map<NationsLeagueTier, NationalTeamId[]>(
    allowedTiers.map((tier) => [tier, []]),
  );

  if (!savedTiers || Object.keys(savedTiers).length === 0) {
    let cursor = 0;
    for (const spec of tierSpecs) {
      buckets.set(
        spec.tier,
        teams.slice(cursor, cursor + spec.size).map((t) => t.id),
      );
      cursor += spec.size;
    }
    return buckets;
  }

  for (const team of teams) {
    const saved = savedTiers[team.id];
    const target = saved && buckets.has(saved) ? saved : lowestTier;
    buckets.get(target)!.push(team.id);
  }
  for (const tier of allowedTiers) {
    buckets.get(tier)!.sort(byRank);
  }

  // Rebalance adjacent tiers if active team membership changed between editions.
  for (let i = 0; i < tierSpecs.length - 1; i += 1) {
    const currTier = tierSpecs[i].tier;
    const nextTier = tierSpecs[i + 1].tier;
    const targetSize = tierSpecs[i].size;
    const curr = buckets.get(currTier)!;
    const next = buckets.get(nextTier)!;

    while (curr.length > targetSize) {
      const moved = curr.pop()!;
      next.push(moved);
      next.sort(byRank);
    }
    while (curr.length < targetSize) {
      // Pull top-ranked team from the nearest non-empty lower tier
      let pulled: NationalTeamId | undefined;
      for (let j = i + 1; j < tierSpecs.length; j += 1) {
        const lower = buckets.get(tierSpecs[j].tier)!;
        if (lower.length > 0) {
          pulled = lower.shift();
          break;
        }
      }
      if (!pulled) break;
      curr.push(pulled);
      curr.sort(byRank);
    }
  }

  return buckets;
}

function drawTierGroups(
  tier: NationsLeagueTier,
  teamIds: readonly NationalTeamId[],
  rng: Rng,
): Record<string, NationalTeamId[]> {
  const groupCount = Math.max(1, Math.ceil(teamIds.length / 4));
  const groupKeys = Array.from({ length: groupCount }, (_, i) => `${tier}${i + 1}`);
  const groups: Record<string, NationalTeamId[]> = Object.fromEntries(
    groupKeys.map((key) => [key, [] as NationalTeamId[]]),
  );
  const indices = Array.from({ length: groupCount }, (_, i) => i);

  for (let offset = 0; offset < teamIds.length; offset += groupCount) {
    const pot = rng.shuffle(teamIds.slice(offset, offset + groupCount));
    const targets = pot.length === groupCount ? indices : rng.shuffle(indices);
    for (let i = 0; i < pot.length; i += 1) {
      groups[groupKeys[targets[i]]].push(pot[i]);
    }
  }
  return groups;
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

export function initializeNationsLeagueForSeason(
  state: GameState,
  season: Season,
  rng: Rng,
): void {
  if (!state.nationalTeams || !isNationsLeagueSeason(season.year)) return;

  const groupSlots = season.year % 4 === 2 ? NON_WCQ_GROUP_SLOTS : WCQ_OVERLAP_GROUP_SLOTS;
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

  for (const conf of CONFEDERATIONS) {
    const compId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf];
    if (!state.competitions[compId]) continue;
    if (season.fixtures.some((f) => f.competitionId === compId)) continue;

    const confTeams = activeConfSeniorTeams(state, conf);
    const tierSpecs = getNationsLeagueTierSizes(confTeams.length);
    if (tierSpecs.length === 0) continue;

    const savedTiers = state.internationalCycle?.nationsLeagueTiers?.[compId];
    const tiers = assignTeamsToTiers(confTeams, tierSpecs, savedTiers);

    const allGroups: Record<string, NationalTeamId[]> = {};
    for (const spec of tierSpecs) {
      const members = tiers.get(spec.tier) ?? [];
      if (members.length === 0) continue;
      const tierGroups = drawTierGroups(
        spec.tier,
        members,
        createRng(`${state.seed}:${season.id}:${compId}:draw:${spec.tier}`),
      );
      Object.assign(allGroups, tierGroups);
    }

    const participants = Object.values(allGroups).flat();
    season.competitionClubs[compId] = participants;
    season.continentalStages[compId] = 'group_stage';
    season.standings[compId] = Object.entries(allGroups).flatMap(([groupName, members]) =>
      members.map((id) => createStanding(compId, id, groupName)),
    );

    for (const [groupName, members] of Object.entries(allGroups)) {
      if (members.length < 2) continue;
      const rounds = generateRoundRobin(
        members,
        createRng(`${state.seed}:${season.id}:${compId}:sched:${groupName}:${rng.int(0, 999999)}`),
      );

      for (let r = 0; r < rounds.length && r < groupSlots.length; r += 1) {
        const slot = groupSlots[r];
        const date = getInternationalBreakDate(season.year, slot.week, slot.matchday);
        for (const pair of rounds[r]) {
          const id = `fixture:${season.id}:${compId}:${groupName}:r${r + 1}:${pair.homeClubId}:${pair.awayClubId}`;
          if (existingFixtureIds.has(id)) continue;
          existingFixtureIds.add(id);
          season.fixtures.push({
            id,
            seasonId: season.id,
            competitionId: compId,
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

function getTieWinnerAndLoser(
  season: Season,
  fixtures: Fixture[],
): { winner: NationalTeamId; loser: NationalTeamId } | null {
  if (fixtures.length === 0 || fixtures.some((f) => f.status !== 'completed')) return null;

  if (fixtures.length === 1) {
    const f = fixtures[0];
    const match = f.matchId ? season.matches[f.matchId] : null;
    if (!match) return null;
    const winner = getMatchWinner(match) ?? f.homeClubId;
    const loser = winner === f.homeClubId ? f.awayClubId : f.homeClubId;
    return { winner, loser };
  }

  const leg1 = fixtures.find((f) => f.leg === 1);
  const leg2 = fixtures.find((f) => f.leg === 2);
  if (!leg1?.matchId || !leg2?.matchId) return null;
  const m1 = season.matches[leg1.matchId];
  const m2 = season.matches[leg2.matchId];
  if (!m1 || !m2) return null;

  const aggBefore = aggregateBeforeSecondLeg(m1, leg2.homeClubId);
  const homeTotal = aggBefore.home + m2.homeScore;
  const awayTotal = aggBefore.away + m2.awayScore;
  if (homeTotal !== awayTotal) {
    const winner = homeTotal > awayTotal ? leg2.homeClubId : leg2.awayClubId;
    const loser = winner === leg2.homeClubId ? leg2.awayClubId : leg2.homeClubId;
    return { winner, loser };
  }
  const winner = getMatchWinner(m2) ?? leg2.homeClubId;
  const loser = winner === leg2.homeClubId ? leg2.awayClubId : leg2.homeClubId;
  return { winner, loser };
}

function recordHonor(
  state: GameState,
  season: Season,
  compId: CompetitionId,
  teamId: NationalTeamId,
  placement: 'winner' | 'runner_up' | 'third_place',
): void {
  const nt = state.nationalTeams?.[teamId];
  if (!nt) return;
  const exists = nt.honors.some(
    (h) => h.seasonId === season.id && h.competitionId === compId && h.placement === placement,
  );
  if (exists) return;
  const comp = state.competitions[compId];
  nt.honors.push({
    seasonId: season.id,
    year: season.year + 1,
    competitionId: compId,
    competitionName: comp?.name ?? compId,
    placement,
  });
}

function scheduleTwoLeggedTies(
  season: Season,
  compId: CompetitionId,
  stage: 'quarter_final' | 'playoff',
  ties: Array<{ firstLegHome: NationalTeamId; secondLegHome: NationalTeamId }>,
  leg1Week: number,
  leg2Week: number,
): void {
  const existing = new Set(season.fixtures.map((f) => f.id));
  const leg1Date = getInternationalBreakDate(season.year, leg1Week, 1);
  const leg2Date = getInternationalBreakDate(season.year, leg2Week, 1);

  ties.forEach((tie, idx) => {
    const round = idx + 1;
    const leg1Id = `fixture:${season.id}:${compId}:${stage}:r${round}:l1:${tie.firstLegHome}:${tie.secondLegHome}`;
    if (!existing.has(leg1Id)) {
      existing.add(leg1Id);
      season.fixtures.push({
        id: leg1Id,
        seasonId: season.id,
        competitionId: compId,
        week: leg1Week,
        round,
        date: leg1Date,
        homeClubId: tie.firstLegHome,
        awayClubId: tie.secondLegHome,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage,
        leg: 1,
        isInternational: true,
        isNeutralVenue: false,
      });
    }

    const leg2Id = `fixture:${season.id}:${compId}:${stage}:r${round}:l2:${tie.secondLegHome}:${tie.firstLegHome}`;
    if (!existing.has(leg2Id)) {
      existing.add(leg2Id);
      season.fixtures.push({
        id: leg2Id,
        seasonId: season.id,
        competitionId: compId,
        week: leg2Week,
        round,
        date: leg2Date,
        homeClubId: tie.secondLegHome,
        awayClubId: tie.firstLegHome,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage,
        leg: 2,
        isInternational: true,
        isNeutralVenue: false,
      });
    }
  });
}

function scheduleSingleLegRound(
  state: GameState,
  season: Season,
  compId: CompetitionId,
  stage: FixtureStage,
  pairs: Array<[NationalTeamId, NationalTeamId]>,
  week: number,
  hosts: readonly NationalTeamId[],
): void {
  const existing = new Set(season.fixtures.map((f) => f.id));
  const date = getInternationalBreakDate(season.year, week, 1);

  pairs.forEach(([homeId, awayId], idx) => {
    const round = idx + 1;
    const id = `fixture:${season.id}:${compId}:${stage}:r${round}:${homeId}:${awayId}`;
    if (existing.has(id)) return;
    existing.add(id);
    const venue = pickFixtureVenue(state, hosts, homeId, awayId, createRng(`${id}:venue`), {
      stage,
      fixtureIndex: idx,
    });
    season.fixtures.push({
      id,
      seasonId: season.id,
      competitionId: compId,
      week,
      round,
      date,
      homeClubId: homeId,
      awayClubId: awayId,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage,
      leg: null,
      isInternational: true,
      isNeutralVenue: true,
      venueHostId: venue?.venueHostId,
      venueStadium: venue?.venueStadium,
      venueCity: venue?.venueCity,
    });
  });
}

function pairQuarterFinals(
  winners: Array<{ group: string; teamId: NationalTeamId }>,
  runnersUp: Array<{ group: string; teamId: NationalTeamId }>,
  rng: Rng,
): Array<{ firstLegHome: NationalTeamId; secondLegHome: NationalTeamId }> {
  const shuffledRunners = rng.shuffle(runnersUp);
  // Find a derangement so no group winner faces the runner-up from the same group.
  const used = new Array<boolean>(shuffledRunners.length).fill(false);
  const chosen: Array<{ group: string; teamId: NationalTeamId }> = [];

  const solve = (idx: number): boolean => {
    if (idx === winners.length) return true;
    for (let j = 0; j < shuffledRunners.length; j += 1) {
      if (used[j] || shuffledRunners[j].group === winners[idx].group) continue;
      used[j] = true;
      chosen.push(shuffledRunners[j]);
      if (solve(idx + 1)) return true;
      chosen.pop();
      used[j] = false;
    }
    return false;
  };

  if (solve(0)) {
    return winners.map((w, i) => ({
      firstLegHome: chosen[i].teamId,
      secondLegHome: w.teamId,
    }));
  }

  return winners.map((w, i) => ({
    firstLegHome: runnersUp[(i + 1) % runnersUp.length].teamId,
    secondLegHome: w.teamId,
  }));
}

function ensureCycleTiers(state: GameState, compId: CompetitionId): Record<NationalTeamId, NationsLeagueTier> {
  if (!state.internationalCycle) {
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: -1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
      nationsLeagueTiers: {},
    };
  }
  state.internationalCycle.nationsLeagueTiers ??= {};
  state.internationalCycle.nationsLeagueTiers[compId] ??= {};
  return state.internationalCycle.nationsLeagueTiers[compId];
}

function computePromotionRelegationAndPlayoffs(
  tierGroups: Map<NationsLeagueTier, Array<{ group: string; rows: Standing[] }>>,
  rng: Rng,
): {
  nextTiers: Record<NationalTeamId, NationsLeagueTier>;
  playoffTies: Array<{ firstLegHome: NationalTeamId; secondLegHome: NationalTeamId }>;
} {
  const nextTiers: Record<NationalTeamId, NationsLeagueTier> = {};
  const presentTiers = TIER_ORDER.filter((t) => (tierGroups.get(t)?.length ?? 0) > 0);

  for (const tier of presentTiers) {
    for (const g of tierGroups.get(tier) ?? []) {
      for (const row of g.rows) {
        nextTiers[row.clubId] = tier;
      }
    }
  }

  const playoffTies: Array<{ firstLegHome: NationalTeamId; secondLegHome: NationalTeamId }> = [];

  for (let i = 0; i < presentTiers.length - 1; i += 1) {
    const upperTier = presentTiers[i];
    const lowerTier = presentTiers[i + 1];
    const upper = tierGroups.get(upperTier) ?? [];
    const lower = tierGroups.get(lowerTier) ?? [];
    if (upper.length === 0 || lower.length === 0) continue;

    // 1. Direct promotion: lower group winners (capped at upper group count)
    const lowerWinners = sortCrossGroupStandings(lower.map((g) => g.rows[0]).filter(Boolean));
    const directSwapCount = Math.min(upper.length, lowerWinners.length);
    for (let k = 0; k < directSwapCount; k += 1) {
      nextTiers[lowerWinners[k].clubId] = upperTier;
    }

    // 2. Direct relegation: worst last-placed teams of upper tier
    const upperLastRows = sortCrossGroupStandings(
      upper.map((g) => g.rows[g.rows.length - 1]).filter(Boolean),
    );
    const directRelegated = upperLastRows.slice(upperLastRows.length - directSwapCount);
    for (const row of directRelegated) {
      nextTiers[row.clubId] = lowerTier;
    }

    // 3. Promotion/relegation play-offs (Wikipedia UEFA Nations League rules):
    // - When upper has fewer direct relegations than groups (e.g. C 4 groups vs D 2 groups,
    //   or CONMEBOL A 2 groups of 3 vs B 1 group of 4), remaining upper last-placed play lower runners-up.
    // - Otherwise (e.g. A↔B, B↔C where all 4th-placed go straight down), upper 3rd-placed play lower runners-up.
    const lowerRunnersUp = sortCrossGroupStandings(
      lower.map((g) => g.rows[1]).filter((r): r is Standing => Boolean(r)),
    );
    const remainingUpperLast = upperLastRows.slice(0, upperLastRows.length - directSwapCount);
    const upperHasSize4 = upper.every((g) => g.rows.length >= 4);
    const upperPlayoffCandidates = remainingUpperLast.length > 0
      ? remainingUpperLast
      : upperHasSize4
        ? sortCrossGroupStandings(upper.map((g) => g.rows[2]).filter((r): r is Standing => Boolean(r)))
        : [];

    const tieCount = Math.min(upperPlayoffCandidates.length, lowerRunnersUp.length);
    const chosenUpper = rng.shuffle(upperPlayoffCandidates.slice(0, tieCount));
    const chosenLower = rng.shuffle(lowerRunnersUp.slice(0, tieCount));
    for (let k = 0; k < tieCount; k += 1) {
      playoffTies.push({
        firstLegHome: chosenLower[k].clubId,
        secondLegHome: chosenUpper[k].clubId,
      });
    }
  }

  return { nextTiers, playoffTies };
}

function finalizePlayoffTiers(state: GameState, season: Season, compId: CompetitionId): void {
  const playoffFixtures = season.fixtures.filter(
    (f) => f.competitionId === compId && f.stage === 'playoff',
  );
  if (playoffFixtures.length === 0 || playoffFixtures.some((f) => f.status !== 'completed')) return;

  const tiers = ensureCycleTiers(state, compId);
  const tiesByRound = new Map<number, Fixture[]>();
  for (const f of playoffFixtures) {
    const list = tiesByRound.get(f.round) ?? [];
    list.push(f);
    tiesByRound.set(f.round, list);
  }

  for (const tieFixtures of tiesByRound.values()) {
    const res = getTieWinnerAndLoser(season, tieFixtures);
    if (!res) continue;
    const tierW = tiers[res.winner];
    const tierL = tiers[res.loser];
    if (!tierW || !tierL) continue;
    const upperTier = tierW < tierL ? tierW : tierL;
    const lowerTier = tierW < tierL ? tierL : tierW;
    tiers[res.winner] = upperTier;
    tiers[res.loser] = lowerTier;
  }
}

export function advanceNationsLeagueStages(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): void {
  if (!state.nationalTeams) return;

  for (const conf of CONFEDERATIONS) {
    const compId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf];
    const currentStage = season.continentalStages[compId];
    if (!currentStage || currentStage === 'complete') continue;

    // Apply promotion/relegation play-off outcomes as soon as Leg 2 finishes.
    finalizePlayoffTiers(state, season, compId);

    const compFixtures = season.fixtures.filter((f) => f.competitionId === compId);
    const stageFixtures = compFixtures.filter((f) => f.stage === currentStage);
    if (stageFixtures.length === 0 || stageFixtures.some((f) => f.status !== 'completed')) continue;

    if (currentStage === 'group_stage') {
      const standings = season.standings[compId] ?? [];
      const byGroup = new Map<string, Standing[]>();
      for (const row of standings) {
        const g = row.group ?? 'A1';
        const list = byGroup.get(g) ?? [];
        list.push(row);
        byGroup.set(g, list);
      }

      const tierGroups = new Map<NationsLeagueTier, Array<{ group: string; rows: Standing[] }>>();
      for (const [groupName, rows] of [...byGroup.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const sorted = sortStandings(rows);
        const tier = groupName[0] as NationsLeagueTier;
        const list = tierGroups.get(tier) ?? [];
        list.push({ group: groupName, rows: sorted });
        tierGroups.set(tier, list);
      }

      const { nextTiers, playoffTies } = computePromotionRelegationAndPlayoffs(
        tierGroups,
        createRng(`${state.seed}:${season.id}:${compId}:prorel`),
      );
      const storedTiers = ensureCycleTiers(state, compId);
      Object.assign(storedTiers, nextTiers);

      const fedContinental = getFedContinentalTournament(conf, season.year);
      if (fedContinental) {
        const continentalOrder = computeNationsLeagueContinentalQualifiers(tierGroups, nextTiers, compFixtures);
        if (state.internationalCycle && continentalOrder.length > 0) {
          state.internationalCycle.continentalQualifiersByEdition ??= {};
          state.internationalCycle.continentalQualifiersByEdition[`${conf}:${season.year}`] = continentalOrder;
          state.internationalCycle.continentalQualifiers ??= {};
          state.internationalCycle.continentalQualifiers[conf] = continentalOrder;
        }
      }

      const leg1Week = Math.min(28, Math.max(week + 1, QF_PLAYOFF_LEG1_WEEK));
      const leg2Week = Math.min(29, leg1Week + 1);
      if (playoffTies.length > 0) {
        scheduleTwoLeggedTies(season, compId, 'playoff', playoffTies, leg1Week, leg2Week);
      }

      const leagueAGroups = tierGroups.get('A') ?? [];
      if (leagueAGroups.length >= 4) {
        const winners = leagueAGroups.slice(0, 4).map((g) => ({ group: g.group, teamId: g.rows[0].clubId }));
        const runnersUp = leagueAGroups.slice(0, 4).map((g) => ({ group: g.group, teamId: g.rows[1].clubId }));
        const qfTies = pairQuarterFinals(winners, runnersUp, createRng(`${state.seed}:${season.id}:${compId}:qf`));
        scheduleTwoLeggedTies(season, compId, 'quarter_final', qfTies, leg1Week, leg2Week);
        season.continentalStages[compId] = 'quarter_final';
      } else if (leagueAGroups.length === 2 && leagueAGroups.every((g) => g.rows.length >= 2)) {
        const sfPairs: Array<[NationalTeamId, NationalTeamId]> = [
          [leagueAGroups[0].rows[0].clubId, leagueAGroups[1].rows[1].clubId],
          [leagueAGroups[1].rows[0].clubId, leagueAGroups[0].rows[1].clubId],
        ];
        const finalists = sfPairs.flat();
        const hostId = rng.pick(finalists);
        season.tournamentHosts = season.tournamentHosts ?? {};
        season.tournamentHosts[compId] = [hostId];
        const sfWeek = Math.min(31, Math.max(leg2Week + 1, FINALS_SF_WEEK));
        scheduleSingleLegRound(state, season, compId, 'semi_final', sfPairs, sfWeek, [hostId]);
        season.continentalStages[compId] = 'semi_final';
      } else if (leagueAGroups.length === 1 && leagueAGroups[0].rows.length >= 2) {
        const pair: [NationalTeamId, NationalTeamId] = [
          leagueAGroups[0].rows[0].clubId,
          leagueAGroups[0].rows[1].clubId,
        ];
        const hostId = pair[0];
        season.tournamentHosts = season.tournamentHosts ?? {};
        season.tournamentHosts[compId] = [hostId];
        const finalWeek = Math.min(32, Math.max(week + 2, FINALS_SF_WEEK));
        scheduleSingleLegRound(state, season, compId, 'final', [pair], finalWeek, [hostId]);
        season.continentalStages[compId] = 'final';
      } else {
        season.continentalStages[compId] = 'complete';
      }
      continue;
    }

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

    if (currentStage === 'quarter_final') {
      const sfPairs: Array<[NationalTeamId, NationalTeamId]> = [
        [results[0].winner, results[1].winner],
        [results[2].winner, results[3].winner],
      ];
      const hostId = rng.pick(sfPairs.flat());
      season.tournamentHosts = season.tournamentHosts ?? {};
      season.tournamentHosts[compId] = [hostId];
      const sfWeek = Math.min(32, Math.max(week + 2, FINALS_SF_WEEK));
      scheduleSingleLegRound(state, season, compId, 'semi_final', sfPairs, sfWeek, [hostId]);
      season.continentalStages[compId] = 'semi_final';
    } else if (currentStage === 'semi_final') {
      const hosts = season.tournamentHosts?.[compId] ?? [results[0].winner];
      const finalWeek = Math.min(34, Math.max(week + 2, FINALS_FINAL_WEEK));
      scheduleSingleLegRound(
        state,
        season,
        compId,
        'final',
        [[results[0].winner, results[1].winner]],
        finalWeek,
        hosts,
      );
      scheduleSingleLegRound(
        state,
        season,
        compId,
        'third_place',
        [[results[0].loser, results[1].loser]],
        finalWeek,
        hosts,
      );
      season.continentalStages[compId] = 'final';
    } else if (currentStage === 'final') {
      const thirdFixtures = compFixtures.filter((f) => f.stage === 'third_place');
      if (thirdFixtures.some((f) => f.status !== 'completed')) continue;
      if (results[0]) {
        recordHonor(state, season, compId, results[0].winner, 'winner');
        recordHonor(state, season, compId, results[0].loser, 'runner_up');
        if (state.internationalCycle) {
          state.internationalCycle.completedTournaments[`${compId}:${season.year + 1}`] = results[0].winner;
        }
      }
      const thirdRes = getTieWinnerAndLoser(season, thirdFixtures);
      if (thirdRes) {
        recordHonor(state, season, compId, thirdRes.winner, 'third_place');
      }
      season.continentalStages[compId] = 'complete';
    }
  }
}

export function getNationsLeaguePositionZone(
  groupName: string,
  index: number,
  groupSize: number,
  allGroupNames: readonly string[],
): { label: string; tone: 'success' | 'info' | 'warning' | 'danger' } | null {
  const tier = groupName[0] as NationsLeagueTier;
  const tiers = [...new Set(allGroupNames.map((g) => g[0] as NationsLeagueTier))].sort();
  const tierIdx = tiers.indexOf(tier);
  if (tierIdx < 0) return null;

  const isTopTier = tierIdx === 0;
  const isBottomTier = tierIdx === tiers.length - 1;
  const sameTierCount = allGroupNames.filter((g) => g[0] === tier).length;
  const lowerTierCount = isBottomTier
    ? 0
    : allGroupNames.filter((g) => g[0] === tiers[tierIdx + 1]).length;

  if (isTopTier) {
    if (sameTierCount >= 4 && index < 2) return { label: 'Quarter-finals', tone: 'success' };
    if (sameTierCount < 4 && index < 2) return { label: 'Finals', tone: 'success' };
  } else {
    if (index === 0) return { label: 'Promotion', tone: 'success' };
    if (index === 1) return { label: 'Pro/Rel PO', tone: 'info' };
  }

  if (!isBottomTier) {
    if (index === groupSize - 1) {
      return lowerTierCount < sameTierCount
        ? { label: 'Rel / PO', tone: 'danger' }
        : { label: 'Relegation', tone: 'danger' };
    }
    if (groupSize >= 4 && index === 2 && lowerTierCount >= sameTierCount) {
      return { label: 'Pro/Rel PO', tone: 'warning' };
    }
  }
  return null;
}
