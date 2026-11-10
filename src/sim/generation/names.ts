import type { Country, NamePool } from '../../domain/types';
import type { Rng } from '../rng';

export interface GeneratedName {
  firstName: string;
  lastName: string;
  fullName: string;
  displayName: string;
}

const MAX_DISPLAY_NAME_LENGTH = 20;

export function generatePersonName(
  // The country is part of the public name-building API; the pool passed in
  // already carries that country's names.
  _country: Country,
  pool: NamePool,
  rng: Rng,
  options?: { naturalized?: boolean },
): GeneratedName {
  const firstName = rng.pick(pool.firstNames);
  const lastName = rng.pick(pool.lastNames);
  const middleName = pickMiddleName(pool, firstName, lastName, rng);

  let secondLastName: string | null = null;
  if (options?.naturalized) {
    // Naturalized names use a second surname from the same country pool when
    // one is available; the primary surname stays in `lastName`.
    const secondLastNameCandidates = pool.lastNames.filter((surname) => surname !== lastName);
    if (secondLastNameCandidates.length > 0) {
      secondLastName = rng.pick(secondLastNameCandidates);
    }
  }

  const familyFirst = pool.nameOrder === 'family-first';
  const parts = familyFirst
    ? [lastName, secondLastName, middleName, firstName]
    : [firstName, middleName, lastName, secondLastName];
  const fullName = parts.filter((part): part is string => part !== null).join(' ');

  return {
    firstName,
    lastName,
    fullName,
    displayName: familyFirst
      ? buildFamilyFirstDisplayName(fullName, firstName, lastName)
      : buildGivenFirstDisplayName(firstName, lastName),
  };
}

function pickMiddleName(
  pool: NamePool,
  firstName: string,
  lastName: string,
  rng: Rng,
): string | null {
  if (!pool.middleNames || pool.middleNames.length === 0) {
    return null;
  }
  const candidates = pool.middleNames.filter((name) => name !== firstName && name !== lastName);
  // A pool whose every middle name matches a drawn part still needs a middle
  // name, so fall back to the unfiltered pool in that edge case.
  return rng.pick(candidates.length > 0 ? candidates : pool.middleNames);
}

function buildFamilyFirstDisplayName(fullName: string, firstName: string, lastName: string): string {
  if (fullName.length <= MAX_DISPLAY_NAME_LENGTH) {
    return fullName;
  }
  // Family-first names shorten naturally to given + family, which keeps
  // naturalized four-part names within the display limit.
  return truncate(`${firstName} ${lastName}`);
}

function buildGivenFirstDisplayName(firstName: string, lastName: string): string {
  const withInitial = `${firstName.slice(0, 1)}. ${lastName}`;
  if (withInitial.length <= MAX_DISPLAY_NAME_LENGTH) {
    return withInitial;
  }
  return truncate(lastName);
}

function truncate(name: string): string {
  if (name.length <= MAX_DISPLAY_NAME_LENGTH) {
    return name;
  }
  return name.slice(0, MAX_DISPLAY_NAME_LENGTH).replace(/[\s-]+$/, '');
}
