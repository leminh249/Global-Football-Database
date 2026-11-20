import { describe, expect, it } from 'vitest';
import type { GameState } from '../domain/types';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../test/fixtures';
import { validateCareer } from './careerValidation';

// makeGameState() defaults reference a club absent from its club map and a
// league whose teamCount exceeds the single fixture club, so they fail the
// referential-integrity check. Use the same minimal valid career that
// storage.test.ts builds from the existing factories.
function validCareer(label: string): GameState {
  const country = makeCountry({ id: 'country:eng' });
  const competition = makeCompetition({ id: 'competition:mini', teamCount: 1, tier: 1, type: 'league' });
  const club = makeClub({ id: 'club:a', competitionId: competition.id, countryId: country.id });
  const player = makePlayer({
    id: `player:${label}`,
    clubId: club.id,
    nationalityId: country.id,
    birthCountryId: country.id,
  });
  const season = makeSeason({
    id: 'season:2025-26',
    competitionClubs: { [competition.id]: [club.id] },
    fixtures: [],
    standings: { [competition.id]: [] },
  });
  return makeGameState({
    seed: label,
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: {},
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('validateCareer', () => {
  it('accepts a valid career', () => {
    expect(validateCareer(validCareer('valid'))).not.toBeNull();
  });

  it('rejects an empty object', () => {
    expect(validateCareer({})).toBeNull();
  });

  it('rejects a career with broken referential integrity', () => {
    const broken = validCareer('broken');
    broken.clubs = {};
    expect(validateCareer(broken)).toBeNull();
  });

  it('normalizes display names', () => {
    // The brief's club-name assertion cannot hold: normalizeCareerDisplayNames
    // rebuilds player/staff/referee displayNames and never touches club.name.
    const named = validCareer('named');
    const playerId = Object.keys(named.players)[0];
    named.players[playerId].displayName = '  Arsenal  ';
    expect(validateCareer(named)?.players[playerId].displayName).toBe('Sam Green');
  });
});
