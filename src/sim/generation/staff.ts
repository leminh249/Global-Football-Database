import { FORMATION_SLOTS } from '../../domain/constants';
import { seasonIdFor } from '../../domain/format';
import type {
  Club,
  Country,
  CountryId,
  Formation,
  NamePool,
  Staff,
  StaffAttributes,
  StaffClubHistory,
} from '../../domain/types';
import type { Rng } from '../rng';
import { getRecruitmentTier } from './foreignOrigins';
import {
  CLUB_HYPHENATED_SURNAME_GATE,
  generatePersonName,
  type GeneratedName,
} from './names';

export interface StaffGenerationInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  leagueCountryIds?: ReadonlySet<CountryId>;
  rng: Rng;
  seasonYear: number;
  existingIds?: Set<string>;
}

type StaffRole = Staff['role'];

const ROLES: readonly StaffRole[] = ['head_coach', 'assistant'];
const FORMATIONS = Object.keys(FORMATION_SLOTS) as Formation[];
const STYLES: readonly Staff['style'][] = ['attacking', 'balanced', 'defensive'];
const NAME_ATTEMPTS = 25;

export const FOREIGN_CLUB_STAFF_CHANCE = 0.45;

export function foreignStaffChance(_club?: Club): number {
  return FOREIGN_CLUB_STAFF_CHANCE;
}

export const ELITE_COACHING_NATIONS: readonly CountryId[] = [
  'country:esp', 'country:ita', 'country:ger', 'country:fra', 'country:eng',
  'country:por', 'country:ned', 'country:arg', 'country:bra', 'country:cro',
  'country:bel', 'country:uru',
];

export const ESTABLISHED_UEFA_COACHING_NATIONS: readonly CountryId[] = [
  'country:den', 'country:swe', 'country:sui', 'country:aut', 'country:srb',
  'country:cze', 'country:sco', 'country:wal', 'country:irl', 'country:nor',
  'country:pol', 'country:gre', 'country:ukr', 'country:tur', 'country:hun',
  'country:rou', 'country:svk', 'country:svn',
];

const ELITE_COACHING_SET = new Set<CountryId>(ELITE_COACHING_NATIONS);

export type CoachMarketTier = 'elite' | 'strong' | 'mid' | 'lower';

/**
 * Realistic foreign coach nationality pool gated by football prestige and
 * confederation affinity. Prevents unrealistic cross-confederation appointments
 * (e.g. a non-elite AFC/CAF coach hired by Brazil, Spain, or Bayern Munich, or
 * a weak out-of-region coach hired by a lower-tier domestic club).
 */
export function foreignCoachOriginChoices(input: {
  hostCountryId: CountryId;
  tier: CoachMarketTier;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
}): Array<{ value: CountryId; weight: number }> {
  const { hostCountryId, tier, countries, namePools } = input;
  const hostCountry = countries[hostCountryId];
  if (!hostCountry) return [];

  const hostRank = hostCountry.fifaRank ?? 211;
  const hostConf = hostCountry.confederation;
  const weights = new Map<CountryId, number>();

  const add = (countryId: CountryId, weight: number) => {
    if (countryId === hostCountryId || weight <= 0) return;
    if (!countries[countryId] || !namePools[countryId]) return;
    weights.set(countryId, Math.max(weights.get(countryId) ?? 0, weight));
  };

  // 1. Same-confederation coaching pool (regional football powers & neighbors)
  const sameConfRankCap = tier === 'elite'
    ? Math.min(30, Math.max(20, hostRank + 10))
    : tier === 'strong'
      ? Math.max(60, hostRank + 10)
      : tier === 'mid'
        ? Math.max(100, hostRank + 15)
        : Math.max(120, hostRank + 10);
  const sameConfStrengthFloor = tier === 'elite' ? 4 : tier === 'strong' ? 2 : 1;

  for (const country of Object.values(countries)) {
    if (country.id === hostCountryId || country.confederation !== hostConf) continue;
    const rank = country.fifaRank ?? 211;
    if (rank > sameConfRankCap) continue;
    if (country.strength < sameConfStrengthFloor) continue;

    // Strongly favor higher-ranked regional coaching nations
    const regionalWeight = tier === 'elite'
      ? 8.0 + Math.max(0, 25 - rank) * 0.12
      : 5.0 + Math.max(0, 120 - rank) * 0.04;
    add(country.id, regionalWeight);
  }

  // 2. World-elite coaching nations (UEFA & CONMEBOL coaching schools)
  // Elite teams strongly prefer regional peers first, with world-elite cross-region
  // coaches as a realistic secondary option (e.g. Italian/Spanish coach for Brazil).
  const eliteCrossWeight = tier === 'elite'
    ? 0.35
    : tier === 'strong'
      ? 3.0
      : tier === 'mid'
        ? 2.8
        : 2.0;
  for (const countryId of ELITE_COACHING_NATIONS) {
    const c = countries[countryId];
    if (!c) continue;
    const w = c.confederation === hostConf ? Math.max(6.0, eliteCrossWeight * 2) : eliteCrossWeight;
    add(countryId, w);
  }

  // 3. Established UEFA coaching schools for non-elite tiers
  if (tier !== 'elite') {
    const uefaEstWeight = tier === 'strong' ? 1.0 : tier === 'mid' ? 1.4 : 1.1;
    for (const countryId of ESTABLISHED_UEFA_COACHING_NATIONS) {
      if (ELITE_COACHING_SET.has(countryId)) continue;
      add(countryId, uefaEstWeight);
    }
  }

  // 4. Fallback if a custom/minimal world has no matching pool
  if (weights.size === 0) {
    for (const country of Object.values(countries)) {
      add(country.id, 1);
    }
  }

  return [...weights.entries()].map(([value, weight]) => ({ value, weight }));
}

const ROLE_OFFSETS: Record<StaffRole, StaffAttributes> = {
  head_coach: { tactics: 7, motivation: 5, youth: -4, negotiation: 0 },
  assistant: { tactics: -3, motivation: 0, youth: 6, negotiation: 5 },
};

const ROLE_SALARY_SHARE: Record<StaffRole, number> = {
  head_coach: 0.02,
  assistant: 0.01,
};

export function generateClubStaff(input: StaffGenerationInput): Staff[] {
  const { club, countries, namePools, rng, seasonYear } = input;
  const clubCountry = requireCountry(countries, club.countryId);
  const clubPool = requirePool(namePools, club.countryId);
  const foreignOrigins = foreignCoachOriginChoices({
    hostCountryId: club.countryId,
    tier: getRecruitmentTier(club.reputation),
    countries,
    namePools,
  });
  const foreignChance = foreignStaffChance(club);
  const usedNames = new Set<string>();
  const usedIds = collectExistingIds(input);
  const seasonId = seasonIdFor(seasonYear);
  const allowHyphenatedSurname = rng.chance(CLUB_HYPHENATED_SURNAME_GATE);

  return ROLES.map((role) => {
    const foreign = foreignOrigins.length > 0 && rng.chance(foreignChance);
    const countryId = foreign ? rng.weighted(foreignOrigins) : club.countryId;
    const country = foreign ? requireCountry(countries, countryId) : clubCountry;
    const pool = foreign ? requirePool(namePools, countryId) : clubPool;
    const name = takeUniqueName(country, pool, rng, usedNames, allowHyphenatedSurname);
    const age = rng.int(35, 65);
    const nextId = createIdSequence(
      `staff:${clubSlug(club)}-${role === 'head_coach' ? 'head' : 'assistant'}`,
      usedIds,
    );

    return {
      id: nextId(),
      clubId: club.id,
      retired: false,
      role,
      firstName: name.firstName,
      lastName: name.lastName,
      displayName: name.displayName,
      fullName: name.fullName,
      birthDate: `${seasonYear - age}-06-15`,
      nationalityId: countryId,
      attributes: buildAttributes(role, club, rng),
      preferredFormation: rng.pick(FORMATIONS),
      style: rng.pick(STYLES),
      salary: Math.max(10_000, Math.round((club.wageBudget * ROLE_SALARY_SHARE[role]) / 1000) * 1000),
      contractUntilSeason: seasonYear + rng.int(1, 4),
      clubHistory: [{ seasonId, clubId: club.id, role }],
    };
  });
}

function requireCountry(countries: Record<CountryId, Country>, countryId: CountryId): Country {
  const country = countries[countryId];
  if (!country) {
    throw new Error(`Unknown country: ${countryId}`);
  }
  return country;
}

function requirePool(namePools: Record<CountryId, NamePool>, countryId: CountryId): NamePool {
  const pool = namePools[countryId];
  if (!pool) {
    throw new Error(`Missing name pool for country: ${countryId}`);
  }
  return pool;
}

function clubSlug(club: Club): string {
  return club.id.startsWith('club:') ? club.id.slice('club:'.length) : club.id;
}

function collectExistingIds(input: StaffGenerationInput): Set<string> {
  // Reuse the caller's set so replacements issued in one lifecycle pass cannot
  // overwrite staff records that were just released to free agency.
  return input.existingIds ?? new Set<string>();
}

function createIdSequence(prefix: string, usedIds: Set<string>): () => string {
  let counter = 1;
  return () => {
    let id: string;
    do {
      id = `${prefix}-${String(counter).padStart(3, '0')}`;
      counter += 1;
    } while (usedIds.has(id));
    usedIds.add(id);
    return id;
  };
}

function takeUniqueName(
  country: Country,
  pool: NamePool,
  rng: Rng,
  usedNames: Set<string>,
  allowHyphenatedSurname?: boolean,
): GeneratedName {
  const options = allowHyphenatedSurname !== undefined ? { allowHyphenatedSurname } : undefined;
  let candidate = generatePersonName(country, pool, rng, options);
  for (let attempt = 0; attempt < NAME_ATTEMPTS; attempt += 1) {
    if (!usedNames.has(candidate.displayName)) {
      usedNames.add(candidate.displayName);
      return candidate;
    }
    candidate = generatePersonName(country, pool, rng, options);
  }

  const base = candidate.displayName.replace(/\s+\d+$/, '');
  let suffixNumber = 2;
  let displayName: string;
  do {
    displayName = `${base} ${suffixNumber}`;
    suffixNumber += 1;
  } while (usedNames.has(displayName));
  usedNames.add(displayName);

  return { ...candidate, displayName };
}

function buildAttributes(role: StaffRole, club: Club, rng: Rng): StaffAttributes {
  const target = clamp(
    Math.round(42 + club.reputation * 0.32 - (club.tier === 2 ? 5 : 0) + rng.int(-6, 6)),
    35,
    88,
  );
  const offsets = ROLE_OFFSETS[role];
  return {
    tactics: clamp(target + offsets.tactics + rng.int(-4, 4), 30, 95),
    motivation: clamp(target + offsets.motivation + rng.int(-4, 4), 30, 95),
    youth: clamp(target + offsets.youth + rng.int(-4, 4), 30, 95),
    negotiation: clamp(target + offsets.negotiation + rng.int(-4, 4), 30, 95),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const staffClubCountryCache = new WeakMap<readonly Club[], Map<string, Club[]>>();

function getDomesticStaffClubs(clubs: readonly Club[], countryId: string): Club[] {
  let byCountry = staffClubCountryCache.get(clubs);
  if (!byCountry) {
    byCountry = new Map<string, Club[]>();
    for (const club of clubs) {
      const list = byCountry.get(club.countryId);
      if (list) list.push(club);
      else byCountry.set(club.countryId, [club]);
    }
    staffClubCountryCache.set(clubs, byCountry);
  }
  return byCountry.get(countryId) ?? [];
}

export function seedPreCareerStaffHistory(
  staff: Staff,
  clubs: Club[],
  rng: Rng,
  currentSeasonYear: number,
): Staff {
  if (clubs.length === 0) return staff;
  const birthYear = Number(staff.birthDate.slice(0, 4));
  const age = currentSeasonYear - birthYear;
  const debutAge = 35;
  const pastYears = Math.min(10, Math.max(0, age - debutAge));
  if (pastYears <= 0) return staff;
  // A first coaching job is possible in midlife, even after 50.
  if (rng.chance(age >= 60 ? 0.005 : 0.03)) return staff;

  const domesticClubs = getDomesticStaffClubs(clubs, staff.nationalityId);
  const pool = domesticClubs.length > 0 ? domesticClubs : clubs;
  const stints: Array<{ club: Club; seasons: number; role: 'head_coach' | 'assistant'; gapBefore: number }> = [];
  const gapBeforeCurrent = pastYears > 1 && rng.chance(0.05)
    ? rng.int(1, Math.min(3, pastYears - 1))
    : 0;
  let remainingYears = pastYears - gapBeforeCurrent;

  while (remainingYears > 0) {
    const gapBefore = stints.length > 0 && remainingYears > 1 && rng.chance(0.05)
      ? rng.int(1, Math.min(3, remainingYears - 1))
      : 0;
    remainingYears -= gapBefore;
    const stintLength = Math.min(remainingYears, rng.int(2, 4));
    remainingYears -= stintLength;
    const selectedClub = rng.pick(pool);
    const role: 'head_coach' | 'assistant' = stints.length === 0 && rng.chance(0.5) ? 'assistant' : 'head_coach';
    stints.push({ club: selectedClub, seasons: stintLength, role, gapBefore });
  }

  const history: StaffClubHistory[] = [];
  let seasonYear = currentSeasonYear - pastYears;

  for (const stint of stints) {
    seasonYear += stint.gapBefore;
    for (let yr = 0; yr < stint.seasons; yr += 1) {
      history.push({
        seasonId: seasonIdFor(seasonYear),
        clubId: stint.club.id,
        role: stint.role,
      });
      seasonYear += 1;
    }
  }

  const currentSeasonId = seasonIdFor(currentSeasonYear);
  const currentEntry = staff.clubHistory.find((entry) => entry.seasonId === currentSeasonId);
  if (currentEntry) {
    history.push(currentEntry);
  } else if (staff.clubId) {
    history.push({
      seasonId: currentSeasonId,
      clubId: staff.clubId,
      role: staff.role,
    });
  }

  return {
    ...staff,
    clubHistory: history,
  };
}
