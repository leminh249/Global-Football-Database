import {
  POSITION_GROUP,
  SQUAD_POSITION_QUOTA,
  SQUAD_SIZE,
} from '../../domain/constants';
import { OVERALL_WEIGHTS } from '../../domain/ratings';
import type {
  Club,
  Country,
  CountryId,
  Foot,
  NamePool,
  Player,
  PlayerAttributes,
  Position,
  SquadType,
} from '../../domain/types';
import type { Rng } from '../rng';
import { getCountryAttributeBias, getCountryPhysiqueBias, getCountryPlaystyleProfile } from '../match/profiles';
import { foreignOriginChoices, getRecruitmentTier, naturalizedOriginChoices, type RecruitmentTier } from './foreignOrigins';
import {
  CLUB_HYPHENATED_SURNAME_GATE,
  generatePersonName,
  type GeneratedName,
} from './names';

export interface PlayerGenerationInput {
  club: Club;
  countries: Record<CountryId, Country>;
  namePools: Record<CountryId, NamePool>;
  leagueCountryIds?: ReadonlySet<CountryId>;
  rng: Rng;
  seasonYear: number;
  existingIds?: Set<string>;
  existingPlayers?: readonly Player[];
}

export interface YouthPlayerGenerationInput extends PlayerGenerationInput {
  /** Forces the youth player's position; used to guarantee goalkeeper cover. */
  position?: Position;
  /** Target squad ('senior' by default, or 'u19' for academy U19 intake). */
  squad?: SquadType;
}

type OutfieldGroup = 'DEF' | 'MID' | 'FWD';
type Group = 'GK' | OutfieldGroup;
type AttributeValues = Omit<PlayerAttributes, 'potential'>;
type AttributeKey = keyof AttributeValues;

const NAME_ATTEMPTS = 25;
const SQUAD_WAGE_SHARE = 0.65;
export const MIN_VALUE = 25_000;

// Only used when a custom country has no FIFA rank.
const FALLBACK_RANK: Record<Country['strength'], number> = { 1: 180, 2: 120, 3: 70, 4: 30, 5: 8 };

interface NaturalizedSpec {
  chance: number;
  min: number;
  max: number;
}

// Naturalization stays uncommon: most clubs have none, and no squad starts with more than two.
const SENIOR_NATURALIZED: Record<RecruitmentTier, NaturalizedSpec> = {
  elite: { chance: 0.18, min: 1, max: 2 },
  strong: { chance: 0.20, min: 1, max: 2 },
  mid: { chance: 0.22, min: 1, max: 2 },
  lower: { chance: 0.15, min: 1, max: 1 },
};

const SENIOR_NATURALIZED_LOW_REP: NaturalizedSpec = {
  chance: 0.12,
  min: 1,
  max: 1,
};

const YOUTH_NATURALIZED: Record<RecruitmentTier, NaturalizedSpec> = {
  elite: { chance: 0.06, min: 1, max: 1 },
  strong: { chance: 0.06, min: 1, max: 1 },
  mid: { chance: 0.06, min: 1, max: 1 },
  lower: { chance: 0.03, min: 1, max: 1 },
};

// Fixed 26-slot opening distribution: the group totals are 3/8/8/7.
const SQUAD_SLOTS: readonly Position[] = [
  'GK', 'GK', 'GK',
  'LB', 'LB', 'CB', 'CB', 'CB', 'CB', 'RB', 'RB',
  'DM', 'DM', 'CM', 'CM', 'CM', 'CM', 'AM', 'AM',
  'LW', 'LW', 'ST', 'ST', 'ST', 'RW', 'RW',
];

const GROUP_SLOTS: Record<Group, readonly Position[]> = {
  GK: ['GK', 'GK', 'GK'],
  DEF: ['LB', 'LB', 'CB', 'CB', 'CB', 'CB', 'RB', 'RB'],
  MID: ['DM', 'DM', 'CM', 'CM', 'CM', 'CM', 'AM', 'AM'],
  FWD: ['LW', 'LW', 'ST', 'ST', 'ST', 'RW', 'RW'],
};

const OUTFIELD_GROUPS: readonly OutfieldGroup[] = ['DEF', 'MID', 'FWD'];

const SECONDARY_POSITIONS: Record<Position, readonly Position[]> = {
  GK: [],
  CB: ['LB', 'RB', 'DM'],
  LB: ['CB', 'LW', 'DM'],
  RB: ['CB', 'RW', 'DM'],
  DM: ['CM', 'CB'],
  CM: ['DM', 'AM'],
  AM: ['CM', 'LW', 'RW', 'ST'],
  LW: ['RW', 'AM', 'ST'],
  RW: ['LW', 'AM', 'ST'],
  ST: ['LW', 'RW', 'AM'],
};

const PHYSIQUE: Record<Position, { height: readonly [number, number]; weight: readonly [number, number] }> = {
  GK: { height: [185, 200], weight: [78, 95] },
  CB: { height: [183, 196], weight: [75, 92] },
  LB: { height: [170, 186], weight: [63, 80] },
  RB: { height: [170, 186], weight: [63, 80] },
  DM: { height: [175, 191], weight: [68, 85] },
  CM: { height: [172, 190], weight: [66, 84] },
  AM: { height: [168, 184], weight: [60, 78] },
  LW: { height: [168, 184], weight: [60, 78] },
  RW: { height: [168, 184], weight: [60, 78] },
  ST: { height: [175, 194], weight: [70, 90] },
};

const ATTRIBUTE_PROFILES: Record<Group, Record<AttributeKey, number>> = {
  GK: {
    pace: -22, shooting: -30, passing: -8, dribbling: -22,
    defending: -20, physical: 2, goalkeeping: 14,
  },
  DEF: {
    pace: 2, shooting: -16, passing: -2, dribbling: -8,
    defending: 12, physical: 5, goalkeeping: 0,
  },
  MID: {
    pace: 0, shooting: 2, passing: 10, dribbling: 8,
    defending: 0, physical: 2, goalkeeping: 0,
  },
  FWD: {
    pace: 8, shooting: 12, passing: -4, dribbling: 7,
    defending: -15, physical: 2, goalkeeping: 0,
  },
};

interface DraftPlayer {
  player: Player;
  age: number;
  overall: number;
}

export function generateSquad(input: PlayerGenerationInput): Player[] {
  const { club, countries, namePools, rng, seasonYear } = input;
  const clubCountry = requireCountry(countries, club.countryId);
  const clubPool = requirePool(namePools, club.countryId);

  const usedIds = collectExistingIds(input);
  const usedNames = new Set((input.existingPlayers ?? []).map((player) => player.displayName));
  const nextId = createIdSequence(`player:${clubSlug(club)}`, usedIds);

  const tier = getRecruitmentTier(club.reputation);
  let seniorForeignCount: number;
  let seniorNaturalizedCount: number;

  switch (tier) {
    case 'elite':
      seniorForeignCount = rng.int(10, 14);
      seniorNaturalizedCount = rollNaturalized(SENIOR_NATURALIZED.elite, rng);
      break;
    case 'strong':
      seniorForeignCount = rng.int(7, 11);
      seniorNaturalizedCount = rollNaturalized(SENIOR_NATURALIZED.strong, rng);
      break;
    case 'mid':
      seniorForeignCount = rng.int(4, 7);
      seniorNaturalizedCount = rollNaturalized(SENIOR_NATURALIZED.mid, rng);
      break;
    case 'lower':
      if (club.reputation < 50) {
        const lowDevCountry = clubCountry.strength <= 1 && (clubCountry.fifaRank ?? 211) > 160;
        seniorForeignCount = lowDevCountry ? rng.int(0, 1) : rng.int(0, 2);
        seniorNaturalizedCount = rollNaturalized(SENIOR_NATURALIZED_LOW_REP, rng);
      } else {
        seniorForeignCount = rng.int(2, 4);
        seniorNaturalizedCount = rollNaturalized(SENIOR_NATURALIZED.lower, rng);
      }
      break;
  }

  const naturalizedCount = seniorNaturalizedCount;
  const foreignCount = seniorForeignCount;
  const shuffledSlots = rng.shuffle(SQUAD_SLOTS.map((_, index) => index));
  const naturalizedSlots = new Set(shuffledSlots.slice(0, naturalizedCount));
  const foreignSlots = new Set(shuffledSlots.slice(naturalizedCount, naturalizedCount + foreignCount));

  const foreignOrigins = foreignOriginChoices({
    club,
    countries,
    namePools,
    leagueCountryIds: input.leagueCountryIds,
  });
  if (foreignOrigins.length === 0) {
    throw new Error(`No foreign name pools are available for ${club.id}`);
  }

  const allowHyphenatedSurname = rng.chance(CLUB_HYPHENATED_SURNAME_GATE);

  const drafts: DraftPlayer[] = SQUAD_SLOTS.map((position, index) => {
    const naturalized = naturalizedSlots.has(index);
    const foreign = foreignSlots.has(index);

    let nationalityId: CountryId;
    let birthCountryId: CountryId;
    let secondNationalityId: CountryId | undefined;
    let nameCountry: Country;
    let namePool: NamePool;

    if (naturalized) {
      birthCountryId = rng.weighted(naturalizedOriginChoices(input));
      secondNationalityId = birthCountryId;
      nationalityId = club.countryId;
      nameCountry = requireCountry(countries, birthCountryId);
      namePool = requirePool(namePools, birthCountryId);
    } else if (foreign) {
      birthCountryId = rng.weighted(foreignOrigins);
      nationalityId = birthCountryId;
      nameCountry = requireCountry(countries, birthCountryId);
      namePool = requirePool(namePools, birthCountryId);
    } else {
      nationalityId = club.countryId;
      birthCountryId = club.countryId;
      nameCountry = clubCountry;
      namePool = clubPool;
    }

    const name = takeUniqueName(
      nameCountry,
      namePool,
      rng,
      naturalized,
      usedNames,
      allowHyphenatedSurname,
    );
    const group = POSITION_GROUP[position];
    const age = rng.int(18, 36);
    const target = targetAbility(club, rng);
    const nationalityCountry = countries[nationalityId];
    const current = capAttributes(buildAttributes(target, group, rng, nationalityCountry), group, countryAbilityCeiling(clubCountry));
    const overall = calculateOverall(current, group);
    const attributes: PlayerAttributes = {
      ...current,
      potential: potentialFor(overall, age, rng),
    };
    const physique = PHYSIQUE[position];
    const physiqueBias = getCountryPhysiqueBias(countries[birthCountryId]);
    const disciplineBias = getCountryAttributeBias(nationalityCountry).discipline;

    const player: Player = {
      id: nextId(),
      clubId: club.id,
      squad: 'senior',
      retired: false,
      firstName: name.firstName,
      lastName: name.lastName,
      displayName: name.displayName,
      fullName: name.fullName,
      birthDate: birthDateFor(seasonYear, age),
      nationalityId,
      ...(secondNationalityId ? { secondNationalityId } : {}),
      birthCountryId,
      naturalized,
      position,
      secondaryPositions: secondaryPositionsFor(position, group, rng),
      foot: pickFoot(position, rng),
      heightCm: rng.int(physique.height[0], physique.height[1]) + physiqueBias.heightCm,
      weightKg: rng.int(physique.weight[0], physique.weight[1]) + physiqueBias.weightKg,
      attributes,
      value: calculateValue(overall, age, club),
      salary: 0,
      contractUntilSeason: seasonYear + rng.int(1, 5),
      form: Math.round((5 + rng.next() * 2.5) * 10) / 10,
      morale: rng.int(60, 90),
      fitness: rng.int(85, 100),
      injuryProneness: rng.int(20, 80),
      discipline: clamp(rng.int(40, 85) + disciplineBias, 25, 95),
      injury: null,
      injuryHistory: [],
      suspensionMatches: 0,
      seasonStats: {
        appearances: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        minutes: 0,
        ratingSum: 0,
      },
      clubHistory: [],
      transferHistory: [],
    };

    return { player, age, overall };
  });

  const salaries = allocateSalaries(drafts, club);
  return drafts.map(({ player }, index) => ({ ...player, salary: salaries[index] }));
}

const U19_SQUAD_SLOTS: readonly Position[] = [
  'GK', 'GK', 'GK',
  'LB', 'LB', 'CB', 'CB', 'CB', 'RB', 'RB',
  'DM', 'DM', 'CM', 'CM', 'CM', 'AM', 'AM',
  'LW', 'LW', 'ST', 'ST', 'RW', 'RW',
];

export function generateYouthSquad(input: PlayerGenerationInput): Player[] {
  const { club, countries, namePools, rng, seasonYear } = input;
  const clubCountry = requireCountry(countries, club.countryId);
  const clubPool = requirePool(namePools, club.countryId);

  const usedIds = collectExistingIds(input);
  const usedNames = new Set((input.existingPlayers ?? []).map((player) => player.displayName));
  const nextId = createIdSequence(`player:${clubSlug(club)}-u19`, usedIds);

  const tier = getRecruitmentTier(club.reputation);
  let youthForeignCount: number;
  let youthNaturalizedCount: number;

  switch (tier) {
    case 'elite':
      youthForeignCount = rng.int(3, 5);
      youthNaturalizedCount = rollNaturalized(YOUTH_NATURALIZED.elite, rng);
      break;
    case 'strong':
      youthForeignCount = rng.int(2, 4);
      youthNaturalizedCount = rollNaturalized(YOUTH_NATURALIZED.strong, rng);
      break;
    case 'mid':
      youthForeignCount = rng.int(1, 3);
      youthNaturalizedCount = rollNaturalized(YOUTH_NATURALIZED.mid, rng);
      break;
    case 'lower':
      if (club.reputation < 50) {
        youthForeignCount = rng.int(0, 1);
        youthNaturalizedCount = rollNaturalized(YOUTH_NATURALIZED.lower, rng);
      } else {
        youthForeignCount = rng.int(0, 2);
        youthNaturalizedCount = rollNaturalized(YOUTH_NATURALIZED.lower, rng);
      }
      break;
  }

  const naturalizedCount = youthNaturalizedCount;
  const foreignCount = youthForeignCount;
  const shuffledSlots = rng.shuffle(U19_SQUAD_SLOTS.map((_, index) => index));
  const naturalizedSlots = new Set(shuffledSlots.slice(0, naturalizedCount));
  const foreignSlots = new Set(shuffledSlots.slice(naturalizedCount, naturalizedCount + foreignCount));

  const foreignOrigins = foreignOriginChoices({
    club,
    countries,
    namePools,
    leagueCountryIds: input.leagueCountryIds,
  });
  if (foreignOrigins.length === 0) {
    throw new Error(`No foreign name pools are available for ${club.id}`);
  }

  const allowHyphenatedSurname = rng.chance(CLUB_HYPHENATED_SURNAME_GATE);

  return U19_SQUAD_SLOTS.map((position, index) => {
    const naturalized = naturalizedSlots.has(index);
    const foreign = foreignSlots.has(index);

    let nationalityId: CountryId;
    let birthCountryId: CountryId;
    let secondNationalityId: CountryId | undefined;
    let nameCountry: Country;
    let namePool: NamePool;

    if (naturalized) {
      birthCountryId = rng.weighted(naturalizedOriginChoices(input));
      secondNationalityId = birthCountryId;
      nationalityId = club.countryId;
      nameCountry = requireCountry(countries, birthCountryId);
      namePool = requirePool(namePools, birthCountryId);
    } else if (foreign) {
      birthCountryId = rng.weighted(foreignOrigins);
      nationalityId = birthCountryId;
      nameCountry = requireCountry(countries, birthCountryId);
      namePool = requirePool(namePools, birthCountryId);
    } else {
      nationalityId = club.countryId;
      birthCountryId = club.countryId;
      nameCountry = clubCountry;
      namePool = clubPool;
    }

    const name = takeUniqueName(
      nameCountry,
      namePool,
      rng,
      naturalized,
      usedNames,
      allowHyphenatedSurname,
    );
    const group = POSITION_GROUP[position];
    const age = rng.int(15, 19);
    const target = Math.max(35, targetAbility(club, rng) - rng.int(10, 16));
    const nationalityCountry = countries[nationalityId];
    const current = capAttributes(buildAttributes(target, group, rng, nationalityCountry), group, countryAbilityCeiling(clubCountry));
    const overall = calculateOverall(current, group);
    const attributes: PlayerAttributes = {
      ...current,
      potential: clamp(overall + rng.int(10, 24), Math.max(overall, 65), 94),
    };
    const physique = PHYSIQUE[position];
    const physiqueBias = getCountryPhysiqueBias(countries[birthCountryId]);
    const disciplineBias = getCountryAttributeBias(nationalityCountry).discipline;

    const player: Player = {
      id: nextId(),
      clubId: club.id,
      squad: 'u19',
      retired: false,
      firstName: name.firstName,
      lastName: name.lastName,
      displayName: name.displayName,
      fullName: name.fullName,
      birthDate: birthDateFor(seasonYear, age),
      nationalityId,
      ...(secondNationalityId ? { secondNationalityId } : {}),
      birthCountryId,
      naturalized,
      position,
      secondaryPositions: secondaryPositionsFor(position, group, rng),
      foot: pickFoot(position, rng),
      heightCm: rng.int(physique.height[0] - 2, physique.height[1] - 1) + physiqueBias.heightCm,
      weightKg: rng.int(physique.weight[0] - 4, physique.weight[1] - 2) + physiqueBias.weightKg,
      attributes,
      value: Math.max(MIN_VALUE, Math.round((calculateValue(overall, age, club) * 0.4) / 1000) * 1000),
      salary: Math.max(1_000, Math.min(rng.int(5_000, 25_000), Math.max(1_000, Math.round((club.wageBudget * 0.01) / 1000) * 1000))),
      contractUntilSeason: seasonYear + rng.int(2, 4),
      form: Math.round((5 + rng.next() * 2.5) * 10) / 10,
      morale: rng.int(65, 90),
      fitness: rng.int(90, 100),
      injuryProneness: rng.int(20, 70),
      discipline: clamp(rng.int(50, 85) + disciplineBias, 30, 95),
      injury: null,
      injuryHistory: [],
      suspensionMatches: 0,
      seasonStats: {
        appearances: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        minutes: 0,
        ratingSum: 0,
      },
      clubHistory: [],
      transferHistory: [],
    };

    return player;
  });
}

export function generateYouthPlayer(input: YouthPlayerGenerationInput): Player {
  const { club, countries, namePools, rng, seasonYear } = input;
  const clubCountry = requireCountry(countries, club.countryId);
  const clubPool = requirePool(namePools, club.countryId);

  const usedIds = collectExistingIds(input);
  const usedNames = new Set((input.existingPlayers ?? []).map((player) => player.displayName));

  const group: Group = input.position
    ? POSITION_GROUP[input.position]
    : chooseYouthGroup(input.existingPlayers, rng);
  const position = input.position ?? rng.pick(GROUP_SLOTS[group]);
  const isU19 = input.squad === 'u19';
  const age = isU19 ? rng.int(15, 17) : rng.int(16, 18);
  const current = capAttributes(buildYouthAttributes(group, rng, clubCountry), group, countryAbilityCeiling(clubCountry));
  const overall = calculateOverall(current, group);
  const potential = Math.max(overall, rng.int(70, 95));
  const attributes: PlayerAttributes = { ...current, potential };
  const physique = PHYSIQUE[position];
  const physiqueBias = getCountryPhysiqueBias(clubCountry);
  const name = takeUniqueName(clubCountry, clubPool, rng, false, usedNames);
  const nextId = createIdSequence(`player:${clubSlug(club)}-${isU19 ? 'u19-intake' : 'youth'}`, usedIds);
  const youthSalary = isU19
    ? Math.max(1_000, Math.min(rng.int(5_000, 25_000), Math.max(1_000, Math.round((club.wageBudget * 0.01) / 1000) * 1000)))
    : Math.max(10_000, Math.min(Math.round(club.wageBudget * 0.01 / 1000) * 1000, club.wageBudget));

  return {
    id: nextId(),
    clubId: club.id,
    ...(isU19 ? { squad: 'u19' as const } : {}),
    retired: false,
    firstName: name.firstName,
    lastName: name.lastName,
    displayName: name.displayName,
    fullName: name.fullName,
    birthDate: birthDateFor(seasonYear, age),
    nationalityId: club.countryId,
    birthCountryId: club.countryId,
    naturalized: false,
    position,
    secondaryPositions: secondaryPositionsFor(position, group, rng),
    foot: pickFoot(position, rng),
    heightCm: rng.int(physique.height[0], physique.height[1]) + physiqueBias.heightCm,
    weightKg: rng.int(physique.weight[0], physique.weight[1]) + physiqueBias.weightKg,
    attributes,
    value: calculateValue(overall, age, club),
    salary: youthSalary,
    contractUntilSeason: seasonYear + rng.int(2, 5),
    form: Math.round((5 + rng.next() * 2.5) * 10) / 10,
    morale: rng.int(60, 90),
    fitness: rng.int(85, 100),
    injuryProneness: rng.int(20, 80),
    discipline: clamp(rng.int(40, 85) + getCountryAttributeBias(clubCountry).discipline, 25, 95),
    injury: null,
    injuryHistory: [],
    suspensionMatches: 0,
    seasonStats: {
      appearances: 0,
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      minutes: 0,
      ratingSum: 0,
    },
    clubHistory: [],
    transferHistory: [],
  };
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

function rollNaturalized(spec: NaturalizedSpec, rng: Rng): number {
  return rng.chance(spec.chance) ? rng.int(spec.min, spec.max) : 0;
}

function clubSlug(club: Club): string {
  return club.id.startsWith('club:') ? club.id.slice('club:'.length) : club.id;
}

function collectExistingIds(input: PlayerGenerationInput): Set<string> {
  // Reuse the caller's set rather than copying it: off-season youth intake
  // passes one shared set across calls, and generated IDs must be visible to
  // the next call so two youth players cannot receive the same ID.
  const usedIds = input.existingIds ?? new Set<string>();
  for (const player of input.existingPlayers ?? []) {
    usedIds.add(player.id);
  }
  return usedIds;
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
  naturalized: boolean,
  usedNames: Set<string>,
  allowHyphenatedSurname?: boolean,
): GeneratedName {
  const options = naturalized || allowHyphenatedSurname !== undefined
    ? {
        ...(naturalized ? { naturalized } : {}),
        ...(allowHyphenatedSurname !== undefined ? { allowHyphenatedSurname } : {}),
      }
    : undefined;
  let candidate = generatePersonName(country, pool, rng, options);
  for (let attempt = 0; attempt < NAME_ATTEMPTS; attempt += 1) {
    if (!usedNames.has(candidate.displayName)) {
      usedNames.add(candidate.displayName);
      return candidate;
    }
    candidate = generatePersonName(country, pool, rng, options);
  }

  // Deterministic fallback for name-pool exhaustion.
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

function targetAbility(club: Club, rng: Rng): number {
  const reputationBase = 26 + club.reputation * 0.53;
  const tierPenalty = club.tier === 2 ? 6 : 0;
  return clamp(Math.round(reputationBase - tierPenalty + rng.int(-8, 6)), 30, 90);
}

// The club's league quality caps ability; a high FIFA rank never raises a weak club.
function countryAbilityCeiling(country: Country | undefined): number {
  const rank = country?.fifaRank ?? (country ? FALLBACK_RANK[country.strength] : 211);
  const rankCeiling = clamp(Math.round(92 - (rank - 1) * 0.26), 40, 92);
  const stamina = country ? getCountryPlaystyleProfile(country).staminaDrainMultiplier : 1;
  return clamp(rankCeiling + Math.round((1 - stamina) * 20), 35, 95);
}

function capAttributes(attributes: AttributeValues, group: Group, ceiling: number): AttributeValues {
  const excess = calculateOverall(attributes, group) - ceiling;
  if (excess <= 0) return attributes;
  const capped = {} as AttributeValues;
  for (const key of attributeKeys()) {
    capped[key] = clamp(attributes[key] - excess, 25, 95);
  }
  return capped;
}

function buildAttributes(target: number, group: Group, rng: Rng, country?: Country): AttributeValues {
  const profile = ATTRIBUTE_PROFILES[group];
  const bias = getCountryAttributeBias(country);
  const attributes = {} as AttributeValues;
  for (const key of attributeKeys()) {
    if (key === 'goalkeeping' && group !== 'GK') {
      // Outfield players keep a low, non-specialist goalkeeping rating.
      attributes[key] = rng.int(30, 45);
      continue;
    }
    const nationalOffset = key === 'goalkeeping' ? 0 : bias[key];
    attributes[key] = clamp(target + profile[key] + nationalOffset + rng.int(-4, 4), 25, 95);
  }
  return attributes;
}

function buildYouthAttributes(group: Group, rng: Rng, country: Country): AttributeValues {
  const profile = ATTRIBUTE_PROFILES[group];
  const bias = getCountryAttributeBias(country);
  const base = rng.int(40, 50);
  const attributes = {} as AttributeValues;
  for (const key of attributeKeys()) {
    if (key === 'goalkeeping' && group !== 'GK') {
      attributes[key] = rng.int(35, 42);
      continue;
    }
    const nationalOffset = key === 'goalkeeping' ? 0 : bias[key];
    attributes[key] = clamp(base + profile[key] + nationalOffset + rng.int(-4, 4), 35, 60);
  }
  return attributes;
}

function attributeKeys(): readonly AttributeKey[] {
  return ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physical', 'goalkeeping'];
}

function calculateOverall(attributes: AttributeValues, group: Group): number {
  const weights = OVERALL_WEIGHTS[group];
  let total = 0;
  for (const key of attributeKeys()) {
    total += attributes[key] * (weights[key] ?? 0);
  }
  return Math.round(total);
}

function potentialFor(overall: number, age: number, rng: Rng): number {
  const maxGrowth = age <= 20 ? 17 : age <= 23 ? 12 : age <= 26 ? 6 : age <= 29 ? 3 : 1;
  return clamp(overall + rng.int(1, maxGrowth), overall, 95);
}

export function calculateValue(overall: number, age: number, club: Club): number {
  const ability = Math.max(overall - 42, 3) ** 2.3 * 4_500;
  const ageFactor = age <= 20 ? 1.05 : age <= 23 ? 1.2 : age <= 28 ? 1.3 : age <= 30 ? 0.9 : age <= 32 ? 0.65 : age <= 34 ? 0.45 : 0.3;
  const reputationFactor = (club.reputation / 80) ** 2.2;
  const tierFactor = club.tier === 1 ? 1 : 0.35;
  const raw = ability * ageFactor * reputationFactor * tierFactor;
  return Math.max(MIN_VALUE, Math.round(raw / 1000) * 1000);
}

function allocateSalaries(drafts: readonly DraftPlayer[], club: Club): number[] {
  const pool = Math.floor(club.wageBudget * SQUAD_WAGE_SHARE);
  const weights = drafts.map(({ overall, age }) => salaryWeight(overall, age));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const salaries = weights.map((weight) => {
    const raw = pool * (weight / totalWeight);
    return Math.max(1000, Math.floor(raw / 1000) * 1000);
  });

  const total = salaries.reduce((sum, salary) => sum + salary, 0);
  if (total <= club.wageBudget) {
    return salaries;
  }

  const scale = club.wageBudget / total;
  return salaries.map((salary) => Math.max(1, Math.floor(salary * scale)));
}

function salaryWeight(overall: number, age: number): number {
  const ability = Math.max(overall - 35, 5) ** 2;
  const ageFactor = age <= 23 ? 0.8 : age <= 29 ? 1 : age <= 32 ? 0.9 : 0.75;
  return ability * ageFactor;
}

function secondaryPositionsFor(position: Position, group: Group, rng: Rng): Position[] {
  if (group === 'GK') {
    return [];
  }
  const count = rng.int(0, 2);
  if (count === 0) {
    return [];
  }
  return rng.shuffle(SECONDARY_POSITIONS[position]).slice(0, count);
}

function pickFoot(position: Position, rng: Rng): Foot {
  // Goalkeepers also have a dominant foot; "both" is rare everywhere.
  const leftWeight = position === 'LB' || position === 'LW' ? 45 : 22;
  const rightWeight = position === 'LB' || position === 'LW' ? 50 : 73;
  return rng.weighted<Foot>([
    { value: 'right', weight: rightWeight },
    { value: 'left', weight: leftWeight },
    { value: 'both', weight: 5 },
  ]);
}

function birthDateFor(seasonYear: number, age: number): string {
  // A mid-year date keeps the calendar-year age stable in every timezone.
  return `${seasonYear - age}-06-15`;
}

function chooseYouthGroup(existingPlayers: readonly Player[] | undefined, rng: Rng): OutfieldGroup {
  if (!existingPlayers || existingPlayers.length === 0) {
    return rng.pick(OUTFIELD_GROUPS);
  }

  const active = existingPlayers.filter((player) => !player.retired);
  const counts: Record<OutfieldGroup, number> = { DEF: 0, MID: 0, FWD: 0 };
  for (const player of active) {
    const group = POSITION_GROUP[player.position];
    if (group !== 'GK') {
      counts[group] += 1;
    }
  }

  let best: OutfieldGroup = OUTFIELD_GROUPS[0];
  let bestShortfall = Number.NEGATIVE_INFINITY;
  for (const group of OUTFIELD_GROUPS) {
    const expected = (SQUAD_POSITION_QUOTA[group] / SQUAD_SIZE) * active.length;
    const shortfall = expected - counts[group];
    // Strict comparison keeps the OUTFIELD_GROUPS order as the deterministic
    // tie-breaker.
    if (shortfall > bestShortfall) {
      best = group;
      bestShortfall = shortfall;
    }
  }
  return best;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
