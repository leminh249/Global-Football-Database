import { loadNamePools } from '../data/seedData';
import {
  allowedStrengths,
  applyStrengthChoice,
  defaultReputationForStrength,
  downgradeStrengthForTier,
  getProjectedCompetitionId,
  legalStrengthsForMove,
} from '../domain/clubs';
import type {
  Club,
  ClubId,
  ClubStrength,
  Competition,
  CompetitionId,
  CompetitionTier,
  CountryId,
  GameState,
  Season,
} from '../domain/types';
import { normalizeText } from '../lib/normalize';
import { getLeagueCountryIds } from './generation/foreignOrigins';
import { generateSquad, generateYouthSquad } from './generation/players';
import { generateClubStaff } from './generation/staff';
import { createRng } from './rng';
import { collectFreeAgents } from './season/offseason';
import { applyResultToStandings, createStandings, sortStandings } from './season/standings';

export interface ReadinessIssue {
  severity: 'warning' | 'error';
  message: string;
  competitionId?: CompetitionId;
  clubId?: ClubId;
}

const STRENGTH_BUDGETS: Record<ClubStrength, { transferBudget: number; wageBudget: number }> = {
  strong: { transferBudget: 80_000_000, wageBudget: 200_000_000 },
  average: { transferBudget: 20_000_000, wageBudget: 50_000_000 },
  weak: { transferBudget: 3_000_000, wageBudget: 8_000_000 },
};

const TIERS: readonly CompetitionTier[] = [1, 2, 3];

function getCurrentSeason(state: GameState): Season {
  const season = state.seasons.find((s) => s.id === state.currentSeasonId);
  if (!season) {
    throw new Error(`Current season ${state.currentSeasonId} not found.`);
  }
  return season;
}

function isValidTeamCount(teamCount: number): boolean {
  return Number.isInteger(teamCount) && (teamCount === 0 || (teamCount >= 3 && teamCount <= 24));
}

function isValidTier(tier: number): tier is CompetitionTier {
  return tier === 1 || tier === 2 || tier === 3;
}

function buildSlug(name: string, fallback: string): string {
  const slug = normalizeText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

function nextCustomId(
  prefix: 'competition' | 'club',
  name: string,
  fallback: string,
  existing: Record<string, unknown>,
): string {
  const slug = buildSlug(name, fallback);
  let n = 1;
  let candidate = `${prefix}:custom:${slug}-${n}`;
  while (candidate in existing) {
    n += 1;
    candidate = `${prefix}:custom:${slug}-${n}`;
  }
  return candidate;
}

function requireEditableLeague(state: GameState, id: CompetitionId): Competition {
  const competition = state.competitions[id];
  if (!competition || competition.type !== 'league') {
    throw new Error(`League ${id} not found.`);
  }
  return competition;
}

function hasLeagueInCountryTier(
  state: GameState,
  countryId: CountryId | null,
  tier: CompetitionTier,
  excludeId?: CompetitionId,
): boolean {
  if (!countryId) return false;
  return Object.values(state.competitions).some(
    (c) =>
      c.id !== excludeId &&
      c.type === 'league' &&
      c.countryId === countryId &&
      c.tier === tier,
  );
}

/** Suggests the lowest unoccupied league tier (1, 2, 3) in a country, or null if all are taken. */
export function suggestLeagueTier(state: GameState, countryId: CountryId): CompetitionTier | null {
  const occupied = new Set<CompetitionTier>();
  for (const competition of Object.values(state.competitions)) {
    if (competition.type === 'league' && competition.countryId === countryId && competition.tier !== null) {
      occupied.add(competition.tier);
    }
  }
  return TIERS.find((tier) => !occupied.has(tier)) ?? null;
}

/** Creates a new custom domestic league, dormant for the current season with a next-season target. */
export function createLeague(
  state: GameState,
  input: {
    name: string;
    logo: string | null;
    countryId: CountryId;
    tier: CompetitionTier;
    teamCount: number;
  },
): Competition {
  if (!state.countries[input.countryId]) {
    throw new Error(`Country ${input.countryId} not found.`);
  }
  const name = input.name.trim();
  if (!name) {
    throw new Error('League name is required.');
  }
  if (!isValidTier(input.tier)) {
    throw new Error('League tier must be 1, 2, or 3.');
  }
  if (hasLeagueInCountryTier(state, input.countryId, input.tier)) {
    throw new Error('This country already has a league in that division.');
  }
  if (!isValidTeamCount(input.teamCount)) {
    throw new Error('Choose 0 (dormant) or 3–24 clubs.');
  }

  const currentSeason = getCurrentSeason(state);
  const id = nextCustomId('competition', name, 'league', state.competitions);
  const competition: Competition = {
    id,
    name,
    shortName: name,
    type: 'league',
    countryId: input.countryId,
    tier: input.tier,
    logo: input.logo,
    teamCount: 0,
    nextTeamCount: input.teamCount,
    createdSeasonId: currentSeason.id,
    format: 'double_round_robin',
  };

  state.competitions[id] = competition;
  currentSeason.competitionClubs[id] = [];
  return competition;
}

/** Updates a domestic league's name, logo, next-season team count, or tier. */
export function updateLeague(
  state: GameState,
  id: CompetitionId,
  patch: {
    name?: string;
    logo?: string | null;
    tier?: CompetitionTier;
    teamCount?: number;
  },
): Competition {
  const competition = requireEditableLeague(state, id);

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) {
      throw new Error('League name is required.');
    }
    competition.name = name;
    competition.shortName = name;
  }

  if (patch.logo !== undefined) {
    competition.logo = patch.logo;
  }

  if (patch.teamCount !== undefined) {
    if (!isValidTeamCount(patch.teamCount)) {
      throw new Error('Choose 0 (dormant) or 3–24 clubs.');
    }
    competition.nextTeamCount = patch.teamCount;
  }

  if (patch.tier !== undefined && patch.tier !== competition.tier) {
    if (!isValidTier(patch.tier)) {
      throw new Error('League tier must be 1, 2, or 3.');
    }
    if (hasLeagueInCountryTier(state, competition.countryId, patch.tier, id)) {
      throw new Error('This country already has a league in that division.');
    }
    competition.tier = patch.tier;
    for (const club of Object.values(state.clubs)) {
      if (club.competitionId === id) {
        club.tier = patch.tier;
        downgradeStrengthForTier(club, patch.tier);
      } else if (club.nextCompetitionId === id) {
        downgradeStrengthForTier(club, patch.tier);
      }
    }
  }

  return competition;
}

/** Deletes a domestic league, its current members, pending inbound moves, and competition history. */
export function deleteLeague(state: GameState, id: CompetitionId): void {
  requireEditableLeague(state, id);

  const memberIds = Object.values(state.clubs)
    .filter((club) => club.competitionId === id)
    .map((club) => club.id);
  if (memberIds.length > 0) {
    deleteClubs(state, new Set(memberIds));
  }

  for (const club of Object.values(state.clubs)) {
    if (club.nextCompetitionId === id) {
      delete club.nextCompetitionId;
    }
    club.promotionHistory = club.promotionHistory.filter(
      (record) => record.fromCompetitionId !== id && record.toCompetitionId !== id,
    );
  }

  delete state.competitions[id];

  for (const season of state.seasons) {
    delete season.competitionClubs[id];
    delete season.standings[id];
    delete season.continentalStages[id];
    season.fixtures = season.fixtures.filter((fixture) => {
      if (fixture.competitionId === id) {
        if (fixture.matchId) {
          delete season.matches[fixture.matchId];
        }
        return false;
      }
      return true;
    });
    for (const [matchId, match] of Object.entries(season.matches)) {
      if (match.competitionId === id) {
        delete season.matches[matchId];
      }
    }
  }

  collectFreeAgents(state, getCurrentSeason(state));
}

/** Creates a custom club with generated senior squad, U19 squad, and staff for next season. */
export function createClub(
  state: GameState,
  input: {
    name: string;
    logo: string | null;
    competitionId: CompetitionId;
    strength: ClubStrength;
  },
): Club {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Club name is required.');
  }
  const league = requireEditableLeague(state, input.competitionId);
  if (league.tier === null || !league.countryId || !state.countries[league.countryId]) {
    throw new Error(`League ${input.competitionId} has no valid country or tier.`);
  }
  if (!allowedStrengths(league.tier).includes(input.strength)) {
    throw new Error(`Strength "${input.strength}" is not allowed in tier ${league.tier}.`);
  }

  const currentSeason = getCurrentSeason(state);
  const country = state.countries[league.countryId];
  const budgets = STRENGTH_BUDGETS[input.strength];
  const id = nextCustomId('club', name, 'club', state.clubs);

  const club: Club = {
    id,
    name,
    shortName: name,
    countryId: league.countryId,
    city: country.name,
    stadium: `${name} Stadium`,
    capacity: 15_000,
    founded: currentSeason.year,
    colors: { primary: '#1F7A4D', secondary: '#FFFFFF' },
    logo: input.logo,
    reputation: defaultReputationForStrength(input.strength),
    transferBudget: budgets.transferBudget,
    wageBudget: budgets.wageBudget,
    competitionId: league.id,
    tier: league.tier,
    strength: input.strength,
    promotionHistory: [],
  };

  state.clubs[id] = club;

  const namePools = loadNamePools();
  const leagueCountryIds = getLeagueCountryIds(state.competitions);
  const existingPlayerIds = new Set(Object.keys(state.players));
  const existingPlayers = Object.values(state.players);

  const seniorSquad = generateSquad({
    club,
    countries: state.countries,
    namePools,
    leagueCountryIds,
    rng: createRng(`${state.seed}:editor:squad:${club.id}:${currentSeason.year}`),
    seasonYear: currentSeason.year,
    existingIds: existingPlayerIds,
    existingPlayers,
  });
  for (const player of seniorSquad) {
    existingPlayerIds.add(player.id);
    existingPlayers.push(player);
    state.players[player.id] = player;
  }

  const youthSquad = generateYouthSquad({
    club,
    countries: state.countries,
    namePools,
    leagueCountryIds,
    rng: createRng(`${state.seed}:editor:youth-squad:${club.id}:${currentSeason.year}`),
    seasonYear: currentSeason.year,
    existingIds: existingPlayerIds,
    existingPlayers,
  });
  for (const player of youthSquad) {
    state.players[player.id] = player;
  }

  const existingStaffIds = new Set(Object.keys(state.staff));
  const clubStaff = generateClubStaff({
    club,
    countries: state.countries,
    namePools,
    leagueCountryIds,
    rng: createRng(`${state.seed}:editor:staff:${club.id}:${currentSeason.year}`),
    seasonYear: currentSeason.year,
    existingIds: existingStaffIds,
  });
  for (const member of clubStaff) {
    state.staff[member.id] = member;
  }

  return club;
}

/** Updates a club's name, logo, strength, or pending next-season league move. */
export function updateClub(
  state: GameState,
  id: ClubId,
  patch: {
    name?: string;
    logo?: string | null;
    strength?: ClubStrength;
    competitionId?: CompetitionId;
  },
): Club {
  const club = state.clubs[id];
  if (!club) {
    throw new Error(`Club ${id} not found.`);
  }

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) {
      throw new Error('Club name is required.');
    }
    club.name = name;
    club.shortName = name;
  }

  if (patch.logo !== undefined) {
    club.logo = patch.logo;
  }

  if (patch.competitionId !== undefined) {
    if (patch.competitionId === club.competitionId) {
      delete club.nextCompetitionId;
    } else {
      const targetLeague = requireEditableLeague(state, patch.competitionId);
      if (targetLeague.tier === null) {
        throw new Error(`League ${patch.competitionId} has no tier.`);
      }
      club.nextCompetitionId = patch.competitionId;
    }
  }

  const targetLeague = club.nextCompetitionId ? state.competitions[club.nextCompetitionId] : undefined;
  const targetTier = targetLeague?.tier ?? club.tier;

  if (patch.strength !== undefined) {
    if (!legalStrengthsForMove(club.tier, targetTier).includes(patch.strength)) {
      throw new Error(
        `Strength "${patch.strength}" is not allowed for current tier ${club.tier} and target tier ${targetTier}.`,
      );
    }
    applyStrengthChoice(club, patch.strength);
  } else if (patch.competitionId !== undefined && club.nextCompetitionId) {
    downgradeStrengthForTier(club, targetTier);
  }

  return club;
}

/** Deletes a single club via deleteClubs. */
export function deleteClub(state: GameState, id: ClubId): void {
  if (!state.clubs[id]) {
    throw new Error(`Club ${id} not found.`);
  }
  deleteClubs(state, new Set([id]));
}

function recomputeLeagueStandings(season: Season, leagueId: CompetitionId): void {
  if (!(leagueId in season.standings)) return;
  let standings = createStandings(leagueId, season.competitionClubs[leagueId] ?? []);
  for (const fixture of season.fixtures) {
    if (
      fixture.competitionId === leagueId &&
      fixture.stage === null &&
      fixture.status === 'completed' &&
      fixture.matchId
    ) {
      const match = season.matches[fixture.matchId];
      if (match) {
        standings = applyResultToStandings(standings, fixture, match);
      }
    }
  }
  season.standings[leagueId] = sortStandings(standings);
}

function cancelSeasonCompetition(season: Season, competitionId: CompetitionId): void {
  season.fixtures = season.fixtures.filter((fixture) => {
    if (fixture.competitionId === competitionId) {
      if (fixture.matchId) {
        delete season.matches[fixture.matchId];
      }
      return false;
    }
    return true;
  });
  delete season.standings[competitionId];
  delete season.competitionClubs[competitionId];
  delete season.continentalStages[competitionId];
}

/** Deletes a set of clubs and cascades cleanup across seasons, players, staff, and transfers. */
export function deleteClubs(state: GameState, clubIds: ReadonlySet<ClubId>): void {
  if (clubIds.size === 0) return;

  const currentSeason = getCurrentSeason(state);
  const currentSeasonAffectedLeagues = new Set<CompetitionId>();

  for (const season of state.seasons) {
    const isCurrentSeason = season.id === state.currentSeasonId;
    const affectedLeagues = new Set<CompetitionId>();
    const affectedNonLeagues = new Set<CompetitionId>();
    const competitionsWithScheduled = new Set<CompetitionId>();

    if (isCurrentSeason) {
      for (const fixture of season.fixtures) {
        if (fixture.status === 'scheduled') {
          competitionsWithScheduled.add(fixture.competitionId);
        }
      }
    }

    for (const [compId, members] of Object.entries(season.competitionClubs)) {
      if (members.some((cid) => clubIds.has(cid))) {
        season.competitionClubs[compId] = members.filter((cid) => !clubIds.has(cid));
        const comp = state.competitions[compId];
        if (comp?.type === 'league') {
          affectedLeagues.add(compId);
        } else if (comp) {
          affectedNonLeagues.add(compId);
        }
      }
    }

    for (const [compId, rows] of Object.entries(season.standings)) {
      if (rows.some((row) => clubIds.has(row.clubId))) {
        season.standings[compId] = rows.filter((row) => !clubIds.has(row.clubId));
        if (state.competitions[compId]?.type === 'league') {
          affectedLeagues.add(compId);
        }
      }
    }

    season.fixtures = season.fixtures.filter((fixture) => {
      if (clubIds.has(fixture.homeClubId) || clubIds.has(fixture.awayClubId)) {
        if (fixture.matchId) {
          delete season.matches[fixture.matchId];
        }
        const comp = state.competitions[fixture.competitionId];
        if (comp?.type === 'league') {
          affectedLeagues.add(fixture.competitionId);
        } else if (comp) {
          affectedNonLeagues.add(fixture.competitionId);
        }
        return false;
      }
      return true;
    });

    for (const leagueId of affectedLeagues) {
      recomputeLeagueStandings(season, leagueId);
      if (isCurrentSeason) {
        currentSeasonAffectedLeagues.add(leagueId);
      }
    }

    if (isCurrentSeason) {
      for (const compId of affectedNonLeagues) {
        if (competitionsWithScheduled.has(compId)) {
          cancelSeasonCompetition(season, compId);
        }
      }
    }

    for (const transfer of season.transfers) {
      if (transfer.fromClubId !== null && clubIds.has(transfer.fromClubId)) {
        transfer.fromClubId = null;
      }
      if (transfer.toClubId !== null && clubIds.has(transfer.toClubId)) {
        transfer.toClubId = null;
      }
    }
  }

  for (const player of Object.values(state.players)) {
    if (player.clubId !== null && clubIds.has(player.clubId)) {
      player.clubId = null;
    }
    player.clubHistory = player.clubHistory.filter((entry) => !clubIds.has(entry.clubId));
    for (const entry of player.transferHistory) {
      if (entry.fromClubId !== null && clubIds.has(entry.fromClubId)) {
        entry.fromClubId = null;
      }
      if (entry.toClubId !== null && clubIds.has(entry.toClubId)) {
        entry.toClubId = null;
      }
    }
  }

  for (const member of Object.values(state.staff)) {
    if (member.clubId !== null && clubIds.has(member.clubId)) {
      member.clubId = null;
    }
    member.clubHistory = member.clubHistory.filter((entry) => !clubIds.has(entry.clubId));
  }

  for (const clubId of clubIds) {
    delete state.clubs[clubId];
  }

  for (const leagueId of currentSeasonAffectedLeagues) {
    const comp = state.competitions[leagueId];
    if (comp && comp.type === 'league') {
      comp.teamCount = (currentSeason.competitionClubs[leagueId] ?? []).length;
    }
  }

  collectFreeAgents(state, currentSeason);
}

/** Checks whether the world is ready to advance to the next season, returning warnings and errors. */
export function getWorldReadiness(state: GameState): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const projectedClubsByLeague = new Map<CompetitionId, Club[]>();
  const leaguesByCountryTier = new Map<string, Competition[]>();

  for (const competition of Object.values(state.competitions)) {
    if (competition.type !== 'league') continue;
    projectedClubsByLeague.set(competition.id, []);
    if (competition.countryId && competition.tier !== null) {
      const key = `${competition.countryId}:${competition.tier}`;
      const list = leaguesByCountryTier.get(key) ?? [];
      list.push(competition);
      leaguesByCountryTier.set(key, list);
    }
  }

  for (const [, list] of leaguesByCountryTier) {
    if (list.length > 1) {
      const first = list[0];
      const countryName = (first.countryId && state.countries[first.countryId]?.name) ?? first.countryId ?? 'Country';
      issues.push({
        severity: 'error',
        message: `${countryName} already has multiple tier ${first.tier} leagues`,
        competitionId: list[1].id,
      });
    }
  }

  for (const club of Object.values(state.clubs)) {
    const projectedCompId = getProjectedCompetitionId(club);
    const projectedComp = state.competitions[projectedCompId];

    if (!projectedComp || projectedComp.type !== 'league') {
      issues.push({
        severity: 'error',
        message: `${club.name} is assigned to a missing or non-league competition`,
        clubId: club.id,
        competitionId: projectedCompId,
      });
    } else {
      projectedClubsByLeague.get(projectedComp.id)?.push(club);
    }

    if (club.strength !== undefined) {
      if (!allowedStrengths(club.tier).includes(club.strength)) {
        issues.push({
          severity: 'error',
          message: `${club.name} (${club.strength}) is too strong for tier ${club.tier}`,
          clubId: club.id,
          competitionId: club.competitionId,
        });
      } else if (
        club.nextCompetitionId &&
        projectedComp &&
        projectedComp.type === 'league' &&
        projectedComp.tier !== null &&
        !allowedStrengths(projectedComp.tier).includes(club.strength)
      ) {
        issues.push({
          severity: 'error',
          message: `${club.name} (${club.strength}) is too strong for target tier ${projectedComp.tier}`,
          clubId: club.id,
          competitionId: projectedComp.id,
        });
      }
    }
  }

  for (const competition of Object.values(state.competitions)) {
    if (competition.type !== 'league') continue;
    const projectedCount = projectedClubsByLeague.get(competition.id)?.length ?? 0;
    const target = competition.nextTeamCount;

    if (target !== undefined) {
      if (!isValidTeamCount(target)) {
        issues.push({
          severity: 'error',
          message: `${competition.name} has invalid target ${target} (needs 0 or 3–24)`,
          competitionId: competition.id,
        });
      } else if (target === 0) {
        if (projectedCount > 0) {
          issues.push({
            severity: 'error',
            message: `${competition.name} has ${projectedCount} ${projectedCount === 1 ? 'club' : 'clubs'} (target 0 to stay dormant)`,
            competitionId: competition.id,
          });
        } else {
          issues.push({
            severity: 'warning',
            message: `${competition.name} is dormant (0 clubs)`,
            competitionId: competition.id,
          });
        }
      } else if (projectedCount !== target) {
        issues.push({
          severity: 'error',
          message: `${competition.name} has ${projectedCount} ${projectedCount === 1 ? 'club' : 'clubs'} (target ${target})`,
          competitionId: competition.id,
        });
      }
    } else if (projectedCount === 0) {
      issues.push({
        severity: 'warning',
        message: `${competition.name} is dormant (0 clubs)`,
        competitionId: competition.id,
      });
    } else if (projectedCount < 3 || projectedCount > 24) {
      issues.push({
        severity: 'error',
        message: `${competition.name} has ${projectedCount} ${projectedCount === 1 ? 'club' : 'clubs'} (needs 3–24, or 0 to stay dormant)`,
        competitionId: competition.id,
      });
    }
  }

  return issues;
}

/** Throws a combined error if any readiness error exists, blocking rollover before mutation. */
export function assertWorldReadyForNextSeason(state: GameState): void {
  const errors = getWorldReadiness(state).filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`Next season needs attention: ${errors.map((e) => e.message).join('; ')}.`);
  }
}
