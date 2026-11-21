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
import { foreignOriginChoices, getRecruitmentTier } from './foreignOrigins';
import { generatePersonName, type GeneratedName } from './names';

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

export function foreignStaffChance(club: Club): number {
  const tier = getRecruitmentTier(club.reputation);
  switch (tier) {
    case 'elite': return 0.50;
    case 'strong': return 0.40;
    case 'mid': return 0.30;
    case 'lower': return 0.15;
  }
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
  const foreignOrigins = foreignOriginChoices({
    club,
    countries,
    namePools,
    leagueCountryIds: input.leagueCountryIds,
  });
  const foreignChance = foreignStaffChance(club);
  const usedNames = new Set<string>();
  const usedIds = collectExistingIds(input);
  const seasonId = seasonIdFor(seasonYear);

  return ROLES.map((role) => {
    const foreign = foreignOrigins.length > 0 && rng.chance(foreignChance);
    const countryId = foreign ? rng.weighted(foreignOrigins) : club.countryId;
    const country = foreign ? requireCountry(countries, countryId) : clubCountry;
    const pool = foreign ? requirePool(namePools, countryId) : clubPool;
    const name = takeUniqueName(country, pool, rng, usedNames);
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
): GeneratedName {
  let candidate = generatePersonName(country, pool, rng);
  for (let attempt = 0; attempt < NAME_ATTEMPTS; attempt += 1) {
    if (!usedNames.has(candidate.displayName)) {
      usedNames.add(candidate.displayName);
      return candidate;
    }
    candidate = generatePersonName(country, pool, rng);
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

  const domesticClubs = getDomesticStaffClubs(clubs, staff.nationalityId);
  const pool = domesticClubs.length > 0 ? domesticClubs : clubs;
  const stints: Array<{ club: Club; seasons: number; role: 'head_coach' | 'assistant' }> = [];
  let remainingYears = pastYears;

  while (remainingYears > 0) {
    const stintLength = Math.min(remainingYears, rng.int(2, 4));
    remainingYears -= stintLength;
    const selectedClub = rng.pick(pool);
    const role: 'head_coach' | 'assistant' = stints.length === 0 && rng.chance(0.5) ? 'assistant' : 'head_coach';
    stints.push({ club: selectedClub, seasons: stintLength, role });
  }

  const history: StaffClubHistory[] = [];
  let seasonYear = currentSeasonYear - pastYears;

  for (const stint of stints) {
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
