import { describe, expect, it } from 'vitest';
import { isRealFootballName } from './realFootballNames';

describe('real football name matching', () => {
  it.each([
    'Ritsu Doan', 'Ritsu Dōan', '  RITSU  DOAN ',
    'Vanja Milinković-Savić', 'Vanja Milinkovic Savic', 'Vanja Milinkovic–Savic',
    'Pep Guardiola', 'José Mourinho', 'Michael Oliver', 'Pierluigi Collina',
  ])('recognizes %s', (name) => {
    expect(isRealFootballName(name)).toBe(true);
  });

  it.each(['Ritsu FictionalFamily', 'FictionalGiven Doan', 'FictionalGiven FictionalFamily'])(
    'allows fictional combinations: %s', (name) => {
      expect(isRealFootballName(name)).toBe(false);
    },
  );
});
