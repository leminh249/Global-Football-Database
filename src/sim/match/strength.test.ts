import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { calculateTeamStrength } from './strength';
import { selectLineup } from './lineup';

const club = loadClubs().find((c) => c.id === 'club:eng-arsenal')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function input(tactics: number, isHome: boolean) {
  const squad = generateSquad({ club, countries, namePools, rng: createRng('strength-squad'), seasonYear: 2025 });
  const staff = generateClubStaff({ club, countries, namePools, rng: createRng('strength-staff'), seasonYear: 2025 })
    .map((member) => (member.role === 'head_coach' ? { ...member, attributes: { ...member.attributes, tactics } } : member));
  const lineup = selectLineup({ club, players: squad, staff, rng: createRng('strength-lineup') });
  return { lineup, players: Object.fromEntries(squad.map((p) => [p.id, p])), staff, isHome };
}

describe('calculateTeamStrength', () => {
  it('rewards better players, home advantage, and coach tactics', () => {
    const normal = calculateTeamStrength(input(50, false));
    const home = calculateTeamStrength(input(50, true));
    const coached = calculateTeamStrength(input(90, false));
    expect(home.overall).toBeGreaterThan(normal.overall);
    expect(coached.overall).toBeGreaterThan(normal.overall);
    expect(normal.attack).toBeGreaterThan(0);
    expect(normal.midfield).toBeGreaterThan(0);
    expect(normal.defense).toBeGreaterThan(0);
  });
});
