import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import { createNewGame } from '../sim/generation/world';
import { getActivePromotionPairs } from '../sim/season/promotion';
import manifest from './assets-manifest.json';
import { loadClubs, loadCompetitions, loadCountries } from './seedData';

const publicPath = (assetPath: string) => resolve(process.cwd(), 'public', assetPath.replace(/^\//, ''));

const WAVE8 = [
  // UEFA (8)
  { league: 'competition:cro-prva-nl', cup: 'competition:cro-croatian-cup', cupCount: 18 },
  { league: 'competition:nor-obos-ligaen', cup: 'competition:nor-norwegian-cup', cupCount: 20 },
  { league: 'competition:pol-i-liga', cup: 'competition:pol-polish-cup', cupCount: 20 },
  { league: 'competition:ukr-persha-liha', cup: 'competition:ukr-ukrainian-cup', cupCount: 20 },
  { league: 'competition:gre-super-league-2', cup: 'competition:gre-greek-cup', cupCount: 22 },
  { league: 'competition:srb-prva-liga', cup: 'competition:srb-serbian-cup', cupCount: 24 },
  { league: 'competition:cze-fnl', cup: 'competition:cze-czech-cup', cupCount: 24 },
  { league: 'competition:rou-liga-ii', cup: 'competition:rou-cupa-romaniei', cupCount: 24 },
  // CONMEBOL (3 — completes 10/10 CONMEBOL nations)
  { league: 'competition:par-division-intermedia', cup: 'competition:par-copa-paraguay', cupCount: 18 },
  { league: 'competition:ven-segunda-division', cup: 'competition:ven-copa-venezuela', cupCount: 18 },
  { league: 'competition:bol-copa-simon-bolivar', cup: 'competition:bol-copa-bolivia', cupCount: 18 },
  // CONCACAF (5)
  { league: 'competition:can-league1-canada', cup: 'competition:can-canadian-championship', cupCount: 18 },
  { league: 'competition:pan-liga-prom', cup: 'competition:pan-copa-panama', cupCount: 18 },
  { league: 'competition:jam-tier-ii', cup: 'competition:jam-champions-cup', cupCount: 18 },
  { league: 'competition:gua-primera-division', cup: 'competition:gua-copa-guatemala', cupCount: 16 },
  { league: 'competition:slv-segunda-division', cup: 'competition:slv-copa-presidente', cupCount: 16 },
  // AFC (8)
  { league: 'competition:aus-australian-championship', cup: 'competition:aus-australia-cup', cupCount: 20 },
  { league: 'competition:tha-thai-league-2', cup: 'competition:tha-fa-cup', cupCount: 24 },
  { league: 'competition:idn-liga-2', cup: 'competition:idn-piala-indonesia', cupCount: 26 },
  { league: 'competition:uzb-pro-league', cup: 'competition:uzb-uzbekistan-cup', cupCount: 22 },
  { league: 'competition:qat-second-division', cup: 'competition:qat-emir-of-qatar-cup', cupCount: 20 },
  { league: 'competition:uae-first-division', cup: 'competition:uae-presidents-cup', cupCount: 22 },
  { league: 'competition:irq-premier-division', cup: 'competition:irq-iraq-fa-cup', cupCount: 20 },
  { league: 'competition:ind-i-league', cup: 'competition:ind-durand-cup', cupCount: 21 },
  // CAF (7)
  { league: 'competition:tun-ligue-2', cup: 'competition:tun-tunisian-cup', cupCount: 16 },
  { league: 'competition:nga-nnl', cup: 'competition:nga-federation-cup', cupCount: 20 },
  { league: 'competition:gha-division-one', cup: 'competition:gha-fa-cup', cupCount: 26 },
  { league: 'competition:sen-ligue-2', cup: 'competition:sen-senegal-fa-cup', cupCount: 20 },
  { league: 'competition:civ-ligue-2', cup: 'competition:civ-coupe-de-cote-divoire', cupCount: 20 },
  { league: 'competition:cmr-elite-two', cup: 'competition:cmr-cameroon-cup', cupCount: 20 },
  { league: 'competition:cod-ligue-2', cup: 'competition:cod-coupe-du-congo', cupCount: 20 },
  // OFC (3)
  { league: 'competition:sol-honiara-league', cup: 'competition:sol-solomon-cup', cupCount: 16 },
  { league: 'competition:ncl-promotion-dhonneur', cup: 'competition:ncl-coupe-de-caledonie', cupCount: 18 },
  { league: 'competition:png-premier-conference', cup: 'competition:png-fa-cup', cupCount: 16 },
] as const;

const REAL_WIKIMEDIA = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;
const FORBIDDEN_LOGO_URL = /(hospital|clinic|stadium|stadion|estadio|flag_of_|600px_|strisce|MediaSearch)/i;

describe('wave 8 second divisions', () => {
  const competitions = loadCompetitions();
  const clubs = loadClubs();
  const countriesById = new Map(loadCountries().map((c) => [c.id, c]));
  const manifestClubs = (manifest as { clubs: Record<string, string> }).clubs;
  const manifestComps = (manifest as { competitions: Record<string, string> }).competitions;

  it('adds 34 eight-club second divisions spanning all 6 confederations', () => {
    expect(WAVE8).toHaveLength(34);
    const confederations = new Set<string>();
    for (const { league } of WAVE8) {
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
    expect([...confederations].sort()).toEqual(['AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC', 'UEFA']);
  });

  it('matches every domestic cup teamCount to total Tier 1 + Tier 2 clubs in that country', () => {
    for (const { league, cup, cupCount } of WAVE8) {
      const comp = competitions.find((c) => c.id === league)!;
      const cupComp = competitions.find((c) => c.id === cup);
      expect(cupComp, cup).toBeDefined();
      expect(cupComp!.teamCount, cup).toBe(cupCount);
      const countryClubs = clubs.filter((c) => c.countryId === comp.countryId);
      expect(countryClubs.length, cup).toBe(cupCount);
    }
  });

  it('uses verified Wikimedia or national federation crests, never generated SVGs or non-logo photos', () => {
    for (const { league } of WAVE8) {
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

  it('enrolls every Wave 8 Tier 2 club into its national domestic cup and promotion pyramid', () => {
    const game = createNewGame('wave8-domestic-cup-check');
    const season = currentSeason(game);
    const promoLowerIds = new Set(getActivePromotionPairs(game, season).map((p) => p.lowerCompetitionId));

    for (const { league, cup, cupCount } of WAVE8) {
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
