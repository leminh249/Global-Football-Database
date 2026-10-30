import { describe, expect, it } from 'vitest';
import { getClubLogoSrc, getCompetitionLogoSrc, getFlagUrl } from './assets';

describe('asset URLs', () => {
  it('builds flagcdn URLs', () => {
    expect(getFlagUrl('gb-eng')).toBe('https://flagcdn.com/w80/gb-eng.png');
    expect(getFlagUrl('bra', 40)).toBe('https://flagcdn.com/w40/bra.png');
  });

  it('returns local logos or null', () => {
    expect(getClubLogoSrc({ logo: '/assets/clubs/eng-arsenal.png' })).toBe('/assets/clubs/eng-arsenal.png');
    expect(getClubLogoSrc({ logo: null })).toBeNull();
    expect(getCompetitionLogoSrc({ logo: null })).toBeNull();
  });
});
