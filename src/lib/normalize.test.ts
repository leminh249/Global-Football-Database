import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize';

describe('normalizeText', () => {
  it('lowercases, strips diacritics, and trims', () => {
    expect(normalizeText('  Kylian Mbappé ')).toBe('kylian mbappe');
    expect(normalizeText('Bayern München')).toBe('bayern munchen');
    expect(normalizeText('Álvarez')).toBe('alvarez');
  });

  it('compares differently accented spellings equally', () => {
    expect(normalizeText('Álvarez')).toBe(normalizeText('Alvarez'));
    expect(normalizeText('Müller')).toBe(normalizeText('Muller'));
  });
});
