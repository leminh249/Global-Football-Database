import { describe, expect, it } from 'vitest';
import type { GameState } from '../domain/types';
import { makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makePlayer, makeReferee, makeSeason, makeStaff } from '../test/fixtures';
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

const keeperAttrs = (goalkeeping: number) => ({
  pace: 40, shooting: 10, passing: 60, dribbling: 20, defending: 30, physical: 70, goalkeeping, potential: 85,
});

// A completed past match whose home lineup starts a forward in the GK slot,
// with the result/events/ratings of the match as actually simulated.
function careerWithPastMatch(label: string, benchKeeper: boolean): GameState {
  const career = validCareer(label);
  const clubB = makeClub({ id: 'club:b', competitionId: 'competition:mini', countryId: 'country:eng' });
  career.clubs[clubB.id] = clubB;
  career.staff['staff:eng-001'] = makeStaff({ id: 'staff:eng-001', clubId: 'club:a' });
  career.referees['referee:eng-001'] = makeReferee({ id: 'referee:eng-001', nationalityId: 'country:eng' });

  const homeOutfield = Array.from({ length: 10 }, (_, i) => makePlayer({
    id: `player:a-${i + 1}`, clubId: 'club:a', position: 'CB', fitness: 100,
    nationalityId: 'country:eng', birthCountryId: 'country:eng',
  }));
  const awayOutfield = Array.from({ length: 10 }, (_, i) => makePlayer({
    id: `player:b-${i + 1}`, clubId: 'club:b', position: 'CB', fitness: 100,
    nationalityId: 'country:eng', birthCountryId: 'country:eng',
  }));
  const players = [
    makePlayer({ id: 'player:a-fwd', clubId: 'club:a', position: 'ST', fitness: 100, nationalityId: 'country:eng', birthCountryId: 'country:eng' }),
    ...homeOutfield,
    makePlayer({ id: 'player:a-youth-gk1', clubId: 'club:a', position: 'GK', squad: 'u19', fitness: 100, attributes: keeperAttrs(85), nationalityId: 'country:eng', birthCountryId: 'country:eng' }),
    makePlayer({ id: 'player:a-youth-gk2', clubId: 'club:a', position: 'GK', squad: 'u19', fitness: 100, attributes: keeperAttrs(65), nationalityId: 'country:eng', birthCountryId: 'country:eng' }),
    makePlayer({ id: 'player:b-gk', clubId: 'club:b', position: 'GK', fitness: 100, attributes: keeperAttrs(80), nationalityId: 'country:eng', birthCountryId: 'country:eng' }),
    ...awayOutfield,
  ];
  for (const p of players) career.players[p.id] = p;

  const match = makeMatch({
    id: 'match:past-1',
    competitionId: 'competition:mini',
    homeClubId: 'club:a',
    awayClubId: 'club:b',
    homeScore: 2,
    awayScore: 1,
    homeLineup: {
      formation: '4-4-2',
      starters: ['player:a-fwd', ...homeOutfield.map((p) => p.id)],
      bench: benchKeeper ? ['player:a-youth-gk1'] : [],
      captainId: 'player:a-fwd',
    },
    awayLineup: {
      formation: '4-4-2',
      starters: ['player:b-gk', ...awayOutfield.map((p) => p.id)],
      bench: [],
      captainId: 'player:b-gk',
    },
    events: [{
      id: 'event:match:past-1:0000', minute: 10, type: 'goal', clubId: 'club:a',
      playerId: 'player:a-fwd', scoreAfter: { home: 1, away: 0 },
    }],
    playerRatings: { 'player:a-fwd': 6.1, 'player:b-gk': 7.2 },
  });
  career.seasons[0].matches[match.id] = match;
  career.seasons[0].fixtures = [makeFixture({
    id: match.fixtureId,
    seasonId: career.seasons[0].id,
    competitionId: 'competition:mini',
    homeClubId: 'club:a',
    awayClubId: 'club:b',
    status: 'completed',
    matchId: match.id,
  })];
  return career;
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

  it('repairs a past lineup that started a forward in goal, keeping the result, events, and ratings unchanged', () => {
    const career = careerWithPastMatch('past-keeper-bench', true);
    const before = structuredClone(career.seasons[0].matches['match:past-1']);

    const validated = validateCareer(career);
    expect(validated).not.toBeNull();
    const match = validated!.seasons[0].matches['match:past-1'];

    // The bench U19 keeper swaps into the GK slot; the forward drops to the bench.
    expect(match.homeLineup.starters[0]).toBe('player:a-youth-gk1');
    expect(match.homeLineup.bench).toEqual(['player:a-fwd']);
    expect(match.homeLineup.captainId).toBe('player:a-youth-gk1');
    // Result and the rest of the simulated record are untouched.
    expect(match.homeScore).toBe(before.homeScore);
    expect(match.awayScore).toBe(before.awayScore);
    expect(match.events).toEqual(before.events);
    expect(match.playerRatings).toEqual(before.playerRatings);
    expect(match.awayLineup).toEqual(before.awayLineup);
  });

  it('starts the best U19 keeper in a repaired past lineup when no keeper was in the matchday squad', () => {
    const career = careerWithPastMatch('past-keeper-none', false);

    const validated = validateCareer(career);
    expect(validated).not.toBeNull();
    const match = validated!.seasons[0].matches['match:past-1'];

    expect(match.homeLineup.starters[0]).toBe('player:a-youth-gk1');
    expect(match.homeLineup.starters).not.toContain('player:a-fwd');
    expect(match.homeLineup.bench).toEqual([]);
    expect(match.homeScore).toBe(2);
    expect(match.awayScore).toBe(1);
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
