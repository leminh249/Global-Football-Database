import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../data/assets-manifest.json';
import { loadCompetitions } from '../data/seedData';
import { getClubLogoSrc, getCompetitionLogoSrc, getFlagUrl } from './assets';

describe('asset URLs', () => {
  it('builds flagcdn URLs', () => {
    expect(getFlagUrl('gb-eng')).toBe('https://flagcdn.com/w80/gb-eng.png');
    expect(getFlagUrl('bra', 40)).toBe('https://flagcdn.com/w40/bra.png');
  });

  it('serves bundled state variants for Peru (coat of arms) and Chinese Taipei (white field)', () => {
    expect(getFlagUrl('pe')).toBe('/assets/flags/pe-state-flag.svg');
    expect(getFlagUrl('tw')).toBe('/assets/flags/chinese-taipei.svg');
    for (const bundled of ['pe-state-flag.svg', 'chinese-taipei.svg']) {
      const path = resolve('public/assets/flags', bundled);
      expect(existsSync(path), bundled).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(1000);
      expect(readFileSync(path, 'utf8')).toContain('<svg');
    }
  });

  it('returns local logos or null', () => {
    expect(getClubLogoSrc({ logo: '/assets/clubs/eng-arsenal.png' })).toBe('/assets/clubs/eng-arsenal.png');
    expect(getClubLogoSrc({ logo: null })).toBeNull();
    expect(getCompetitionLogoSrc({ logo: null })).toBeNull();
  });

  it('shows the World Cup emblem for saved World Cup and qualification competitions', () => {
    for (const id of ['competition:fifa-world-cup', 'competition:wcq-afc', 'competition:wcq-intercontinental-playoff']) {
      expect(getCompetitionLogoSrc({ id, logo: null })).toBe('/assets/competitions/fifa-world-cup.png');
      expect(getCompetitionLogoSrc({ id, logo: '/assets/competitions/fifa-world-cup.svg' }))
        .toBe('/assets/competitions/fifa-world-cup.png');
      expect(getCompetitionLogoSrc({ id, logo: '/custom-logo.png' })).toBe('/custom-logo.png');
    }
  });

  it('verifies official logos exist for all 666 competitions across 6 confederations', () => {
    const allCompetitions = loadCompetitions();
    expect(allCompetitions).toHaveLength(666);
    expect(new Set(allCompetitions.map((c) => c.logo)).size).toBe(666);

    const manifestCompetitions = (manifest as { competitions: Record<string, string> }).competitions;

    for (const comp of allCompetitions) {
      expect(comp.logo, comp.id).not.toBeNull();
      const assetKey = comp.logo!;
      expect(assetKey, comp.id).toMatch(/^\/assets\/competitions\/[a-z0-9-]+\.(svg|png|jpg|jpeg|webp)$/);
      const filePath = resolve(process.cwd(), 'public', assetKey.replace(/^\//, ''));
      expect(existsSync(filePath), `Missing asset for ${comp.id}: ${filePath}`).toBe(true);
      const size = statSync(filePath).size;
      expect(size, `Empty asset for ${comp.id}`).toBeGreaterThan(100);
      if (assetKey.endsWith('.svg')) {
        const content = readFileSync(filePath, 'utf-8');
        expect(content, comp.id).toContain('<svg');
      }
      expect(manifestCompetitions[assetKey], `Missing manifest entry for ${assetKey}`).toMatch(
        /^https:\/\/(upload\.wikimedia\.org|thumb\.wikimedia\.org|en\.wikipedia\.org|commons\.wikimedia\.org)\//,
      );
      if (comp.id !== 'competition:uefa-super-cup') {
        expect(manifestCompetitions[assetKey], comp.id).not.toContain('UEFA_Super_Cup_logo.svg');
      }
    }
  });
});
