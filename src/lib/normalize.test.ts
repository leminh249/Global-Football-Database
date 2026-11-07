import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize';

describe('normalizeText', () => {
  it('lowercases and strips diacritics', () => {
    expect(normalizeText('Kylian Mbappé')).toBe('kylian mbappe');
    expect(normalizeText('Bayern München')).toBe('bayern munchen');
    expect(normalizeText('Álvarez')).toBe('alvarez');
  });
});
