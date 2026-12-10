import { archiveSeasonMatches, currentSeason } from '../domain/selectors';
import type {
  Club,
  ClubId,
  CompetitionId,
  ContinentalStage,
  CountryId,
  Fixture,
  FixtureStatus,
  GameState,
  Injury,
  Match,
  MatchId,
  NationalTeamId,
  Player,
  PlayerClubHistory,
  PlayerId,
  PlayerLoan,
  PlayerTransferHistory,
  Referee,
  Season,
  RefereeId,
  SeasonId,
  SeasonPhase,
  Staff,
  StaffId,
  Standing,
  Transfer,
  TransferWindow,
} from '../domain/types';

export const PLAYER_FLOAT_STRIDE = 4;
export const PLAYER_INT_STRIDE = 7;

type PlayerInternationalFields = Pick<
  Player,
  | 'internationalCaps'
  | 'internationalGoals'
  | 'internationalAssists'
  | 'u20Caps'
  | 'u20Goals'
  | 'u20Assists'
  | 'capTiedCountryId'
  | 'internationalSuspensionMatches'
>;

function internationalFields(player: Player): PlayerInternationalFields {
  return {
    internationalCaps: player.internationalCaps,
    internationalGoals: player.internationalGoals,
    internationalAssists: player.internationalAssists,
    u20Caps: player.u20Caps,
    u20Goals: player.u20Goals,
    u20Assists: player.u20Assists,
    capTiedCountryId: player.capTiedCountryId,
    internationalSuspensionMatches: player.internationalSuspensionMatches,
  };
}

export interface FixtureResultPatch {
  index: number;
  status: FixtureStatus;
  homeScore: number | null;
  awayScore: number | null;
  matchId: MatchId | null;
}

export interface PlayerFieldPatch {
  international?: PlayerInternationalFields;
  nationalityId?: CountryId;
  secondNationalityId?: CountryId | null;
  naturalized?: boolean;
  residencyCountryId?: CountryId | null;
  residencySeasons?: number | null;
  clubId?: ClubId | null;
  retired?: boolean;
  salary?: number;
  contractUntilSeason?: number;
  injury?: Injury | null;
  injuryHistory?: Injury[];
  clubHistory?: PlayerClubHistory[];
  transferHistory?: PlayerTransferHistory[];
  loan?: PlayerLoan | null;
}

export interface PlayerScalarSnapshot {
  baseSeasonId: SeasonId;
  playerCount: number;
  playerOrderHash: number;
  floats: Float64Array | null;
  ints: Int32Array | null;
}

/** Season rollover carries the freshly generated season plus the world entities it rewrote. */
export interface RolloverDelta {
  newSeason: Season;
  countries: GameState['countries'];
  competitions: GameState['competitions'];
  clubs: GameState['clubs'];
  staff: GameState['staff'];
  referees: GameState['referees'];
  nationalTeams?: GameState['nationalTeams'];
  internationalCycle?: GameState['internationalCycle'];
  awards?: GameState['awards'];
  teamOfTournament?: GameState['teamOfTournament'];
  /** Packed post-rollover attributes (8 uint8/player) for pre-rollover players. */
  playerAttributes?: Uint8Array;
  /** Packed post-rollover transfer values (1 float64/player) for pre-rollover players. */
  playerValues?: Float64Array;
  /** Packed post-rollover squads (0=senior, 1=u19) for pre-rollover players. */
  playerSquads?: Uint8Array;
}

export interface StoredSimulationDelta {
  seasonId: SeasonId;
  currentWeek: number;
  phase: SeasonPhase;
  midseasonWeek: number;
  offseasonWeek: number;
  updatedAt: string;
  awards?: GameState['awards'];
  playerCount: number;
  playerOrderHash: number;
  newMatches: Record<MatchId, Match>;
  updatedFixtures: FixtureResultPatch[];
  appendedFixtures: Fixture[];
  standings: Record<CompetitionId, Standing[]>;
  continentalStages: Record<CompetitionId, ContinentalStage>;
  competitionClubs?: Record<CompetitionId, ClubId[]>;
  tournamentDraws?: Season['tournamentDraws'];
  tournamentHosts?: Season['tournamentHosts'];
  regionalAlternateSquads?: Season['regionalAlternateSquads'];
  nationalTeams?: GameState['nationalTeams'];
  internationalCycle?: GameState['internationalCycle'];
  nationalCoachReviewedTournaments?: CompetitionId[];
  nationalCoachReviewedWindows?: TransferWindow[];
  appendedTransfers: Transfer[];
  freeAgentPlayerIds?: PlayerId[];
  freeAgentStaffIds?: StaffId[];
  updatedClubs: Record<ClubId, Club>;
  updatedStaff: Record<StaffId, Staff>;
  updatedReferees: Record<RefereeId, Referee>;
  playerPatches: Record<PlayerId, PlayerFieldPatch>;
  appendedPlayers?: Player[];
  rollover?: RolloverDelta;
}

export interface SimulationDelta extends StoredSimulationDelta {
  playerFloats: Float64Array;
  playerInts: Int32Array;
}

export interface StateCheckpoint {
  seasonId: SeasonId;
  prevOffseasonWeek: number;
  prevMatchCount: number;
  prevFixtureCount: number;
  prevFixtureStatuses: Uint8Array;
  prevTransferCount: number;
  prevFreeAgentPlayerLen: number;
  prevFreeAgentStaffLen: number;
  prevReviewedTournamentsLen: number;
  prevReviewedWindowsLen: number;
  prevStandings: Record<CompetitionId, Standing[]>;
  prevCompetitionClubs: Record<CompetitionId, ClubId[]>;
  clubIds: ClubId[];
  prevClubBudgets: Float64Array;
  refereeIds: RefereeId[];
  prevRefereeMatches: Int32Array;
  staffIds: StaffId[];
  staffIndex: Map<StaffId, number>;
  prevStaffClubIds: (ClubId | null)[];
  prevStaffNationalTeamIds: (NationalTeamId | null)[];
  prevStaffRoles: Staff['role'][];
  prevStaffRetired: Uint8Array;
  prevStaffSalaries: Float64Array;
  prevStaffContracts: Int32Array;
  prevStaffHistoryLen: Int32Array;
  prevStaffNationalTeamHistoryLen: Int32Array;
  playerIds: PlayerId[];
  playerOrderHash: number;
  prevPlayerClubIds: (ClubId | null)[];
  prevPlayerRetired: Uint8Array;
  prevPlayerSalaries: Float64Array;
  prevPlayerContracts: Int32Array;
  prevPlayerInjuries: (Injury | null)[];
  prevPlayerInjuryWeeks: Int16Array;
  prevPlayerInjuryHistoryLen: Int32Array;
  prevPlayerClubHistoryLen: Int32Array;
  prevPlayerTransferHistoryLen: Int32Array;
  prevPlayerLoans: (PlayerLoan | null)[];
  prevPlayerNationalityIds: CountryId[];
  prevPlayerSecondNationalityIds: (CountryId | undefined)[];
  prevPlayerNaturalized: Uint8Array;
  prevPlayerResidencyCountryIds: (CountryId | undefined)[];
  prevPlayerResidencySeasons: Int16Array;
  prevPlayerIntlNums: Int32Array;
  prevPlayerCapTied: (CountryId | null | undefined)[];
}

function hashIdInto(hash: number, id: string): number {
  const len = id.length;
  let h = Math.imul(hash ^ len, 16777619);
  if (len > 0) {
    h = Math.imul(h ^ id.charCodeAt(0), 16777619);
    h = Math.imul(h ^ id.charCodeAt(len >>> 1), 16777619);
    const tailStart = len > 4 ? len - 4 : 0;
    for (let i = tailStart; i < len; i += 1) {
      h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    }
  }
  return h;
}

export function computePlayerOrderHash(players: Record<PlayerId, Player>): {
  playerCount: number;
  playerOrderHash: number;
} {
  let hash = 2166136261;
  let count = 0;
  for (const id in players) {
    count += 1;
    hash = hashIdInto(hash, id);
  }
  return { playerCount: count, playerOrderHash: hash >>> 0 };
}

export function captureStateCheckpoint(state: GameState): StateCheckpoint {
  const season = currentSeason(state);
  const fixtures = season.fixtures;
  const prevFixtureStatuses = new Uint8Array(fixtures.length);
  for (let i = 0; i < fixtures.length; i += 1) {
    prevFixtureStatuses[i] = fixtures[i].status === 'completed' ? 1 : 0;
  }

  const clubIds = Object.keys(state.clubs);
  const prevClubBudgets = new Float64Array(clubIds.length);
  for (let i = 0; i < clubIds.length; i += 1) {
    prevClubBudgets[i] = state.clubs[clubIds[i]].transferBudget;
  }

  const refereeIds = Object.keys(state.referees);
  const prevRefereeMatches = new Int32Array(refereeIds.length);
  for (let i = 0; i < refereeIds.length; i += 1) {
    prevRefereeMatches[i] = state.referees[refereeIds[i]].matches;
  }

  const staffIds = Object.keys(state.staff);
  const staffIndex = new Map<StaffId, number>();
  const prevStaffClubIds: (ClubId | null)[] = new Array(staffIds.length);
  const prevStaffNationalTeamIds: (NationalTeamId | null)[] = new Array(staffIds.length);
  const prevStaffRoles: Staff['role'][] = new Array(staffIds.length);
  const prevStaffRetired = new Uint8Array(staffIds.length);
  const prevStaffSalaries = new Float64Array(staffIds.length);
  const prevStaffContracts = new Int32Array(staffIds.length);
  const prevStaffHistoryLen = new Int32Array(staffIds.length);
  const prevStaffNationalTeamHistoryLen = new Int32Array(staffIds.length);
  for (let i = 0; i < staffIds.length; i += 1) {
    const id = staffIds[i];
    const member = state.staff[id];
    staffIndex.set(id, i);
    prevStaffClubIds[i] = member.clubId;
    prevStaffNationalTeamIds[i] = member.nationalTeamId ?? null;
    prevStaffRoles[i] = member.role;
    prevStaffRetired[i] = member.retired ? 1 : 0;
    prevStaffSalaries[i] = member.salary;
    prevStaffContracts[i] = member.contractUntilSeason;
    prevStaffHistoryLen[i] = member.clubHistory.length;
    prevStaffNationalTeamHistoryLen[i] = member.nationalTeamHistory?.length ?? 0;
  }

  const playerIds = Object.keys(state.players);
  const n = playerIds.length;
  const prevPlayerClubIds: (ClubId | null)[] = new Array(n);
  const prevPlayerRetired = new Uint8Array(n);
  const prevPlayerSalaries = new Float64Array(n);
  const prevPlayerContracts = new Int32Array(n);
  const prevPlayerInjuries: (Injury | null)[] = new Array(n);
  const prevPlayerInjuryWeeks = new Int16Array(n);
  const prevPlayerInjuryHistoryLen = new Int32Array(n);
  const prevPlayerClubHistoryLen = new Int32Array(n);
  const prevPlayerTransferHistoryLen = new Int32Array(n);
  const prevPlayerLoans: (PlayerLoan | null)[] = new Array(n);
  const prevPlayerNationalityIds: CountryId[] = new Array(n);
  const prevPlayerSecondNationalityIds: (CountryId | undefined)[] = new Array(n);
  const prevPlayerNaturalized = new Uint8Array(n);
  const prevPlayerResidencyCountryIds: (CountryId | undefined)[] = new Array(n);
  const prevPlayerResidencySeasons = new Int16Array(n);
  const prevPlayerIntlNums = new Int32Array(n * 7);
  const prevPlayerCapTied: (CountryId | null | undefined)[] = new Array(n);
  let hash = 2166136261;

  for (let i = 0; i < n; i += 1) {
    const id = playerIds[i];
    const player = state.players[id];
    hash = hashIdInto(hash, id);

    prevPlayerClubIds[i] = player.clubId;
    prevPlayerRetired[i] = player.retired ? 1 : 0;
    prevPlayerSalaries[i] = player.salary;
    prevPlayerContracts[i] = player.contractUntilSeason;
    prevPlayerInjuries[i] = player.injury;
    prevPlayerInjuryWeeks[i] = player.injury ? player.injury.weeksOut : -1;
    prevPlayerInjuryHistoryLen[i] = player.injuryHistory.length;
    prevPlayerClubHistoryLen[i] = player.clubHistory.length;
    prevPlayerTransferHistoryLen[i] = player.transferHistory.length;
    prevPlayerLoans[i] = player.loan ?? null;
    prevPlayerNationalityIds[i] = player.nationalityId;
    prevPlayerSecondNationalityIds[i] = player.secondNationalityId;
    prevPlayerNaturalized[i] = player.naturalized ? 1 : 0;
    prevPlayerResidencyCountryIds[i] = player.residencyCountryId;
    prevPlayerResidencySeasons[i] = player.residencySeasons ?? -1;
    const base = i * 7;
    prevPlayerIntlNums[base] = player.internationalCaps ?? -1;
    prevPlayerIntlNums[base + 1] = player.internationalGoals ?? -1;
    prevPlayerIntlNums[base + 2] = player.internationalAssists ?? -1;
    prevPlayerIntlNums[base + 3] = player.u20Caps ?? -1;
    prevPlayerIntlNums[base + 4] = player.u20Goals ?? -1;
    prevPlayerIntlNums[base + 5] = player.u20Assists ?? -1;
    prevPlayerIntlNums[base + 6] = player.internationalSuspensionMatches ?? -1;
    prevPlayerCapTied[i] = player.capTiedCountryId;
  }

  return {
    seasonId: season.id,
    prevOffseasonWeek: season.offseasonWeek,
    prevMatchCount: Object.keys(season.matches).length,
    prevFixtureCount: fixtures.length,
    prevFixtureStatuses,
    prevTransferCount: season.transfers.length,
    prevFreeAgentPlayerLen: season.freeAgentPlayerIds.length,
    prevFreeAgentStaffLen: season.freeAgentStaffIds.length,
    prevReviewedTournamentsLen: season.nationalCoachReviewedTournaments?.length ?? 0,
    prevReviewedWindowsLen: season.nationalCoachReviewedWindows?.length ?? 0,
    prevStandings: { ...season.standings },
    prevCompetitionClubs: { ...season.competitionClubs },
    clubIds,
    prevClubBudgets,
    refereeIds,
    prevRefereeMatches,
    staffIds,
    staffIndex,
    prevStaffClubIds,
    prevStaffNationalTeamIds,
    prevStaffRoles,
    prevStaffRetired,
    prevStaffSalaries,
    prevStaffContracts,
    prevStaffHistoryLen,
    prevStaffNationalTeamHistoryLen,
    playerIds,
    playerOrderHash: hash >>> 0,
    prevPlayerClubIds,
    prevPlayerRetired,
    prevPlayerSalaries,
    prevPlayerContracts,
    prevPlayerInjuries,
    prevPlayerInjuryWeeks,
    prevPlayerInjuryHistoryLen,
    prevPlayerClubHistoryLen,
    prevPlayerTransferHistoryLen,
    prevPlayerLoans,
    prevPlayerNationalityIds,
    prevPlayerSecondNationalityIds,
    prevPlayerNaturalized,
    prevPlayerResidencyCountryIds,
    prevPlayerResidencySeasons,
    prevPlayerIntlNums,
    prevPlayerCapTied,
  };
}

export function buildSimulationDelta(
  state: GameState,
  checkpoint: StateCheckpoint,
  rollover?: RolloverDelta,
): SimulationDelta | null {
  const season = currentSeason(state);
  if (season.id !== checkpoint.seasonId) return null;

  const currentPlayerIds = rollover ? Object.keys(state.players) : null;
  if (!rollover) {
    let currentCount = 0;
    for (const _ in state.players) currentCount += 1;
    if (currentCount !== checkpoint.playerIds.length) return null;
  }

  // Rollover archives outgoing domestic matches in place and adds no new
  // matches to the outgoing season, so skip the append-only match count check.
  const matchKeys = rollover ? [] : Object.keys(season.matches);
  if (!rollover && matchKeys.length < checkpoint.prevMatchCount) return null;
  if (season.fixtures.length < checkpoint.prevFixtureCount) return null;

  const newMatches: Record<MatchId, Match> = {};
  const dirtyStandingCompetitions = new Set<CompetitionId>();
  if (!rollover) {
    for (let i = checkpoint.prevMatchCount; i < matchKeys.length; i += 1) {
      const id = matchKeys[i];
      const match = season.matches[id];
      newMatches[id] = match;
      if (season.standings[match.competitionId]) {
        dirtyStandingCompetitions.add(match.competitionId);
      }
    }
  }

  const updatedFixtures: FixtureResultPatch[] = [];
  for (let i = 0; i < checkpoint.prevFixtureCount; i += 1) {
    const fixture = season.fixtures[i];
    const completed = fixture.status === 'completed' ? 1 : 0;
    if (completed !== checkpoint.prevFixtureStatuses[i]) {
      updatedFixtures.push({
        index: i,
        status: fixture.status,
        homeScore: fixture.homeScore,
        awayScore: fixture.awayScore,
        matchId: fixture.matchId,
      });
    }
  }
  const appendedFixtures = season.fixtures.slice(checkpoint.prevFixtureCount);

  for (const compId in season.standings) {
    if (season.standings[compId] !== checkpoint.prevStandings[compId]) {
      dirtyStandingCompetitions.add(compId);
    }
  }
  const standings: Record<CompetitionId, Standing[]> = {};
  for (const compId of dirtyStandingCompetitions) {
    if (season.standings[compId]) {
      standings[compId] = season.standings[compId];
    }
  }

  let competitionClubs: Record<CompetitionId, ClubId[]> | undefined;
  for (const compId in season.competitionClubs) {
    if (season.competitionClubs[compId] !== checkpoint.prevCompetitionClubs[compId]) {
      if (!competitionClubs) competitionClubs = {};
      competitionClubs[compId] = season.competitionClubs[compId];
    }
  }

  const appendedTransfers = season.transfers.slice(checkpoint.prevTransferCount);
  const transfersChanged = appendedTransfers.length > 0;
  const freeAgentPlayerIds =
    transfersChanged || season.freeAgentPlayerIds.length !== checkpoint.prevFreeAgentPlayerLen
      ? [...season.freeAgentPlayerIds]
      : undefined;
  const freeAgentStaffIds =
    transfersChanged || season.freeAgentStaffIds.length !== checkpoint.prevFreeAgentStaffLen
      ? [...season.freeAgentStaffIds]
      : undefined;

  const updatedClubs: Record<ClubId, Club> = {};
  for (let i = 0; i < checkpoint.clubIds.length; i += 1) {
    const id = checkpoint.clubIds[i];
    const club = state.clubs[id];
    if (club && club.transferBudget !== checkpoint.prevClubBudgets[i]) {
      updatedClubs[id] = club;
    }
  }

  const updatedReferees: Record<RefereeId, Referee> = {};
  for (let i = 0; i < checkpoint.refereeIds.length; i += 1) {
    const id = checkpoint.refereeIds[i];
    const referee = state.referees[id];
    if (referee && referee.matches !== checkpoint.prevRefereeMatches[i]) {
      updatedReferees[id] = referee;
    }
  }

  const ranFinalizeHistory = checkpoint.prevOffseasonWeek === 0 && season.offseasonWeek > 0;
  const updatedStaff: Record<StaffId, Staff> = {};
  let staffNationalTeamChanged = false;
  for (const id in state.staff) {
    const member = state.staff[id];
    const prevIdx = checkpoint.staffIndex.get(id);
    if (prevIdx === undefined) {
      updatedStaff[id] = member;
      if (member.nationalTeamId) staffNationalTeamChanged = true;
      continue;
    }
    const ntChanged = (member.nationalTeamId ?? null) !== checkpoint.prevStaffNationalTeamIds[prevIdx];
    if (ntChanged) staffNationalTeamChanged = true;
    const ntHistoryChanged =
      (member.nationalTeamHistory?.length ?? 0) !== checkpoint.prevStaffNationalTeamHistoryLen[prevIdx];
    const changed =
      member.clubId !== checkpoint.prevStaffClubIds[prevIdx]
      || ntChanged
      || member.role !== checkpoint.prevStaffRoles[prevIdx]
      || (member.retired ? 1 : 0) !== checkpoint.prevStaffRetired[prevIdx]
      || member.salary !== checkpoint.prevStaffSalaries[prevIdx]
      || member.contractUntilSeason !== checkpoint.prevStaffContracts[prevIdx]
      || member.clubHistory.length !== checkpoint.prevStaffHistoryLen[prevIdx]
      || ntHistoryChanged
      || (ranFinalizeHistory && (
        member.clubHistory.some((h) => h.seasonId === season.id)
        || Boolean(member.nationalTeamHistory?.some((h) => h.seasonId === season.id))
      ));
    if (changed) {
      updatedStaff[id] = member;
    }
  }

  const n = checkpoint.playerIds.length;
  // During a rollover youth intake appends players, so scalar arrays describe
  // the new order while patches still describe the players captured in the checkpoint.
  const scalarIds = currentPlayerIds ?? checkpoint.playerIds;
  const playerFloats = new Float64Array(scalarIds.length * PLAYER_FLOAT_STRIDE);
  const playerInts = new Int32Array(scalarIds.length * PLAYER_INT_STRIDE);
  for (let i = 0; i < scalarIds.length; i += 1) {
    const player = state.players[scalarIds[i]];
    if (!player) return null;
    const fBase = i * PLAYER_FLOAT_STRIDE;
    playerFloats[fBase] = player.fitness;
    playerFloats[fBase + 1] = player.form;
    playerFloats[fBase + 2] = player.morale;
    playerFloats[fBase + 3] = player.seasonStats.ratingSum;
    const iBase = i * PLAYER_INT_STRIDE;
    playerInts[iBase] = player.suspensionMatches;
    playerInts[iBase + 1] = player.seasonStats.appearances;
    playerInts[iBase + 2] = player.seasonStats.goals;
    playerInts[iBase + 3] = player.seasonStats.assists;
    playerInts[iBase + 4] = player.seasonStats.yellowCards;
    playerInts[iBase + 5] = player.seasonStats.redCards;
    playerInts[iBase + 6] = player.seasonStats.minutes;
  }

  const playerPatches: Record<PlayerId, PlayerFieldPatch> = {};
  const prevIntlNums = checkpoint.prevPlayerIntlNums;
  const prevCapTied = checkpoint.prevPlayerCapTied;
  for (let i = 0; i < n; i += 1) {
    const id = checkpoint.playerIds[i];
    const player = state.players[id];
    if (!player) return null;

    let patch: PlayerFieldPatch | null = null;
    const base = i * 7;
    if (
      (player.internationalCaps ?? -1) !== prevIntlNums[base]
      || (player.internationalGoals ?? -1) !== prevIntlNums[base + 1]
      || (player.internationalAssists ?? -1) !== prevIntlNums[base + 2]
      || (player.u20Caps ?? -1) !== prevIntlNums[base + 3]
      || (player.u20Goals ?? -1) !== prevIntlNums[base + 4]
      || (player.u20Assists ?? -1) !== prevIntlNums[base + 5]
      || (player.internationalSuspensionMatches ?? -1) !== prevIntlNums[base + 6]
      || player.capTiedCountryId !== prevCapTied[i]
    ) {
      patch = { international: internationalFields(player) };
    }
    if (player.clubId !== checkpoint.prevPlayerClubIds[i]) {
      patch = patch ?? {};
      patch.clubId = player.clubId;
    }
    if (player.nationalityId !== checkpoint.prevPlayerNationalityIds[i]) {
      patch = patch ?? {};
      patch.nationalityId = player.nationalityId;
    }
    if (player.secondNationalityId !== checkpoint.prevPlayerSecondNationalityIds[i]) {
      patch = patch ?? {};
      patch.secondNationalityId = player.secondNationalityId ?? null;
    }
    if ((player.naturalized ? 1 : 0) !== checkpoint.prevPlayerNaturalized[i]) {
      patch = patch ?? {};
      patch.naturalized = player.naturalized;
    }
    if (player.residencyCountryId !== checkpoint.prevPlayerResidencyCountryIds[i]) {
      patch = patch ?? {};
      patch.residencyCountryId = player.residencyCountryId ?? null;
    }
    if ((player.residencySeasons ?? -1) !== checkpoint.prevPlayerResidencySeasons[i]) {
      patch = patch ?? {};
      patch.residencySeasons = player.residencySeasons ?? null;
    }
    const prevLoan = checkpoint.prevPlayerLoans[i] ?? null;
    const currentLoan = player.loan ?? null;
    if (
      currentLoan?.fromClubId !== prevLoan?.fromClubId
      || currentLoan?.untilSeason !== prevLoan?.untilSeason
      || currentLoan?.transferId !== prevLoan?.transferId
    ) {
      patch = patch ?? {};
      patch.loan = currentLoan;
    }
    if ((player.retired ? 1 : 0) !== checkpoint.prevPlayerRetired[i]) {
      patch = patch ?? {};
      patch.retired = player.retired;
    }
    if (player.salary !== checkpoint.prevPlayerSalaries[i]) {
      patch = patch ?? {};
      patch.salary = player.salary;
    }
    if (player.contractUntilSeason !== checkpoint.prevPlayerContracts[i]) {
      patch = patch ?? {};
      patch.contractUntilSeason = player.contractUntilSeason;
    }
    const injuryWeeks = player.injury ? player.injury.weeksOut : -1;
    if (
      player.injury !== checkpoint.prevPlayerInjuries[i]
      || injuryWeeks !== checkpoint.prevPlayerInjuryWeeks[i]
    ) {
      patch = patch ?? {};
      patch.injury = player.injury;
    }
    if (player.injuryHistory.length !== checkpoint.prevPlayerInjuryHistoryLen[i]) {
      patch = patch ?? {};
      patch.injuryHistory = player.injuryHistory;
    }
    const transferHistoryChanged =
      player.transferHistory.length !== checkpoint.prevPlayerTransferHistoryLen[i];
    if (transferHistoryChanged) {
      patch = patch ?? {};
      patch.transferHistory = player.transferHistory;
    }
    if (
      player.clubHistory.length !== checkpoint.prevPlayerClubHistoryLen[i]
      || transferHistoryChanged
      || (ranFinalizeHistory && player.clubHistory.some((h) => h.seasonId === season.id))
    ) {
      patch = patch ?? {};
      patch.clubHistory = player.clubHistory;
    }

    if (patch) {
      playerPatches[id] = patch;
    }
  }

  const playerOrder = rollover
    ? computePlayerOrderHash(state.players)
    : { playerCount: n, playerOrderHash: checkpoint.playerOrderHash };

  const hasInternationalActivity =
    !rollover
    && (
      Object.values(newMatches).some((m) => Boolean(state.nationalTeams?.[m.homeClubId]))
      || appendedFixtures.some((f) => Boolean(f.isInternational))
      || season.offseasonWeek !== checkpoint.prevOffseasonWeek
      || staffNationalTeamChanged
      || Boolean(season.tournamentDraws && Object.keys(season.tournamentDraws).length > 0)
      || Boolean(season.tournamentHosts && Object.keys(season.tournamentHosts).length > 0)
      || Boolean(season.regionalAlternateSquads && Object.keys(season.regionalAlternateSquads).length > 0)
    );
  const reviewedTournamentsChanged =
    (season.nationalCoachReviewedTournaments?.length ?? 0) !== checkpoint.prevReviewedTournamentsLen;
  const reviewedWindowsChanged =
    (season.nationalCoachReviewedWindows?.length ?? 0) !== checkpoint.prevReviewedWindowsLen;

  let rolloverWithPlayers: RolloverDelta | undefined = rollover;
  if (rollover && currentPlayerIds) {
    const playerAttributes = new Uint8Array(n * 8);
    const playerValues = new Float64Array(n);
    const playerSquads = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) {
      const player = state.players[checkpoint.playerIds[i]];
      const a = player.attributes;
      const base = i * 8;
      playerAttributes[base] = a.pace;
      playerAttributes[base + 1] = a.shooting;
      playerAttributes[base + 2] = a.passing;
      playerAttributes[base + 3] = a.dribbling;
      playerAttributes[base + 4] = a.defending;
      playerAttributes[base + 5] = a.physical;
      playerAttributes[base + 6] = a.goalkeeping;
      playerAttributes[base + 7] = a.potential;
      playerValues[i] = player.value;
      playerSquads[i] = player.squad === 'u19' ? 1 : 0;
    }
    rolloverWithPlayers = { ...rollover, playerAttributes, playerValues, playerSquads };
  }

  return {
    seasonId: season.id,
    currentWeek: season.currentWeek,
    phase: season.phase,
    midseasonWeek: season.midseasonWeek,
    offseasonWeek: season.offseasonWeek,
    updatedAt: state.updatedAt,
    ...(season.phase === 'offseason' && state.awards ? { awards: state.awards } : {}),
    playerCount: playerOrder.playerCount,
    playerOrderHash: playerOrder.playerOrderHash,
    newMatches,
    updatedFixtures,
    appendedFixtures,
    standings,
    continentalStages: { ...season.continentalStages },
    ...(competitionClubs ? { competitionClubs } : {}),
    ...(hasInternationalActivity && season.tournamentDraws
      ? { tournamentDraws: season.tournamentDraws }
      : {}),
    ...(hasInternationalActivity && season.tournamentHosts
      ? { tournamentHosts: season.tournamentHosts }
      : {}),
    ...(hasInternationalActivity && season.regionalAlternateSquads
      ? { regionalAlternateSquads: season.regionalAlternateSquads }
      : {}),
    ...(hasInternationalActivity && state.nationalTeams
      ? { nationalTeams: state.nationalTeams }
      : {}),
    ...(hasInternationalActivity && state.internationalCycle
      ? { internationalCycle: state.internationalCycle }
      : {}),
    ...(reviewedTournamentsChanged && season.nationalCoachReviewedTournaments
      ? { nationalCoachReviewedTournaments: [...season.nationalCoachReviewedTournaments] }
      : {}),
    ...(reviewedWindowsChanged && season.nationalCoachReviewedWindows
      ? { nationalCoachReviewedWindows: [...season.nationalCoachReviewedWindows] }
      : {}),
    appendedTransfers,
    ...(freeAgentPlayerIds ? { freeAgentPlayerIds } : {}),
    ...(freeAgentStaffIds ? { freeAgentStaffIds } : {}),
    updatedClubs,
    updatedStaff,
    updatedReferees,
    playerPatches,
    playerFloats,
    playerInts,
    ...(rolloverWithPlayers && currentPlayerIds
      ? {
          appendedPlayers: currentPlayerIds.slice(n).map((id) => state.players[id]),
          rollover: rolloverWithPlayers,
        }
      : {}),
  };
}

export function stripPlayerScalars(delta: SimulationDelta): {
  stored: StoredSimulationDelta;
  scalars: PlayerScalarSnapshot;
} {
  const { playerFloats, playerInts, ...stored } = delta;
  return {
    stored,
    scalars: {
      baseSeasonId: delta.seasonId,
      playerCount: delta.playerCount,
      playerOrderHash: delta.playerOrderHash,
      floats: playerFloats,
      ints: playerInts,
    },
  };
}

export function applyPlayerScalars(state: GameState, scalars: PlayerScalarSnapshot): void {
  if (!scalars.floats || !scalars.ints) return;
  const { playerCount, playerOrderHash } = computePlayerOrderHash(state.players);
  if (playerCount !== scalars.playerCount || playerOrderHash !== scalars.playerOrderHash) {
    throw new Error('Player scalar snapshot does not match state player order');
  }
  const floats = scalars.floats;
  const ints = scalars.ints;
  let i = 0;
  for (const id in state.players) {
    const player = state.players[id];
    const fBase = i * PLAYER_FLOAT_STRIDE;
    player.fitness = floats[fBase];
    player.form = floats[fBase + 1];
    player.morale = floats[fBase + 2];
    player.seasonStats.ratingSum = floats[fBase + 3];

    const iBase = i * PLAYER_INT_STRIDE;
    player.suspensionMatches = ints[iBase];
    player.seasonStats.appearances = ints[iBase + 1];
    player.seasonStats.goals = ints[iBase + 2];
    player.seasonStats.assists = ints[iBase + 3];
    player.seasonStats.yellowCards = ints[iBase + 4];
    player.seasonStats.redCards = ints[iBase + 5];
    player.seasonStats.minutes = ints[iBase + 6];
    i += 1;
  }
}

export function applySimulationDelta(
  base: GameState,
  delta: SimulationDelta | StoredSimulationDelta,
): GameState {
  const seasonIdx = base.seasons.findIndex((s) => s.id === delta.seasonId);
  if (seasonIdx < 0) {
    throw new Error(`Delta season ${delta.seasonId} not found in base state`);
  }
  const prevSeason = base.seasons[seasonIdx];

  const nextMatches = delta.rollover ? prevSeason.matches : { ...prevSeason.matches };
  for (const id in delta.newMatches) {
    nextMatches[id] = delta.newMatches[id];
  }

  const nextFixtures = prevSeason.fixtures.slice();
  for (let i = 0; i < delta.updatedFixtures.length; i += 1) {
    const patch = delta.updatedFixtures[i];
    nextFixtures[patch.index] = {
      ...nextFixtures[patch.index],
      status: patch.status,
      homeScore: patch.homeScore,
      awayScore: patch.awayScore,
      matchId: patch.matchId,
    };
  }
  if (delta.appendedFixtures.length > 0) {
    nextFixtures.push(...delta.appendedFixtures);
  }

  const nextStandings = { ...prevSeason.standings };
  for (const compId in delta.standings) {
    nextStandings[compId] = delta.standings[compId];
  }

  const nextCompetitionClubs = delta.competitionClubs
    ? { ...prevSeason.competitionClubs, ...delta.competitionClubs }
    : prevSeason.competitionClubs;

  const nextTransfers =
    delta.appendedTransfers.length > 0
      ? [...prevSeason.transfers, ...delta.appendedTransfers]
      : prevSeason.transfers;

  const nextSeason = {
    ...prevSeason,
    currentWeek: delta.currentWeek,
    phase: delta.phase,
    midseasonWeek: delta.midseasonWeek ?? prevSeason.midseasonWeek ?? 0,
    offseasonWeek: delta.offseasonWeek,
    matches: nextMatches,
    fixtures: nextFixtures,
    standings: nextStandings,
    continentalStages: delta.continentalStages,
    competitionClubs: nextCompetitionClubs,
    ...(delta.tournamentDraws !== undefined
      ? { tournamentDraws: delta.tournamentDraws }
      : {}),
    ...(delta.tournamentHosts !== undefined
      ? { tournamentHosts: delta.tournamentHosts }
      : {}),
    ...(delta.regionalAlternateSquads !== undefined
      ? { regionalAlternateSquads: delta.regionalAlternateSquads }
      : {}),
    ...(delta.nationalCoachReviewedTournaments !== undefined
      ? { nationalCoachReviewedTournaments: delta.nationalCoachReviewedTournaments }
      : {}),
    ...(delta.nationalCoachReviewedWindows !== undefined
      ? { nationalCoachReviewedWindows: delta.nationalCoachReviewedWindows }
      : {}),
    transfers: nextTransfers,
    freeAgentPlayerIds: delta.freeAgentPlayerIds ?? prevSeason.freeAgentPlayerIds,
    freeAgentStaffIds: delta.freeAgentStaffIds ?? prevSeason.freeAgentStaffIds,
  };

  const hasClubUpdates = Object.keys(delta.updatedClubs).length > 0;
  const nextClubs = hasClubUpdates ? { ...base.clubs, ...delta.updatedClubs } : base.clubs;

  const hasStaffUpdates = Object.keys(delta.updatedStaff).length > 0;
  const nextStaff = hasStaffUpdates ? { ...base.staff, ...delta.updatedStaff } : base.staff;

  const hasRefereeUpdates = Object.keys(delta.updatedReferees).length > 0;
  const nextReferees = hasRefereeUpdates
    ? { ...base.referees, ...delta.updatedReferees }
    : base.referees;

  const rolloverAttrs = delta.rollover?.playerAttributes;
  const rolloverValues = delta.rollover?.playerValues;
  const rolloverSquads = delta.rollover?.playerSquads;
  if (rolloverAttrs && rolloverValues && rolloverSquads) {
    let idx = 0;
    const count = rolloverValues.length;
    for (const id in base.players) {
      if (idx >= count) break;
      const player = base.players[id];
      const baseOff = idx * 8;
      // Mutate in place: replacing ~190k attribute objects per rollover is
      // pure churn on an already huge heap.
      const attrs = player.attributes;
      attrs.pace = rolloverAttrs[baseOff];
      attrs.shooting = rolloverAttrs[baseOff + 1];
      attrs.passing = rolloverAttrs[baseOff + 2];
      attrs.dribbling = rolloverAttrs[baseOff + 3];
      attrs.defending = rolloverAttrs[baseOff + 4];
      attrs.physical = rolloverAttrs[baseOff + 5];
      attrs.goalkeeping = rolloverAttrs[baseOff + 6];
      attrs.potential = rolloverAttrs[baseOff + 7];
      player.value = rolloverValues[idx];
      player.squad = rolloverSquads[idx] === 1 ? 'u19' : 'senior';
      idx += 1;
    }
  }

  if (delta.appendedPlayers) {
    for (const player of delta.appendedPlayers) base.players[player.id] = player;
  }

  for (const id in delta.playerPatches) {
    const player = base.players[id];
    if (!player) continue;
    const patch = delta.playerPatches[id];
    if (patch.international) Object.assign(player, patch.international);
    if (patch.nationalityId !== undefined) player.nationalityId = patch.nationalityId;
    if ('secondNationalityId' in patch) {
      if (patch.secondNationalityId) player.secondNationalityId = patch.secondNationalityId;
      else delete player.secondNationalityId;
    }
    if (patch.naturalized !== undefined) player.naturalized = patch.naturalized;
    if ('residencyCountryId' in patch) {
      if (patch.residencyCountryId) player.residencyCountryId = patch.residencyCountryId;
      else delete player.residencyCountryId;
    }
    if ('residencySeasons' in patch) {
      if (patch.residencySeasons !== null && patch.residencySeasons !== undefined) {
        player.residencySeasons = patch.residencySeasons;
      } else {
        delete player.residencySeasons;
      }
    }
    if ('clubId' in patch) player.clubId = patch.clubId ?? null;
    if (patch.retired !== undefined) player.retired = patch.retired;
    if (patch.salary !== undefined) player.salary = patch.salary;
    if (patch.contractUntilSeason !== undefined) {
      player.contractUntilSeason = patch.contractUntilSeason;
    }
    if ('injury' in patch) player.injury = patch.injury ?? null;
    if (patch.injuryHistory !== undefined) player.injuryHistory = patch.injuryHistory;
    if (patch.clubHistory !== undefined) player.clubHistory = patch.clubHistory;
    if (patch.transferHistory !== undefined) player.transferHistory = patch.transferHistory;
    if ('loan' in patch) player.loan = patch.loan ?? undefined;
  }

  if ('playerFloats' in delta && 'playerInts' in delta) {
    applyPlayerScalars(base, {
      baseSeasonId: delta.seasonId,
      playerCount: delta.playerCount,
      playerOrderHash: delta.playerOrderHash,
      floats: delta.playerFloats,
      ints: delta.playerInts,
    });
  }

  const nextSeasons = base.seasons.slice();
  nextSeasons[seasonIdx] = nextSeason;
  const rollover = delta.rollover;
  if (rollover) {
    nextSeasons.push(rollover.newSeason);
    // The worker archived its copy during rollover; mirror it on this side.
    archiveSeasonMatches(base, nextSeason);
  }

  return {
    ...base,
    updatedAt: delta.updatedAt,
    clubs: rollover ? rollover.clubs : nextClubs,
    staff: rollover ? rollover.staff : nextStaff,
    referees: rollover ? rollover.referees : nextReferees,
    countries: rollover ? rollover.countries : base.countries,
    competitions: rollover ? rollover.competitions : base.competitions,
    nationalTeams: rollover
      ? (rollover.nationalTeams ?? base.nationalTeams)
      : (delta.nationalTeams ?? base.nationalTeams),
    internationalCycle: rollover
      ? (rollover.internationalCycle ?? base.internationalCycle)
      : (delta.internationalCycle ?? base.internationalCycle),
    awards: rollover ? (rollover.awards ?? base.awards) : (delta.awards ?? base.awards),
    teamOfTournament: rollover
      ? (rollover.teamOfTournament ?? base.teamOfTournament)
      : base.teamOfTournament,
    currentSeasonId: rollover ? rollover.newSeason.id : base.currentSeasonId,
    seasons: nextSeasons,
  };
}
