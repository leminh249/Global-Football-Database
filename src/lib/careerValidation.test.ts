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

  it('loads a multi-season career whose historical free-agent snapshots have since signed', () => {
    const career = validCareer('multi-season');
    const playerId = Object.keys(career.players)[0];
    const pastSeason = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: { 'competition:mini': ['club:a'] },
      fixtures: [],
      standings: { 'competition:mini': [] },
      freeAgentPlayerIds: [playerId],
    });
    career.seasons.unshift(pastSeason);

    expect(validateCareer(career)).not.toBeNull();
  });

  it('normalizes display names', () => {
    // The brief's club-name assertion cannot hold: normalizeCareerDisplayNames
    // rebuilds player/staff/referee displayNames and never touches club.name.
    const named = validCareer('named');
    const playerId = Object.keys(named.players)[0];
    named.players[playerId].displayName = '  Arsenal  ';
    expect(validateCareer(named)?.players[playerId].displayName).toBe('Sam Green');
  });

  it('preserves player residency tracking fields through schema validation', () => {
    const career = validCareer('residency');
    const bra = makeCountry({ id: 'country:bra', name: 'Brazil', code: 'br', flagCode: 'br' });
    career.countries[bra.id] = bra;
    const playerId = Object.keys(career.players)[0];
    career.players[playerId].nationalityId = bra.id;
    career.players[playerId].birthCountryId = bra.id;
    career.players[playerId].residencyCountryId = 'country:eng';
    career.players[playerId].residencySeasons = 4;

    const validated = validateCareer(career);
    expect(validated?.players[playerId].residencyCountryId).toBe('country:eng');
    expect(validated?.players[playerId].residencySeasons).toBe(4);
  });

  it('repairs players whose residency naturalization was dropped by older rollover deltas', () => {
    const career = validCareer('repair-nat');
    const tha = makeCountry({ id: 'country:tha', name: 'Thailand', code: 'th', flagCode: 'th' });
    const bra = makeCountry({ id: 'country:bra', name: 'Brazil', code: 'br', flagCode: 'br' });
    career.countries[tha.id] = tha;
    career.countries[bra.id] = bra;

    const capTiedId = Object.keys(career.players)[0];
    career.players[capTiedId].nationalityId = bra.id;
    career.players[capTiedId].birthCountryId = bra.id;
    career.players[capTiedId].naturalized = false;
    career.players[capTiedId].capTiedCountryId = tha.id;

    const calledUp = makePlayer({
      id: 'player:called-up-unpatched',
      clubId: 'club:a',
      nationalityId: bra.id,
      birthCountryId: bra.id,
      naturalized: false,
    });
    const dualNational = makePlayer({
      id: 'player:dual-national',
      clubId: 'club:a',
      nationalityId: bra.id,
      secondNationalityId: tha.id,
      birthCountryId: bra.id,
      naturalized: false,
      capTiedCountryId: tha.id,
    });
    career.players[calledUp.id] = calledUp;
    career.players[dualNational.id] = dualNational;
    career.nationalTeams = {
      'nt:senior:country:tha': {
        id: 'nt:senior:country:tha',
        countryId: tha.id,
        tier: 'senior',
        active: true,
        fifaPoints: 1200,
        fifaRank: 100,
        previousFifaRank: 100,
        strengthTier: 'average',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [capTiedId, calledUp.id, dualNational.id],
        form: [],
        honors: [],
      },
    };

    const validated = validateCareer(career);
    expect(validated).not.toBeNull();

    // Corrupted cap-tied naturalized player is restored to Thailand + naturalized
    expect(validated!.players[capTiedId].nationalityId).toBe(tha.id);
    expect(validated!.players[capTiedId].secondNationalityId).toBe(bra.id);
    expect(validated!.players[capTiedId].naturalized).toBe(true);

    // Corrupted squad-called-up naturalized player is also restored to Thailand + naturalized
    expect(validated!.players[calledUp.id].nationalityId).toBe(tha.id);
    expect(validated!.players[calledUp.id].secondNationalityId).toBe(bra.id);
    expect(validated!.players[calledUp.id].naturalized).toBe(true);

    // Legitimate non-naturalized dual national is NOT altered
    expect(validated!.players[dualNational.id].nationalityId).toBe(bra.id);
    expect(validated!.players[dualNational.id].secondNationalityId).toBe(tha.id);
    expect(validated!.players[dualNational.id].naturalized).toBe(false);
  });

  it('auto-registers missing international competitions (including FIFA Arab Cup) when loading a legacy career with nationalTeams', () => {
    const career = validCareer('legacy-intl');
    career.nationalTeams = {
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1700,
        fifaRank: 5,
        previousFifaRank: 5,
        strengthTier: 'strong',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      },
    };
    delete career.competitions['competition:fifa-arab-cup'];

    const validated = validateCareer(career);
    expect(validated).not.toBeNull();
    expect(validated!.competitions['competition:fifa-arab-cup']).toEqual(
      expect.objectContaining({
        id: 'competition:fifa-arab-cup',
        name: 'FIFA Arab Cup',
        type: 'international_regional',
      }),
    );
  });
});
