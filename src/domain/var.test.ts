import { describe, expect, it } from 'vitest';
import { makeCompetition, makeCountry } from '../test/fixtures';
import { isVarCompetition, isVarEventType } from './var';

describe('VAR competition eligibility', () => {
  it('enables VAR for top-tier leagues in major nations and prominent VAR leagues', () => {
    const england = makeCountry({ id: 'country:eng', strength: 5 });
    const japan = makeCountry({ id: 'country:jpn', strength: 4 });
    const turkey = makeCountry({ id: 'country:tur', strength: 3 });

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:eng-premier-league', type: 'league', tier: 1, countryId: 'country:eng' }),
      england,
    )).toBe(true);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:jpn-j1-league', type: 'league', tier: 1, countryId: 'country:jpn' }),
      japan,
    )).toBe(true);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:tur-super-lig', type: 'league', tier: 1, countryId: 'country:tur' }),
      turkey,
    )).toBe(true);
  });

  it('disables VAR for lower divisions, developing leagues, and youth competitions', () => {
    const england = makeCountry({ id: 'country:eng', strength: 5 });
    const lowerNation = makeCountry({ id: 'country:est', strength: 2 });

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:eng-championship', type: 'league', tier: 2, countryId: 'country:eng' }),
      england,
    )).toBe(false);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:est-meistriliiga', type: 'league', tier: 1, countryId: 'country:est' }),
      lowerNation,
    )).toBe(false);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:uefa-youth-league', type: 'youth', tier: null, countryId: null }),
      null,
    )).toBe(false);
  });

  it('enables VAR for top continental tournaments and strength-5 domestic cups', () => {
    const england = makeCountry({ id: 'country:eng', strength: 5 });
    const belgium = makeCountry({ id: 'country:bel', strength: 4 });

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:uefa-champions-league', type: 'continental', tier: null, countryId: null }),
      null,
    )).toBe(true);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:ofc-champions-league', type: 'continental', tier: null, countryId: null }),
      null,
    )).toBe(false);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:eng-fa-cup', type: 'cup', tier: null, countryId: 'country:eng' }),
      england,
    )).toBe(true);

    expect(isVarCompetition(
      makeCompetition({ id: 'competition:bel-cup', type: 'cup', tier: null, countryId: 'country:bel' }),
      belgium,
    )).toBe(false);
  });

  it('identifies VAR event types accurately', () => {
    expect(isVarEventType('var_goal_disallowed')).toBe(true);
    expect(isVarEventType('var_goal_awarded')).toBe(true);
    expect(isVarEventType('var_penalty_awarded')).toBe(true);
    expect(isVarEventType('var_penalty_cancelled')).toBe(true);
    expect(isVarEventType('var_red_card')).toBe(true);
    expect(isVarEventType('var_card_overturned')).toBe(true);
    expect(isVarEventType('goal')).toBe(false);
    expect(isVarEventType('penalty_miss')).toBe(false);
  });
});
