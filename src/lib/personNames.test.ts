import { describe, expect, it } from 'vitest';
import { makeCountry, makeGameState, makePlayer } from '../test/fixtures';
import { normalizeCareerDisplayNames } from './personNames';

describe('normalizeCareerDisplayNames', () => {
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
});
