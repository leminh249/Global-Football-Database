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

  let fullName = `${firstName} ${lastName}`;
  if (options?.naturalized) {
    // Naturalized names use a second surname from the same country pool when
    // one is available; the primary surname stays in `lastName`.
    const secondLastNameCandidates = pool.lastNames.filter((surname) => surname !== lastName);
    if (secondLastNameCandidates.length > 0) {
      fullName = `${fullName} ${rng.pick(secondLastNameCandidates)}`;
    }
  }

  return {
    firstName,
    lastName,
    fullName,
    displayName: buildDisplayName(firstName, lastName),
  };
}

function buildDisplayName(firstName: string, lastName: string): string {
  const withInitial = `${firstName.slice(0, 1)}. ${lastName}`;
  if (withInitial.length <= MAX_DISPLAY_NAME_LENGTH) {
    return withInitial;
  }
  if (lastName.length <= MAX_DISPLAY_NAME_LENGTH) {
    return lastName;
  }
  return lastName.slice(0, MAX_DISPLAY_NAME_LENGTH).replace(/[\s-]+$/, '');
}
