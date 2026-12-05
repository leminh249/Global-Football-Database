import { describe, expect, it } from 'vitest';
import { loadCompetitions, loadCountries, loadNamePools } from '../../data/seedData';
import type { Confederation, CountryId } from '../../domain/types';
import { makeCompetition, makeReferee } from '../../test/fixtures';
import { INTERNATIONAL_COMPETITIONS } from '../international/competitions';
import { CLUB_WORLD_CUP_COMPETITION } from '../schedule/clubWorldCup';
import { createRng } from '../rng';
import { generateReferees } from '../generation/referees';
import { selectFixtureReferee, selectReferee } from './referee';

const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const referees = generateReferees(240, { countries, namePools: loadNamePools(), rng: createRng('refs-240') });
const allCompetitions = Object.fromEntries([
  ...loadCompetitions(),
  ...INTERNATIONAL_COMPETITIONS,
  CLUB_WORLD_CUP_COMPETITION,
].map((c) => [c.id, c]));

const SAMPLE_COUNTRIES: Record<Confederation, [CountryId, CountryId]> = {
  UEFA: ['country:eng', 'country:esp'],
  CONMEBOL: ['country:bra', 'country:arg'],
  CONCACAF: ['country:usa', 'country:mex'],
  AFC: ['country:jpn', 'country:vie'],
  CAF: ['country:mar', 'country:sen'],
  OFC: ['country:nzl', 'country:fij'],
};

describe('selectReferee', () => {
  it('always returns a known referee and is deterministic', () => {
    const a = selectReferee(referees, createRng('match-ref'));
    const b = selectReferee(referees, createRng('match-ref'));
    expect(a.id).toBe(b.id);
    expect(referees.some((referee) => referee.id === a.id)).toBe(true);
  });
});

describe('selectFixtureReferee', () => {
  it('assigns same-continent referees for domestic leagues and cups across all 6 continents', () => {
    const domesticByConf: Array<[Confederation, string, CountryId]> = [
      ['UEFA', 'competition:eng-premier-league', 'country:eng'],
      ['UEFA', 'competition:eng-fa-cup', 'country:eng'],
      ['CONMEBOL', 'competition:bra-serie-a', 'country:bra'],
      ['CONCACAF', 'competition:usa-mls', 'country:usa'],
      ['AFC', 'competition:vie-v-league-1', 'country:vie'],
      ['CAF', 'competition:egy-premier-league', 'country:egy'],
      ['OFC', 'competition:nzl-national-league', 'country:nzl'],
    ];

    for (const [conf, compId, countryId] of domesticByConf) {
      const comp = allCompetitions[compId];
      expect(comp, `missing ${compId}`).toBeDefined();
      for (let i = 0; i < 30; i += 1) {
        const ref = selectFixtureReferee(referees, createRng(`dom:${compId}:${i}`), comp, countries, countryId, countryId, false);
        expect(countries[ref.nationalityId].confederation).toBe(conf);
      }
    }
  });

  it('assigns same-continent referees for continental club competitions across all 6 continents', () => {
    const continentalByConf: Array<[Confederation, string]> = [
      ['UEFA', 'competition:uefa-champions-league'],
      ['UEFA', 'competition:uefa-europa-league'],
      ['UEFA', 'competition:uefa-conference-league'],
      ['UEFA', 'competition:uefa-super-cup'],
      ['UEFA', 'competition:uefa-youth-league'],
      ['CONMEBOL', 'competition:conmebol-libertadores'],
      ['CONMEBOL', 'competition:conmebol-sudamericana'],
      ['CONCACAF', 'competition:concacaf-champions-cup'],
      ['CONCACAF', 'competition:concacaf-league'],
      ['AFC', 'competition:afc-champions-league-elite'],
      ['AFC', 'competition:afc-champions-league-two'],
      ['CAF', 'competition:caf-champions-league'],
      ['CAF', 'competition:caf-confederation-cup'],
      ['OFC', 'competition:ofc-champions-league'],
      ['OFC', 'competition:ofc-development-league'],
    ];

    for (const [conf, compId] of continentalByConf) {
      const comp = allCompetitions[compId];
      expect(comp, `missing ${compId}`).toBeDefined();
      const [home, away] = SAMPLE_COUNTRIES[conf];
      for (let i = 0; i < 30; i += 1) {
        const ref = selectFixtureReferee(referees, createRng(`cont:${compId}:${i}`), comp, countries, home, away, false);
        expect(countries[ref.nationalityId].confederation).toBe(conf);
      }
    }
  });

  it('uses referees worldwide for FIFA Club World Cup', () => {
    const seenConfs = new Set<Confederation>();
    for (let i = 0; i < 120; i += 1) {
      const ref = selectFixtureReferee(
        referees,
        createRng(`cwc:${i}`),
        CLUB_WORLD_CUP_COMPETITION,
        countries,
        'country:eng',
        'country:bra',
        false,
      );
      seenConfs.add(countries[ref.nationalityId].confederation);
    }
    expect(seenConfs.size).toBe(6);
  });

  it('uses referees worldwide for World Cup, U-20 World Cup, and friendlies while excluding both competing nations', () => {
    const globalNationalComps = [
      'competition:fifa-world-cup',
      'competition:fifa-u20-world-cup',
      'competition:international-friendlies',
      'competition:u20-international-friendlies',
    ];

    for (const compId of globalNationalComps) {
      const comp = allCompetitions[compId];
      expect(comp, `missing ${compId}`).toBeDefined();
      const seenConfs = new Set<Confederation>();
      for (let i = 0; i < 120; i += 1) {
        const ref = selectFixtureReferee(
          referees,
          createRng(`global:${compId}:${i}`),
          comp,
          countries,
          'country:eng',
          'country:bra',
          true,
        );
        expect(ref.nationalityId).not.toBe('country:eng');
        expect(ref.nationalityId).not.toBe('country:bra');
        seenConfs.add(countries[ref.nationalityId].confederation);
      }
      expect(seenConfs.size).toBe(6);
    }
  });

  it('uses same-continent neutral referees for qualifiers, continental cups, nations leagues, and AFC regional cups', () => {
    const continentalNationalComps: Array<[Confederation, string]> = [
      ['UEFA', 'competition:wcq-uefa'],
      ['CONMEBOL', 'competition:wcq-conmebol'],
      ['CONCACAF', 'competition:wcq-concacaf'],
      ['AFC', 'competition:wcq-afc'],
      ['CAF', 'competition:wcq-caf'],
      ['OFC', 'competition:wcq-ofc'],
      ['UEFA', 'competition:u20q-uefa'],
      ['CONMEBOL', 'competition:u20q-conmebol'],
      ['CONCACAF', 'competition:u20q-concacaf'],
      ['AFC', 'competition:u20q-afc'],
      ['CAF', 'competition:u20q-caf'],
      ['OFC', 'competition:u20q-ofc'],
      ['UEFA', 'competition:uefa-euro'],
      ['CONMEBOL', 'competition:conmebol-copa-america'],
      ['AFC', 'competition:afc-asian-cup'],
      ['CAF', 'competition:caf-afcon'],
      ['CONCACAF', 'competition:concacaf-gold-cup'],
      ['OFC', 'competition:ofc-nations-cup'],
      ['UEFA', 'competition:uefa-nations-league'],
      ['AFC', 'competition:aff-championship'],
      ['AFC', 'competition:cafa-nations-cup'],
    ];

    for (const [conf, compId] of continentalNationalComps) {
      const comp = allCompetitions[compId];
      expect(comp, `missing ${compId}`).toBeDefined();
      const [home, away] = SAMPLE_COUNTRIES[conf];
      for (let i = 0; i < 40; i += 1) {
        const ref = selectFixtureReferee(
          referees,
          createRng(`intl:${compId}:${i}`),
          comp,
          countries,
          home,
          away,
          true,
        );
        expect(countries[ref.nationalityId].confederation).toBe(conf);
        expect(ref.nationalityId).not.toBe(home);
        expect(ref.nationalityId).not.toBe(away);
      }
    }
  });

  it('uses neutral referees from the two participating continents for WCQ intercontinental play-offs', () => {
    const playoff = allCompetitions['competition:wcq-intercontinental-playoff'];
    expect(playoff).toBeDefined();
    const seenConfs = new Set<Confederation>();
    for (let i = 0; i < 80; i += 1) {
      const ref = selectFixtureReferee(
        referees,
        createRng(`intercontinental:${i}`),
        playoff,
        countries,
        'country:aus',
        'country:per',
        true,
      );
      const conf = countries[ref.nationalityId].confederation;
      expect(['AFC', 'CONMEBOL']).toContain(conf);
      expect(ref.nationalityId).not.toBe('country:aus');
      expect(ref.nationalityId).not.toBe('country:per');
      seenConfs.add(conf);
    }
    expect(seenConfs).toEqual(new Set(['AFC', 'CONMEBOL']));
  });

  it('falls back cleanly to neutral referees then all referees when a minimal pool has no confederation match', () => {
    const tinyRefs = [
      makeReferee({ id: 'ref:eng', nationalityId: 'country:eng' }),
      makeReferee({ id: 'ref:jpn', nationalityId: 'country:jpn' }),
    ];
    const wcqUefa = makeCompetition({ id: 'competition:wcq-uefa', type: 'international_qualifier', countryId: null });
    const picked = selectFixtureReferee(tinyRefs, createRng('fallback'), wcqUefa, countries, 'country:eng', 'country:esp', true);
    expect(picked.id).toBe('ref:jpn');
  });
});
