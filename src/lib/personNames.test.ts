import { describe, expect, it } from 'vitest';
import { loadNamePools } from '../data/namePools';
import { makeCountry, makeGameState, makePlayer } from '../test/fixtures';
import { FAMILY_FIRST_COUNTRIES, normalizeCareerDisplayNames } from './personNames';

describe('normalizeCareerDisplayNames', () => {
  it('keeps a Brazilian football mononym and a four-part Vietnamese name after loading', () => {
    const mononym = makePlayer({ id: 'player:bra-mononym', firstName: 'Caio',
      lastName: 'Almeida', fullName: 'Caio Almeida', displayName: 'Caio', birthCountryId: 'country:bra' });
    const vietnamese = makePlayer({ id: 'player:vie-compound', firstName: 'Tuấn Anh',
      lastName: 'Nguyễn', fullName: 'Nguyễn Văn Tuấn Anh', displayName: 'Nguyễn Văn Tuấn Anh',
      birthCountryId: 'country:vie' });
    const state = makeGameState({ players: { [mononym.id]: mononym, [vietnamese.id]: vietnamese } });
    normalizeCareerDisplayNames(state);
    normalizeCareerDisplayNames(state);
    expect(state.players[mononym.id].displayName).toBe('Caio');
    expect(state.players[vietnamese.id].displayName).toBe('Nguyễn Văn Tuấn Anh');
  });

  it('normalizes abbreviated player, staff, and referee names and is idempotent', () => {
    const state = makeGameState();
    state.players['player:eng-001'].displayName = 'S. Green';
    state.staff['staff:eng-001'].displayName = 'A. Morgan';
    state.referees['referee:eng-001'].displayName = 'M. Cole';

    normalizeCareerDisplayNames(state);
    normalizeCareerDisplayNames(state);

    expect(state.players['player:eng-001'].displayName).toBe('Sam Green');
    expect(state.staff['staff:eng-001'].displayName).toBe('Alex Morgan');
    expect(state.referees['referee:eng-001'].displayName).toBe('Mark Cole');
  });

  it('keeps a naturalized Vietnamese display name to three family-first parts', () => {
    const vietnam = makeCountry({ id: 'country:vie', name: 'Vietnam', code: 'VIE', flagCode: 'vn' });
    const player = makePlayer({
      id: 'player:vie-nat',
      firstName: 'An',
      lastName: 'Nguyễn',
      fullName: 'Nguyễn Trần Văn An',
      displayName: 'N. An',
      nationalityId: 'country:bra',
      birthCountryId: vietnam.id,
      naturalized: true,
    });
    const state = makeGameState({ players: { [player.id]: player } });

    normalizeCareerDisplayNames(state);

    expect(state.players[player.id].displayName).toBe('Nguyễn Văn An');
  });

  it('falls back to two parts for a malformed full name', () => {
    const player = makePlayer({
      firstName: 'An',
      lastName: 'Nguyễn',
      fullName: 'An Nguyễn',
      displayName: 'A. Nguyễn',
      birthCountryId: 'country:vie',
    });
    const state = makeGameState({ players: { [player.id]: player } });

    normalizeCareerDisplayNames(state);

    expect(state.players[player.id].displayName).toBe('Nguyễn An');
  });

  it('keeps FAMILY_FIRST_COUNTRIES in exact sync with name-pools.json', () => {
    const expected = Object.values(loadNamePools())
      .filter((pool) => pool.nameOrder && pool.nameOrder !== 'given-first')
      .map((pool) => pool.countryId)
      .sort();
    expect([...FAMILY_FIRST_COUNTRIES].sort()).toEqual(expected);
  });
});
