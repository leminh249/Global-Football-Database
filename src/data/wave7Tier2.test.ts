import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './assets-manifest.json';
import { loadClubs, loadCompetitions } from './seedData';

const publicPath = (assetPath: string) => resolve(process.cwd(), 'public', assetPath.replace(/^\//, ''));

const WAVE7 = [
  { league: 'competition:aut-2-liga', cup: 'competition:aut-austrian-cup', cupCount: 20 },
  { league: 'competition:swe-superettan', cup: 'competition:swe-svenska-cupen', cupCount: 20 },
  { league: 'competition:ecu-serie-b', cup: 'competition:ecu-copa-ecuador', cupCount: 20 },
  { league: 'competition:per-liga-2', cup: 'competition:per-copa-bicentenario', cupCount: 20 },
  { league: 'competition:crc-segunda-division', cup: 'competition:crc-torneo-de-copa', cupCount: 20 },
  { league: 'competition:hon-liga-de-ascenso', cup: 'competition:hon-copa-presidente', cupCount: 18 },
  { league: 'competition:chn-league-one', cup: 'competition:chn-fa-cup', cupCount: 16 },
  { league: 'competition:irn-azadegan-league', cup: 'competition:irn-hazfi-cup', cupCount: 20 },
  { league: 'competition:rsa-first-division', cup: 'competition:rsa-nedbank-cup', cupCount: 20 },
  { league: 'competition:alg-ligue-2', cup: 'competition:alg-algerian-cup', cupCount: 20 },
  { league: 'competition:tah-ligue-2', cup: 'competition:tah-tahiti-cup', cupCount: 16 },
  { league: 'competition:fij-second-division', cup: 'competition:fij-fiji-fact', cupCount: 20 },
] as const;

const REAL_WIKIMEDIA = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;

describe('wave 7 second divisions', () => {
  const competitions = loadCompetitions();
  const clubs = loadClubs();
  const manifestClubs = (manifest as { clubs: Record<string, string> }).clubs;
  const manifestComps = (manifest as { competitions: Record<string, string> }).competitions;

  it('adds one eight-club second division in every confederation', () => {
    expect(WAVE7).toHaveLength(12);
    for (const { league } of WAVE7) {
      const comp = competitions.find((c) => c.id === league);
      expect(comp, league).toBeDefined();
      expect(comp!.tier, league).toBe(2);
      expect(comp!.teamCount, league).toBe(8);
      expect(clubs.filter((c) => c.competitionId === league), league).toHaveLength(8);
    }
  });

  it('expands each domestic cup by exactly eight clubs', () => {
    for (const { cup, cupCount } of WAVE7) {
      expect(competitions.find((c) => c.id === cup)!.teamCount, cup).toBe(cupCount);
    }
  });

  it('uses real Wikimedia logos for every new league and club, never generated placeholders', () => {
    for (const { league } of WAVE7) {
      const comp = competitions.find((c) => c.id === league)!;
      expect(comp.logo, league).toMatch(/^\/assets\/competitions\/[a-z0-9-]+\.(svg|png|jpg|jpeg|webp)$/);
      expect(manifestComps[comp.logo!], league).toMatch(REAL_WIKIMEDIA);
      const file = publicPath(comp.logo!);
      expect(existsSync(file), league).toBe(true);
      expect(statSync(file).size, league).toBeGreaterThan(100);
      expect(readFileSync(file).toString('latin1'), league).not.toContain('shieldGrad_');

      const leagueClubs = clubs.filter((c) => c.competitionId === league);
      expect(new Set(leagueClubs.map((c) => c.logo)).size, league).toBe(8);
      for (const club of leagueClubs) {
        expect(manifestClubs[club.logo!], club.id).toMatch(REAL_WIKIMEDIA);
        expect(manifestClubs[club.logo!], club.id).not.toContain('MediaSearch');
      }
    }
  });
});
