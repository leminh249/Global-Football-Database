import { describe, expect, it } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../../data/seedData';
import { makeFixture } from '../../test/fixtures';
import { createRng, type Rng } from '../rng';
import { generateClubStaff } from '../generation/staff';
import { generateSquad } from '../generation/players';
import { generateReferees } from '../generation/referees';
import { simulateMatch } from './engine';

const clubs = loadClubs();
const arsenal = clubs.find((c) => c.id === 'club:eng-arsenal')!;
const chelsea = clubs.find((c) => c.id === 'club:eng-chelsea')!;
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();
const referees = generateReferees(60, { countries, namePools, rng: createRng('edge-refs') });

function constantRng(value: number): Rng {
  return {
    next: () => value,
    int: (min, max) => Math.floor(value * (max - min + 1)) + min,
    chance: (probability) => value < probability,
    pick: (items) => items[0],
    shuffle: (items) => [...items],
    weighted: (items) => items[0].value,
  };
}

function input(seed: string, rng: Rng) {
  return {
    fixture: makeFixture({ id: `fixture:edge:${seed}`, competitionId: 'competition:eng-premier-league', homeClubId: arsenal.id, awayClubId: chelsea.id }),
    home: {
      club: arsenal,
      players: generateSquad({ club: arsenal, countries, namePools, rng: createRng(`${seed}:h`), seasonYear: 2025 }),
      staff: generateClubStaff({ club: arsenal, countries, namePools, rng: createRng(`${seed}:hs`), seasonYear: 2025 }),
    },
    away: {
      club: chelsea,
      players: generateSquad({ club: chelsea, countries, namePools, rng: createRng(`${seed}:a`), seasonYear: 2025 }),
      staff: generateClubStaff({ club: chelsea, countries, namePools, rng: createRng(`${seed}:as`), seasonYear: 2025 }),
    },
    referee: referees[0],
    rng,
  };
}

describe('simulateMatch edge cases', () => {
  it('survives maximum fouls, cards, injuries, and substitutions', () => {
    const result = simulateMatch(input('chaos', constantRng(0)));
    const { match } = result;
    expect(match.homeLineup.starters).toHaveLength(11);
    expect(match.homeLineup.bench).toHaveLength(7);
    expect(match.awayLineup.starters).toHaveLength(11);
    expect(match.awayLineup.bench).toHaveLength(7);
    expect(match.events.filter((event) => event.type === 'substitution').length).toBeLessThanOrEqual(10);
    expect(match.events.some((event) => event.type === 'red_card' || event.type === 'second_yellow')).toBe(true);
    expect(match.events.some((event) => event.type === 'injury')).toBe(true);
    const subbedOn = match.events.filter((event) => event.type === 'substitution').map((event) => event.relatedPlayerId);
    expect(new Set(subbedOn).size).toBe(subbedOn.length);
    expect(match.stats.home.yellowCards + match.stats.away.yellowCards).toBeGreaterThan(0);
  });

  it('produces a quiet match when every chance check fails', () => {
    const result = simulateMatch(input('quiet', constantRng(0.999)));
    expect(result.match.homeScore).toBe(0);
    expect(result.match.awayScore).toBe(0);
    expect(result.match.events.some((event) => event.type === 'goal')).toBe(false);
  });

  it('fields an outfield player in goal when the club has no goalkeeper', () => {
    const base = input('keeper', constantRng(0));
    const home = {
      ...base.home,
      players: base.home.players.map((player) => (player.position === 'GK' ? { ...player, retired: true } : player)),
    };
    const result = simulateMatch({ ...base, home });
    expect(result.match.homeScore).toBeTypeOf('number');
    expect(result.match.events.some((event) => event.type === 'note' && event.detail === 'Outfield player in goal')).toBe(true);
  });

  it('uses an outfield emergency goalkeeper when the only keeper is sent off', () => {
    const base = input('emergency', constantRng(0));
    const firstKeeper = base.home.players.findIndex((player) => player.position === 'GK');
    const home = {
      ...base.home,
      players: base.home.players.map((player, index) => (
        player.position === 'GK' && index !== firstKeeper ? { ...player, retired: true } : player
      )),
    };
    const result = simulateMatch({ ...base, home });
    expect(result.match.events.some((event) => event.type === 'note' && event.detail === 'Outfield player in goal')).toBe(true);
  });
});
