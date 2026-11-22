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
  it('rewards better players, home advantage, and coach tactics across all lines', () => {
    const normal = calculateTeamStrength(input(50, false));
    const home = calculateTeamStrength(input(50, true));
    const coached = calculateTeamStrength(input(90, false));
    expect(home.overall).toBeGreaterThan(normal.overall);
    expect(home.attack).toBeGreaterThan(normal.attack);
    expect(home.midfield).toBeGreaterThan(normal.midfield);
    expect(home.defense).toBeGreaterThan(normal.defense);
    expect(coached.overall).toBeGreaterThan(normal.overall);
    expect(coached.attack).toBeGreaterThan(normal.attack);
    expect(coached.midfield).toBeGreaterThan(normal.midfield);
    expect(coached.defense).toBeGreaterThan(normal.defense);
    expect(normal.attack).toBeGreaterThan(0);
    expect(normal.midfield).toBeGreaterThan(0);
    expect(normal.defense).toBeGreaterThan(0);
  });

  it('reflects coach style and player fitness in team strength', () => {
    const base = input(70, false);
    const attacking = calculateTeamStrength({
      ...base,
      staff: base.staff.map((m) => (m.role === 'head_coach' ? { ...m, style: 'attacking' as const } : m)),
    });
    const defensive = calculateTeamStrength({
      ...base,
      staff: base.staff.map((m) => (m.role === 'head_coach' ? { ...m, style: 'defensive' as const } : m)),
    });
    expect(attacking.attack).toBeGreaterThan(defensive.attack);
    expect(defensive.defense).toBeGreaterThan(attacking.defense);

    const tiredPlayers = Object.fromEntries(
      Object.entries(base.players).map(([id, p]) => [id, { ...p, fitness: 40 }]),
    );
    const freshPlayers = Object.fromEntries(
      Object.entries(base.players).map(([id, p]) => [id, { ...p, fitness: 100 }]),
    );
    const tired = calculateTeamStrength({ ...base, players: tiredPlayers });
    const fresh = calculateTeamStrength({ ...base, players: freshPlayers });
    expect(fresh.attack).toBeGreaterThan(tired.attack);
    expect(fresh.midfield).toBeGreaterThan(tired.midfield);
    expect(fresh.defense).toBeGreaterThan(tired.defense);
  });

  it('grants the venue host home advantage even when it is the away side', () => {
    const base = input(50, false);
    const context = { strengthTier: 'average' as const, isNeutralVenue: true };
    const neutral = calculateTeamStrength({ ...base, internationalContext: context });
    const hosted = calculateTeamStrength({
      ...base,
      internationalContext: { ...context, isVenueHost: true },
    });

    expect(hosted.overall).toBeCloseTo(neutral.overall * 1.035, 1);
    expect(hosted.attack).toBeGreaterThan(neutral.attack);
  });
});
