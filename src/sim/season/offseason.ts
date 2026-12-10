import { OFFSEASON_WEEKS, POSITION_GROUP, SEASON_WEEKS, SQUAD_POSITION_QUOTA } from '../../domain/constants';
import { seasonIdFor } from '../../domain/format';
import { expectedReputationForOverall } from '../../domain/ratings';
import { archiveSeasonMatches, currentSeason } from '../../domain/selectors';
import type {
  ClubId,
  CompetitionId,
  GameState,
  Player,
  PlayerId,
  Season,
  Standing,
  Transfer,
} from '../../domain/types';
import { assertWorldReadyForNextSeason } from '../editor';
import {
  advanceSummerTournamentStages,
  buildSummerTargetSquadSizes,
  ensureNationalTeamStaff,
  getSummerTournamentsForYear,
  initializeNationsLeagueForSeason,
  initializeSummerTournaments,
  initializeU20QualifiersForSeason,
  initializeWorldCupQualifiersForSeason,
  processNationalStaffContracts,
  refreshNationalTeamSquads,
  registerInternationalCompetitions,
  syncQualifierStandingsToCycle,
} from '../international';
import { getTournamentTeamIds } from '../international/participants';
import { createRng } from '../rng';
import { ensureMidseasonTournamentHosts, ensureSummerTournamentHosts } from '../international/tournaments';
import { initializeContinentalCompetitions } from '../schedule/continental';
import { advanceClubWorldCup, initializeClubWorldCup } from '../schedule/clubWorldCup';
import { initializeDomesticCups } from '../schedule/cup';
import { initializeSuperCups } from '../schedule/supercup';
import { initializeYouthLeague } from '../schedule/youth';
import { generateDomesticFixtures } from '../schedule/domestic';
import { MAX_PLAYER_REPUTATION_GAP, runStaffMarket, runTransferWeek } from '../transfers/ai';
import { getPlayerRecruitment } from '../transfers/playerFit';
import { applyMatchResult } from './apply';
import { clearAwardsTallyCache, computeSeasonAwards } from './awards';
import { buildClubRosterBuckets, simulateFixture } from './advance';
import { computeTeamOfTournament } from './teamOfTournament';
import { createStandings } from './standings';
import {
  developPlayers,
  ensureClubStaff,
  finalizeSeasonHistory,
  getSortedPlayers,
  processContracts,
  processResidencyNaturalization,
  processRetirements,
  processYouthIntake,
} from './lifecycle';
import { applyPromotionRelegation, simulatePromotionPlayoffs } from './promotion';

type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD';

const POSITION_GROUPS: readonly PositionGroup[] = ['GK', 'DEF', 'MID', 'FWD'];
const MIN_SQUAD = 22;
const MIN_FREE_AGENT_SALARY = 50_000;
const FREE_AGENT_WEEK = 8;
const ROLLOVER_WEEK = 8;

function isDomesticLeague(competition: { type: string }): boolean {
  return competition.type === 'league';
}

function deficitGroup(squad: readonly Player[]): PositionGroup {
  const counts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const player of squad) counts[POSITION_GROUP[player.position]] += 1;

  let target = POSITION_GROUPS[0];
  let deficit = SQUAD_POSITION_QUOTA[target] - counts[target];
  for (const group of POSITION_GROUPS.slice(1)) {
    const groupDeficit = SQUAD_POSITION_QUOTA[group] - counts[group];
    if (groupDeficit > deficit) {
      target = group;
      deficit = groupDeficit;
    }
  }
  return target;
}

function healInjuries(state: GameState): void {
  // The injury object is shared with injuryHistory, so never mutate it in place.
  for (const id in state.players) {
    const player = state.players[id];
    if (player.injury === null) continue;
    const weeksOut = player.injury.weeksOut - 1;
    player.injury = weeksOut > 0 ? { ...player.injury, weeksOut } : null;
  }
}

function uniqueTransferId(
  season: Season,
  playerId: PlayerId,
  clubId: ClubId,
  existingIds?: Set<string>,
): string {
  const base = `transfer:${season.id}:${FREE_AGENT_WEEK}:${playerId}:${clubId}`;
  const hasId = existingIds
    ? (id: string) => existingIds.has(id)
    : (id: string) => season.transfers.some((transfer) => transfer.id === id);
  if (!hasId(base)) {
    existingIds?.add(base);
    return base;
  }
  let suffix = 2;
  while (hasId(`${base}:${suffix}`)) suffix += 1;
  const id = `${base}:${suffix}`;
  existingIds?.add(id);
  return id;
}

function returnExpiredLoans(state: GameState, oldSeason: Season): void {
  let existingTransferIds: Set<string> | null = null;
  for (const playerId in state.players) {
    const player = state.players[playerId];
    const loan = player.loan;
    if (!loan) continue;
    if (player.clubId === null) {
      // A released player cannot stay on loan, due or not.
      delete player.loan;
      continue;
    }
    if (oldSeason.year < loan.untilSeason) continue;
    const fromClubId = player.clubId;
    if (!existingTransferIds) {
      existingTransferIds = new Set(oldSeason.transfers.map((transfer) => transfer.id));
    }

    const id = uniqueTransferId(oldSeason, player.id, loan.fromClubId, existingTransferIds);
    oldSeason.transfers.push({
      id,
      seasonId: oldSeason.id,
      type: 'loan',
      window: 'offseason',
      week: 8,
      playerId: player.id,
      fromClubId,
      toClubId: loan.fromClubId,
      fee: 0,
      salary: player.salary,
      loanUntilSeason: loan.untilSeason,
    });
    player.transferHistory.push({
      transferId: id,
      seasonId: oldSeason.id,
      fromClubId,
      toClubId: loan.fromClubId,
      fee: 0,
    });
    player.clubId = loan.fromClubId;
    delete player.loan;
  }
}

const lastAwardsMatchCount = new WeakMap<Season, number>();

export function advanceOffseasonWeek(state: GameState): Transfer[] {
  const season = currentSeason(state);
  if (season.phase !== 'offseason') {
    throw new Error('Cannot advance the off-season during the regular season');
  }
  if (season.offseasonWeek >= OFFSEASON_WEEKS) {
    throw new Error('Off-season complete; start next season');
  }

  if (season.offseasonWeek === 0) {
    // Idempotent: completed play-off matches are never replayed and existing
    // fixtures are not duplicated, so a resumed career can safely re-enter here.
    simulatePromotionPlayoffs(state, createRng(`${state.seed}:${season.id}:playoffs`));
    finalizeSeasonHistory(state);
    initializeClubWorldCup(state, season, createRng(`${state.seed}:${season.id}:club-world-cup`));
    if (state.nationalTeams) {
      const summerYear = season.year + 1;
      const targetSizes = buildSummerTargetSquadSizes(state, summerYear);
      // Even-year continental U-19/U-20 championships qualify for the next odd-year U-20 World Cup.
      const u20EditionYear = summerYear % 2 === 0 ? summerYear + 1 : summerYear;
      const seniorBlockingTeamIds = new Set<string>();
      for (const spec of getSummerTournamentsForYear(summerYear)) {
        if (spec.kind !== 'world_cup' && spec.kind !== 'continental' && spec.kind !== 'regional') continue;
        const confirmed = getTournamentTeamIds(state, season, spec.competitionId);
        if (confirmed.length > 0) {
          for (const teamId of confirmed) seniorBlockingTeamIds.add(teamId);
        } else if (spec.confederation) {
          for (const nt of Object.values(state.nationalTeams)) {
            if (nt.tier === 'senior' && nt.active && state.countries[nt.countryId]?.confederation === spec.confederation) {
              seniorBlockingTeamIds.add(nt.id);
            }
          }
        }
      }
      refreshNationalTeamSquads(state, `${summerYear}-06-01`, targetSizes, u20EditionYear, seniorBlockingTeamIds);
      ensureNationalTeamStaff(state, createRng(`${state.seed}:${season.id}:summer-nt-staff`), summerYear);
      initializeSummerTournaments(state, season, createRng(`${state.seed}:${season.id}:summer-tournaments`));
    }
  }

  const week = season.offseasonWeek + 1;
  // Weeks pass in the off-season too. With injuries capped at 8 weeks, this
  // clears every injury before rollover instead of letting a stale
  // occurredWeek stall recovery until late in the following season.
  healInjuries(state);
  season.offseasonWeek = week;
  const rng = createRng(`${state.seed}:${season.id}:offseason:${week}`);

  // Simulate any summer international tournament fixtures scheduled for this offseason week
  const offFixtureWeek = SEASON_WEEKS + week;
  const intlFixtures = season.fixtures
    .filter((f) => f.week === offFixtureWeek && f.status === 'scheduled')
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  if (intlFixtures.length > 0) {
    const buckets = buildClubRosterBuckets(state);
    const playedIds = new Set<PlayerId>();
    for (const fixture of intlFixtures) {
      const result = simulateFixture(state, fixture, createRng(`${state.seed}:${fixture.id}`), buckets);
      applyMatchResult(state, fixture, result);
      for (const pid in result.match.playerRatings) playedIds.add(pid);
    }
    for (const id in state.players) {
      const p = state.players[id];
      if (p.retired) continue;
      p.fitness = Math.min(100, p.fitness + (playedIds.has(id) ? 26 : 12));
      if ((p.internationalSuspensionMatches ?? 0) > 0 && !playedIds.has(id)) {
        p.internationalSuspensionMatches = Math.max(0, (p.internationalSuspensionMatches ?? 0) - 1);
      }
    }
    advanceSummerTournamentStages(state, season, week, createRng(`${state.seed}:${season.id}:summer-stage:${week}`));
    advanceClubWorldCup(state, season, week);
  }

  const transfers = [
    ...runTransferWeek({ state, window: 'offseason', week, rng }),
    ...runStaffMarket(state, rng, 'offseason', week),
  ];
  state.awards ??= {};
  const matchCount = Object.keys(season.matches).length;
  if (!state.awards[season.id] || intlFixtures.length > 0 || lastAwardsMatchCount.get(season) !== matchCount) {
    state.awards[season.id] = computeSeasonAwards(state, season);
    lastAwardsMatchCount.set(season, matchCount);
  }
  state.updatedAt = new Date().toISOString();
  return transfers;
}

export function fillSquadsFromFreeAgents(state: GameState): Transfer[] {
  const season = currentSeason(state);
  const transfers: Transfer[] = [];
  const freeAgents = Object.values(state.players)
    .filter((player) => player.clubId === null && !player.retired);
  const recruitment = new Map(freeAgents.map((player) => [player.id, getPlayerRecruitment(player, season)]));
  freeAgents.sort((a, b) => (
    recruitment.get(b.id)!.maxReputation - recruitment.get(a.id)!.maxReputation
    || a.id.localeCompare(b.id)
  ));
  const signed = new Set<PlayerId>();
  const existingTransferIds = new Set(season.transfers.map((transfer) => transfer.id));
  const freeAgentsByGroup: Record<PositionGroup, Player[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  const groupPointers: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const player of freeAgents) freeAgentsByGroup[POSITION_GROUP[player.position]].push(player);
  let anyPointer = 0;
  const seniorByClub = new Map<ClubId, Player[]>();
  for (const playerId in state.players) {
    const player = state.players[playerId];
    if (!player.clubId || player.retired || (player.squad ?? 'senior') !== 'senior') continue;
    const list = seniorByClub.get(player.clubId);
    if (list) list.push(player);
    else seniorByClub.set(player.clubId, [player]);
  }

  // Descending reputation makes it safe to skip players who exceed this club's level.
  const clubIds = Object.keys(state.clubs).sort((a, b) => (
    state.clubs[b].reputation - state.clubs[a].reputation || a.localeCompare(b)
  ));
  for (const clubId of clubIds) {
    const club = state.clubs[clubId];
    if (!club) continue;
    const squad = seniorByClub.get(clubId) ?? [];

    while (squad.length < MIN_SQUAD) {
      const group = deficitGroup(squad);
      const groupList = freeAgentsByGroup[group];
      while (groupPointers[group] < groupList.length && (
        signed.has(groupList[groupPointers[group]].id)
        || expectedReputationForOverall(recruitment.get(groupList[groupPointers[group]].id)!.rating) > club.reputation + MAX_PLAYER_REPUTATION_GAP
      )) {
        groupPointers[group] += 1;
      }
      let player: Player | null = groupList[groupPointers[group]] ?? null;
      // Keep a player who is below this club's level available for weaker clubs later.
      if (player && recruitment.get(player.id)!.maxReputation < club.reputation) player = null;
      if (!player) {
        while (anyPointer < freeAgents.length && (
          signed.has(freeAgents[anyPointer].id)
          || expectedReputationForOverall(recruitment.get(freeAgents[anyPointer].id)!.rating) > club.reputation + MAX_PLAYER_REPUTATION_GAP
        )) {
          anyPointer += 1;
        }
        player = freeAgents[anyPointer] ?? null;
        if (player && recruitment.get(player.id)!.maxReputation < club.reputation) player = null;
      }
      if (!player) break;

      signed.add(player.id);
      player.clubId = club.id;
      player.salary = Math.max(player.salary, MIN_FREE_AGENT_SALARY);
      player.contractUntilSeason = season.year + 2;

      const transfer: Transfer = {
        id: uniqueTransferId(season, player.id, club.id, existingTransferIds),
        seasonId: season.id,
        type: 'player',
        window: 'offseason',
        week: FREE_AGENT_WEEK,
        playerId: player.id,
        fromClubId: null,
        toClubId: club.id,
        fee: 0,
        salary: player.salary,
      };
      season.transfers.push(transfer);
      player.transferHistory.push({
        transferId: transfer.id,
        seasonId: season.id,
        fromClubId: null,
        toClubId: club.id,
        fee: 0,
      });
      transfers.push(transfer);
      squad.push(player);
    }
  }

  if (signed.size > 0) {
    season.freeAgentPlayerIds = season.freeAgentPlayerIds.filter((id) => !signed.has(id));
  }

  return transfers;
}

export function rebuildClubBudgets(state: GameState): void {
  const payrollByClub = new Map<ClubId, number>();
  for (const player of Object.values(state.players)) {
    if (!player.clubId || player.retired || (player.squad ?? 'senior') !== 'senior') continue;
    payrollByClub.set(player.clubId, (payrollByClub.get(player.clubId) ?? 0) + player.salary);
  }
  for (const club of Object.values(state.clubs)) {
    const payroll = payrollByClub.get(club.id) ?? 0;
    club.wageBudget = Math.max(
      Math.round(payroll * 1.25),
      Math.round(club.wageBudget),
    );
    club.transferBudget = Math.max(
      10_000,
      Math.round(club.transferBudget),
    );
  }
}

export function collectFreeAgents(state: GameState, season: Season): void {
  season.freeAgentPlayerIds = [...new Set(Object.values(state.players)
    .filter((player) => player.clubId === null && !player.retired)
    .map((player) => player.id))].sort();
  season.freeAgentStaffIds = [...new Set(Object.values(state.staff)
    .filter((member) => member.clubId === null && !member.nationalTeamId && !member.retired)
    .map((member) => member.id))].sort();
}

export function applyPendingClubMoves(state: GameState): void {
  for (const club of Object.values(state.clubs)) {
    if (!club.nextCompetitionId) continue;
    const target = state.competitions[club.nextCompetitionId];
    if (!target || target.type !== 'league' || !target.tier) {
      throw new Error(`Pending destination ${club.nextCompetitionId} for ${club.id} is not a domestic league`);
    }
    club.competitionId = target.id;
    club.tier = target.tier;
    delete club.nextCompetitionId;
  }
}

function buildDomesticCompetitionClubs(state: GameState): Record<CompetitionId, ClubId[]> {
  const competitionClubs: Record<CompetitionId, ClubId[]> = {};
  const seen = new Set<ClubId>();
  let domesticClubCount = 0;

  for (const competition of Object.values(state.competitions).filter(isDomesticLeague)) {
    const clubIds = Object.values(state.clubs)
      .filter((club) => club.competitionId === competition.id)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .map((club) => club.id);
    const target = competition.nextTeamCount ?? clubIds.length;
    if (target !== 0 && (!Number.isInteger(target) || target < 3 || target > 24)) {
      throw new Error(
        `${competition.id} has invalid team count ${target} (expected 0 or 3–24)`,
      );
    }
    if (clubIds.length !== target) {
      throw new Error(
        `${competition.id} expects ${target} clubs, got ${clubIds.length}`,
      );
    }
    if (new Set(clubIds).size !== clubIds.length) {
      throw new Error(`${competition.id} contains a duplicate club`);
    }
    for (const clubId of clubIds) {
      if (seen.has(clubId)) throw new Error(`Club ${clubId} appears in more than one domestic league`);
      seen.add(clubId);
    }
    competition.teamCount = target;
    delete competition.nextTeamCount;
    domesticClubCount += clubIds.length;
    competitionClubs[competition.id] = clubIds;
  }

  if (domesticClubCount !== Object.keys(state.clubs).length) {
    throw new Error(
      `Rollover assigned ${domesticClubCount} clubs across domestic leagues, expected ${Object.keys(state.clubs).length}`,
    );
  }
  return competitionClubs;
}

export function startNextSeason(state: GameState): Season {
  const oldSeason = currentSeason(state);
  if (oldSeason.phase !== 'offseason' || oldSeason.offseasonWeek !== ROLLOVER_WEEK) {
    throw new Error('Start next season is only available after all 8 off-season weeks');
  }
  assertWorldReadyForNextSeason(state);
  returnExpiredLoans(state, oldSeason);

  state.awards ??= {};
  state.awards[oldSeason.id] = computeSeasonAwards(state, oldSeason);

  state.teamOfTournament ??= {};
  state.teamOfTournament[oldSeason.id] = computeTeamOfTournament(state, oldSeason);

  const rolloverSeed = `${state.seed}:${oldSeason.id}:rollover`;
  // One deterministic player order is reused by all rollover steps; sorting 133k ids
  // per step dominated this phase before wave 7.
  const players = getSortedPlayers(state);
  developPlayers(state, createRng(`${rolloverSeed}:develop`), players);
  processResidencyNaturalization(state, createRng(`${rolloverSeed}:naturalization`), players);
  processContracts(state, createRng(`${rolloverSeed}:contracts`), players);
  processRetirements(state, createRng(`${rolloverSeed}:retirements`), players);
  fillSquadsFromFreeAgents(state);
  processYouthIntake(state, createRng(`${rolloverSeed}:youth`));
  ensureClubStaff(state, createRng(`${rolloverSeed}:staff`));
  applyPromotionRelegation(state, oldSeason);
  applyPendingClubMoves(state);
  rebuildClubBudgets(state);

  const nextYear = oldSeason.year + 1;
  const nextSeasonId = seasonIdFor(nextYear);
  const competitionClubs = buildDomesticCompetitionClubs(state);
  const domesticCompetitions = Object.values(state.competitions).filter(isDomesticLeague);

  const nextSeason: Season = {
    id: nextSeasonId,
    year: nextYear,
    currentWeek: 1,
    phase: 'regular',
    midseasonWeek: 0,
    offseasonWeek: 0,
    competitionClubs,
    continentalStages: {},
    fixtures: [],
    standings: {},
    matches: {},
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
  };

  const standings: Record<CompetitionId, Standing[]> = {};
  for (const competition of domesticCompetitions) {
    const clubIds = competitionClubs[competition.id];
    if (clubIds.length === 0) continue;
    standings[competition.id] = createStandings(competition.id, clubIds);
    nextSeason.fixtures.push(...generateDomesticFixtures({
      competition,
      clubIds,
      seasonId: nextSeason.id,
      seasonYear: nextYear,
      rng: createRng(`${state.seed}:${nextSeasonId}:${competition.id}`),
    }));
  }
  nextSeason.standings = standings;
  collectFreeAgents(state, nextSeason);

  state.seasons.push(nextSeason);
  state.currentSeasonId = nextSeason.id;
  initializeContinentalCompetitions(
    state,
    createRng(`${state.seed}:${nextSeasonId}:continental`),
    oldSeason,
  );
  initializeDomesticCups(state, createRng(`${state.seed}:${nextSeasonId}:cups`));
  initializeSuperCups(
    state,
    createRng(`${state.seed}:${nextSeasonId}:supercups`),
    oldSeason,
  );
  initializeYouthLeague(
    state,
    createRng(`${state.seed}:${nextSeasonId}:youth-league`),
    oldSeason,
  );
  if (state.nationalTeams) {
    registerInternationalCompetitions(state);
    syncQualifierStandingsToCycle(state, oldSeason);
    const nextSummerYear = nextYear + 1;
    const nextU20EditionYear = nextSummerYear % 2 === 0 ? nextSummerYear + 1 : nextSummerYear;
    refreshNationalTeamSquads(state, `${nextYear}-09-01`, undefined, nextU20EditionYear);
    processNationalStaffContracts(state, createRng(`${rolloverSeed}:nt-staff`), nextYear);
    initializeWorldCupQualifiersForSeason(
      state,
      nextSeason,
      createRng(`${state.seed}:${nextSeasonId}:wcq`),
    );
    initializeU20QualifiersForSeason(
      state,
      nextSeason,
      createRng(`${state.seed}:${nextSeasonId}:u20q`),
    );
    initializeNationsLeagueForSeason(
      state,
      nextSeason,
      createRng(`${state.seed}:${nextSeasonId}:nations-league`),
    );
    ensureSummerTournamentHosts(state, nextSeason);
    ensureMidseasonTournamentHosts(state, nextSeason);
  }
  // Bound per-player history retention; oldest rows are backstory by now.
  for (const player of Object.values(state.players)) {
    if (player.clubHistory.length > 8) player.clubHistory = player.clubHistory.slice(-8);
    if (player.transferHistory.length > 8) player.transferHistory = player.transferHistory.slice(-8);
  }
  // Last step: every rollover reader of outgoing matches (performance,
  // awards, coefficients, supercups) has run by now. Clear the awards tally
  // cache too so its seenMatches map cannot pin archived domestic matches.
  clearAwardsTallyCache(oldSeason);
  lastAwardsMatchCount.delete(oldSeason);
  archiveSeasonMatches(state, oldSeason);
  state.updatedAt = new Date().toISOString();
  return nextSeason;
}
