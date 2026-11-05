import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { selectLineup } from './lineup';

const club = loadClubs().find((c) => c.id === 'club:eng-arsenal')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

describe('selectLineup', () => {
  it('chooses 11 starters, 7 bench players, a captain, and a goalkeeper', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff'), seasonYear: 2025 });
    const lineup = selectLineup({ club, players: squad, staff, rng: createRng('lineup') });
    expect(lineup.starters).toHaveLength(11);
    expect(lineup.bench).toHaveLength(7);
    expect(new Set([...lineup.starters, ...lineup.bench]).size).toBe(18);
    expect(lineup.starters).toContain(lineup.captainId);
    const starterPositions = lineup.starters.map((id) => squad.find((p) => p.id === id)!.position);
    expect(starterPositions).toContain('GK');
  });

  it('excludes injured, suspended, and retired players', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad-2'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff-2'), seasonYear: 2025 });
    squad[0] = { ...squad[0], injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 } };
    squad[1] = { ...squad[1], suspensionMatches: 1 };
    squad[3] = { ...squad[3], retired: true };
    const lineup = selectLineup({ club, players: squad, staff, rng: createRng('lineup-2') });
    expect(lineup.starters).not.toContain(squad[0].id);
    expect(lineup.starters).not.toContain(squad[1].id);
    expect(lineup.starters).not.toContain(squad[3].id);
    expect(lineup.bench).not.toContain(squad[0].id);
    expect(lineup.starters).toContain(squad[2].id);
  });

  it('names a short bench when the squad is depleted', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad-3'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff-3'), seasonYear: 2025 });
    let removed = 0;
    const depleted = squad.map((player) => {
      if (player.position === 'GK' || removed >= 9) return player;
      removed += 1;
      return { ...player, injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 } };
    });
    const lineup = selectLineup({ club, players: depleted, staff, rng: createRng('lineup-3') });
    expect(lineup.starters).toHaveLength(11);
    expect(lineup.bench).toHaveLength(6);
  });

  it('uses an outfield emergency goalkeeper when every goalkeeper is unavailable', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad-4'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff-4'), seasonYear: 2025 });
    const depleted = squad.map((player) => (
      player.position === 'GK'
        ? { ...player, injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 } }
        : player
    ));
    const lineup = selectLineup({ club, players: depleted, staff, rng: createRng('lineup-4') });
    expect(lineup.starters).toHaveLength(11);
    expect(lineup.starters.some((id) => squad.find((player) => player.id === id)?.position === 'GK')).toBe(false);
  });
});
