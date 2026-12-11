import { describe, expect, it } from 'vitest';
import {
  filterCompetitions,
  getCompetitionConfederation,
  matchesCategory,
} from './competitionFilters';
import type { CompetitionCategory } from './competitionFilters';
import { makeCompetition, makeCountry } from '../../test/fixtures';

describe('competitionFilters', () => {
  const eng = makeCountry({ id: 'country:eng', name: 'England', confederation: 'UEFA' });
  const esp = makeCountry({ id: 'country:esp', name: 'Spain', confederation: 'UEFA' });
  const bra = makeCountry({ id: 'country:bra', name: 'Brazil', confederation: 'CONMEBOL' });
  const vnm = makeCountry({ id: 'country:vnm', name: 'Vietnam', confederation: 'AFC' });
  const countries = {
    [eng.id]: eng,
    [esp.id]: esp,
    [bra.id]: bra,
    [vnm.id]: vnm,
  };

  const pl = makeCompetition({
    id: 'competition:eng-premier-league',
    name: 'Premier League',
    shortName: 'Premier League',
    type: 'league',
    tier: 1,
    countryId: eng.id,
  });
  const champ = makeCompetition({
    id: 'competition:eng-championship',
    name: 'Championship',
    shortName: 'Championship',
    type: 'league',
    tier: 2,
    countryId: eng.id,
  });
  const leagueOne = makeCompetition({
    id: 'competition:eng-league-one',
    name: 'League One',
    shortName: 'League One',
    type: 'league',
    tier: 3,
    countryId: eng.id,
  });
  const faCup = makeCompetition({
    id: 'competition:eng-fa-cup',
    name: 'FA Cup',
    shortName: 'FA Cup',
    type: 'cup',
    countryId: eng.id,
  });
  const communityShield = makeCompetition({
    id: 'competition:eng-community-shield',
    name: 'Community Shield',
    shortName: 'Community Shield',
    type: 'domestic_super_cup',
    countryId: eng.id,
  });
  const ucl = makeCompetition({
    id: 'competition:uefa-champions-league',
    name: 'UEFA Champions League',
    shortName: 'Champions League',
    type: 'continental',
    countryId: null,
  });
  const uefayouth = makeCompetition({
    id: 'competition:uefa-youth-league',
    name: 'UEFA Youth League',
    shortName: 'Youth League',
    type: 'youth',
    countryId: null,
  });
  const libertadores = makeCompetition({
    id: 'competition:conmebol-libertadores',
    name: 'Copa Libertadores',
    shortName: 'Libertadores',
    type: 'continental',
    countryId: null,
  });
  const vLeague = makeCompetition({
    id: 'competition:vnm-v-league-1',
    name: 'V.League 1',
    shortName: 'V-League',
    type: 'league',
    tier: 1,
    countryId: vnm.id,
  });

  const allComps = [pl, champ, leagueOne, faCup, communityShield, ucl, uefayouth, libertadores, vLeague];

  describe('getCompetitionConfederation', () => {
    it('resolves confederation from domestic country', () => {
      expect(getCompetitionConfederation(pl, countries)).toBe('UEFA');
      expect(getCompetitionConfederation(vLeague, countries)).toBe('AFC');
    });

    it('resolves confederation for continental and youth tournaments', () => {
      expect(getCompetitionConfederation(ucl, countries)).toBe('UEFA');
      expect(getCompetitionConfederation(uefayouth, countries)).toBe('UEFA');
      expect(getCompetitionConfederation(libertadores, countries)).toBe('CONMEBOL');
    });

    it('resolves AFC regional cups to AFC without colliding with CAF', () => {
      const aff = makeCompetition({ id: 'competition:aff-championship', type: 'international_regional', countryId: null });
      const cafa = makeCompetition({ id: 'competition:cafa-nations-cup', type: 'international_regional', countryId: null });
      expect(getCompetitionConfederation(aff, countries)).toBe('AFC');
      expect(getCompetitionConfederation(cafa, countries)).toBe('AFC');
    });
  });

  describe('matchesCategory', () => {
    it('matches top divisions correctly', () => {
      expect(matchesCategory(pl, 'top')).toBe(true);
      expect(matchesCategory(champ, 'top')).toBe(false);
    });

    it('matches second divisions correctly', () => {
      expect(matchesCategory(champ, 'second')).toBe(true);
      expect(matchesCategory(pl, 'second')).toBe(false);
    });

    it('matches third divisions correctly', () => {
      expect(matchesCategory(leagueOne, 'third')).toBe(true);
      expect(matchesCategory(champ, 'third')).toBe(false);
      expect(matchesCategory(pl, 'third')).toBe(false);
    });

    it('matches cups and super cups correctly', () => {
      expect(matchesCategory(faCup, 'domestic_cups')).toBe(true);
      expect(matchesCategory(communityShield, 'super_cups')).toBe(true);
    });

    it('matches only the featured popular competitions', () => {
      expect(matchesCategory(pl, 'featured')).toBe(true);
      expect(matchesCategory(ucl, 'featured')).toBe(true);
      expect(matchesCategory(libertadores, 'featured')).toBe(true);
      expect(matchesCategory(champ, 'featured')).toBe(false);
      expect(matchesCategory(vLeague, 'featured')).toBe(false);
      expect(matchesCategory(faCup, 'featured')).toBe(false);
    });

    it('matches continental and youth correctly', () => {
      expect(matchesCategory(ucl, 'continental')).toBe(true);
      expect(matchesCategory(uefayouth, 'youth')).toBe(true);
    });

    it('matches Nations League under international and resolves its confederation', () => {
      const uefaNl = makeCompetition({
        id: 'competition:uefa-nations-league',
        name: 'UEFA Nations League',
        shortName: 'UEFA NL',
        type: 'international_nations_league',
        format: 'nations_league',
        countryId: null,
      });
      const afcNl = makeCompetition({
        id: 'competition:afc-nations-league',
        name: 'AFC Nations League',
        shortName: 'AFC NL',
        type: 'international_nations_league',
        format: 'nations_league',
        countryId: null,
      });
      expect(matchesCategory(uefaNl, 'international')).toBe(true);
      expect(matchesCategory(afcNl, 'international')).toBe(true);
      expect(getCompetitionConfederation(uefaNl, countries)).toBe('UEFA');
      expect(getCompetitionConfederation(afcNl, countries)).toBe('AFC');
    });
  });

  describe('filterCompetitions', () => {
    it('returns all when criteria is empty', () => {
      expect(filterCompetitions(allComps, countries, {})).toEqual(allComps);
    });

    it('filters by search keyword matching name or short name', () => {
      expect(filterCompetitions(allComps, countries, { search: 'Champions League' })).toEqual([ucl]);
      expect(filterCompetitions(allComps, countries, { search: 'v-league' })).toEqual([vLeague]);
    });

    it('filters by search keyword matching country name', () => {
      expect(filterCompetitions(allComps, countries, { search: 'Vietnam' })).toEqual([vLeague]);
      expect(filterCompetitions(allComps, countries, { search: 'England' })).toEqual([
        pl,
        champ,
        leagueOne,
        faCup,
        communityShield,
      ]);
    });

    it('filters by confederation', () => {
      expect(filterCompetitions(allComps, countries, { confederation: 'CONMEBOL' })).toEqual([libertadores]);
      expect(filterCompetitions(allComps, countries, { confederation: 'AFC' })).toEqual([vLeague]);
    });

    it('filters by countryId', () => {
      expect(filterCompetitions(allComps, countries, { countryId: 'country:vnm' })).toEqual([vLeague]);
    });

    it('filters by the featured category', () => {
      expect(filterCompetitions(allComps, countries, { category: 'featured' })).toEqual([pl, ucl, libertadores]);
    });

    it('filters by category', () => {
      expect(filterCompetitions(allComps, countries, { category: 'domestic_cups' })).toEqual([faCup]);
      expect(filterCompetitions(allComps, countries, { category: 'youth' })).toEqual([uefayouth]);
      expect(filterCompetitions(allComps, countries, { category: 'third' })).toEqual([leagueOne]);
    });

    it('combines multiple criteria correctly', () => {
      const result = filterCompetitions(allComps, countries, {
        confederation: 'UEFA',
        category: 'top' as CompetitionCategory,
        search: 'Premier',
      });
      expect(result).toEqual([pl]);
    });
  });
});
