import { loadNamePools } from '../../data/seedData';
import { FORMATION_SLOTS } from '../../domain/constants';
import { seasonIdFor } from '../../domain/format';
import type {
  Country,
  CountryId,
  Formation,
  GameState,
  NamePool,
  NationalTeam,
  Staff,
  StaffAttributes,
} from '../../domain/types';
import { generatePersonName } from '../generation/names';
import type { Rng } from '../rng';

type StaffRole = Staff['role'];

const FORMATIONS = Object.keys(FORMATION_SLOTS) as Formation[];
const STYLES: readonly Staff['style'][] = ['attacking', 'balanced', 'defensive'];

const ELITE_COACHING_NATIONS: readonly CountryId[] = [
  'country:esp', 'country:ita', 'country:ger', 'country:fra', 'country:eng',
  'country:por', 'country:ned', 'country:arg', 'country:bra', 'country:cro',
  'country:bel', 'country:uru',
];

const STRONG_COACHING_NATIONS: readonly CountryId[] = [
  'country:col', 'country:chi', 'country:par', 'country:per', 'country:ecu',
  'country:mex', 'country:usa', 'country:can', 'country:jpn', 'country:kor',
  'country:aus', 'country:irn', 'country:ksa', 'country:qat', 'country:uzb',
  'country:mar', 'country:sen', 'country:civ', 'country:nga', 'country:cmr',
  'country:gha', 'country:egy', 'country:alg', 'country:tun', 'country:rsa',
  'country:den', 'country:swe', 'country:sui', 'country:aut', 'country:tur',
  'country:srb', 'country:pol', 'country:cze', 'country:sco', 'country:wal',
  'country:irl', 'country:nor', 'country:gre', 'country:ukr',
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function foreignNationalCoachChance(fifaRank: number): number {
  if (fifaRank <= 10) return 0.1;
  if (fifaRank <= 25) return 0.25;
  if (fifaRank <= 90) return 0.5;
  return 0.6;
}

function pickForeignNationality(
  team: NationalTeam,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
  rng: Rng,
): CountryId {
  const teamCountry = countries[team.countryId];
  if (!teamCountry) return team.countryId;

  const isEliteTeam = team.fifaRank <= 20;
  const isAverageTeam = team.fifaRank <= 90;
  // A strong nation only considers coaches from established football nations in
  // its own confederation; a weak nation can look across its whole region.
  const sameConfRankCap = isEliteTeam
    ? Math.min(30, Math.max(20, team.fifaRank + 10))
    : isAverageTeam
      ? Math.max(60, team.fifaRank + 10)
      : Math.max(100, team.fifaRank + 20);
  const sameConfStrengthFloor = isEliteTeam ? 4 : isAverageTeam ? 2 : 1;

  const candidates: Array<{ value: CountryId; weight: number }> = [];
  const add = (countryId: CountryId, weight: number) => {
    if (countryId === team.countryId) return;
    if (!countries[countryId] || !namePools[countryId]) return;
    if (candidates.some((candidate) => candidate.value === countryId)) return;
    candidates.push({ value: countryId, weight });
  };

  for (const country of Object.values(countries)) {
    if (country.id === team.countryId || country.confederation !== teamCountry.confederation) {
      continue;
    }
    if ((country.fifaRank ?? 200) > sameConfRankCap) continue;
    if (country.strength < sameConfStrengthFloor) continue;
    add(country.id, 6 + Math.max(0, 20 - (country.fifaRank ?? 200)) * 0.1);
  }

  // Elite teams strongly prefer regional coaches; cross-region appointments
  // remain possible, with established coaching nations favored over outsiders.
  for (const countryId of ELITE_COACHING_NATIONS) {
    add(countryId, isEliteTeam ? 0.15 : 4);
  }
  for (const countryId of STRONG_COACHING_NATIONS) {
    add(countryId, isEliteTeam ? 0.002 : isAverageTeam ? 2 : 3);
  }

  if (candidates.length === 0) {
    for (const country of Object.values(countries)) {
      add(country.id, 1);
    }
  }

  return candidates.length > 0 ? rng.weighted(candidates) : team.countryId;
}

function buildNationalStaffAttributes(
  team: NationalTeam,
  role: StaffRole,
  rng: Rng,
): StaffAttributes {
  const tierBase =
    team.strengthTier === 'strong' ? 76 : team.strengthTier === 'average' ? 66 : 56;
  const u20YouthBonus = team.tier === 'u20' ? 8 : 0;
  const roleTactics = role === 'head_coach' ? 6 : -3;
  const roleMotivation = role === 'head_coach' ? 4 : 0;
  const roleYouth = role === 'assistant' ? 5 : -2;

  return {
    tactics: clamp(tierBase + roleTactics + rng.int(-7, 8), 35, 95),
    motivation: clamp(tierBase + roleMotivation + rng.int(-7, 8), 35, 95),
    youth: clamp(tierBase + roleYouth + u20YouthBonus + rng.int(-7, 8), 35, 95),
    negotiation: clamp(tierBase + rng.int(-8, 6), 30, 90),
  };
}

function generateNationalStaffMember(
  state: GameState,
  team: NationalTeam,
  role: StaffRole,
  nationalityId: CountryId,
  namePools: Record<CountryId, NamePool>,
  rng: Rng,
  seasonYear: number,
): Staff {
  const country = state.countries[nationalityId] ?? state.countries[team.countryId];
  const pool =
    namePools[nationalityId] ??
    namePools[team.countryId] ??
    Object.values(namePools)[0];
  const name = generatePersonName(country, pool, rng);
  const age = team.tier === 'u20' ? rng.int(34, 56) : rng.int(40, 64);
  const seasonId = seasonIdFor(seasonYear);

  const slug = team.id.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const baseId = `staff:${slug}-${role === 'head_coach' ? 'head' : 'asst'}`;
  let id = baseId;
  let suffix = 2;
  while (state.staff[id]) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }

  const salaryBase =
    team.strengthTier === 'strong' ? 350_000 : team.strengthTier === 'average' ? 140_000 : 50_000;
  const salary = Math.round((salaryBase * (role === 'head_coach' ? 1 : 0.45)) / 1000) * 1000;

  return {
    id,
    clubId: null,
    nationalTeamId: team.id,
    retired: false,
    role,
    firstName: name.firstName,
    lastName: name.lastName,
    displayName: name.displayName,
    fullName: name.fullName,
    birthDate: `${seasonYear - age}-06-15`,
    nationalityId: country.id,
    attributes: buildNationalStaffAttributes(team, role, rng),
    preferredFormation: rng.pick(FORMATIONS),
    style: rng.pick(STYLES),
    salary: Math.max(15_000, salary),
    contractUntilSeason: seasonYear + rng.int(2, 4),
    clubHistory: [],
    nationalTeamHistory: [{ seasonId, nationalTeamId: team.id, role }],
  };
}

function tryHireExistingStaff(
  state: GameState,
  team: NationalTeam,
  role: StaffRole,
  targetNationalityId: CountryId,
  rng: Rng,
  seasonYear: number,
): Staff | null {
  const candidates: Staff[] = [];
  const clubCandidates: Staff[] = [];

  for (const id in state.staff) {
    const member = state.staff[id];
    if (member.retired || member.role !== role) continue;
    if (member.nationalTeamId) continue;
    if (member.nationalityId !== targetNationalityId) continue;

    if (member.clubId === null) {
      candidates.push(member);
    } else {
      clubCandidates.push(member);
    }
  }

  const chosen =
    candidates.length > 0
      ? rng.pick(candidates)
      : clubCandidates.length > 0
        ? rng.pick(clubCandidates)
        : null;
  if (!chosen) return null;

  const previousClubId = chosen.clubId;
  chosen.clubId = null;
  chosen.nationalTeamId = team.id;
  chosen.contractUntilSeason = seasonYear + rng.int(2, 4);
  const seasonId = seasonIdFor(seasonYear);
  chosen.nationalTeamHistory = [
    ...(chosen.nationalTeamHistory ?? []),
    { seasonId, nationalTeamId: team.id, role },
  ];

  // Remove from current season freeAgentStaffIds if present
  const season = state.seasons.find((s) => s.id === state.currentSeasonId);
  if (season) {
    const idx = season.freeAgentStaffIds.indexOf(chosen.id);
    if (idx >= 0) season.freeAgentStaffIds.splice(idx, 1);
  }

  // Ensure poached club immediately replaces its vacant staff slot using only state.countries
  if (previousClubId) {
    const club = state.clubs[previousClubId];
    if (club && state.countries[club.countryId]) {
      const clubCountry = state.countries[club.countryId];
      const namePools = loadNamePools();
      const pool = namePools[club.countryId] ?? Object.values(namePools)[0];
      const name = generatePersonName(clubCountry, pool, rng);
      const baseId = `staff:${club.id.replace('club:', '')}-${role === 'head_coach' ? 'head' : 'assistant'}-rep`;
      let repId = baseId;
      let idx = 2;
      while (state.staff[repId]) {
        repId = `${baseId}-${idx}`;
        idx += 1;
      }
      state.staff[repId] = {
        id: repId,
        clubId: club.id,
        nationalTeamId: null,
        retired: false,
        role,
        firstName: name.firstName,
        lastName: name.lastName,
        displayName: name.displayName,
        fullName: name.fullName,
        birthDate: `${seasonYear - rng.int(36, 58)}-06-15`,
        nationalityId: clubCountry.id,
        attributes: {
          tactics: clamp(Math.round(club.reputation * 0.85) + rng.int(-5, 5), 40, 90),
          motivation: clamp(Math.round(club.reputation * 0.85) + rng.int(-5, 5), 40, 90),
          youth: clamp(Math.round(club.reputation * 0.8) + rng.int(-5, 5), 40, 90),
          negotiation: clamp(Math.round(club.reputation * 0.8) + rng.int(-5, 5), 40, 90),
        },
        preferredFormation: rng.pick(FORMATIONS),
        style: rng.pick(STYLES),
        salary: Math.max(15_000, Math.round((club.wageBudget * (role === 'head_coach' ? 0.02 : 0.01)) / 1000) * 1000),
        contractUntilSeason: seasonYear + rng.int(1, 3),
        clubHistory: [{ seasonId, clubId: club.id, role }],
      };
    }
  }

  return chosen;
}

export function ensureNationalTeamStaff(
  state: GameState,
  rng: Rng,
  seasonYear: number,
): void {
  if (!state.nationalTeams) return;
  const namePools = loadNamePools();

  const teams = Object.values(state.nationalTeams).sort((a, b) =>
    a.id.localeCompare(b.id),
  );

  for (const team of teams) {
    if (!team.active) continue;

    const roles: Array<{ role: StaffRole; key: 'headCoachId' | 'assistantCoachId' }> = [
      { role: 'head_coach', key: 'headCoachId' },
      { role: 'assistant', key: 'assistantCoachId' },
    ];

    for (const { role, key } of roles) {
      const currentId = team[key];
      const current = currentId ? state.staff[currentId] : undefined;
      if (current && !current.retired && current.nationalTeamId === team.id) {
        continue;
      }

      const isForeign = rng.chance(foreignNationalCoachChance(team.fifaRank));
      const targetNat = isForeign
        ? pickForeignNationality(team, state.countries, namePools, rng)
        : team.countryId;

      let hired: Staff | null = null;
      if (rng.chance(0.5)) {
        hired = tryHireExistingStaff(state, team, role, targetNat, rng, seasonYear);
      }

      if (!hired) {
        hired = generateNationalStaffMember(
          state,
          team,
          role,
          targetNat,
          namePools,
          rng,
          seasonYear,
        );
        state.staff[hired.id] = hired;
      }

      team[key] = hired.id;
    }
  }
}

export function processNationalStaffContracts(
  state: GameState,
  rng: Rng,
  seasonYear: number,
): void {
  if (!state.nationalTeams) return;

  for (const team of Object.values(state.nationalTeams)) {
    for (const key of ['headCoachId', 'assistantCoachId'] as const) {
      const staffId = team[key];
      if (!staffId) continue;
      const member = state.staff[staffId];
      if (!member || member.retired) {
        team[key] = null;
        continue;
      }
      if (member.contractUntilSeason <= seasonYear) {
        // 50% renewal if active, else move on and let ensureNationalTeamStaff hire new staff
        if (team.active && rng.chance(0.5)) {
          member.contractUntilSeason = seasonYear + rng.int(2, 4);
        } else {
          member.nationalTeamId = null;
          team[key] = null;
        }
      }
    }
  }

  ensureNationalTeamStaff(state, rng, seasonYear);
}
