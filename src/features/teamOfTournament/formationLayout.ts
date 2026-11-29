import { FORMATION_SLOTS } from '../../domain/constants';
import type { Formation, GameState, Position, TournamentXIEntry } from '../../domain/types';

/** Older snapshots have no clubId; recover the club from that season's history, never the current club. */
export function seasonClubIdFor(game: GameState, entry: TournamentXIEntry, seasonId: string): string | undefined {
  if (entry.clubId) return entry.clubId;
  const history = game.players[entry.playerId]?.clubHistory.filter((row) => row.seasonId === seasonId) ?? [];
  return [...history].sort((a, b) => b.appearances - a.appearances || a.clubId.localeCompare(b.clubId))[0]?.clubId;
}

export interface PitchSlot {
  position: Position;
  /** Horizontal percentage across the pitch (0 = left touchline, 100 = right touchline). */
  x: number;
  /** Vertical percentage down the pitch (0 = attacking goal line, 100 = own goal line). */
  y: number;
}

export interface PositionedXIPlayer {
  entry: TournamentXIEntry;
  slot: PitchSlot;
  slotIndex: number;
}

export interface ParsedTournamentDetail {
  goals: number | null;
  assists: number | null;
}

const GOALS_PATTERN = /(\d+)\s+goals?\b/i;
const ASSISTS_PATTERN = /(\d+)\s+assists?\b/i;

export const POSITION_FULL_LABELS: Record<Position, string> = {
  GK: 'Goalkeeper',
  LB: 'Left Back',
  CB: 'Center Back',
  RB: 'Right Back',
  DM: 'Defensive Midfielder',
  CM: 'Central Midfielder',
  AM: 'Attacking Midfielder',
  LW: 'Left Winger',
  RW: 'Right Winger',
  ST: 'Striker',
};

/**
 * Pitch coordinates for every formation in `FORMATION_SLOTS`.
 * Slot order matches `FORMATION_SLOTS[formation]` 1-to-1 so full XIs map cleanly,
 * with wing-backs and wide midfielders gently staggered for authentic shape and zero overlap.
 */
export const FORMATION_LAYOUTS: Record<Formation, readonly PitchSlot[]> = {
  '4-3-3': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 68 },
    { position: 'CB', x: 38, y: 72 },
    { position: 'CB', x: 62, y: 72 },
    { position: 'RB', x: 85, y: 68 },
    { position: 'CM', x: 24, y: 47 },
    { position: 'CM', x: 50, y: 50 },
    { position: 'CM', x: 76, y: 47 },
    { position: 'LW', x: 18, y: 22 },
    { position: 'ST', x: 50, y: 15 },
    { position: 'RW', x: 82, y: 22 },
  ],
  '4-2-3-1': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 70 },
    { position: 'CB', x: 38, y: 74 },
    { position: 'CB', x: 62, y: 74 },
    { position: 'RB', x: 85, y: 70 },
    { position: 'DM', x: 35, y: 55 },
    { position: 'DM', x: 65, y: 55 },
    { position: 'LW', x: 18, y: 34 },
    { position: 'AM', x: 50, y: 36 },
    { position: 'RW', x: 82, y: 34 },
    { position: 'ST', x: 50, y: 14 },
  ],
  '4-4-2': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 68 },
    { position: 'CB', x: 38, y: 72 },
    { position: 'CB', x: 62, y: 72 },
    { position: 'RB', x: 85, y: 68 },
    { position: 'LW', x: 15, y: 44 },
    { position: 'CM', x: 38, y: 48 },
    { position: 'CM', x: 62, y: 48 },
    { position: 'RW', x: 85, y: 44 },
    { position: 'ST', x: 36, y: 18 },
    { position: 'ST', x: 64, y: 18 },
  ],
  '3-5-2': [
    { position: 'GK', x: 50, y: 90 },
    { position: 'CB', x: 24, y: 71 },
    { position: 'CB', x: 50, y: 72 },
    { position: 'CB', x: 76, y: 71 },
    { position: 'LW', x: 15, y: 38 },
    { position: 'CM', x: 30, y: 51 },
    { position: 'CM', x: 50, y: 46 },
    { position: 'CM', x: 70, y: 51 },
    { position: 'RW', x: 85, y: 38 },
    { position: 'ST', x: 36, y: 18 },
    { position: 'ST', x: 64, y: 18 },
  ],
  '5-3-2': [
    { position: 'GK', x: 50, y: 90 },
    { position: 'LB', x: 15, y: 58 },
    { position: 'CB', x: 30, y: 71 },
    { position: 'CB', x: 50, y: 72 },
    { position: 'CB', x: 70, y: 71 },
    { position: 'RB', x: 85, y: 58 },
    { position: 'CM', x: 25, y: 43 },
    { position: 'CM', x: 50, y: 46 },
    { position: 'CM', x: 75, y: 43 },
    { position: 'ST', x: 36, y: 17 },
    { position: 'ST', x: 64, y: 17 },
  ],
  '4-1-4-1': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 70 },
    { position: 'CB', x: 38, y: 74 },
    { position: 'CB', x: 62, y: 74 },
    { position: 'RB', x: 85, y: 70 },
    { position: 'DM', x: 50, y: 56 },
    { position: 'LW', x: 15, y: 34 },
    { position: 'CM', x: 38, y: 37 },
    { position: 'CM', x: 62, y: 37 },
    { position: 'RW', x: 85, y: 34 },
    { position: 'ST', x: 50, y: 14 },
  ],
  '4-5-1': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 69 },
    { position: 'CB', x: 38, y: 73 },
    { position: 'CB', x: 62, y: 73 },
    { position: 'RB', x: 85, y: 69 },
    { position: 'LW', x: 15, y: 38 },
    { position: 'CM', x: 30, y: 51 },
    { position: 'CM', x: 50, y: 46 },
    { position: 'CM', x: 70, y: 51 },
    { position: 'RW', x: 85, y: 38 },
    { position: 'ST', x: 50, y: 15 },
  ],
  '4-4-1-1': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 70 },
    { position: 'CB', x: 38, y: 74 },
    { position: 'CB', x: 62, y: 74 },
    { position: 'RB', x: 85, y: 70 },
    { position: 'LW', x: 15, y: 48 },
    { position: 'CM', x: 38, y: 52 },
    { position: 'CM', x: 62, y: 52 },
    { position: 'RW', x: 85, y: 48 },
    { position: 'AM', x: 50, y: 32 },
    { position: 'ST', x: 50, y: 13 },
  ],
  '4-3-2-1': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 70 },
    { position: 'CB', x: 38, y: 74 },
    { position: 'CB', x: 62, y: 74 },
    { position: 'RB', x: 85, y: 70 },
    { position: 'CM', x: 24, y: 52 },
    { position: 'CM', x: 50, y: 55 },
    { position: 'CM', x: 76, y: 52 },
    { position: 'LW', x: 33, y: 33 },
    { position: 'AM', x: 67, y: 33 },
    { position: 'ST', x: 50, y: 14 },
  ],
  '4-2-1-3': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 71 },
    { position: 'CB', x: 38, y: 74 },
    { position: 'CB', x: 62, y: 74 },
    { position: 'RB', x: 85, y: 71 },
    { position: 'DM', x: 35, y: 56 },
    { position: 'DM', x: 65, y: 56 },
    { position: 'AM', x: 50, y: 39 },
    { position: 'LW', x: 18, y: 22 },
    { position: 'ST', x: 50, y: 14 },
    { position: 'RW', x: 82, y: 22 },
  ],
  '4-3-1-2': [
    { position: 'GK', x: 50, y: 89 },
    { position: 'LB', x: 15, y: 71 },
    { position: 'CB', x: 38, y: 74 },
    { position: 'CB', x: 62, y: 74 },
    { position: 'RB', x: 85, y: 71 },
    { position: 'DM', x: 50, y: 58 },
    { position: 'CM', x: 26, y: 48 },
    { position: 'CM', x: 74, y: 48 },
    { position: 'AM', x: 50, y: 35 },
    { position: 'ST', x: 35, y: 16 },
    { position: 'ST', x: 65, y: 16 },
  ],
  '5-4-1': [
    { position: 'GK', x: 50, y: 90 },
    { position: 'LB', x: 15, y: 58 },
    { position: 'CB', x: 30, y: 71 },
    { position: 'CB', x: 50, y: 72 },
    { position: 'CB', x: 70, y: 71 },
    { position: 'RB', x: 85, y: 58 },
    { position: 'LW', x: 15, y: 36 },
    { position: 'CM', x: 38, y: 42 },
    { position: 'CM', x: 62, y: 42 },
    { position: 'RW', x: 85, y: 36 },
    { position: 'ST', x: 50, y: 15 },
  ],
};

export function getFormationLayout(formation: Formation): readonly PitchSlot[] {
  return FORMATION_LAYOUTS[formation] ?? FORMATION_LAYOUTS['4-3-3'];
}

export function assignPlayersToFormation(
  formation: Formation,
  entries: readonly TournamentXIEntry[],
): PositionedXIPlayer[] {
  const slots = getFormationLayout(formation);
  const used = new Set<number>();
  const positioned: PositionedXIPlayer[] = [];

  for (const entry of entries) {
    let slotIndex = slots.findIndex((slot, index) => !used.has(index) && slot.position === entry.position);
    if (slotIndex === -1) {
      slotIndex = slots.findIndex((_, index) => !used.has(index));
    }
    if (slotIndex === -1) break;
    used.add(slotIndex);
    positioned.push({
      entry,
      slot: slots[slotIndex],
      slotIndex,
    });
  }

  return positioned;
}

export function parseTournamentDetail(detail: string): ParsedTournamentDetail {
  const goalsMatch = GOALS_PATTERN.exec(detail);
  const assistsMatch = ASSISTS_PATTERN.exec(detail);
  return {
    goals: goalsMatch ? Number.parseInt(goalsMatch[1], 10) : null,
    assists: assistsMatch ? Number.parseInt(assistsMatch[1], 10) : null,
  };
}

export function isValidFormation(value: string): value is Formation {
  return value in FORMATION_SLOTS;
}
