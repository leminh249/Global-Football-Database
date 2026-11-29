import type { CountryId, Formation, Position } from './types';

export const SQUAD_SIZE = 26;
export const STARTING_XI = 11;
export const BENCH_SIZE = 7;
export const MAX_SUBSTITUTIONS = 5;
export const SEASON_WEEKS = 34;
export const INTERNATIONAL_BREAK_WEEKS = [4, 8, 14, 25] as const;
export const MIN_NT_SQUAD = 21;
export const U20_NT_SQUAD = 21;
export const U20_MIN_GK = 3;
export const STANDARD_NT_SQUAD = 23;
export const MAJOR_NT_SQUAD = 26;
export const MIDSEASON_WINDOW_WEEKS = [18, 19, 20, 21] as const;
export const OFFSEASON_WEEKS = 8;
export const PROMOTION_RELEGATION_COUNT = 3;
export const CONTINENTAL_TEAM_COUNT = 36;
export const CONTINENTAL_MATCHES = 8;

// Sanctioned nations keep their league, domestic cups, FIFA ranking and
// friendlies, but cannot enter UEFA club cups or the World Cup / Euro.
export const SANCTIONED_COUNTRIES = new Set<CountryId>(['country:rus']);

export const SQUAD_POSITION_QUOTA: Record<'GK' | 'DEF' | 'MID' | 'FWD', number> = {
  GK: 3, DEF: 8, MID: 8, FWD: 7,
};

export const POSITION_GROUP: Record<Position, 'GK' | 'DEF' | 'MID' | 'FWD'> = {
  GK: 'GK',
  CB: 'DEF', LB: 'DEF', RB: 'DEF',
  DM: 'MID', CM: 'MID', AM: 'MID',
  LW: 'FWD', RW: 'FWD', ST: 'FWD',
};

export const POSITION_GROUP_ORDER = ['GK', 'DEF', 'MID', 'FWD'] as const;

export const FORMATION_SLOTS: Record<Formation, Position[]> = {
  '4-3-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'ST', 'RW'],
  '4-2-3-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'DM', 'LW', 'AM', 'RW', 'ST'],
  '4-4-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST', 'ST'],
  '3-5-2': ['GK', 'CB', 'CB', 'CB', 'LW', 'CM', 'CM', 'CM', 'RW', 'ST', 'ST'],
  '5-3-2': ['GK', 'LB', 'CB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'ST', 'ST'],
  '4-1-4-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'LW', 'CM', 'CM', 'RW', 'ST'],
  '4-5-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'CM', 'RW', 'ST'],
  '4-4-1-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'AM', 'ST'],
  '4-3-2-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'AM', 'ST'],
  '4-2-1-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'DM', 'AM', 'LW', 'ST', 'RW'],
  '4-3-1-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'AM', 'ST', 'ST'],
  '5-4-1': ['GK', 'LB', 'CB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST'],
};
