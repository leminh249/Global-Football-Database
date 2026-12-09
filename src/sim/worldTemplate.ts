import { loadClubs, loadCompetitions, loadCountries } from '../data/seedData';
import {
  allowedStrengths,
  applyStrengthChoice,
  defaultReputationForStrength,
  downgradeStrengthForTier,
} from '../domain/clubs';
import type {
  Club,
  ClubId,
  ClubStrength,
  Competition,
  CompetitionId,
  CompetitionTier,
  CountryId,
  WorldTemplate,
} from '../domain/types';
import { normalizeText } from '../lib/normalize';
import type { ReadinessIssue } from './editor';

const TIERS: readonly CompetitionTier[] = [1, 2, 3];
const INITIAL_FOUNDED_YEAR = 2022;

const STRENGTH_BUDGETS: Record<ClubStrength, { transferBudget: number; wageBudget: number }> = {
  strong: { transferBudget: 80_000_000, wageBudget: 200_000_000 },
  average: { transferBudget: 20_000_000, wageBudget: 50_000_000 },
  weak: { transferBudget: 3_000_000, wageBudget: 8_000_000 },
};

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

function requireEditableLeague(template: WorldTemplate, id: CompetitionId): Competition {
  const competition = template.competitions[id];
  if (!competition || competition.type !== 'league') {
    throw new Error(`League ${id} not found.`);
  }
  return competition;
}

function hasLeagueInCountryTier(
  template: WorldTemplate,
  countryId: CountryId | null,
  tier: CompetitionTier,
  excludeId?: CompetitionId,
): boolean {
  if (!countryId) return false;
  return Object.values(template.competitions).some(
    (c) =>
      c.id !== excludeId &&
      c.type === 'league' &&
      c.countryId === countryId &&
      c.tier === tier,
  );
}

/** Builds a fresh global template cloned from built-in seed data. */
export function createDefaultWorldTemplate(): WorldTemplate {
  const countries = Object.fromEntries(
    loadCountries().map((country) => [country.id, structuredClone(country)]),
  ) as WorldTemplate['countries'];
  const competitions = Object.fromEntries(
    loadCompetitions().map((competition) => [competition.id, structuredClone(competition)]),
  ) as WorldTemplate['competitions'];
  const clubs = Object.fromEntries(
    loadClubs().map((club) => [club.id, structuredClone(club)]),
  ) as WorldTemplate['clubs'];

  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    countries,
    competitions,
    clubs,
  };
}

/** Suggests the lowest unoccupied league tier (1, 2, 3) in a country, or null if all are taken. */
export function suggestTemplateLeagueTier(
  template: Pick<WorldTemplate, 'competitions'>,
  countryId: CountryId,
): CompetitionTier | null {
  const occupied = new Set<CompetitionTier>();
  for (const competition of Object.values(template.competitions)) {
    if (competition.type === 'league' && competition.countryId === countryId && competition.tier !== null) {
      occupied.add(competition.tier);
    }
  }
  return TIERS.find((tier) => !occupied.has(tier)) ?? null;
}

/** Creates a custom domestic league directly in the global world template. */
export function createTemplateLeague(
  template: WorldTemplate,
  input: {
    name: string;
    logo: string | null;
    countryId: CountryId;
    tier: CompetitionTier;
    teamCount: number;
  },
): Competition {
  if (!template.countries[input.countryId]) {
    throw new Error(`Country ${input.countryId} not found.`);
  }
  const name = input.name.trim();
  if (!name) {
    throw new Error('League name is required.');
  }
  if (!isValidTier(input.tier)) {
    throw new Error('League tier must be 1, 2, or 3.');
  }
  if (hasLeagueInCountryTier(template, input.countryId, input.tier)) {
    throw new Error('This country already has a league in that division.');
  }
  if (!isValidTeamCount(input.teamCount)) {
    throw new Error('Choose 0 (dormant) or 3–24 clubs.');
  }

  const id = nextCustomId('competition', name, 'league', template.competitions);
  const competition: Competition = {
    id,
    name,
    shortName: name,
    type: 'league',
    countryId: input.countryId,
    tier: input.tier,
    logo: input.logo,
    teamCount: input.teamCount,
    format: 'double_round_robin',
  };

  template.competitions[id] = competition;
  return competition;
}

/** Updates a domestic league directly in the global world template. */
export function updateTemplateLeague(
  template: WorldTemplate,
  id: CompetitionId,
  patch: {
    name?: string;
    logo?: string | null;
    tier?: CompetitionTier;
    teamCount?: number;
  },
): Competition {
  const competition = requireEditableLeague(template, id);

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
    competition.teamCount = patch.teamCount;
    delete competition.nextTeamCount;
  }

  if (patch.tier !== undefined && patch.tier !== competition.tier) {
    if (!isValidTier(patch.tier)) {
      throw new Error('League tier must be 1, 2, or 3.');
    }
    if (hasLeagueInCountryTier(template, competition.countryId, patch.tier, id)) {
      throw new Error('This country already has a league in that division.');
    }
    competition.tier = patch.tier;
    for (const club of Object.values(template.clubs)) {
      if (club.competitionId === id) {
        club.tier = patch.tier;
        downgradeStrengthForTier(club, patch.tier);
      }
    }
  }

  return competition;
}

/** Deletes a domestic league and all clubs currently assigned to it from the template. */
export function deleteTemplateLeague(template: WorldTemplate, id: CompetitionId): void {
  requireEditableLeague(template, id);
  for (const [clubId, club] of Object.entries(template.clubs)) {
    if (club.competitionId === id) {
      delete template.clubs[clubId];
    }
  }
  delete template.competitions[id];
}

/** Creates a custom club directly in the global world template. */
export function createTemplateClub(
  template: WorldTemplate,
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
  const league = requireEditableLeague(template, input.competitionId);
  if (league.tier === null || !league.countryId || !template.countries[league.countryId]) {
    throw new Error(`League ${input.competitionId} has no valid country or tier.`);
  }
  if (!allowedStrengths(league.tier).includes(input.strength)) {
    throw new Error(`Strength "${input.strength}" is not allowed in tier ${league.tier}.`);
  }

  const country = template.countries[league.countryId];
  const budgets = STRENGTH_BUDGETS[input.strength];
  const id = nextCustomId('club', name, 'club', template.clubs);

  const club: Club = {
    id,
    name,
    shortName: name,
    countryId: league.countryId,
    city: country.name,
    stadium: `${name} Stadium`,
    capacity: 15_000,
    founded: INITIAL_FOUNDED_YEAR,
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

  template.clubs[id] = club;
  return club;
}

/** Updates a club directly in the global world template (league moves take effect immediately). */
export function updateTemplateClub(
  template: WorldTemplate,
  id: ClubId,
  patch: {
    name?: string;
    logo?: string | null;
    strength?: ClubStrength;
    competitionId?: CompetitionId;
  },
): Club {
  const club = template.clubs[id];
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

  if (patch.competitionId !== undefined && patch.competitionId !== club.competitionId) {
    const targetLeague = requireEditableLeague(template, patch.competitionId);
    if (targetLeague.tier === null) {
      throw new Error(`League ${patch.competitionId} has no tier.`);
    }
    club.competitionId = targetLeague.id;
    club.tier = targetLeague.tier;
    delete club.nextCompetitionId;
  }

  if (patch.strength !== undefined) {
    if (!allowedStrengths(club.tier).includes(patch.strength)) {
      throw new Error(`Strength "${patch.strength}" is not allowed in tier ${club.tier}.`);
    }
    applyStrengthChoice(club, patch.strength);
  } else if (patch.competitionId !== undefined) {
    downgradeStrengthForTier(club, club.tier);
  }

  return club;
}

/** Deletes a single club from the global world template. */
export function deleteTemplateClub(template: WorldTemplate, id: ClubId): void {
  if (!template.clubs[id]) {
    throw new Error(`Club ${id} not found.`);
  }
  delete template.clubs[id];
}

/** Checks whether the global world template is ready to generate a new world. */
export function getTemplateReadiness(template: WorldTemplate): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const clubsByLeague = new Map<CompetitionId, Club[]>();
  const leaguesByCountryTier = new Map<string, Competition[]>();

  for (const competition of Object.values(template.competitions)) {
    if (competition.type !== 'league') continue;
    clubsByLeague.set(competition.id, []);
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
      const countryName = (first.countryId && template.countries[first.countryId]?.name) ?? first.countryId ?? 'Country';
      issues.push({
        severity: 'error',
        message: `${countryName} already has multiple tier ${first.tier} leagues`,
        competitionId: list[1].id,
      });
    }
  }

  for (const club of Object.values(template.clubs)) {
    const comp = template.competitions[club.competitionId];
    if (!comp || comp.type !== 'league') {
      issues.push({
        severity: 'error',
        message: `${club.name} is assigned to a missing or non-league competition`,
        clubId: club.id,
        competitionId: club.competitionId,
      });
    } else {
      clubsByLeague.get(comp.id)?.push(club);
      if (club.strength !== undefined && comp.tier !== null && !allowedStrengths(comp.tier).includes(club.strength)) {
        issues.push({
          severity: 'error',
          message: `${club.name} (${club.strength}) is too strong for tier ${comp.tier}`,
          clubId: club.id,
          competitionId: comp.id,
        });
      }
    }
  }

  for (const competition of Object.values(template.competitions)) {
    if (competition.type !== 'league') continue;
    const count = clubsByLeague.get(competition.id)?.length ?? 0;
    const target = competition.teamCount;

    if (!isValidTeamCount(target)) {
      issues.push({
        severity: 'error',
        message: `${competition.name} has invalid target ${target} (needs 0 or 3–24)`,
        competitionId: competition.id,
      });
    } else if (target === 0) {
      if (count > 0) {
        issues.push({
          severity: 'error',
          message: `${competition.name} has ${count} ${count === 1 ? 'club' : 'clubs'} (target 0 to stay dormant)`,
          competitionId: competition.id,
        });
      } else {
        issues.push({
          severity: 'warning',
          message: `${competition.name} is dormant (0 clubs)`,
          competitionId: competition.id,
        });
      }
    } else if (count !== target) {
      issues.push({
        severity: 'error',
        message: `${competition.name} has ${count} ${count === 1 ? 'club' : 'clubs'} (target ${target})`,
        competitionId: competition.id,
      });
    }
  }

  return issues;
}

/** Throws a combined error if any readiness error exists in the global world template. */
export function assertTemplateReadyForNewGame(template: WorldTemplate): void {
  const errors = getTemplateReadiness(template).filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`World Editor needs attention before creating a new world: ${errors.map((e) => e.message).join('; ')}.`);
  }
}
