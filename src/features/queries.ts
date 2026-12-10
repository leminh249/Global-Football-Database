import { getActiveNationalTeamId } from '../domain/selectors';
import { isNationalTeamId, nationalTeamIdFor } from '../domain/teams';
import type {
  ClubId,
  CompetitionId,
  Fixture,
  FixtureStage,
  GameState,
  Match,
  MatchEvent,
  MatchId,
  NationalTeamHonor,
  NationalTeamId,
  NationalTeamTier,
  PlayerId,
  RefereeId,
  Season,
  SeasonId,
  StaffId,
  Standing,
} from '../domain/types';
import { getFixtureStageLabel } from './display';
import { getMatchWinner } from '../sim/match/knockout';
import { sortStandings } from '../sim/season/standings';

export interface ScorerRow {
  playerId: PlayerId;
  name: string;
  clubId: ClubId | null;
  goals: number;
  assists: number;
  appearances: number;
}

export interface ClubHonor {
  seasonId: SeasonId;
  competitionId: CompetitionId;
  label: string;
}

export interface RecentRating {
  matchId: MatchId;
  date: string;
  competitionId: CompetitionId;
  rating: number;
  opponentClubId: ClubId;
}

export interface ClubSeasonRow {
  seasonId: SeasonId;
  seasonYear: number;
  competitionId: CompetitionId;
  position: number;
  points: number;
  played: number;
}

export interface RefereeStats {
  matches: number;
  yellowCards: number;
  redCards: number;
  penalties: number;
  cardsPerMatch: number;
}

export interface MatchWithSeason {
  season: Season;
  match: Match;
}

export interface FixtureFilter {
  seasonId: SeasonId;
  competitionId?: CompetitionId;
  week?: number;
  clubId?: ClubId;
  stage?: FixtureStage;
  search?: string;
}

export function getCompetitionTable(
  season: Season,
  competitionId: CompetitionId,
): Standing[] {
  return sortStandings(season.standings[competitionId] ?? []);
}

export function getCompetitionProgress(
  season: Season,
  competitionId: CompetitionId,
): { played: number; total: number } {
  const fixtures = season.fixtures.filter((fixture) => fixture.competitionId === competitionId);
  return {
    played: fixtures.filter((fixture) => fixture.status === 'completed').length,
    total: fixtures.length,
  };
}

export function getCompetitionFixtures(
  season: Season,
  competitionId: CompetitionId,
  week?: number,
): Fixture[] {
  return season.fixtures
    .filter((fixture) => fixture.competitionId === competitionId && (week === undefined || fixture.week === week))
    .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function getUpcomingFixtures(season: Season, week: number): Fixture[] {
  return season.fixtures
    .filter((fixture) => fixture.week === week && fixture.status === 'scheduled')
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function clubStrength(state: GameState, fixture: Fixture): number {
  return (state.clubs[fixture.homeClubId]?.reputation ?? 0)
    + (state.clubs[fixture.awayClubId]?.reputation ?? 0);
}

export function getFeaturedFixtures(
  state: GameState,
  season: Season,
  week: number,
  limit: number,
): Fixture[] {
  let candidates = getUpcomingFixtures(season, week);

  if (candidates.length === 0) {
    const next = season.fixtures
      .filter((fixture) => fixture.status === 'scheduled' && fixture.week > week)
      .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
    if (next) candidates = getUpcomingFixtures(season, next.week);
  }

  return [...candidates]
    .sort((a, b) => clubStrength(state, b) - clubStrength(state, a)
      || a.date.localeCompare(b.date)
      || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export function getRecentMatches(season: Season, limit: number): Match[] {
  return Object.values(season.matches)
    .sort((a, b) => b.date.localeCompare(a.date) || b.week - a.week || b.id.localeCompare(a.id))
    .slice(0, limit);
}

function pastSeasonScorers(
  state: GameState,
  season: Season,
  competitionId?: CompetitionId,
): ScorerRow[] {
  const clubIds = competitionId
    ? new Set(season.competitionClubs[competitionId] ?? [])
    : null;
  const rows = new Map<PlayerId, ScorerRow>();
  const appearancesByClub = new Map<PlayerId, Map<ClubId, number>>();

  for (const player of Object.values(state.players)) {
    for (const entry of player.clubHistory) {
      if (entry.seasonId !== season.id) continue;
      if (clubIds !== null && !clubIds.has(entry.clubId)) continue;

      const existing = rows.get(player.id);
      const clubAppearances = appearancesByClub.get(player.id) ?? new Map<ClubId, number>();
      clubAppearances.set(entry.clubId, (clubAppearances.get(entry.clubId) ?? 0) + entry.appearances);
      appearancesByClub.set(player.id, clubAppearances);

      if (existing) {
        existing.goals += entry.goals;
        existing.assists += entry.assists;
        existing.appearances += entry.appearances;
      } else {
        rows.set(player.id, {
          playerId: player.id,
          name: player.displayName,
          clubId: entry.clubId,
          goals: entry.goals,
          assists: entry.assists,
          appearances: entry.appearances,
        });
      }
    }
  }

  for (const row of rows.values()) {
    const clubAppearances = appearancesByClub.get(row.playerId);
    if (!clubAppearances) continue;
    let bestClub: ClubId | null = row.clubId;
    let bestAppearances = -1;
    for (const [clubId, appearances] of clubAppearances) {
      if (appearances > bestAppearances || (appearances === bestAppearances && clubId.localeCompare(bestClub ?? '') < 0)) {
        bestClub = clubId;
        bestAppearances = appearances;
      }
    }
    row.clubId = bestClub;
  }

  return [...rows.values()];
}

function competitionMatchScorers(
  state: GameState,
  season: Season,
  competitionId: CompetitionId,
): ScorerRow[] {
  const matches = Object.values(season.matches)
    .filter((match) => match.competitionId === competitionId);
  if (matches.length === 0) return [];

  const rows = new Map<PlayerId, ScorerRow>();
  const appearancesByClub = new Map<PlayerId, Map<ClubId, number>>();

  const ensureRow = (playerId: PlayerId, fallbackClubId: ClubId | null): ScorerRow | null => {
    const existing = rows.get(playerId);
    if (existing) return existing;
    const player = state.players[playerId];
    if (!player) return null;
    const created: ScorerRow = {
      playerId,
      name: player.displayName,
      clubId: fallbackClubId ?? player.clubId,
      goals: 0,
      assists: 0,
      appearances: 0,
    };
    rows.set(playerId, created);
    return created;
  };

  for (const match of matches) {
    const homeSet = new Set([...match.homeLineup.starters, ...match.homeLineup.bench]);
    const awaySet = new Set([...match.awayLineup.starters, ...match.awayLineup.bench]);
    const clubForPlayer = (playerId: PlayerId): ClubId | null => {
      if (homeSet.has(playerId)) return match.homeClubId;
      if (awaySet.has(playerId)) return match.awayClubId;
      return state.players[playerId]?.clubId ?? null;
    };

    for (const playerId of Object.keys(match.playerRatings)) {
      const clubId = clubForPlayer(playerId);
      const row = ensureRow(playerId, clubId);
      if (!row) continue;
      row.appearances += 1;
      if (clubId) {
        const clubMap = appearancesByClub.get(playerId) ?? new Map<ClubId, number>();
        clubMap.set(clubId, (clubMap.get(clubId) ?? 0) + 1);
        appearancesByClub.set(playerId, clubMap);
      }
    }

    for (const event of match.events) {
      if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
      if (event.playerId) {
        const row = ensureRow(event.playerId, event.clubId ?? clubForPlayer(event.playerId));
        if (row) row.goals += 1;
      }
      if (event.relatedPlayerId) {
        const row = ensureRow(event.relatedPlayerId, event.clubId ?? clubForPlayer(event.relatedPlayerId));
        if (row) row.assists += 1;
      }
    }
  }

  for (const row of rows.values()) {
    const clubAppearances = appearancesByClub.get(row.playerId);
    if (!clubAppearances) continue;
    let bestClub: ClubId | null = row.clubId;
    let bestAppearances = -1;
    for (const [clubId, appearances] of clubAppearances) {
      if (appearances > bestAppearances || (appearances === bestAppearances && clubId.localeCompare(bestClub ?? '') < 0)) {
        bestClub = clubId;
        bestAppearances = appearances;
      }
    }
    row.clubId = bestClub;
  }

  return [...rows.values()];
}

function compareScorers(a: ScorerRow, b: ScorerRow): number {
  return b.goals - a.goals
    || b.assists - a.assists
    || a.name.localeCompare(b.name)
    || a.playerId.localeCompare(b.playerId);
}

function compareAssisters(a: ScorerRow, b: ScorerRow): number {
  return b.assists - a.assists
    || b.goals - a.goals
    || a.name.localeCompare(b.name)
    || a.playerId.localeCompare(b.playerId);
}

function topCurrentSeasonPlayers(
  state: GameState,
  season: Season,
  competitionId: CompetitionId | undefined,
  limit: number,
  byAssists: boolean,
): { rows: ScorerRow[]; hasAnyLive: boolean } {
  const clubIds = competitionId
    ? new Set(season.competitionClubs[competitionId] ?? [])
    : null;
  const top: ScorerRow[] = [];
  let hasAnyLive = false;
  let worstPrimary = -1;
  let worstSecondary = -1;

  const isBetter = (
    goals: number,
    assists: number,
    name: string,
    playerId: PlayerId,
    other: ScorerRow,
  ): boolean => {
    const pA = byAssists ? assists : goals;
    const pB = byAssists ? other.assists : other.goals;
    if (pA !== pB) return pA > pB;
    const sA = byAssists ? goals : assists;
    const sB = byAssists ? other.goals : other.assists;
    if (sA !== sB) return sA > sB;
    const nameCmp = name.localeCompare(other.name);
    if (nameCmp !== 0) return nameCmp < 0;
    return playerId.localeCompare(other.playerId) < 0;
  };

  for (const id in state.players) {
    const player = state.players[id];
    if (player.retired || player.seasonStats.appearances <= 0) continue;
    if (clubIds !== null && (player.clubId === null || !clubIds.has(player.clubId))) continue;
    hasAnyLive = true;

    const goals = player.seasonStats.goals;
    const assists = player.seasonStats.assists;
    const primary = byAssists ? assists : goals;
    const secondary = byAssists ? goals : assists;

    if (top.length >= limit) {
      if (primary < worstPrimary || (primary === worstPrimary && secondary < worstSecondary)) {
        continue;
      }
      if (
        primary === worstPrimary
        && secondary === worstSecondary
        && !isBetter(goals, assists, player.displayName, player.id, top[limit - 1])
      ) {
        continue;
      }
    }

    const row: ScorerRow = {
      playerId: player.id,
      name: player.displayName,
      clubId: player.clubId,
      goals,
      assists,
      appearances: player.seasonStats.appearances,
    };

    let insertAt = top.length;
    while (insertAt > 0 && isBetter(goals, assists, row.name, row.playerId, top[insertAt - 1])) {
      insertAt -= 1;
    }
    top.splice(insertAt, 0, row);
    if (top.length > limit) top.pop();
    if (top.length === limit) {
      const worst = top[limit - 1];
      worstPrimary = byAssists ? worst.assists : worst.goals;
      worstSecondary = byAssists ? worst.goals : worst.assists;
    }
  }

  return { rows: top, hasAnyLive };
}

function topSeasonPlayers(
  state: GameState,
  seasonId: SeasonId,
  competitionId: CompetitionId | undefined,
  limit: number,
  byAssists: boolean,
): ScorerRow[] {
  if (limit <= 0) return [];
  const season = state.seasons.find((candidate) => candidate.id === seasonId);
  if (!season) return [];
  const compare = byAssists ? compareAssisters : compareScorers;

  // Archived club seasons drop match events, so their scorer charts must come
  // from club history; international matches keep events at every age.
  const competition = competitionId ? state.competitions[competitionId] : undefined;
  const matchesHaveScorers = season.id === state.currentSeasonId
    || competition?.type.startsWith('international') === true;
  if (competitionId !== undefined && matchesHaveScorers && Object.keys(season.matches).length > 0) {
    return competitionMatchScorers(state, season, competitionId).sort(compare).slice(0, limit);
  }
  if (season.id !== state.currentSeasonId) {
    return pastSeasonScorers(state, season, competitionId).sort(compare).slice(0, limit);
  }

  // finalizeSeasonHistory clears live season stats at the first off-season
  // step. Until rollover the completed season is still current, so fall back
  // to the recorded club history to keep its scoring charts visible.
  const { rows, hasAnyLive } = topCurrentSeasonPlayers(state, season, competitionId, limit, byAssists);
  return hasAnyLive
    ? rows
    : pastSeasonScorers(state, season, competitionId).sort(compare).slice(0, limit);
}

export function getTopScorers(
  state: GameState,
  seasonId: SeasonId,
  competitionId?: CompetitionId,
  limit = 10,
): ScorerRow[] {
  return topSeasonPlayers(state, seasonId, competitionId, limit, false);
}

export function getTopAssists(
  state: GameState,
  seasonId: SeasonId,
  competitionId?: CompetitionId,
  limit = 10,
): ScorerRow[] {
  return topSeasonPlayers(state, seasonId, competitionId, limit, true);
}

export function getTransferWindowStatus(
  season: Season,
): { open: boolean; label: string } {
  if (season.phase === 'offseason') {
    return { open: true, label: 'Off-season window open' };
  }
  if (season.phase === 'midseason') {
    return { open: true, label: 'Mid-season window open' };
  }
  if (season.currentWeek >= 18 && season.currentWeek <= 21) {
    return { open: true, label: 'Mid-season window open' };
  }
  return { open: false, label: 'Window closed' };
}

export function getOffseasonProgress(
  season: Season,
): { week: number; total: 8; complete: boolean } {
  return {
    week: season.offseasonWeek,
    total: 8,
    complete: season.offseasonWeek >= 8,
  };
}

export function getChampion(
  state: GameState,
  seasonId: SeasonId,
  competitionId: CompetitionId,
): ClubId | null {
  const season = state.seasons.find((candidate) => candidate.id === seasonId);
  const competition = state.competitions[competitionId];
  if (!season || !competition) return null;

  const fixtures = season.fixtures.filter((fixture) => fixture.competitionId === competitionId);

  if (competition.type !== 'league') {
    if (season.continentalStages[competitionId] !== 'complete') return null;
    const final = fixtures.find((fixture) => fixture.stage === 'final' && fixture.matchId !== null);
    if (!final?.matchId) return null;
    const match = season.matches[final.matchId];
    return match ? getMatchWinner(match) : null;
  }

  if (fixtures.length === 0 || fixtures.some((fixture) => fixture.status !== 'completed')) {
    return null;
  }
  return getCompetitionTable(season, competitionId)[0]?.clubId ?? null;
}

function seasonsNewestFirst(state: GameState): Season[] {
  return [...state.seasons].sort((a, b) => b.year - a.year || a.id.localeCompare(b.id));
}

export function getClubHonors(state: GameState, clubId: ClubId): ClubHonor[] {
  const honors: ClubHonor[] = [];

  for (const season of seasonsNewestFirst(state)) {
    const competitionIds = Object.keys(season.competitionClubs).sort();
    for (const competitionId of competitionIds) {
      const competition = state.competitions[competitionId];
      if (!competition) continue;
      if (!(season.competitionClubs[competitionId] ?? []).includes(clubId)) continue;

      if (competition.type === 'league') {
        const fixtures = season.fixtures.filter((fixture) => fixture.competitionId === competitionId);
        if (fixtures.length === 0 || fixtures.some((fixture) => fixture.status !== 'completed')) {
          continue;
        }
        const champion = getCompetitionTable(season, competitionId)[0]?.clubId ?? null;
        if (champion === clubId) {
          honors.push({ seasonId: season.id, competitionId, label: competition.name });
        }
        continue;
      }

      const final = season.fixtures.find((fixture) => (
        fixture.competitionId === competitionId
        && fixture.stage === 'final'
        && fixture.status === 'completed'
        && fixture.matchId !== null
      ));
      const match = final?.matchId ? season.matches[final.matchId] : null;
      if (match && getMatchWinner(match) === clubId) {
        honors.push({ seasonId: season.id, competitionId, label: competition.name });
      }
    }
  }

  return honors;
}

export function getPlayerRecentRatings(
  state: GameState,
  playerId: PlayerId,
  limit = 5,
): RecentRating[] {
  const ratings: RecentRating[] = [];

  for (const season of seasonsNewestFirst(state)) {
    const matched: Match[] = [];
    for (const matchId in season.matches) {
      const match = season.matches[matchId];
      if (typeof match.playerRatings[playerId] === 'number') {
        matched.push(match);
      }
    }
    if (matched.length === 0) continue;
    matched.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

    for (const match of matched) {
      if (ratings.length >= limit) return ratings;
      const rating = match.playerRatings[playerId];
      const home = match.homeLineup.starters.includes(playerId)
        || match.homeLineup.bench.includes(playerId);
      const away = match.awayLineup.starters.includes(playerId)
        || match.awayLineup.bench.includes(playerId);
      if (!home && !away) continue;

      ratings.push({
        matchId: match.id,
        date: match.date,
        competitionId: match.competitionId,
        rating,
        opponentClubId: home ? match.awayClubId : match.homeClubId,
      });
    }
  }

  return ratings;
}

export function getClubSeasonHistory(state: GameState, clubId: ClubId): ClubSeasonRow[] {
  const rows: ClubSeasonRow[] = [];

  for (const season of seasonsNewestFirst(state)) {
    const competitionIds = Object.keys(season.competitionClubs).sort();
    for (const competitionId of competitionIds) {
      const competition = state.competitions[competitionId];
      if (competition?.type !== 'league') continue;
      if (!(season.competitionClubs[competitionId] ?? []).includes(clubId)) continue;

      const standings = getCompetitionTable(season, competitionId);
      const index = standings.findIndex((row) => row.clubId === clubId);
      if (index === -1) continue;

      const row = standings[index];
      rows.push({
        seasonId: season.id,
        seasonYear: season.year,
        competitionId,
        position: index + 1,
        points: row.points,
        played: row.played,
      });
    }
  }

  return rows;
}

export function getRefereeStats(state: GameState, refereeId: RefereeId): RefereeStats | null {
  const referee = state.referees[refereeId];
  if (!referee) return null;

  const cards = referee.yellowCards + referee.redCards;
  return {
    matches: referee.matches,
    yellowCards: referee.yellowCards,
    redCards: referee.redCards,
    penalties: referee.penalties,
    cardsPerMatch: referee.matches === 0 ? 0 : Math.round((cards / referee.matches) * 100) / 100,
  };
}

export function findMatch(state: GameState, matchId: MatchId): MatchWithSeason | null {
  for (const season of seasonsNewestFirst(state)) {
    const match = season.matches[matchId];
    if (match) return { season, match };
  }
  return null;
}

export function getFilteredFixtures(state: GameState, filter: FixtureFilter): Fixture[] {
  const season = state.seasons.find((candidate) => candidate.id === filter.seasonId);
  if (!season) return [];

  const search = filter.search?.trim().toLowerCase() ?? '';
  const teamMatchesSearch = (id: ClubId): boolean => {
    const club = state.clubs[id];
    if (club) {
      return club.name.toLowerCase().includes(search)
        || (club.shortName ? club.shortName.toLowerCase().includes(search) : false);
    }
    const nationalTeam = state.nationalTeams?.[id as NationalTeamId];
    if (!nationalTeam) return false;
    const countryName = state.countries[nationalTeam.countryId]?.name;
    return countryName ? countryName.toLowerCase().includes(search) : false;
  };
  const matchesSearch = (fixture: Fixture): boolean => {
    if (!search) return true;
    const competition = state.competitions[fixture.competitionId];
    if (competition?.name.toLowerCase().includes(search)) return true;
    if (competition?.shortName?.toLowerCase().includes(search)) return true;
    const stageLabel = getFixtureStageLabel(fixture.stage);
    if (stageLabel && stageLabel.toLowerCase().includes(search)) return true;
    return teamMatchesSearch(fixture.homeClubId) || teamMatchesSearch(fixture.awayClubId);
  };

  return season.fixtures
    .filter((fixture) => (
      (filter.competitionId === undefined || fixture.competitionId === filter.competitionId)
      && (filter.week === undefined || fixture.week === filter.week)
      && (filter.clubId === undefined
        || fixture.homeClubId === filter.clubId
        || fixture.awayClubId === filter.clubId)
      && (filter.stage === undefined || fixture.stage === filter.stage)
      && matchesSearch(fixture)
    ))
    .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function eventPlayerName(state: GameState, playerId: PlayerId | undefined): string {
  if (!playerId) return 'Unknown player';
  return state.players[playerId]?.displayName ?? 'Unknown player';
}

function eventScore(event: MatchEvent): string {
  if (!event.scoreAfter) return '';
  return ` — ${event.scoreAfter.home}–${event.scoreAfter.away}`;
}

export function getMatchEventLabel(event: MatchEvent, state: GameState): string {
  const player = eventPlayerName(state, event.playerId);

  switch (event.type) {
    case 'goal': {
      const assist = event.relatedPlayerId
        ? ` (assist: ${eventPlayerName(state, event.relatedPlayerId)})`
        : '';
      return `${player} scores${assist}${eventScore(event)}`;
    }
    case 'penalty_goal':
      return `${player} scores from the penalty spot${eventScore(event)}`;
    case 'own_goal':
      return `${player} scores an own goal${eventScore(event)}`;
    case 'penalty_miss':
      return `${player} misses a penalty`;
    case 'yellow_card':
      return `${player} is booked`;
    case 'second_yellow':
      return `${player} is sent off for a second yellow card`;
    case 'red_card':
      return `${player} is sent off`;
    case 'var_goal_disallowed': {
      const reason = event.detail ? ` (${event.detail})` : '';
      return `VAR: Goal by ${player} disallowed${reason}${eventScore(event)}`;
    }
    case 'var_goal_awarded': {
      const detail = event.detail ? ` (${event.detail})` : '';
      return `VAR: Goal by ${player} confirmed${detail}${eventScore(event)}`;
    }
    case 'var_penalty_awarded': {
      const club = event.clubId ? state.clubs[event.clubId]?.name : null;
      const detail = event.detail ? ` (${event.detail})` : '';
      return club
        ? `VAR: Penalty awarded to ${club}${detail}`
        : `VAR: Penalty awarded${detail}`;
    }
    case 'var_penalty_cancelled': {
      const detail = event.detail ? ` (${event.detail})` : '';
      return `VAR: Penalty overturned${detail}`;
    }
    case 'var_red_card': {
      const detail = event.detail ? ` (${event.detail})` : '';
      return `VAR: Red card for ${player}${detail}`;
    }
    case 'var_card_overturned': {
      const detail = event.detail ? ` (${event.detail})` : '';
      return `VAR: Card review for ${player}${detail}`;
    }
    case 'substitution': {
      const replacement = eventPlayerName(state, event.relatedPlayerId);
      return `${replacement} replaces ${player}`;
    }
    case 'injury':
      return event.detail ? `${player} is injured (${event.detail})` : `${player} is injured`;
    case 'note':
      return event.detail ?? 'Note';
    case 'half_time':
      return 'Half time';
    case 'full_time':
      return 'Full time';
    case 'extra_time_start':
      return 'Extra time starts';
    case 'extra_time_end':
      return 'Extra time ends';
    case 'penalty_shootout_goal':
      return `${player} scores in the shootout`;
    case 'penalty_shootout_miss':
      return `${player} misses in the shootout`;
    case 'penalty_shootout_end':
      return event.detail ?? 'Penalty shootout ends';
  }
}

export interface PlayerInternationalYearRow {
  year: number;
  nationalTeamId: NationalTeamId;
  tier: NationalTeamTier;
  appearances: number;
  goals: number;
  assists: number;
  ratingSum: number;
}

export interface NationalTeamHonorWithTeam extends NationalTeamHonor {
  nationalTeamId: NationalTeamId;
}

interface InternationalIndex {
  playerYears: Map<PlayerId, PlayerInternationalYearRow[]>;
  playerHonors: Map<PlayerId, NationalTeamHonorWithTeam[]>;
  staffHonors: Map<StaffId, NationalTeamHonorWithTeam[]>;
  playerTeamIds: Map<PlayerId, NationalTeamId[]>;
  staffTeamIds: Map<StaffId, NationalTeamId[]>;
}

const internationalIndexCache = new WeakMap<GameState, { key: string; index: InternationalIndex }>();

const PLACEMENT_ORDER: Record<NationalTeamHonor['placement'], number> = {
  winner: 0,
  runner_up: 1,
  third_place: 2,
};

function compareHonors(a: NationalTeamHonorWithTeam, b: NationalTeamHonorWithTeam): number {
  return b.year - a.year
    || PLACEMENT_ORDER[a.placement] - PLACEMENT_ORDER[b.placement]
    || a.competitionName.localeCompare(b.competitionName)
    || a.nationalTeamId.localeCompare(b.nationalTeamId);
}

function tierForNationalTeam(state: GameState, nationalTeamId: NationalTeamId): NationalTeamTier {
  const nt = state.nationalTeams?.[nationalTeamId];
  if (nt) return nt.tier;
  return nationalTeamId.startsWith('nt:u20:') ? 'u20' : 'senior';
}

function cacheKeyFor(state: GameState): string {
  // `updatedAt` changes with every simulation step. Counting matches/honors here
  // made each lookup O(all matches) while this index is queried per player.
  return state.updatedAt;
}

function buildInternationalIndex(state: GameState): InternationalIndex {
  const yearBuckets = new Map<PlayerId, Map<string, PlayerInternationalYearRow>>();
  const playerTournaments = new Map<PlayerId, Set<string>>();
  const staffTournaments = new Map<StaffId, Set<string>>();
  const playerTeamSets = new Map<PlayerId, Set<NationalTeamId>>();
  const staffTeamSets = new Map<StaffId, Set<NationalTeamId>>();

  const addPlayerTeam = (playerId: PlayerId, ntId: NationalTeamId) => {
    let set = playerTeamSets.get(playerId);
    if (!set) {
      set = new Set();
      playerTeamSets.set(playerId, set);
    }
    set.add(ntId);
  };

  const addStaffTeam = (staffId: StaffId, ntId: NationalTeamId) => {
    let set = staffTeamSets.get(staffId);
    if (!set) {
      set = new Set();
      staffTeamSets.set(staffId, set);
    }
    set.add(ntId);
  };

  const goalsByPlayer = new Map<PlayerId, number>();
  const assistsByPlayer = new Map<PlayerId, number>();
  const seenInSide = new Set<PlayerId>();

  for (const season of state.seasons) {
    for (const matchId in season.matches) {
      const match = season.matches[matchId];
      const homeIsNt = isNationalTeamId(match.homeClubId);
      const awayIsNt = isNationalTeamId(match.awayClubId);
      if (!homeIsNt && !awayIsNt) continue;

      const parsedYear = Number(match.date.slice(0, 4));
      const calendarYear = Number.isFinite(parsedYear) && parsedYear > 0 ? parsedYear : season.year;

      goalsByPlayer.clear();
      assistsByPlayer.clear();
      const events = match.events;
      for (let i = 0; i < events.length; i += 1) {
        const event = events[i];
        if (event.type !== 'goal' && event.type !== 'penalty_goal') continue;
        if (event.playerId) {
          goalsByPlayer.set(event.playerId, (goalsByPlayer.get(event.playerId) ?? 0) + 1);
        }
        if (event.relatedPlayerId) {
          assistsByPlayer.set(event.relatedPlayerId, (assistsByPlayer.get(event.relatedPlayerId) ?? 0) + 1);
        }
      }

      const processSide = (
        ntId: NationalTeamId,
        lineup: Match['homeLineup'],
        coachA: StaffId | undefined,
        coachB: StaffId | undefined,
      ) => {
        const tier = tierForNationalTeam(state, ntId);
        const tournamentKey = `${season.id}|${match.competitionId}|${ntId}`;

        if (coachA) {
          let set = staffTournaments.get(coachA);
          if (!set) { set = new Set(); staffTournaments.set(coachA, set); }
          set.add(tournamentKey);
          addStaffTeam(coachA, ntId);
        }
        if (coachB) {
          let set = staffTournaments.get(coachB);
          if (!set) { set = new Set(); staffTournaments.set(coachB, set); }
          set.add(tournamentKey);
          addStaffTeam(coachB, ntId);
        }

        seenInSide.clear();
        const recordPlayer = (playerId: PlayerId) => {
          if (seenInSide.has(playerId)) return;
          seenInSide.add(playerId);
          const rating = match.playerRatings[playerId];
          if (typeof rating !== 'number') return;

          addPlayerTeam(playerId, ntId);

          let tSet = playerTournaments.get(playerId);
          if (!tSet) {
            tSet = new Set();
            playerTournaments.set(playerId, tSet);
          }
          tSet.add(tournamentKey);

          let byYear = yearBuckets.get(playerId);
          if (!byYear) {
            byYear = new Map();
            yearBuckets.set(playerId, byYear);
          }
          const bucketKey = `${calendarYear}|${ntId}`;
          const existing = byYear.get(bucketKey);
          const goals = goalsByPlayer.get(playerId) ?? 0;
          const assists = assistsByPlayer.get(playerId) ?? 0;
          if (existing) {
            existing.appearances += 1;
            existing.goals += goals;
            existing.assists += assists;
            existing.ratingSum = Math.round((existing.ratingSum + rating) * 10) / 10;
          } else {
            byYear.set(bucketKey, {
              year: calendarYear,
              nationalTeamId: ntId,
              tier,
              appearances: 1,
              goals,
              assists,
              ratingSum: Math.round(rating * 10) / 10,
            });
          }
        };
        for (let i = 0; i < lineup.starters.length; i += 1) recordPlayer(lineup.starters[i]);
        for (let i = 0; i < lineup.bench.length; i += 1) recordPlayer(lineup.bench[i]);
      };

      if (homeIsNt) processSide(match.homeClubId, match.homeLineup, match.homeCoachId, match.homeAssistantCoachId);
      if (awayIsNt) processSide(match.awayClubId, match.awayLineup, match.awayCoachId, match.awayAssistantCoachId);
    }
  }

  // Include active squad membership and cap-tied teams for players
  if (state.nationalTeams) {
    for (const id in state.nationalTeams) {
      const team = state.nationalTeams[id];
      for (let i = 0; i < team.squadPlayerIds.length; i += 1) {
        addPlayerTeam(team.squadPlayerIds[i], team.id);
      }
      if (team.headCoachId) addStaffTeam(team.headCoachId, team.id);
      if (team.assistantCoachId) addStaffTeam(team.assistantCoachId, team.id);
    }
  }
  for (const id in state.players) {
    const player = state.players[id];
    if (player.capTiedCountryId) {
      const seniorId = nationalTeamIdFor(player.capTiedCountryId, 'senior');
      if (state.nationalTeams?.[seniorId]) {
        addPlayerTeam(player.id, seniorId);
      }
    }
  }

  // Include nationalTeamId & nationalTeamHistory for staff
  const staffSeasonTeamSets = new Map<StaffId, Set<string>>();
  for (const id in state.staff) {
    const member = state.staff[id];
    const activeNtId = getActiveNationalTeamId(state, member);
    if (activeNtId) {
      addStaffTeam(member.id, activeNtId);
    }
    for (const entry of member.nationalTeamHistory ?? []) {
      addStaffTeam(member.id, entry.nationalTeamId);
      let set = staffSeasonTeamSets.get(member.id);
      if (!set) {
        set = new Set();
        staffSeasonTeamSets.set(member.id, set);
      }
      set.add(`${entry.seasonId}|${entry.nationalTeamId}`);
    }
  }

  // Resolve honors for players and staff from nationalTeams[].honors via O(1) key maps
  const playerHonors = new Map<PlayerId, NationalTeamHonorWithTeam[]>();
  const staffHonors = new Map<StaffId, NationalTeamHonorWithTeam[]>();

  if (state.nationalTeams) {
    const honorsByTournamentKey = new Map<string, NationalTeamHonorWithTeam[]>();
    const honorsBySeasonTeamKey = new Map<string, NationalTeamHonorWithTeam[]>();
    let totalHonors = 0;
    for (const id in state.nationalTeams) {
      const team = state.nationalTeams[id];
      for (const honor of team.honors) {
        totalHonors += 1;
        const withTeam: NationalTeamHonorWithTeam = { ...honor, nationalTeamId: team.id };
        const tKey = `${honor.seasonId}|${honor.competitionId}|${team.id}`;
        const tList = honorsByTournamentKey.get(tKey);
        if (tList) tList.push(withTeam);
        else honorsByTournamentKey.set(tKey, [withTeam]);

        const stKey = `${honor.seasonId}|${team.id}`;
        const stList = honorsBySeasonTeamKey.get(stKey);
        if (stList) stList.push(withTeam);
        else honorsBySeasonTeamKey.set(stKey, [withTeam]);
      }
    }

    if (totalHonors > 0) {
      for (const [playerId, participated] of playerTournaments) {
        let matched: NationalTeamHonorWithTeam[] | null = null;
        let seen: Set<string> | null = null;
        for (const tKey of participated) {
          const list = honorsByTournamentKey.get(tKey);
          if (!list) continue;
          if (!matched) { matched = []; seen = new Set(); }
          for (const honor of list) {
            const dedupKey = `${tKey}|${honor.placement}`;
            if (seen!.has(dedupKey)) continue;
            seen!.add(dedupKey);
            matched.push(honor);
          }
        }
        if (matched && matched.length > 0) {
          matched.sort(compareHonors);
          playerHonors.set(playerId, matched);
        }
      }

      const staffCandidates = new Set<StaffId>([
        ...staffTournaments.keys(),
        ...staffSeasonTeamSets.keys(),
      ]);
      for (const staffId of staffCandidates) {
        const coachedMatches = staffTournaments.get(staffId);
        const seasonTeams = staffSeasonTeamSets.get(staffId);
        let matched: NationalTeamHonorWithTeam[] | null = null;
        let seen: Set<string> | null = null;
        const collect = (list: NationalTeamHonorWithTeam[] | undefined) => {
          if (!list) return;
          if (!matched) { matched = []; seen = new Set(); }
          for (const honor of list) {
            const dedupKey = `${honor.seasonId}|${honor.competitionId}|${honor.nationalTeamId}|${honor.placement}`;
            if (seen!.has(dedupKey)) continue;
            seen!.add(dedupKey);
            matched.push(honor);
          }
        };
        if (coachedMatches) {
          for (const tKey of coachedMatches) collect(honorsByTournamentKey.get(tKey));
        }
        if (seasonTeams) {
          for (const stKey of seasonTeams) collect(honorsBySeasonTeamKey.get(stKey));
        }
        if (matched && (matched as NationalTeamHonorWithTeam[]).length > 0) {
          (matched as NationalTeamHonorWithTeam[]).sort(compareHonors);
          staffHonors.set(staffId, matched);
        }
      }
    }
  }

  const playerYears = new Map<PlayerId, PlayerInternationalYearRow[]>();
  for (const [playerId, byYear] of yearBuckets) {
    if (byYear.size === 1) {
      playerYears.set(playerId, [byYear.values().next().value!]);
      continue;
    }
    const rows = [...byYear.values()].sort((a, b) => (
      b.year - a.year
      || (a.tier === b.tier ? 0 : a.tier === 'senior' ? -1 : 1)
      || (a.nationalTeamId < b.nationalTeamId ? -1 : a.nationalTeamId > b.nationalTeamId ? 1 : 0)
    ));
    playerYears.set(playerId, rows);
  }

  const sortTeamIds = (set: Set<NationalTeamId>): NationalTeamId[] => {
    if (set.size === 1) return [set.values().next().value!];
    return [...set].sort((a, b) => {
      const tierA = tierForNationalTeam(state, a);
      const tierB = tierForNationalTeam(state, b);
      if (tierA !== tierB) return tierA === 'senior' ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    });
  };

  const playerTeamIds = new Map<PlayerId, NationalTeamId[]>();
  for (const [playerId, set] of playerTeamSets) {
    playerTeamIds.set(playerId, sortTeamIds(set));
  }

  const staffTeamIds = new Map<StaffId, NationalTeamId[]>();
  for (const [staffId, set] of staffTeamSets) {
    staffTeamIds.set(staffId, sortTeamIds(set));
  }

  return { playerYears, playerHonors, staffHonors, playerTeamIds, staffTeamIds };
}

function getInternationalIndex(state: GameState): InternationalIndex {
  const key = cacheKeyFor(state);
  const cached = internationalIndexCache.get(state);
  if (cached && cached.key === key) return cached.index;
  const index = buildInternationalIndex(state);
  internationalIndexCache.set(state, { key, index });
  return index;
}

const EMPTY_YEAR_ROWS: PlayerInternationalYearRow[] = [];
const EMPTY_HONORS: NationalTeamHonorWithTeam[] = [];
const EMPTY_TEAM_IDS: NationalTeamId[] = [];

export function getPlayerInternationalHistory(
  state: GameState,
  playerId: PlayerId,
): PlayerInternationalYearRow[] {
  return getInternationalIndex(state).playerYears.get(playerId) ?? EMPTY_YEAR_ROWS;
}

export function getPlayerInternationalTotals(state: GameState, playerId: PlayerId) {
  const player = state.players[playerId];
  const totals = {
    internationalCaps: 0,
    internationalGoals: 0,
    internationalAssists: 0,
    u20Caps: 0,
    u20Goals: 0,
    u20Assists: 0,
  };
  for (const row of getPlayerInternationalHistory(state, playerId)) {
    if (row.tier === 'u20') {
      totals.u20Caps += row.appearances;
      totals.u20Goals += row.goals;
      totals.u20Assists += row.assists;
    } else {
      totals.internationalCaps += row.appearances;
      totals.internationalGoals += row.goals;
      totals.internationalAssists += row.assists;
    }
  }
  // Older saves can miss worker counter updates; preserve any totals from before recorded matches.
  for (const field of Object.keys(totals) as Array<keyof typeof totals>) {
    totals[field] = Math.max(totals[field], player?.[field] ?? 0);
  }
  return {
    ...totals,
    totalCaps: totals.internationalCaps + totals.u20Caps,
    totalGoals: totals.internationalGoals + totals.u20Goals,
    totalAssists: totals.internationalAssists + totals.u20Assists,
  };
}

export function getPlayerNationalHonors(
  state: GameState,
  playerId: PlayerId,
): NationalTeamHonorWithTeam[] {
  return getInternationalIndex(state).playerHonors.get(playerId) ?? EMPTY_HONORS;
}

export function getStaffNationalHonors(
  state: GameState,
  staffId: StaffId,
): NationalTeamHonorWithTeam[] {
  return getInternationalIndex(state).staffHonors.get(staffId) ?? EMPTY_HONORS;
}

export function getPlayerNationalTeamIds(
  state: GameState,
  playerId: PlayerId,
): NationalTeamId[] {
  return getInternationalIndex(state).playerTeamIds.get(playerId) ?? EMPTY_TEAM_IDS;
}

export function getStaffNationalTeamIds(
  state: GameState,
  staffId: StaffId,
): NationalTeamId[] {
  return getInternationalIndex(state).staffTeamIds.get(staffId) ?? EMPTY_TEAM_IDS;
}

export {
  getClubCompetitionAchievements,
  getClubHonorSummary,
  getPlayerClubAchievements,
  getPlayerIndividualAwards,
  getTournamentAwards,
} from './achievements';
export type {
  ClubAchievementOutcome,
  ClubCompetitionAchievement,
  ClubHonorSummaryRow,
  PlayerClubAchievement,
  PlayerIndividualAward,
  PlayerIndividualAwardKind,
} from './achievements';
