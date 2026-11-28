import type { NameOrder } from './types';

export interface PersonNameParts {
  firstName: string;
  lastName: string;
  fullName: string;
  naturalized?: boolean;
  displayName?: string;
}

export function buildDisplayName(person: PersonNameParts, nameOrder: NameOrder): string {
  if (nameOrder === 'given-first') {
    // Keep an explicitly selected football mononym when loading a saved world.
    if (person.displayName === person.firstName && !person.firstName.includes(' ')) {
      return person.firstName;
    }
    return `${person.firstName} ${person.lastName}`;
  }

  const prefix = `${person.lastName} `;
  const suffix = ` ${person.firstName}`;
  if (
    person.fullName.length <= prefix.length + suffix.length
    || !person.fullName.startsWith(prefix)
    || !person.fullName.endsWith(suffix)
  ) {
    return `${person.lastName} ${person.firstName}`;
  }

  const between = person.fullName
    .slice(prefix.length, person.fullName.length - suffix.length)
    .split(/\s+/)
    .filter(Boolean);
  const middle = person.naturalized ? between.slice(1) : between;
  return [person.lastName, ...middle, person.firstName].join(' ');
}
