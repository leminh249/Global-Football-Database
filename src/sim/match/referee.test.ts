import { describe, expect, it } from 'vitest';
import { loadCountries, loadNamePools } from '../../data/seedData';
import { createRng } from '../rng';
import { generateReferees } from '../generation/referees';
import { selectReferee } from './referee';

const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const referees = generateReferees(60, { countries, namePools: loadNamePools(), rng: createRng('refs') });

describe('selectReferee', () => {
  it('always returns a known referee and is deterministic', () => {
    const a = selectReferee(referees, createRng('match-ref'));
    const b = selectReferee(referees, createRng('match-ref'));
    expect(a.id).toBe(b.id);
    expect(referees.some((referee) => referee.id === a.id)).toBe(true);
  });
});
