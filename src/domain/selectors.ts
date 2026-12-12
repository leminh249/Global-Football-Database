import { getAge, seasonIdFor } from './format';
import { isNationalTeamId } from './teams';
import type {
  Club,
  ClubId,
  Competition,
  CompetitionId,
  GameState,
  Match,
  NationalTeamId,
  Player,
  PlayerId,
  Referee,
  RefereeId,
  Season,
  SeasonId,
  SquadType,
  Staff,
  StaffId,
} from './types';

export function getClubPlayers(
  players: Record<PlayerId, Player>,
  clubId: ClubId,
  squad?: SquadType,
  onDate?: string,
): Player[] {
  return Object.values(players).filter((player) => {
    if (player.clubId !== clubId || player.retired) return false;
    if (squad === 'u19') {
      if (player.squad !== 'u19') return false;
      return onDate ? getAge(player.birthDate, onDate) <= 19 : true;
    }
    return (player.squad ?? 'senior') === 'senior';
  });
}

export function getClubYouthPlayers(
  players: Record<PlayerId, Player>,
  clubId: ClubId,
  onDate?: string,
): Player[] {
  return getClubPlayers(players, clubId, 'u19', onDate);
}

export function getClubStaff(staff: Record<StaffId, Staff>, clubId: ClubId): Staff[] {
  return Object.values(staff).filter((member) => member.clubId === clubId && !member.retired);
}

export function getHeadCoach(staff: Record<StaffId, Staff>, clubId: ClubId): Staff | null {
  return getClubStaff(staff, clubId).find((member) => member.role === 'head_coach') ?? null;
}

export function getAssistantCoach(staff: Record<StaffId, Staff>, clubId: ClubId): Staff | null {
  return getClubStaff(staff, clubId).find((member) => member.role === 'assistant') ?? null;
}

export function getFreeAgentPlayers(state: GameState): Player[] {
  return Object.values(state.players).filter(
    (player) => player.clubId === null && !player.retired,
  );
}

export function getClubPayroll(players: Record<PlayerId, Player>, clubId: ClubId): number {
  return getClubPlayers(players, clubId).reduce((total, player) => total + player.salary, 0);
}

export function currentSeason(state: GameState): Season {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error(`Current season ${state.currentSeasonId} not found`);
  return season;
}

export function getSeason(state: GameState, seasonId: SeasonId): Season | null {
  return state.seasons.find((season) => season.id === seasonId) ?? null;
}

/**
 * Bounds the memory a finished season retains, in place. Domestic league/cup
 * and youth match records are dropped entirely (their fixtures keep the
 * scores); continental matches and cup finals stay as stubs with scores,
 * penalties, lineups, ratings, and stats because coefficients, CWC/supercup
 * seeding, and achievement indexes read them for past seasons — only their
 * timelines go. National-team matches of the World Cup, the U-20 World Cup,
 * and the six senior/U-20 continental championships stay intact; every other
 * international match (qualifiers, Nations Leagues, friendlies, regional
 * cups) is stubbed the same way so a long career cannot grow without bound —
 * except goals, cards, substitutions, and injuries, which stay so past
 * matches remain reviewable and top scorers / Team-of-the-Tournament tallies
 * remain derivable for past seasons.
 * FIFA Club World Cup matches also stay intact (63 matches every 4 years,
 * kept as complete historical records: lineups, timelines, stats, ratings).
 */
export function archiveSeasonMatches(state: GameState, season: Season): void {
  const finalMatchIds = new Set<string>();
  for (const fixture of season.fixtures ?? []) {
    if ((fixture.stage === 'final' || fixture.stage === 'third_place') && fixture.matchId) {
      finalMatchIds.add(fixture.matchId);
    }
  }
  const kept: Season['matches'] = {};
  for (const id in season.matches) {
    const match = season.matches[id];
    const competition = state.competitions[match.competitionId];
    const type = competition?.type;
    if (type === 'club_world_cup') {
      kept[id] = match;
      continue;
    }
    if (isNationalTeamId(match.homeClubId) || isNationalTeamId(match.awayClubId)) {
      const keepTimeline = type === 'international_tournament'
        || (type === 'international_u20'
          && competition?.format !== 'u20_qualifier'
          && competition?.format !== 'international_friendly');
      if (!keepTimeline) {
        // Keep goals (so top scorers, assists, and Team-of-the-Tournament
        // tallies stay derivable), cards, substitutions, and injuries so past
        // matches stay reviewable; VAR/marker/miss events are dropped.
        const keepTypes = new Set([
          'goal', 'own_goal', 'penalty_goal', 'penalty_shootout_goal',
          'yellow_card', 'second_yellow', 'red_card',
          'substitution', 'injury',
        ]);
        match.events = match.events.filter((event) => keepTypes.has(event.type));
      }
      kept[id] = match;
      continue;
    }
    const keepStub = type === 'continental'
      || type === 'continental_super_cup'
      || finalMatchIds.has(id);
    if (keepStub) {
      match.events = [];
      kept[id] = match;
    }
  }
  season.matches = kept;
  for (const fixture of season.fixtures ?? []) {
    if (fixture.matchId && !Object.prototype.hasOwnProperty.call(kept, fixture.matchId)) {
      fixture.matchId = null;
    }
  }
}

/**
 * Records a staff member's tenure row from a match they actually coached.
 * This is the ground truth for history: finalize-time recording misses
 * coaches appointed during the off-season (after week 0) who then coach
 * summer tournaments such as the Club World Cup or a World Cup.
 */
export function recordMatchStaffHistory(state: GameState, season: Season, match: Match): void {
  const sides = [
    { staffId: match.homeCoachId, teamId: match.homeClubId },
    { staffId: match.awayCoachId, teamId: match.awayClubId },
    { staffId: match.homeAssistantCoachId, teamId: match.homeClubId },
    { staffId: match.awayAssistantCoachId, teamId: match.awayClubId },
  ];
  for (const { staffId, teamId } of sides) {
    if (!staffId) continue;
    const staff = state.staff[staffId];
    if (!staff) continue;
    if (isNationalTeamId(teamId)) {
      const history = staff.nationalTeamHistory ?? [];
      if (!history.some((entry) => (
        entry.seasonId === season.id && entry.nationalTeamId === teamId && entry.role === staff.role
      ))) {
        staff.nationalTeamHistory = [
          ...history,
          { seasonId: season.id, nationalTeamId: teamId, role: staff.role },
        ];
      }
    } else if (!staff.clubHistory.some((entry) => (
      entry.seasonId === season.id && entry.clubId === teamId && entry.role === staff.role
    ))) {
      staff.clubHistory.push({ seasonId: season.id, clubId: teamId, role: staff.role });
    }
  }
}

/**
 * Backfills staff history rows from retained match records. Call when
 * loading a save so tenures that predate match-time recording (or were
 * missed by finalize-time recording) are repaired from the matches
 * themselves. Idempotent; only ever adds missing rows.
 */
export function backfillStaffHistoryFromMatches(state: GameState): void {
  for (const season of state.seasons ?? []) {
    for (const match of Object.values(season.matches ?? {})) {
      recordMatchStaffHistory(state, season, match);
    }
  }
}

/** Archives every season except the current one; call when loading a save. */
export function archivePastSeasons(state: GameState): void {
  backfillStaffHistoryFromMatches(state);
  for (const season of state.seasons ?? []) {
    if (season.id !== state.currentSeasonId) archiveSeasonMatches(state, season);
  }
}

export function getCompetition(
  state: GameState,
  competitionId: CompetitionId,
): Competition | null {
  return state.competitions[competitionId] ?? null;
}

export function getClub(state: GameState, clubId: ClubId): Club | null {
  return state.clubs[clubId] ?? null;
}

export function getPlayer(state: GameState, playerId: PlayerId): Player | null {
  return state.players[playerId] ?? null;
}

export function getStaffMember(state: GameState, staffId: StaffId): Staff | null {
  return state.staff[staffId] ?? null;
}

export function getReferee(state: GameState, refereeId: RefereeId): Referee | null {
  return state.referees[refereeId] ?? null;
}

// Summer employment belongs to the coming season once offseason processing starts.
export function getEmploymentSeasonYear(season: Season): number {
  return season.phase === 'offseason' && season.offseasonWeek > 0
    ? season.year + 1
    : season.year;
}

export function getClubHistorySeasonId(season: Season): SeasonId {
  const year = getEmploymentSeasonYear(season);
  return year === season.year ? season.id : seasonIdFor(year);
}

export function getActiveNationalTeamId(state: GameState, member: Staff): NationalTeamId | null {
  if (member.retired || !member.nationalTeamId) return null;
  const team = state.nationalTeams?.[member.nationalTeamId];
  if (!team) return state.nationalTeams ? null : member.nationalTeamId;
  return team.headCoachId === member.id || team.assistantCoachId === member.id
    ? team.id
    : null;
}
