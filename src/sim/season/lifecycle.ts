import { loadCountries, loadNamePools } from '../../data/seedData';
import { getAge } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { currentSeason, getActiveNationalTeamId, getClubHistorySeasonId, getEmploymentSeasonYear } from '../../domain/selectors';
import type {
  GameState,
  Player,
  PlayerAttributes,
  Season,
  Staff,
} from '../../domain/types';
import { getLeagueCountryIds } from '../generation/foreignOrigins';
import { calculateValue, generateYouthPlayer, MIN_VALUE } from '../generation/players';
import { generateClubStaff, seedPreCareerStaffHistory } from '../generation/staff';
import { createRng, type Rng } from '../rng';
import { getSeasonPerformanceChanges } from './development';

type AttributeKey = keyof Omit<PlayerAttributes, 'potential'>;

const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'pace', 'shooting', 'passing', 'dribbling', 'defending', 'physical', 'goalkeeping',
];
const DECLINING_KEYS: readonly AttributeKey[] = ['pace', 'physical'];
const TECHNICAL_KEYS: readonly AttributeKey[] = [
  'shooting', 'passing', 'dribbling', 'defending', 'goalkeeping',
];
const MIN_ATTRIBUTE = 30;
const MAX_ATTRIBUTE = 99;
const MAX_POTENTIAL = 99;
const MAX_SQUAD = 26;
const MIN_SQUAD = 22;
const MAX_U19_SQUAD = 23;
const MIN_U19_SQUAD = 18;
const MIN_U19_GK = 3;
const RETIREMENT_ALWAYS_AGE = 38;
const RETIREMENT_START_AGE = 34;
const STAFF_RETIREMENT_AGE = 65;
const AUTOMATIC_RENEWAL = 0.95;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function ageDate(season: Season): string {
  return `${season.year + 1}-07-01`;
}

function pushUnique(ids: string[], id: string, seen?: Set<string>): void {
  if (seen) {
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
    return;
  }
  if (!ids.includes(id)) ids.push(id);
}

let cachedReadOnlyNamePools: ReturnType<typeof loadNamePools> | null = null;
function getReadOnlyNamePools(): ReturnType<typeof loadNamePools> {
  if (!cachedReadOnlyNamePools) {
    cachedReadOnlyNamePools = loadNamePools();
  }
  return cachedReadOnlyNamePools;
}

function countryMap() {
  return Object.fromEntries(loadCountries().map((country) => [country.id, country]));
}

function renewalProbability(age: number, overall: number): number {
  const ageFactor = age <= 21
    ? 0.9
    : age <= 24
      ? 0.8
      : age <= 27
        ? 0.7
        : age <= 30
          ? 0.55
          : age <= 33
            ? 0.35
            : 0.15;
  const qualityFactor = clamp((overall - 50) / 100, -0.1, 0.15);
  return clamp(ageFactor + qualityFactor, 0.05, AUTOMATIC_RENEWAL);
}

function staffRenewalProbability(age: number, staff: Staff): number {
  const ability = (
    staff.attributes.tactics
    + staff.attributes.motivation
    + staff.attributes.youth
    + staff.attributes.negotiation
  ) / 4;
  const ageFactor = age <= 40 ? 0.85 : age <= 50 ? 0.7 : age <= 58 ? 0.5 : 0.3;
  const qualityFactor = clamp((ability - 60) / 200, -0.1, 0.1);
  return clamp(ageFactor + qualityFactor, 0.05, AUTOMATIC_RENEWAL);
}

export function getSortedPlayers(state: GameState): Player[] {
  return Object.keys(state.players)
    .sort()
    .map((id) => state.players[id])
    .filter((player): player is Player => Boolean(player));
}

function iteratePlayers(state: GameState, players?: readonly Player[]): readonly Player[] {
  return players ?? getSortedPlayers(state);
}

function emptySeasonStats(): Player['seasonStats'] {
  return {
    appearances: 0,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    minutes: 0,
    ratingSum: 0,
  };
}

export function developPlayers(state: GameState, rng: Rng, players?: readonly Player[]): void {
  const season = currentSeason(state);
  const onDate = ageDate(season);
  const performanceChanges = getSeasonPerformanceChanges(season);

  for (const player of iteratePlayers(state, players)) {
    if (player.retired) continue;
    const age = getAge(player.birthDate, onDate);
    const attributes = player.attributes;
    const overall = getOverallRating(player);
    const performance = performanceChanges.get(player.id) ?? 0;
    const isGk = player.position === 'GK';

    // Dynamic potential reacts to real season performance instead of unconditional U23 inflation.
    if (age <= 23) {
      if (performance > 0) {
        attributes.potential = Math.min(MAX_POTENTIAL, attributes.potential + rng.int(1, 2));
      } else if (performance < 0) {
        attributes.potential = Math.max(overall, attributes.potential - 1);
      }
    } else if (age <= 28 && overall >= 88 && performance > 0 && rng.chance(0.25)) {
      attributes.potential = Math.min(MAX_POTENTIAL, attributes.potential + 1);
    }

    if (age <= 23) {
      const gap = Math.max(0, attributes.potential - overall);
      const growthFactor = clamp(gap / 25, 0, 1);
      for (const key of ATTRIBUTE_KEYS) {
        if (key === 'goalkeeping' && !isGk) {
          attributes[key] = clamp(attributes[key], MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          continue;
        }
        let gain = Math.round(rng.int(0, 3) * growthFactor);
        if (gain === 0 && gap > 0 && rng.chance(clamp(gap / 10, 0.25, 0.65))) {
          gain = 1;
        }
        attributes[key] = clamp(attributes[key] + gain, MIN_ATTRIBUTE, MAX_ATTRIBUTE);
      }
      if (overall <= attributes.potential) {
        const overshoot = getOverallRating(player) - attributes.potential;
        if (overshoot > 0) {
          for (const key of ATTRIBUTE_KEYS) {
            if (key === 'goalkeeping' && !isGk) continue;
            attributes[key] = clamp(attributes[key] - overshoot, MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          }
        }
      }
    } else if (age <= 29 || (isGk && age <= 32)) {
      const atPotential = overall >= attributes.potential;
      const converge = !atPotential && rng.chance(0.25) ? 1 : 0;
      for (const key of ATTRIBUTE_KEYS) {
        if (key === 'goalkeeping' && !isGk) {
          attributes[key] = clamp(attributes[key], MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          continue;
        }
        const delta = atPotential ? rng.int(-1, 0) : rng.int(-1, 1) + converge;
        attributes[key] = clamp(attributes[key] + delta, MIN_ATTRIBUTE, MAX_ATTRIBUTE);
      }
      if (overall <= attributes.potential) {
        const overshoot = getOverallRating(player) - attributes.potential;
        if (overshoot > 0) {
          for (const key of ATTRIBUTE_KEYS) {
            if (key === 'goalkeeping' && !isGk) continue;
            attributes[key] = clamp(attributes[key] - overshoot, MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          }
        }
      }
    } else if (age <= 32) {
      for (const key of DECLINING_KEYS) {
        attributes[key] = clamp(
          attributes[key] - rng.int(1, 2),
          MIN_ATTRIBUTE,
          MAX_ATTRIBUTE,
        );
      }
      for (const key of TECHNICAL_KEYS) {
        if (key === 'goalkeeping' && !isGk) {
          attributes[key] = clamp(attributes[key], MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          continue;
        }
        attributes[key] = clamp(
          attributes[key] + rng.int(0, 1),
          MIN_ATTRIBUTE,
          MAX_ATTRIBUTE,
        );
      }
    } else if (age <= 35) {
      for (const key of DECLINING_KEYS) {
        attributes[key] = clamp(
          attributes[key] - rng.int(2, 3),
          MIN_ATTRIBUTE,
          MAX_ATTRIBUTE,
        );
      }
      for (const key of TECHNICAL_KEYS) {
        if (key === 'goalkeeping' && !isGk) {
          attributes[key] = clamp(attributes[key], MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          continue;
        }
        attributes[key] = clamp(
          attributes[key] - rng.int(0, 1),
          MIN_ATTRIBUTE,
          MAX_ATTRIBUTE,
        );
      }
    } else {
      for (const key of DECLINING_KEYS) {
        attributes[key] = clamp(
          attributes[key] - rng.int(2, 4),
          MIN_ATTRIBUTE,
          MAX_ATTRIBUTE,
        );
      }
      for (const key of TECHNICAL_KEYS) {
        if (key === 'goalkeeping' && !isGk) {
          attributes[key] = clamp(attributes[key], MIN_ATTRIBUTE, MAX_ATTRIBUTE);
          continue;
        }
        attributes[key] = clamp(
          attributes[key] - rng.int(1, 2),
          MIN_ATTRIBUTE,
          MAX_ATTRIBUTE,
        );
      }
    }

    const adjustment = performance > 0
      ? Math.min(performance, Math.max(0, attributes.potential - getOverallRating(player)))
      : performance;
    if (adjustment !== 0) {
      for (const key of ATTRIBUTE_KEYS) {
        if (key === 'goalkeeping' && !isGk) continue;
        attributes[key] = clamp(attributes[key] + adjustment, MIN_ATTRIBUTE, MAX_ATTRIBUTE);
      }
    }

    const club = player.clubId === null ? undefined : state.clubs[player.clubId];
    if (club) {
      player.value = Math.max(MIN_VALUE, calculateValue(getOverallRating(player), age, club));
    }
  }
}

export function removeUpcomingStaffHistory(staff: Staff, season: Season): void {
  if (season.phase !== 'offseason' || season.offseasonWeek <= 0) return;
  const upcomingSeasonId = getClubHistorySeasonId(season);
  staff.clubHistory = staff.clubHistory.filter(
    (entry) => !(entry.seasonId === upcomingSeasonId && entry.clubId === staff.clubId),
  );
  if (staff.nationalTeamHistory) {
    staff.nationalTeamHistory = staff.nationalTeamHistory.filter(
      (entry) => !(entry.seasonId === upcomingSeasonId && entry.nationalTeamId === staff.nationalTeamId),
    );
  }
}

export function processContracts(state: GameState, rng: Rng, players?: readonly Player[]): void {
  const season = currentSeason(state);
  const onDate = ageDate(season);
  const expirySeason = season.year + 1;
  const freeAgentPlayers = new Set(season.freeAgentPlayerIds);

  for (const player of iteratePlayers(state, players)) {
    if (player.retired || player.clubId === null) continue;
    if (player.contractUntilSeason > expirySeason) continue;

    if (rng.chance(renewalProbability(getAge(player.birthDate, onDate), getOverallRating(player)))) {
      player.contractUntilSeason = season.year + 2 + rng.int(0, 2);
      player.salary = Math.round(player.salary * 1.1);
    } else {
      player.clubId = null;
      delete player.loan;
      if (!freeAgentPlayers.has(player.id)) {
        freeAgentPlayers.add(player.id);
        season.freeAgentPlayerIds.push(player.id);
      }
    }
  }

  const freeAgentStaff = new Set(season.freeAgentStaffIds);
  for (const id of Object.keys(state.staff).sort()) {
    const staff = state.staff[id];
    if (!staff || staff.retired || staff.clubId === null) continue;
    if (staff.contractUntilSeason > expirySeason) continue;

    if (rng.chance(staffRenewalProbability(getAge(staff.birthDate, onDate), staff))) {
      staff.contractUntilSeason = season.year + 2 + rng.int(0, 2);
      staff.salary = Math.round(staff.salary * 1.1);
    } else {
      removeUpcomingStaffHistory(staff, season);
      staff.clubId = null;
      if (!freeAgentStaff.has(staff.id)) {
        freeAgentStaff.add(staff.id);
        season.freeAgentStaffIds.push(staff.id);
      }
    }
  }
}

export function processRetirements(state: GameState, rng: Rng, players?: readonly Player[]): void {
  const season = currentSeason(state);
  const onDate = ageDate(season);
  const retiredPlayers = new Set<string>();

  for (const player of iteratePlayers(state, players)) {
    if (player.retired) continue;
    const age = getAge(player.birthDate, onDate);
    const retires = age >= RETIREMENT_ALWAYS_AGE
      || (age >= RETIREMENT_START_AGE
        && rng.chance(Math.min(0.95, (age - (RETIREMENT_START_AGE - 1)) * 0.15)));
    if (!retires) continue;

    player.retired = true;
    player.clubId = null;
    retiredPlayers.add(player.id);
  }
  if (retiredPlayers.size > 0) {
    season.freeAgentPlayerIds = season.freeAgentPlayerIds.filter((id) => !retiredPlayers.has(id));
  }

  const retiredStaff = new Set<string>();
  for (const id of Object.keys(state.staff).sort()) {
    const staff = state.staff[id];
    if (!staff || staff.retired) continue;
    if (getAge(staff.birthDate, onDate) < STAFF_RETIREMENT_AGE) continue;

    removeUpcomingStaffHistory(staff, season);
    staff.retired = true;
    staff.clubId = null;
    staff.nationalTeamId = null;
    retiredStaff.add(staff.id);
  }
  if (retiredStaff.size > 0) {
    season.freeAgentStaffIds = season.freeAgentStaffIds.filter((id) => !retiredStaff.has(id));
  }
}

function lowestRatedIndex(players: readonly Player[]): number {
  let bestIdx = 0;
  let bestRating = getOverallRating(players[0]);
  for (let i = 1; i < players.length; i += 1) {
    const rating = getOverallRating(players[i]);
    if (rating < bestRating || (rating === bestRating && players[i].id.localeCompare(players[bestIdx].id) < 0)) {
      bestIdx = i;
      bestRating = rating;
    }
  }
  return bestIdx;
}

function releaseLowest(squad: Player[], freeAgentIds: string[], freeAgentSet: Set<string>, markSenior = false): void {
  const idx = lowestRatedIndex(squad);
  const released = squad[idx];
  released.clubId = null;
  if (markSenior) released.squad = 'senior';
  pushUnique(freeAgentIds, released.id, freeAgentSet);
  squad.splice(idx, 1);
}

function addYouthPlayer(
  state: GameState,
  season: Season,
  clubId: string,
  squad: Player[],
  existingIds: Set<string>,
  countries: ReturnType<typeof countryMap>,
  namePools: ReturnType<typeof loadNamePools>,
  rng: Rng,
  position?: Player['position'],
  targetSquad?: Player['squad'],
): void {
  const club = state.clubs[clubId];
  if (!club) return;
  const youth = generateYouthPlayer({
    club,
    countries,
    namePools,
    rng,
    seasonYear: targetSquad === 'u19' ? season.year + 1 : season.year,
    existingIds,
    existingPlayers: squad,
    position,
    squad: targetSquad,
  });
  state.players[youth.id] = youth;
  squad.push(youth);
}

export function processYouthIntake(state: GameState, rng: Rng): void {
  const season = currentSeason(state);
  const onDate = ageDate(season);
  const countries = Object.keys(state.countries).length > 0 ? state.countries : countryMap();
  const namePools = getReadOnlyNamePools();
  const existingIds = new Set(Object.keys(state.players));
  const freeAgentSet = new Set(season.freeAgentPlayerIds);
  const seniorByClub = new Map<string, Player[]>();
  const u19ByClub = new Map<string, Player[]>();

  // Graduate any U19 player who has aged past 19 before replenishing squads.
  for (const player of Object.values(state.players)) {
    if (player.retired) continue;
    if (player.squad === 'u19' && getAge(player.birthDate, onDate) > 19) {
      player.squad = 'senior';
    }
    if (!player.clubId) continue;
    if (player.squad === 'u19') {
      const list = u19ByClub.get(player.clubId);
      if (list) list.push(player);
      else u19ByClub.set(player.clubId, [player]);
    } else {
      const list = seniorByClub.get(player.clubId);
      if (list) list.push(player);
      else seniorByClub.set(player.clubId, [player]);
    }
  }

  for (const clubId of Object.keys(state.clubs).sort()) {
    if (!state.clubs[clubId]) continue;
    const squad = seniorByClub.get(clubId) ?? [];

    while (squad.length > MAX_SQUAD) {
      releaseLowest(squad, season.freeAgentPlayerIds, freeAgentSet);
    }

    if (!squad.some((player) => player.position === 'GK')) {
      if (squad.length >= MAX_SQUAD) {
        releaseLowest(squad, season.freeAgentPlayerIds, freeAgentSet);
      }
      addYouthPlayer(state, season, clubId, squad, existingIds, countries, namePools, rng, 'GK');
    }

    if (squad.length < MAX_SQUAD) {
      const target = Math.min(
        MAX_SQUAD,
        Math.max(MIN_SQUAD, squad.length + rng.int(1, 2)),
      );
      while (squad.length < target) {
        addYouthPlayer(state, season, clubId, squad, existingIds, countries, namePools, rng);
      }
    }

    while (squad.length < MIN_SQUAD) {
      addYouthPlayer(state, season, clubId, squad, existingIds, countries, namePools, rng);
    }

    // Replenish U19 academy squad so clubs stay above playable depth across seasons.
    const u19Squad = u19ByClub.get(clubId) ?? [];
    while (u19Squad.length > MAX_U19_SQUAD) {
      releaseLowest(u19Squad, season.freeAgentPlayerIds, freeAgentSet, true);
    }

    let u19Gks = u19Squad.filter((player) => player.position === 'GK').length;
    while (u19Gks < MIN_U19_GK) {
      if (u19Squad.length >= MAX_U19_SQUAD) {
        const outfield = u19Squad.filter((player) => player.position !== 'GK');
        const pool = outfield.length > 0 ? outfield : u19Squad;
        const released = pool[lowestRatedIndex(pool)];
        released.clubId = null;
        released.squad = 'senior';
        pushUnique(season.freeAgentPlayerIds, released.id, freeAgentSet);
        const rmIdx = u19Squad.indexOf(released);
        if (rmIdx >= 0) u19Squad.splice(rmIdx, 1);
      }
      addYouthPlayer(state, season, clubId, u19Squad, existingIds, countries, namePools, rng, 'GK', 'u19');
      u19Gks += 1;
    }

    if (u19Squad.length < MAX_U19_SQUAD) {
      const targetU19 = Math.min(
        MAX_U19_SQUAD,
        Math.max(MIN_U19_SQUAD, u19Squad.length + rng.int(2, 4)),
      );
      while (u19Squad.length < targetU19) {
        addYouthPlayer(state, season, clubId, u19Squad, existingIds, countries, namePools, rng, undefined, 'u19');
      }
    }

    while (u19Squad.length < MIN_U19_SQUAD) {
      addYouthPlayer(state, season, clubId, u19Squad, existingIds, countries, namePools, rng, undefined, 'u19');
    }
  }
}

export function ensureClubStaff(state: GameState, rng: Rng, targetClubIds?: readonly string[]): void {
  const season = currentSeason(state);
  const clubs = Object.values(state.clubs);
  const countries = Object.keys(state.countries).length > 0 ? state.countries : countryMap();
  const namePools = getReadOnlyNamePools();
  const leagueCountryIds = getLeagueCountryIds(state.competitions);
  const existingIds = new Set(Object.keys(state.staff));
  const staffByClub = new Map<string, Staff[]>();
  for (const member of Object.values(state.staff)) {
    if (!member.clubId || member.retired) continue;
    const list = staffByClub.get(member.clubId);
    if (list) list.push(member);
    else staffByClub.set(member.clubId, [member]);
  }

  const clubIds = targetClubIds ?? Object.keys(state.clubs).sort();
  for (const clubId of clubIds) {
    const club = state.clubs[clubId];
    if (!club) continue;
    const existing = staffByClub.get(clubId) ?? [];
    const missingRoles: Staff['role'][] = (['head_coach', 'assistant'] as const)
      .filter((role) => !existing.some((member) => member.role === role));
    if (missingRoles.length === 0) continue;

    const generated = generateClubStaff({
      club,
      countries,
      namePools,
      leagueCountryIds,
      rng,
      seasonYear: getEmploymentSeasonYear(season),
      existingIds,
    });
    for (const role of missingRoles) {
      const member = generated.find((candidate) => candidate.role === role);
      if (!member) continue;
      member.clubId = clubId;
      // Pass `clubs` directly so seedPreCareerStaffHistory hits its WeakMap country cache.
      state.staff[member.id] = seedPreCareerStaffHistory(
        member, clubs, createRng(`${state.seed}:staff-history:${member.id}`), getEmploymentSeasonYear(season), countries,
      );
    }
  }
}

const MIN_RESIDENCY_SEASONS = 5;
const MIN_RESIDENCY_AGE = 21;

function residencyNaturalizationChance(
  player: Player,
  homeRank: number,
  hostRank: number,
): number {
  const overall = getOverallRating(player);
  let chance = 0.25;
  // Stronger host football nation or blocked path into a top-30 home nation makes switching more appealing.
  if (hostRank < homeRank) {
    chance += Math.min(0.18, (homeRank - hostRank) * 0.002);
  }
  if (homeRank <= 30 && overall < 72) {
    chance += 0.12;
  }
  // Stars from top-30 nations playing in much weaker leagues rarely give up their home NT eligibility.
  if (homeRank <= 30 && overall >= 78 && hostRank > homeRank + 30) {
    chance = 0.08;
  }
  return clamp(chance, 0.05, 0.50);
}

/**
 * Tracks continuous seasons spent at foreign clubs and, once a non-cap-tied,
 * non-naturalized player reaches 5 continuous seasons (and age >= 21), rolls
 * probabilistically whether they choose to naturalize for the host country.
 */
export function processResidencyNaturalization(
  state: GameState,
  rng: Rng,
  players?: readonly Player[],
): number {
  const season = currentSeason(state);
  const onDate = ageDate(season);
  let naturalizedCount = 0;
  const countsByClub = new Map<string, number>();
  const sortedPlayers = iteratePlayers(state, players);
  for (const player of sortedPlayers) {
    if (!player.retired && player.clubId && player.naturalized) {
      countsByClub.set(player.clubId, (countsByClub.get(player.clubId) ?? 0) + 1);
    }
  }

  for (const player of sortedPlayers) {
    if (player.retired || player.clubId === null) continue;
    if (player.naturalized || player.capTiedCountryId) continue;

    const club = state.clubs[player.clubId];
    if (!club) continue;
    const hostCountryId = club.countryId;

    if (hostCountryId === player.nationalityId || hostCountryId === player.secondNationalityId) {
      delete player.residencyCountryId;
      delete player.residencySeasons;
      continue;
    }

    if (player.residencyCountryId === hostCountryId) {
      player.residencySeasons = (player.residencySeasons ?? 0) + 1;
    } else {
      player.residencyCountryId = hostCountryId;
      player.residencySeasons = 1;
    }

    if (player.residencySeasons < MIN_RESIDENCY_SEASONS) continue;
    if (getAge(player.birthDate, onDate) < MIN_RESIDENCY_AGE) continue;
    // A simulation guard against accumulating naturalized squads over many seasons.
    if ((countsByClub.get(club.id) ?? 0) >= 2) continue;

    const homeRank = state.countries[player.nationalityId]?.fifaRank ?? 211;
    const hostRank = state.countries[hostCountryId]?.fifaRank ?? 211;
    const chance = residencyNaturalizationChance(player, homeRank, hostRank);

    if (rng.chance(chance)) {
      player.secondNationalityId = player.nationalityId;
      player.nationalityId = hostCountryId;
      player.naturalized = true;
      countsByClub.set(club.id, (countsByClub.get(club.id) ?? 0) + 1);
      delete player.residencyCountryId;
      delete player.residencySeasons;
      naturalizedCount += 1;
    }
  }

  return naturalizedCount;
}

export function recordStaffSeasonHistory(state: GameState, staff: Staff): void {
  const season = currentSeason(state);
  // Summer moves must not backfill a new employer into the completed season.
  if (staff.retired || (season.phase === 'offseason' && season.offseasonWeek > 0)) return;
  if (staff.clubId !== null && !staff.clubHistory.some((history) => (
    history.seasonId === season.id && history.clubId === staff.clubId && history.role === staff.role
  ))) {
    staff.clubHistory.push({ seasonId: season.id, clubId: staff.clubId, role: staff.role });
  }
  const activeNtId = getActiveNationalTeamId(state, staff);
  if (activeNtId && !(staff.nationalTeamHistory ?? []).some((history) => (
    history.seasonId === season.id && history.nationalTeamId === activeNtId && history.role === staff.role
  ))) {
    staff.nationalTeamHistory = [
      ...(staff.nationalTeamHistory ?? []),
      { seasonId: season.id, nationalTeamId: activeNtId, role: staff.role },
    ];
  }
}

export function finalizeSeasonHistory(state: GameState, players?: readonly Player[]): void {
  const season = currentSeason(state);

  for (const player of iteratePlayers(state, players)) {
    if (player.seasonStats.appearances > 0 && player.clubId !== null) {
      const entry = {
        seasonId: season.id,
        clubId: player.clubId,
        ...(player.loan ? { isLoan: true } : {}),
        appearances: player.seasonStats.appearances,
        goals: player.seasonStats.goals,
        assists: player.seasonStats.assists,
        ratingSum: Math.round(player.seasonStats.ratingSum * 10) / 10,
      };
      const existingIndex = player.clubHistory.findIndex((history) => (
        history.seasonId === season.id && history.clubId === player.clubId
      ));
      if (existingIndex >= 0) player.clubHistory[existingIndex] = entry;
      else player.clubHistory.push(entry);
    }
    player.seasonStats = emptySeasonStats();
  }

  for (const id of Object.keys(state.staff).sort()) {
    const staff = state.staff[id];
    if (staff) recordStaffSeasonHistory(state, staff);
  }
}
