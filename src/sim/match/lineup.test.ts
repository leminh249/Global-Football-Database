import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad, generateYouthSquad } from '../generation/players';
import { selectLineup } from './lineup';
import { makeClub, makePlayer, makeStaff } from '../../test/fixtures';
import { FORMATION_SLOTS } from '../../domain/constants';
import type { Formation, Position } from '../../domain/types';

const club = loadClubs().find((c) => c.id === 'club:eng-arsenal')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

// Every probabilistic youth call-up roll fails, so only a guaranteed
// goalkeeper call-up can put a keeper in the matchday squad.
const noCallupRng = {
  next: () => 0.99,
  int: (min: number) => min,
  chance: () => false,
  pick: <T>(items: readonly T[]): T => items[0],
  shuffle: <T>(items: readonly T[]): T[] => [...items],
  weighted: <T>(items: readonly { value: T }[]): T => items[0].value,
};

const keeperAttributes = {
  pace: 40, shooting: 10, passing: 60, dribbling: 20, defending: 30, physical: 70, goalkeeping: 85, potential: 85,
};

describe('selectLineup', () => {
  it('keeps input order when candidate scores tie', () => {
    const club = makeClub();
    const staff = [makeStaff({ clubId: club.id, preferredFormation: '4-4-2' })];
    const positions: Position[] = [
      'GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST', 'ST',
      'GK', 'CB', 'CM', 'CM', 'LW', 'RW', 'ST',
    ];
    const players = positions.map((position, index) => makePlayer({
      id: `player:tie-${index}`,
      clubId: club.id,
      position,
      fitness: 100,
    }));

    const lineup = selectLineup({
      club,
      players,
      staff,
      formation: '4-4-2',
      rng: createRng('lineup-tie'),
    });

    expect(lineup.starters).toEqual([
      'player:tie-0',
      'player:tie-1',
      'player:tie-2',
      'player:tie-3',
      'player:tie-4',
      'player:tie-5',
      'player:tie-6',
      'player:tie-7',
      'player:tie-8',
      'player:tie-9',
      'player:tie-10',
    ]);
  });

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

  it('fields a full side when the club has no goalkeeper at all', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad-nogk'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff-nogk'), seasonYear: 2025 });
    const keeperless = squad.map((player) => (
      player.position === 'GK' ? { ...player, retired: true } : player
    ));

    const lineup = selectLineup({ club, players: keeperless, staff, rng: createRng('lineup-nogk') });

    expect(lineup.starters).toHaveLength(11);
    expect(lineup.starters).toContain(lineup.captainId);
    expect(lineup.starters.some((id) => keeperless.find((player) => player.id === id)?.position === 'GK')).toBe(false);
  });

  it('calls up a U19 goalkeeper when the senior squad has none', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('lineup-squad-u19gk'), seasonYear: 2025 });
    const youth = generateYouthSquad({ club, countries, namePools, rng: createRng('lineup-youth-u19gk'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('lineup-staff-u19gk'), seasonYear: 2025 });
    const keeperless = squad.map((player) => (
      player.position === 'GK' ? { ...player, retired: true } : player
    ));
    const youthKeeperIds = youth.filter((player) => player.position === 'GK').map((player) => player.id);

    const lineup = selectLineup({
      club,
      players: keeperless,
      youthPlayers: youth,
      staff,
      rng: createRng('lineup-u19gk'),
    });

    expect(lineup.starters.some((id) => youthKeeperIds.includes(id))).toBe(true);
  });

  it('calls up a U19 goalkeeper when every senior goalkeeper is injured, even if the youth call-up roll fails', () => {
    const club = makeClub();
    const staff = [makeStaff({ clubId: club.id, preferredFormation: '4-4-2' })];
    const outfield: Position[] = [
      'LB', 'CB', 'CB', 'RB', 'LB', 'CB', 'RB', 'LW', 'LW', 'RW', 'RW',
      'CM', 'CM', 'CM', 'DM', 'DM', 'AM', 'AM', 'ST', 'ST', 'ST', 'CB',
    ];
    const players = [
      ...outfield.map((position, index) => makePlayer({
        id: `player:senior-${index}`, clubId: club.id, position, fitness: 100,
      })),
      makePlayer({
        id: 'player:senior-gk-1', clubId: club.id, position: 'GK', fitness: 100,
        attributes: keeperAttributes, injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 },
      }),
      makePlayer({
        id: 'player:senior-gk-2', clubId: club.id, position: 'GK', fitness: 100,
        attributes: keeperAttributes, injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 },
      }),
    ];
    const youthPlayers = [
      makePlayer({
        id: 'player:youth-gk-1', clubId: club.id, position: 'GK', fitness: 90, attributes: keeperAttributes,
      }),
      makePlayer({
        id: 'player:youth-gk-2', clubId: club.id, position: 'GK', fitness: 90, attributes: keeperAttributes,
      }),
    ];

    const lineup = selectLineup({
      club, players, youthPlayers, staff, formation: '4-4-2', rng: noCallupRng,
    });

    expect(lineup.starters[0]).toBe('player:youth-gk-1');
  });

  it('names a U19 goalkeeper on the bench when only one senior goalkeeper is fit', () => {
    const club = makeClub();
    const staff = [makeStaff({ clubId: club.id, preferredFormation: '4-4-2' })];
    const outfield: Position[] = [
      'LB', 'CB', 'CB', 'RB', 'LB', 'CB', 'RB', 'LW', 'LW', 'RW', 'RW',
      'CM', 'CM', 'CM', 'DM', 'DM', 'AM', 'AM', 'ST', 'ST', 'ST', 'CB',
    ];
    const players = [
      ...outfield.map((position, index) => makePlayer({
        id: `player:senior-${index}`, clubId: club.id, position, fitness: 100,
      })),
      makePlayer({
        id: 'player:senior-gk-1', clubId: club.id, position: 'GK', fitness: 100, attributes: keeperAttributes,
      }),
      makePlayer({
        id: 'player:senior-gk-2', clubId: club.id, position: 'GK', fitness: 100,
        attributes: keeperAttributes, injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 },
      }),
    ];
    const youthPlayers = [
      makePlayer({
        id: 'player:youth-gk-1', clubId: club.id, position: 'GK', fitness: 90, attributes: keeperAttributes,
      }),
    ];

    const lineup = selectLineup({
      club, players, youthPlayers, staff, formation: '4-4-2', rng: noCallupRng,
    });

    expect(lineup.starters[0]).toBe('player:senior-gk-1');
    expect(lineup.bench).toContain('player:youth-gk-1');
  });

  it('calls up a tired U19 goalkeeper rather than field an outfielder in goal', () => {
    const club = makeClub();
    const staff = [makeStaff({ clubId: club.id, preferredFormation: '4-4-2' })];
    const outfield: Position[] = [
      'LB', 'CB', 'CB', 'RB', 'LB', 'CB', 'RB', 'LW', 'LW', 'RW', 'RW',
      'CM', 'CM', 'CM', 'DM', 'DM', 'AM', 'AM', 'ST', 'ST', 'ST', 'CB',
    ];
    const players = [
      ...outfield.map((position, index) => makePlayer({
        id: `player:senior-${index}`, clubId: club.id, position, fitness: 100,
      })),
      makePlayer({
        id: 'player:senior-gk-1', clubId: club.id, position: 'GK', fitness: 100,
        attributes: keeperAttributes, injury: { type: 'Knock', weeksOut: 2, occurredWeek: 1 },
      }),
    ];
    const youthPlayers = [
      makePlayer({
        id: 'player:youth-gk-1', clubId: club.id, position: 'GK', fitness: 40, attributes: keeperAttributes,
      }),
    ];

    const lineup = selectLineup({
      club, players, youthPlayers, staff, formation: '4-4-2', rng: noCallupRng,
    });

    expect(lineup.starters[0]).toBe('player:youth-gk-1');
  });

  it('calls up an available U19 youth player when senior squad is depleted by injury', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('callup-senior'), seasonYear: 2025 });
    const youthSquad = generateYouthSquad({ club, countries, namePools, rng: createRng('callup-youth'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('callup-staff'), seasonYear: 2025 });

    let injuredCount = 0;
    const depletedSenior = squad.map((p) => {
      if (p.position !== 'GK' && injuredCount < 10) {
        injuredCount += 1;
        return { ...p, injury: { type: 'Torn Hamstring', weeksOut: 6, occurredWeek: 1 } };
      }
      return p;
    });

    const lineup = selectLineup({
      club,
      players: depletedSenior,
      youthPlayers: youthSquad,
      staff,
      rng: createRng('callup-test-rng'),
    });

    const matchdaySquadIds = new Set([...lineup.starters, ...lineup.bench]);
    const youthCalledUp = youthSquad.filter((yp) => matchdaySquadIds.has(yp.id));
    expect(youthCalledUp.length).toBeGreaterThanOrEqual(1);
    expect(lineup.bench.length + lineup.starters.length).toBe(18);
  });

  it('records injured and suspended players in lineup.absences without duplicating dual-status players', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('absences-squad'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('absences-staff'), seasonYear: 2025 });
    squad[0] = { ...squad[0], injury: { type: 'Hamstring', weeksOut: 3, occurredWeek: 1 } };
    squad[1] = { ...squad[1], suspensionMatches: 2 };
    squad[2] = { ...squad[2], injury: { type: 'Ankle', weeksOut: 1, occurredWeek: 1 }, suspensionMatches: 1 };
    squad[3] = { ...squad[3], fitness: 10 }; // low fitness only — not injury/suspension

    const lineup = selectLineup({ club, players: squad, staff, rng: createRng('absences-rng') });

    expect(lineup.absences).toBeDefined();
    const ids = lineup.absences!.map((a) => a.playerId);
    expect(ids).toContain(squad[0].id);
    expect(ids).toContain(squad[1].id);
    expect(ids).toContain(squad[2].id);
    expect(ids).not.toContain(squad[3].id);
    expect(new Set(ids).size).toBe(ids.length);

    const injuredEntry = lineup.absences!.find((a) => a.playerId === squad[0].id)!;
    expect(injuredEntry).toEqual({
      playerId: squad[0].id,
      reason: 'injured',
      detail: 'Hamstring · 3w',
    });

    const suspendedEntry = lineup.absences!.find((a) => a.playerId === squad[1].id)!;
    expect(suspendedEntry).toEqual({
      playerId: squad[1].id,
      reason: 'suspended',
      detail: 'Suspended (2m)',
    });

    const bothEntry = lineup.absences!.find((a) => a.playerId === squad[2].id)!;
    expect(bothEntry.reason).toBe('injured');
    expect(bothEntry.detail).toContain('Ankle');
    expect(bothEntry.detail).toContain('Suspended');
  });

  it('uses internationalSuspensionMatches when isInternational is true and ignores club-only bans', () => {
    const squad = generateSquad({ club, countries, namePools, rng: createRng('intl-absences'), seasonYear: 2025 });
    const staff = generateClubStaff({ club, countries, namePools, rng: createRng('intl-staff'), seasonYear: 2025 });
    squad[0] = { ...squad[0], internationalSuspensionMatches: 1 };
    squad[1] = { ...squad[1], suspensionMatches: 2 };

    const lineup = selectLineup({
      club,
      players: squad,
      staff,
      rng: createRng('intl-absences-rng'),
      isInternational: true,
    });

    expect([...lineup.starters, ...lineup.bench]).not.toContain(squad[0].id);
    expect(lineup.absences).toEqual([
      { playerId: squad[0].id, reason: 'suspended', detail: 'Intl ban (1m)' },
    ]);
  });

  it('supports twelve formations with valid 11-slot lineups', () => {
    const formations = Object.keys(FORMATION_SLOTS) as Formation[];
    expect(formations).toHaveLength(12);

    for (const formation of formations) {
      const slots = FORMATION_SLOTS[formation];
      expect(slots).toHaveLength(11);
      expect(slots.filter((slot) => slot === 'GK')).toHaveLength(1);

      const squad = generateSquad({ club, countries, namePools, rng: createRng(`squad-${formation}`), seasonYear: 2025 });
      const staff = [makeStaff({ clubId: club.id, preferredFormation: formation })];
      const lineup = selectLineup({
        club,
        players: squad,
        staff,
        formation,
        rng: createRng(`lineup-${formation}`),
      });
      expect(lineup.starters).toHaveLength(11);
    }
  });
});
