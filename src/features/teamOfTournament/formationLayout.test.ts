import { describe, expect, it } from 'vitest';
import { FORMATION_SLOTS } from '../../domain/constants';
import type { Formation, TournamentXIEntry } from '../../domain/types';
import {
  assignPlayersToFormation,
  FORMATION_LAYOUTS,
  parseTournamentDetail,
} from './formationLayout';

const ALL_FORMATIONS = Object.keys(FORMATION_SLOTS) as Formation[];

describe('FORMATION_LAYOUTS', () => {
  it('defines a matching 11-slot layout for every formation in FORMATION_SLOTS', () => {
    expect(Object.keys(FORMATION_LAYOUTS).sort()).toEqual([...ALL_FORMATIONS].sort());

    for (const formation of ALL_FORMATIONS) {
      const layout = FORMATION_LAYOUTS[formation];
      expect(layout).toHaveLength(11);
      expect(layout.map((slot) => slot.position)).toEqual(FORMATION_SLOTS[formation]);
    }
  });

  it('keeps every slot inside safe pitch bounds with non-overlapping spacing', () => {
    for (const formation of ALL_FORMATIONS) {
      const layout = FORMATION_LAYOUTS[formation];

      for (const slot of layout) {
        expect(slot.x).toBeGreaterThanOrEqual(12);
        expect(slot.x).toBeLessThanOrEqual(88);
        expect(slot.y).toBeGreaterThanOrEqual(12);
        expect(slot.y).toBeLessThanOrEqual(91);
      }

      for (let i = 0; i < layout.length; i += 1) {
        for (let j = i + 1; j < layout.length; j += 1) {
          const dx = layout[i].x - layout[j].x;
          const dy = layout[i].y - layout[j].y;
          const distance = Math.hypot(dx, dy);
          expect(
            distance,
            `${formation} slots ${i} (${layout[i].position}) and ${j} (${layout[j].position}) overlap`,
          ).toBeGreaterThanOrEqual(16);
        }
      }
    }
  });
});

describe('assignPlayersToFormation', () => {
  it('places a full 11-player XI directly into the formation coordinates', () => {
    const entries: TournamentXIEntry[] = FORMATION_SLOTS['4-2-3-1'].map((position, index) => ({
      playerId: `player:${index}`,
      position,
      score: 7.8,
      detail: '7.80 avg rating · 1 goals · 2 assists',
    }));

    const positioned = assignPlayersToFormation('4-2-3-1', entries);
    expect(positioned).toHaveLength(11);
    expect(positioned.map((item) => item.slot.position)).toEqual(FORMATION_SLOTS['4-2-3-1']);
    expect(positioned[0].slot).toEqual(FORMATION_LAYOUTS['4-2-3-1'][0]);
    expect(positioned[10].slot).toEqual(FORMATION_LAYOUTS['4-2-3-1'][10]);
  });

  it('places a partial snapshot player into a matching position slot instead of GK', () => {
    const positioned = assignPlayersToFormation('4-4-2', [
      { playerId: 'player:st', position: 'ST', score: 8.1, detail: '8.10 avg rating' },
    ]);

    expect(positioned).toHaveLength(1);
    expect(positioned[0].slot.position).toBe('ST');
    expect(positioned[0].slot.y).toBeLessThan(30);
  });

  it('falls back to the next unused slot when an entry position is not in the formation', () => {
    const positioned = assignPlayersToFormation('4-3-3', [
      { playerId: 'player:am', position: 'AM', score: 7.5, detail: '7.50 avg rating' },
    ]);

    expect(positioned).toHaveLength(1);
    expect(positioned[0].slotIndex).toBe(0);
  });
});

describe('parseTournamentDetail', () => {
  it('extracts goals and assists from standard Team of the Tournament detail text', () => {
    expect(parseTournamentDetail('8.42 avg rating · 14 goals · 7 assists')).toEqual({
      goals: 14,
      assists: 7,
    });
    expect(parseTournamentDetail('7.90 avg rating · 1 goal · 0 assists')).toEqual({
      goals: 1,
      assists: 0,
    });
  });

  it('returns null fields when goals or assists are absent', () => {
    expect(parseTournamentDetail('7.90 avg rating')).toEqual({
      goals: null,
      assists: null,
    });
  });
});
