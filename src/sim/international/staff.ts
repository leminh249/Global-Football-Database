import { loadNamePools } from '../../data/namePools';
import { FORMATION_SLOTS } from '../../domain/constants';
import { seasonIdFor } from '../../domain/format';
import { currentSeason, getEmploymentSeasonYear } from '../../domain/selectors';
import type {
  Country,
  CountryId,
  Formation,
  GameState,
  NamePool,
  NationalTeam,
  Staff,
  StaffAttributes,
  StaffId,
} from '../../domain/types';
import { generatePersonName } from '../generation/names';
import { seedPreCareerStaffHistory } from '../generation/staff';
import { recordStaffSeasonHistory, removeUpcomingStaffHistory } from '../season/lifecycle';
import { foreignCoachSourceWeights, getNationalCoachPolicy } from './coachPolicy';
import { createRng, type Rng } from '../rng';

type StaffRole = Staff['role'];

const FORMATIONS = Object.keys(FORMATION_SLOTS) as Formation[];
const STYLES: readonly Staff['style'][] = ['attacking', 'balanced', 'defensive'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const FOREIGN_NATIONAL_COACH_RATIO = 0.25;

interface CoachSlot {
  team: NationalTeam;
  role: StaffRole;
  key: 'headCoachId' | 'assistantCoachId';
}

function pickForeignNationality(
  team: NationalTeam,
  countries: Record<CountryId, Country>,
  namePools: Record<CountryId, NamePool>,
  rng: Rng,
): CountryId {
  const candidates = foreignCoachSourceWeights(team, countries, namePools);
  return candidates.length > 0 ? rng.weighted(candidates) : team.countryId;
}

function pickForeignSlots(
  slots: CoachSlot[],
  count: number,
  countries: Record<CountryId, Country>,
  rng: Rng,
): Set<string> {
  const candidates = slots.filter(
    (slot) => getNationalCoachPolicy(countries[slot.team.countryId]).foreignBias > 0,
  );
  const chosen = new Set<string>();
  while (chosen.size < count && candidates.length > 0) {
    const picked = rng.weighted(
      candidates.map((slot) => ({
        value: slot,
        weight: getNationalCoachPolicy(countries[slot.team.countryId]).foreignBias,
      })),
    );
    chosen.add(`${picked.team.id}:${picked.role}`);
    candidates.splice(candidates.indexOf(picked), 1);
  }
  return chosen;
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

  return seedPreCareerStaffHistory({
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
  }, Object.values(state.clubs), createRng(`${state.seed}:staff-history:${id}`), seasonYear, state.countries);
}

function tryHireExistingStaff(
  state: GameState,
  team: NationalTeam,
  role: StaffRole,
  targetNationalityId: CountryId,
  rng: Rng,
  seasonYear: number,
  excludedIds: ReadonlySet<StaffId>,
): Staff | null {
  const candidates: Staff[] = [];
  const clubCandidates: Staff[] = [];

  for (const id in state.staff) {
    const member = state.staff[id];
    if (member.retired || member.role !== role) continue;
    if (excludedIds.has(member.id) || member.nationalTeamId) continue;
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
  recordStaffSeasonHistory(state, chosen);
  const season = state.seasons.find((s) => s.id === state.currentSeasonId);
  if (season) removeUpcomingStaffHistory(chosen, season);
  chosen.clubId = null;
  chosen.nationalTeamId = team.id;
  chosen.contractUntilSeason = seasonYear + rng.int(2, 4);
  const seasonId = seasonIdFor(seasonYear);
  chosen.nationalTeamHistory = [
    ...(chosen.nationalTeamHistory ?? []),
    { seasonId, nationalTeamId: team.id, role },
  ];

  // Remove from current season freeAgentStaffIds if present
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
      state.staff[repId] = seedPreCareerStaffHistory({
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
      }, Object.values(state.clubs).filter(candidate => candidate.id !== club.id), createRng(`${state.seed}:staff-history:${repId}`), seasonYear, state.countries);
    }
  }

  return chosen;
}

export function ensureNationalTeamStaff(
  state: GameState,
  rng: Rng,
  seasonYear: number,
  excludedStaffIds: ReadonlySet<StaffId> = new Set(),
): void {
  if (!state.nationalTeams) return;
  seasonYear = Math.max(seasonYear, getEmploymentSeasonYear(currentSeason(state)));
  const namePools = loadNamePools();

  const teams = Object.values(state.nationalTeams).sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const roles: Array<{ role: StaffRole; key: 'headCoachId' | 'assistantCoachId' }> = [
    { role: 'head_coach', key: 'headCoachId' },
    { role: 'assistant', key: 'assistantCoachId' },
  ];

  const slots: CoachSlot[] = [];
  let totalSlots = 0;
  let currentForeign = 0;
  for (const team of teams) {
    if (!team.active) continue;
    for (const { role, key } of roles) {
      totalSlots += 1;
      const currentId = team[key];
      const current = currentId ? state.staff[currentId] : undefined;
      if (current && !current.retired && current.nationalTeamId === team.id) {
        if (current.nationalityId !== team.countryId) currentForeign += 1;
        continue;
      }
      slots.push({ team, role, key });
    }
  }

  const eligible = slots.filter(
    (slot) => getNationalCoachPolicy(state.countries[slot.team.countryId]).foreignBias > 0,
  ).length;
  const foreignCount = Math.min(Math.max(0, Math.round(FOREIGN_NATIONAL_COACH_RATIO * totalSlots) - currentForeign), eligible);
  const foreignSlots = pickForeignSlots(slots, foreignCount, state.countries, rng);

  for (const slot of slots) {
    const isForeign = foreignSlots.has(`${slot.team.id}:${slot.role}`);
    const targetNat = isForeign
      ? pickForeignNationality(slot.team, state.countries, namePools, rng)
      : slot.team.countryId;

    let hired: Staff | null = null;
    if (rng.chance(0.5)) {
      hired = tryHireExistingStaff(state, slot.team, slot.role, targetNat, rng, seasonYear, excludedStaffIds);
    }
    if (!hired) {
      hired = generateNationalStaffMember(
        state, slot.team, slot.role, targetNat, namePools, rng, seasonYear,
      );
      state.staff[hired.id] = hired;
    }
    slot.team[slot.key] = hired.id;
  }
}

export function processNationalStaffContracts(
  state: GameState,
  rng: Rng,
  seasonYear: number,
): void {
  if (!state.nationalTeams) return;

  const departedIds = new Set<StaffId>();
  const assignedStaffIds = new Set<StaffId>();

  for (const team of Object.values(state.nationalTeams)) {
    for (const key of ['headCoachId', 'assistantCoachId'] as const) {
      const staffId = team[key];
      if (!staffId) continue;
      const member = state.staff[staffId];
      if (!member || member.retired) {
        if (member) {
          removeUpcomingStaffHistory(member, currentSeason(state));
          member.nationalTeamId = null;
        }
        team[key] = null;
        continue;
      }
      if (member.contractUntilSeason <= seasonYear) {
        // 50% renewal if active, else move on and let ensureNationalTeamStaff hire new staff
        if (team.active && rng.chance(0.5)) {
          member.contractUntilSeason = seasonYear + rng.int(2, 4);
          assignedStaffIds.add(member.id);
        } else {
          removeUpcomingStaffHistory(member, currentSeason(state));
          member.nationalTeamId = null;
          team[key] = null;
          departedIds.add(member.id);
        }
      } else {
        assignedStaffIds.add(member.id);
      }
    }
  }

  for (const member of Object.values(state.staff)) {
    if (member.nationalTeamId && (member.retired || !assignedStaffIds.has(member.id))) {
      member.nationalTeamId = null;
    }
  }

  ensureNationalTeamStaff(state, rng, seasonYear, departedIds);
}
