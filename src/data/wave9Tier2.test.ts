import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import { createNewGame } from '../sim/generation/world';
import { getActivePromotionPairs } from '../sim/season/promotion';
import manifest from './assets-manifest.json';
import { loadClubs, loadCompetitions, loadCountries } from './seedData';

const publicPath = (assetPath: string) => resolve(process.cwd(), 'public', assetPath.replace(/^\//, ''));

const WAVE9 = [
  // UEFA (10)
  { league: 'competition:rus-first-league', cup: 'competition:rus-russian-cup', cupCount: 22 },
  { league: 'competition:hun-nb-ii', cup: 'competition:hun-magyar-kupa', cupCount: 16 },
  { league: 'competition:svk-2-liga', cup: 'competition:svk-slovak-cup', cupCount: 16 },
  { league: 'competition:svn-2-snl', cup: 'competition:svn-slovenian-cup', cupCount: 16 },
  { league: 'competition:irl-first-division', cup: 'competition:irl-fai-cup', cupCount: 16 },
  { league: 'competition:bih-first-league', cup: 'competition:bih-bosnian-cup', cupCount: 16 },
  { league: 'competition:fin-ykkosliiga', cup: 'competition:fin-finnish-cup', cupCount: 16 },
  { league: 'competition:isl-1-deild', cup: 'competition:isl-icelandic-cup', cupCount: 16 },
  { league: 'competition:isr-liga-leumit', cup: 'competition:isr-state-cup', cupCount: 22 },
  { league: 'competition:bul-second-league', cup: 'competition:bul-bulgarian-cup', cupCount: 22 },
  // CONCACAF (5)
  { league: 'competition:tri-tier-2', cup: 'competition:tri-fa-trophy', cupCount: 16 },
  { league: 'competition:hai-ligue-2', cup: 'competition:hai-coupe-dhaiti', cupCount: 18 },
  { league: 'competition:cuw-sekshon-amatur', cup: 'competition:cuw-kopa-antiano', cupCount: 16 },
  { league: 'competition:sur-tweede-divisie', cup: 'competition:sur-cup', cupCount: 16 },
  { league: 'competition:nca-segunda-division', cup: 'competition:nca-copa', cupCount: 16 },
  // AFC (9)
  { league: 'competition:mas-a1-league', cup: 'competition:mas-fa-cup', cupCount: 22 },
  { league: 'competition:jor-first-division', cup: 'competition:jor-jordan-fa-cup', cupCount: 20 },
  { league: 'competition:oma-first-division', cup: 'competition:oma-sultan-qaboos-cup', cupCount: 18 },
  { league: 'competition:bhr-second-division', cup: 'competition:bhr-kings-cup', cupCount: 16 },
  { league: 'competition:ban-bcl', cup: 'competition:ban-federation-cup', cupCount: 21 },
  { league: 'competition:lbn-second-division', cup: 'competition:lbn-fa-cup', cupCount: 16 },
  { league: 'competition:syr-first-division', cup: 'competition:syr-cup', cupCount: 16 },
  { league: 'competition:hkg-first-division', cup: 'competition:hkg-fa-cup', cupCount: 19 },
  { league: 'competition:tjk-first-league', cup: 'competition:tjk-cup', cupCount: 16 },
  // CAF (8)
  { league: 'competition:mli-ligue-2', cup: 'competition:mli-malian-cup', cupCount: 18 },
  { league: 'competition:zam-division-one', cup: 'competition:zam-zambia-cup', cupCount: 16 },
  { league: 'competition:ken-nsl', cup: 'competition:ken-fkf-cup', cupCount: 26 },
  { league: 'competition:tan-championship', cup: 'competition:tan-fa-cup', cupCount: 16 },
  { league: 'competition:uga-big-league', cup: 'competition:uga-uganda-cup', cupCount: 16 },
  { league: 'competition:ang-segundona', cup: 'competition:ang-taca-de-angola', cupCount: 16 },
  { league: 'competition:bfa-ligue-2', cup: 'competition:bfa-coupe-du-faso', cupCount: 16 },
  { league: 'competition:gui-ligue-2', cup: 'competition:gui-coupe-nationale', cupCount: 16 },
  // OFC (2)
  { league: 'competition:van-first-division', cup: 'competition:van-fa-cup', cupCount: 16 },
  { league: 'competition:sam-first-division', cup: 'competition:sam-cup', cupCount: 16 },
] as const;

const REAL_WIKIMEDIA = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;
const FORBIDDEN_LOGO_URL = /(hospital|clinic|stadium|stadion|estadio|flag_of_|600px_|strisce|MediaSearch)/i;

describe('wave 9 second divisions', () => {
  const competitions = loadCompetitions();
  const clubs = loadClubs();
  const countriesById = new Map(loadCountries().map((c) => [c.id, c]));
  const manifestClubs = (manifest as { clubs: Record<string, string> }).clubs;
  const manifestComps = (manifest as { competitions: Record<string, string> }).competitions;

  it('adds 34 eight-club second divisions spanning UEFA, CONCACAF, AFC, CAF, and OFC', () => {
    expect(WAVE9).toHaveLength(34);
    const confederations = new Set<string>();
    for (const { league } of WAVE9) {
      const comp = competitions.find((c) => c.id === league);
      expect(comp, league).toBeDefined();
      expect(comp!.tier, league).toBe(2);
      expect(comp!.teamCount, league).toBe(8);
      const leagueClubs = clubs.filter((c) => c.competitionId === league);
      expect(leagueClubs, league).toHaveLength(8);
      for (const club of leagueClubs) {
        expect(club.tier, club.id).toBe(2);
        expect(club.countryId, club.id).toBe(comp!.countryId);
      }
      confederations.add(countriesById.get(comp!.countryId!)!.confederation);
    }
    expect([...confederations].sort()).toEqual(['AFC', 'CAF', 'CONCACAF', 'OFC', 'UEFA']);
  });

  it('matches every domestic cup teamCount to total Tier 1 + Tier 2 clubs in that country', () => {
    for (const { league, cup, cupCount } of WAVE9) {
      const comp = competitions.find((c) => c.id === league)!;
      const cupComp = competitions.find((c) => c.id === cup);
      expect(cupComp, cup).toBeDefined();
      expect(cupComp!.teamCount, cup).toBe(cupCount);
      const countryClubs = clubs.filter((c) => c.countryId === comp.countryId);
      expect(countryClubs.length, cup).toBe(cupCount);
    }
  });

  it('uses verified Wikimedia or national federation crests, never generated SVGs or non-logo photos', () => {
    for (const { league } of WAVE9) {
      const comp = competitions.find((c) => c.id === league)!;
      expect(comp.logo, league).toMatch(/^\/assets\/competitions\/[a-z0-9-]+\.(svg|png|jpg|jpeg|webp)$/);
      expect(manifestComps[comp.logo!], league).toMatch(REAL_WIKIMEDIA);
      expect(manifestComps[comp.logo!], league).not.toMatch(FORBIDDEN_LOGO_URL);
      const file = publicPath(comp.logo!);
      expect(existsSync(file), league).toBe(true);
      expect(statSync(file).size, league).toBeGreaterThan(100);
      const compContent = readFileSync(file).toString('latin1');
      expect(compContent, league).not.toContain('shieldGrad_');
      expect(compContent, league).not.toContain('compGrad_');

      const leagueClubs = clubs.filter((c) => c.competitionId === league);
      expect(new Set(leagueClubs.map((c) => c.logo)).size, league).toBe(8);
      for (const club of leagueClubs) {
        const clubUrl = manifestClubs[club.logo!];
        expect(clubUrl, club.id).toMatch(REAL_WIKIMEDIA);
        expect(clubUrl, club.id).not.toMatch(FORBIDDEN_LOGO_URL);
        const clubFile = publicPath(club.logo!);
        expect(existsSync(clubFile), club.id).toBe(true);
        expect(statSync(clubFile).size, club.id).toBeGreaterThan(100);
        const clubContent = readFileSync(clubFile).toString('latin1');
        expect(clubContent, club.id).not.toContain('shieldGrad_');
        expect(clubContent, club.id).not.toContain('compGrad_');
      }
    }
  });

  it('enrolls every Wave 9 Tier 2 club into its national domestic cup and promotion pyramid', () => {
    const game = createNewGame('wave9-domestic-cup-check');
    const season = currentSeason(game);
    const promoLowerIds = new Set(getActivePromotionPairs(game, season).map((p) => p.lowerCompetitionId));

    for (const { league, cup, cupCount } of WAVE9) {
      const leagueClubIds = Object.values(game.clubs)
        .filter((c) => c.competitionId === league)
        .map((c) => c.id);
      expect(leagueClubIds, league).toHaveLength(8);

      const cupEntrants = new Set(season.competitionClubs[cup] ?? []);
      expect(cupEntrants.size, cup).toBe(cupCount);
      for (const clubId of leagueClubIds) {
        expect(cupEntrants.has(clubId), `${clubId} missing from ${cup}`).toBe(true);
      }

      expect(promoLowerIds.has(league), `${league} missing active promotion/relegation pair`).toBe(true);
    }
  }, 60_000);
});
