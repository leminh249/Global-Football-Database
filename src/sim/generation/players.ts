import {
  POSITION_GROUP,
  SQUAD_POSITION_QUOTA,
  SQUAD_SIZE,
} from '../../domain/constants';
import { clubBaseOverall, OVERALL_WEIGHTS } from '../../domain/ratings';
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
import { getCountryAttributeBias, getCountryPhysiqueBias } from '../match/profiles';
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

const MIN_ATTR = 30;
const MAX_ATTR = 99;
const MAX_S1_OVR = 94;
const MAX_S1_GENERATIONAL_OVR = 95;

type SquadRole = 'key' | 'starter' | 'rotation' | 'backup';

const ROLE_PRIORITY: Record<SquadRole, number> = {
  key: 0,
  starter: 1,
  rotation: 2,
  backup: 3,
};

const GROUP_ROLES: Record<Group, readonly SquadRole[]> = {
  GK: ['key', 'rotation', 'backup'],
  DEF: ['key', 'starter', 'starter', 'starter', 'rotation', 'rotation', 'backup', 'backup'],
  MID: ['key', 'starter', 'starter', 'starter', 'rotation', 'rotation', 'backup', 'backup'],
  FWD: ['key', 'starter', 'starter', 'rotation', 'rotation', 'rotation', 'backup'],
};

const PRIMARY_WEIGHT_KEY: Record<Group, AttributeKey> = {
  GK: 'goalkeeping',
  DEF: 'defending',
  MID: 'passing',
  FWD: 'shooting',
};

const SUB_POSITION_PROFILES: Record<Position, Record<AttributeKey, number>> = {
  GK: { pace: -26, shooting: -32, passing: -10, dribbling: -26, defending: -24, physical: 0, goalkeeping: 4 },
  CB: { pace: -3, shooting: -20, passing: -4, dribbling: -12, defending: 7, physical: 5, goalkeeping: 0 },
  LB: { pace: 5, shooting: -14, passing: 2, dribbling: -2, defending: 1, physical: 0, goalkeeping: 0 },
  RB: { pace: 5, shooting: -14, passing: 2, dribbling: -2, defending: 1, physical: 0, goalkeeping: 0 },
  DM: { pace: -2, shooting: -6, passing: 3, dribbling: -2, defending: 7, physical: 4, goalkeeping: 0 },
  CM: { pace: 0, shooting: 0, passing: 5, dribbling: 3, defending: 1, physical: 1, goalkeeping: 0 },
  AM: { pace: 2, shooting: 5, passing: 5, dribbling: 6, defending: -10, physical: -4, goalkeeping: 0 },
  LW: { pace: 8, shooting: 1, passing: -1, dribbling: 7, defending: -16, physical: -5, goalkeeping: 0 },
  RW: { pace: 8, shooting: 1, passing: -1, dribbling: 7, defending: -16, physical: -5, goalkeeping: 0 },
  ST: { pace: 1, shooting: 8, passing: -7, dribbling: 1, defending: -18, physical: 4, goalkeeping: 0 },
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
  const slotRoles = assignSeniorSlotRoles(rng);

  // In emerging/developing football countries (strength <= 2), foreign and naturalized
  // recruits preferentially occupy Key Star and Starter roles.
  const orderedSlotIndices = clubCountry.strength <= 2
    ? [0, 1, 2, 3].flatMap((priority) =>
        rng.shuffle(
          SQUAD_SLOTS.map((_, index) => index).filter((index) => ROLE_PRIORITY[slotRoles[index]] === priority),
        ),
      )
    : rng.shuffle(SQUAD_SLOTS.map((_, index) => index));
  const naturalizedSlots = new Set(orderedSlotIndices.slice(0, naturalizedCount));
  const foreignSlots = new Set(orderedSlotIndices.slice(naturalizedCount, naturalizedCount + foreignCount));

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
    const role = slotRoles[index];
    const age = rollSeniorAge(role, group, rng);
    const nationalityCountry = countries[nationalityId];
    const birthCountry = countries[birthCountryId];
    const target = seniorTargetOverall(club, role, foreign, naturalized, clubCountry, nationalityCountry, birthCountry, rng);
    const current = buildCalibratedAttributes(target, position, group, age, rng, nationalityCountry);
    const overall = calculateOverall(current, group);
    const attributes: PlayerAttributes = {
      ...current,
      potential: seniorPotentialFor(overall, age, club, nationalityCountry, rng),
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
  const starSlots = new Set(shuffledSlots.slice(-3));
  const prospectSlots = new Set(shuffledSlots.slice(-11, -3));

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
    const youthRole: YouthRole = starSlots.has(index) ? 'star' : prospectSlots.has(index) ? 'prospect' : 'core';
    const age = youthRole === 'star' ? rng.int(17, 19) : youthRole === 'prospect' ? rng.int(15, 17) : rng.int(16, 19);
    const nationalityCountry = countries[nationalityId];
    const birthCountry = countries[birthCountryId];
    const originCountry = foreign ? nationalityCountry : naturalized ? birthCountry : clubCountry;
    const target = youthTargetOverall(club, youthRole, foreign || naturalized, clubCountry, originCountry, rng);
    const current = buildCalibratedAttributes(target, position, group, age, rng, nationalityCountry);
    const overall = calculateOverall(current, group);
    const attributes: PlayerAttributes = {
      ...current,
      potential: youthPotentialFor(overall, club, originCountry ?? clubCountry, rng),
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
  const intakeRole: YouthRole = rng.chance(0.15) ? 'star' : rng.chance(0.55) ? 'core' : 'prospect';
  const target = youthTargetOverall(club, intakeRole, false, clubCountry, clubCountry, rng);
  const current = buildCalibratedAttributes(target, position, group, age, rng, clubCountry);
  const overall = calculateOverall(current, group);
  const potential = youthPotentialFor(overall, club, clubCountry, rng);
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

/**
 * Smooth national talent ceiling from FIFA rank and football development strength.
 * Never acts as a minimum floor: strong-nation players at weaker clubs stay at club level.
 */
export function countryCeiling(country: Country | undefined): number {
  const rank = country?.fifaRank ?? (country ? FALLBACK_RANK[country.strength] : 211);
  const strength = country?.strength ?? 1;
  const rankBase = 94 - (rank - 1) * 0.225;
  const strengthOffset = strength >= 5 ? 2 : strength === 4 ? 1 : strength === 2 ? -1 : strength <= 1 ? -3 : 0;
  return clamp(Math.round(rankBase + strengthOffset), 46, 95);
}

/** Maximum Season 1 player OVR a club's stature can reasonably attract. */
export function clubPullCeiling(club: Club): number {
  return clamp(Math.round(clubBaseOverall(club.reputation) + 9), 42, MAX_S1_OVR);
}

function assignSeniorSlotRoles(rng: Rng): SquadRole[] {
  const roles = new Array<SquadRole>(SQUAD_SLOTS.length);
  const indicesByGroup: Record<Group, number[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  for (let i = 0; i < SQUAD_SLOTS.length; i += 1) {
    indicesByGroup[POSITION_GROUP[SQUAD_SLOTS[i]]].push(i);
  }
  for (const group of ['GK', 'DEF', 'MID', 'FWD'] as const) {
    const shuffled = rng.shuffle(GROUP_ROLES[group]);
    const indices = indicesByGroup[group];
    for (let i = 0; i < indices.length; i += 1) {
      roles[indices[i]] = shuffled[i];
    }
  }
  return roles;
}

function rollSeniorAge(role: SquadRole, group: Group, rng: Rng): number {
  if (role === 'key') {
    const roll = rng.next();
    if (roll < 0.12) return rng.int(19, 21);
    if (roll < 0.22) return rng.int(32, 33);
    return rng.int(22, 31);
  }
  if (role === 'starter') {
    const roll = rng.next();
    if (roll < 0.15) return rng.int(20, 22);
    if (roll < 0.80) return rng.int(23, 29);
    return rng.int(30, 33);
  }
  if (role === 'rotation') {
    return rng.int(20, 34);
  }
  // Backup / fringe: bimodal young prospects & experienced depth (especially keepers)
  if (group === 'GK') {
    return rng.chance(0.45) ? rng.int(18, 22) : rng.int(30, 36);
  }
  return rng.chance(0.55) ? rng.int(18, 22) : rng.int(29, 36);
}

function roleAbilityOffset(role: SquadRole, club: Club, rng: Rng): { offset: number; generational: boolean } {
  switch (role) {
    case 'key': {
      let offset = rng.int(4, 7);
      const generational = club.reputation >= 90 && rng.chance(0.06);
      if (generational) offset += rng.int(2, 3);
      return { offset, generational };
    }
    case 'starter':
      return { offset: rng.int(1, 3), generational: false };
    case 'rotation':
      return { offset: rng.int(-2, 0), generational: false };
    case 'backup':
      return { offset: rng.int(-7, -3), generational: false };
  }
}

function seniorTargetOverall(
  club: Club,
  role: SquadRole,
  foreign: boolean,
  naturalized: boolean,
  clubCountry: Country,
  nationalityCountry: Country | undefined,
  birthCountry: Country | undefined,
  rng: Rng,
): number {
  const base = clubBaseOverall(club.reputation);
  const { offset, generational } = roleAbilityOffset(role, club, rng);
  // Triangular jitter in [-2, +2] for organic EA FC variation.
  const jitter = rng.int(-1, 1) + rng.int(-1, 1);
  const raw = Math.round(base + offset + jitter);

  const pullCap = clubPullCeiling(club);
  let ceiling: number;
  if (foreign) {
    ceiling = Math.min(pullCap, countryCeiling(nationalityCountry) + 5);
  } else if (naturalized) {
    ceiling = Math.min(pullCap, countryCeiling(birthCountry) + 5);
  } else {
    let domesticCap = countryCeiling(clubCountry);
    if (role === 'key' && rng.chance(0.04)) {
      domesticCap = Math.min(MAX_S1_OVR, domesticCap + rng.int(3, 5));
    }
    ceiling = domesticCap;
  }

  const seasonOneHardMax = club.reputation >= 96 && generational ? MAX_S1_GENERATIONAL_OVR : MAX_S1_OVR;
  const generationalMax = foreign
    ? Math.min(MAX_S1_GENERATIONAL_OVR, countryCeiling(nationalityCountry) + 5)
    : naturalized
      ? Math.min(MAX_S1_GENERATIONAL_OVR, countryCeiling(birthCountry) + 5)
      : Math.min(MAX_S1_GENERATIONAL_OVR, countryCeiling(clubCountry) + 2);
  const effectiveMax = Math.min(seasonOneHardMax, generational && club.reputation >= 96 ? generationalMax : ceiling);
  return clamp(raw, MIN_ATTR, Math.max(MIN_ATTR, effectiveMax));
}

function ageAttributeAdjustment(age: number, group: Group): Partial<Record<AttributeKey, number>> {
  if (age <= 20) {
    return group === 'GK'
      ? { physical: -1, passing: -1 }
      : { pace: 2, defending: -1, passing: -1 };
  }
  if (age >= 34) {
    return group === 'GK'
      ? { pace: -3, physical: -2, goalkeeping: 1, passing: 1 }
      : { pace: -6, physical: -2, passing: 2, shooting: 1, defending: 1 };
  }
  if (age >= 32) {
    return group === 'GK'
      ? { pace: -1, physical: -1, goalkeeping: 1 }
      : { pace: -3, physical: -1, passing: 1, defending: 1 };
  }
  return {};
}

function buildCalibratedAttributes(
  targetOvr: number,
  position: Position,
  group: Group,
  age: number,
  rng: Rng,
  country?: Country,
): AttributeValues {
  const profile = SUB_POSITION_PROFILES[position];
  const bias = getCountryAttributeBias(country);
  const ageAdj = ageAttributeAdjustment(age, group);
  const attributes = {} as AttributeValues;

  for (const key of attributeKeys()) {
    if (key === 'goalkeeping' && group !== 'GK') {
      attributes[key] = rng.int(MIN_ATTR, 42);
      continue;
    }
    const nationalOffset = key === 'goalkeeping' ? 0 : bias[key];
    const ageOffset = ageAdj[key] ?? 0;
    const noise = rng.int(-3, 3) + rng.int(-1, 1);
    attributes[key] = clamp(targetOvr + profile[key] + nationalOffset + ageOffset + noise, MIN_ATTR, MAX_ATTR);
  }

  // Zero-center weighted OVR onto targetOvr so GK/DEF/MID/FWD have exact parity while preserving shape.
  const adjustableKeys: readonly AttributeKey[] = group === 'GK'
    ? ['goalkeeping', 'physical', 'passing']
    : ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physical'];

  for (let pass = 0; pass < 2; pass += 1) {
    const delta = targetOvr - calculateOverall(attributes, group);
    if (delta === 0) break;
    for (const key of adjustableKeys) {
      attributes[key] = clamp(attributes[key] + delta, MIN_ATTR, MAX_ATTR);
    }
  }

  const finalDelta = targetOvr - calculateOverall(attributes, group);
  if (finalDelta !== 0) {
    const primary = PRIMARY_WEIGHT_KEY[group];
    attributes[primary] = clamp(attributes[primary] + clamp(finalDelta, -2, 2), MIN_ATTR, MAX_ATTR);
  }

  return attributes;
}

function seniorPotentialFor(
  overall: number,
  age: number,
  club: Club,
  nationalityCountry: Country | undefined,
  rng: Rng,
): number {
  const maxGrowth = age <= 20 ? 15 : age <= 23 ? 10 : age <= 26 ? 5 : age <= 29 ? 2 : 0;
  if (maxGrowth === 0) return overall;

  const strengthBonus = ((nationalityCountry?.strength ?? 2) - 3) * 1.5;
  const softCap = clamp(Math.round(clubBaseOverall(club.reputation) + 10 + strengthBonus), overall, MAX_S1_OVR);

  // Rare generational senior prospect at elite clubs can unlock 95-99 potential.
  if (age <= 22 && club.reputation >= 85 && overall >= 76 && rng.chance(0.04)) {
    return clamp(rng.int(95, MAX_ATTR), overall, MAX_ATTR);
  }

  const raw = overall + rng.int(1, maxGrowth);
  return clamp(Math.min(raw, Math.max(overall, softCap)), overall, MAX_ATTR);
}

type YouthRole = 'star' | 'core' | 'prospect';

function youthTargetOverall(
  club: Club,
  role: YouthRole,
  imported: boolean,
  clubCountry: Country,
  originCountry: Country | undefined,
  rng: Rng,
): number {
  const base = clamp(clubBaseOverall(club.reputation) - 16, MIN_ATTR, 69);
  const offset = role === 'star'
    ? rng.int(3, 6)
    : role === 'core'
      ? rng.int(-2, 2)
      : rng.int(-5, -1);
  const ceiling = imported
    ? Math.min(76, clubPullCeiling(club), countryCeiling(originCountry) + 5)
    : Math.min(76, countryCeiling(clubCountry));
  return clamp(Math.round(base + offset), MIN_ATTR, Math.max(MIN_ATTR, ceiling));
}

function youthPotentialFor(
  overall: number,
  club: Club,
  originCountry: Country,
  rng: Rng,
): number {
  const strengthBonus = (originCountry.strength - 3) * 2;
  const floor = Math.max(overall + 3, 38);
  const baseCenter = Math.max(overall + 5, clubBaseOverall(club.reputation) - 3 + strengthBonus);
  const base = baseCenter + rng.int(-4, 8);
  const isWonderkid = rng.chance(0.03);
  const raw = isWonderkid ? Math.max(base, floor) + rng.int(14, 24) : base;
  const softCap = isWonderkid
    ? MAX_ATTR
    : Math.min(MAX_S1_OVR, countryCeiling(originCountry) + 6);
  return clamp(Math.round(Math.min(raw, Math.max(floor, softCap))), floor, MAX_ATTR);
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

export function calculateValue(overall: number, age: number, club: Club): number {
  const ability = Math.max(overall - 46, 2) ** 3.2 * 260;
  const ageFactor = age <= 20 ? 1.15 : age <= 23 ? 1.3 : age <= 27 ? 1.25 : age <= 29 ? 1.0 : age <= 31 ? 0.72 : age <= 33 ? 0.48 : 0.28;
  const reputationFactor = (club.reputation / 80) ** 3.0;
  const tierFactor = club.tier === 1 ? 1 : 0.65;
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
