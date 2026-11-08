import type { CountryId, Formation, Position } from './types';

export const SQUAD_SIZE = 26;
export const STARTING_XI = 11;
export const BENCH_SIZE = 7;
export const MAX_SUBSTITUTIONS = 5;
export const SEASON_WEEKS = 34;
export const MIDSEASON_WINDOW_WEEKS = [18, 19, 20, 21] as const;
export const OFFSEASON_WEEKS = 8;
export const PROMOTION_RELEGATION_COUNT = 3;
export const CONTINENTAL_TEAM_COUNT = 36;
export const CONTINENTAL_MATCHES = 8;

export const SQUAD_POSITION_QUOTA: Record<'GK' | 'DEF' | 'MID' | 'FWD', number> = {
  GK: 3, DEF: 8, MID: 8, FWD: 7,
};

export const POSITION_GROUP: Record<Position, 'GK' | 'DEF' | 'MID' | 'FWD'> = {
  GK: 'GK',
  CB: 'DEF', LB: 'DEF', RB: 'DEF',
  DM: 'MID', CM: 'MID', AM: 'MID',
  LW: 'FWD', RW: 'FWD', ST: 'FWD',
};

export const FORMATION_SLOTS: Record<Formation, Position[]> = {
  '4-3-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'ST', 'RW'],
  '4-2-3-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'DM', 'LW', 'AM', 'RW', 'ST'],
  '4-4-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'LW', 'CM', 'CM', 'RW', 'ST', 'ST'],
  '3-5-2': ['GK', 'CB', 'CB', 'CB', 'LW', 'CM', 'CM', 'CM', 'RW', 'ST', 'ST'],
  '5-3-2': ['GK', 'LB', 'CB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'ST', 'ST'],
  '4-1-4-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'LW', 'CM', 'CM', 'RW', 'ST'],
};

export const FOOTBALL_POWERS: CountryId[] = [
  'country:fra', 'country:esp', 'country:ita', 'country:ger', 'country:eng',
  'country:por', 'country:ned', 'country:bel', 'country:cro', 'country:nor',
  'country:den', 'country:swe', 'country:bra', 'country:arg', 'country:uru',
  'country:col', 'country:chi', 'country:mex', 'country:usa', 'country:jpn',
  'country:kor', 'country:sen', 'country:civ', 'country:mar', 'country:nga',
  'country:gha', 'country:cmr', 'country:egy', 'country:alg', 'country:sui',
  'country:sco', 'country:tur', 'country:crc', 'country:ksa', 'country:aus',
  'country:vie', 'country:rsa', 'country:nzl', 'country:fij',
];
