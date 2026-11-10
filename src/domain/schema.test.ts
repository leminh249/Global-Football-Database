import { describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makePlayer,
  makeReferee, makeSeason, makeStaff,
} from '../test/fixtures';
import {
  assertReferentialIntegrity, countrySchema, createExportEnvelope, exportEnvelopeSchema,
  gameStateSchema, parseExportJson,
} from './schema';

function validState(): ReturnType<typeof makeGameState> {
  const country = makeCountry({ id: 'country:eng', name: 'England', flagCode: 'gb-eng' });
  const competition = makeCompetition({
    id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
    countryId: country.id, teamCount: 1, tier: 1, type: 'league',
  });
  const club = makeClub({
    id: 'club:a', competitionId: competition.id, countryId: country.id, tier: 1,
  });
  const player = makePlayer({
    id: 'player:a', clubId: club.id, nationalityId: country.id, birthCountryId: country.id,
  });
  const head = makeStaff({ id: 'staff:a', clubId: club.id, role: 'head_coach' });
  const assistant = makeStaff({ id: 'staff:b', clubId: club.id, role: 'assistant' });
  const referee = makeReferee({ id: 'referee:a' });
  const season = makeSeason({
    id: 'season:2025-26',
    competitionClubs: { [competition.id]: [club.id] },
    // The mini career has no fixtures in this test; the factory's default
    // fixture references clubs and competitions that the override removed.
    fixtures: [],
    standings: { [competition.id]: [] },
  });
  return makeGameState({
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: { [head.id]: head, [assistant.id]: assistant },
    referees: { [referee.id]: referee },
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('schema and referential integrity', () => {
  it('accepts a valid career and rejects broken references', () => {
    const state = validState();
    expect(gameStateSchema.safeParse(state).success).toBe(true);
    expect(() => assertReferentialIntegrity(state)).not.toThrow();

    const brokenClub = structuredClone(state);
    brokenClub.players['player:a'].clubId = 'club:missing';
    expect(() => assertReferentialIntegrity(brokenClub)).toThrow(/club:missing/);

    const brokenSeason = structuredClone(state);
    brokenSeason.currentSeasonId = 'season:missing';
    expect(() => assertReferentialIntegrity(brokenSeason)).toThrow(/currentSeasonId|season:missing/i);

    const wrongKey = structuredClone(state);
    wrongKey.players['player:wrong'] = wrongKey.players['player:a'];
    expect(gameStateSchema.safeParse(wrongKey).success).toBe(false);
  });

  it('creates and parses a valid export envelope', () => {
    const state = validState();
    const envelope = createExportEnvelope(state, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const parsed = parseExportJson(JSON.stringify(envelope));
    expect(parsed.summary).toMatchObject({
      seed: state.seed,
      seasonId: 'season:2025-26',
      clubs: 1,
      players: 1,
      competitions: 1,
      exportedAt: '2026-10-29T12:00:00.000Z',
      appVersion: '0.1.0',
    });
    // Parse through JSON so optional fields that serialize as undefined are compared fairly.
    expect(parsed.envelope.career).toEqual(JSON.parse(JSON.stringify(state)));
  });

  it('rejects invalid JSON, newer schemas, and broken references', () => {
    const envelope = createExportEnvelope(validState(), '0.1.0');
    expect(() => parseExportJson('{not json')).toThrow(/valid JSON/i);
    expect(() => parseExportJson(JSON.stringify({ ...envelope, schemaVersion: 2 }))).toThrow(/newer|unsupported/i);

    const broken = structuredClone(envelope);
    broken.career.clubs['club:a'].competitionId = 'competition:missing';
    expect(() => parseExportJson(JSON.stringify(broken))).toThrow(/competition:missing/);
  });

  it('validates new competition types and formats: super cups, conference league, and youth league', () => {
    const state = validState();
    const superCup = makeCompetition({
      id: 'competition:eng-community-shield',
      name: 'FA Community Shield',
      shortName: 'Community Shield',
      countryId: 'country:eng',
      teamCount: 2,
      tier: null,
      type: 'domestic_super_cup',
      format: 'single_match_final',
    });
    const youthLeague = makeCompetition({
      id: 'competition:uefa-youth-league',
      name: 'UEFA Youth League',
      shortName: 'UYL',
      countryId: null,
      teamCount: 32,
      tier: null,
      type: 'youth',
      format: 'youth_knockout',
    });
    state.competitions[superCup.id] = superCup;
    state.competitions[youthLeague.id] = youthLeague;
    state.seasons[0].competitionClubs[superCup.id] = ['club:a'];
    state.seasons[0].competitionClubs[youthLeague.id] = ['club:a'];

    expect(gameStateSchema.safeParse(state).success).toBe(true);
  });

  it('allows country without fifaRank for backward compatibility', () => {
    const raw = {
      id: 'country:eng',
      name: 'England',
      code: 'gb-eng',
      flagCode: 'gb-eng',
      confederation: 'UEFA',
      strength: 5,
    };
    expect(() => countrySchema.parse(raw)).not.toThrow();
  });

  it('allows country with valid fifaRank or null', () => {
    const rawWithRank = {
      id: 'country:eng',
      name: 'England',
      code: 'gb-eng',
      flagCode: 'gb-eng',
      confederation: 'UEFA',
      strength: 5,
      fifaRank: 4,
    };
    expect(countrySchema.parse(rawWithRank).fifaRank).toBe(4);

    const rawWithNull = {
      id: 'country:eng',
      name: 'England',
      code: 'gb-eng',
      flagCode: 'gb-eng',
      confederation: 'UEFA',
      strength: 5,
      fifaRank: null,
    };
    expect(countrySchema.parse(rawWithNull).fifaRank).toBeNull();
  });

  it('rejects invalid fifaRank values', () => {
    const base = {
      id: 'country:eng',
      name: 'England',
      code: 'gb-eng',
      flagCode: 'gb-eng',
      confederation: 'UEFA',
      strength: 5,
    };
    expect(countrySchema.safeParse({ ...base, fifaRank: 0 }).success).toBe(false);
    expect(countrySchema.safeParse({ ...base, fifaRank: 301 }).success).toBe(false);
    expect(countrySchema.safeParse({ ...base, fifaRank: 12.5 }).success).toBe(false);
    expect(countrySchema.safeParse({ ...base, fifaRank: '12' }).success).toBe(false);
  });
});
