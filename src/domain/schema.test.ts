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
  it('preserves loan markers in archived club history through export and import', () => {
    const state = validState();
    const player = Object.values(state.players)[0];
    player.clubHistory.push({ seasonId: state.currentSeasonId, clubId: player.clubId!, appearances: 8, goals: 3, assists: 2, isLoan: true });
    const restored = parseExportJson(JSON.stringify(createExportEnvelope(state, '1.4.0')));
    expect(restored.envelope.career.players[player.id].clubHistory[0].isLoan).toBe(true);
  });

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

  it('accepts an active loan and a loan transfer, and rejects malformed loans', () => {
    const state = validState();
    const season = state.seasons[0];
    const player = state.players['player:a'];
    player.loan = {
      fromClubId: player.clubId!,
      untilSeason: 2026,
      transferId: 'transfer:loan-1',
    };
    season.transfers.push({
      id: 'transfer:loan-1',
      seasonId: season.id,
      type: 'loan',
      window: 'offseason',
      week: 8,
      playerId: player.id,
      fromClubId: player.clubId!,
      toClubId: player.clubId!,
      fee: 0,
      salary: player.salary,
      loanUntilSeason: 2026,
    });
    expect(gameStateSchema.safeParse(state).success).toBe(true);

    const missingDuration = structuredClone(state);
    (missingDuration.seasons[0].transfers[0] as { loanUntilSeason?: number }).loanUntilSeason = undefined;
    expect(gameStateSchema.safeParse(missingDuration).success).toBe(false);

    const badLoan = structuredClone(state);
    badLoan.players['player:a'].loan!.untilSeason = -1;
    expect(gameStateSchema.safeParse(badLoan).success).toBe(false);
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

  describe('world editor extensions', () => {
    it('accepts tier 3 and teamCount 0 on competitions', () => {
      const state = validState();
      const comp = state.competitions['competition:mini'];
      comp.tier = 3;
      comp.teamCount = 0;
      state.seasons[0].competitionClubs[comp.id] = [];
      expect(gameStateSchema.safeParse(state).success).toBe(true);
      expect(() => assertReferentialIntegrity(state)).not.toThrow();
    });

    it('validates nextTeamCount on competitionSchema: allows 0, 3..24, rejects 1, 2, 25', () => {
      const state = validState();
      const comp = state.competitions['competition:mini'];
      comp.nextTeamCount = 0;
      expect(gameStateSchema.safeParse(state).success).toBe(true);
      comp.nextTeamCount = 3;
      expect(gameStateSchema.safeParse(state).success).toBe(true);
      comp.nextTeamCount = 18;
      expect(gameStateSchema.safeParse(state).success).toBe(true);
      comp.nextTeamCount = 24;
      expect(gameStateSchema.safeParse(state).success).toBe(true);

      comp.nextTeamCount = 1;
      expect(gameStateSchema.safeParse(state).success).toBe(false);
      comp.nextTeamCount = 2;
      expect(gameStateSchema.safeParse(state).success).toBe(false);
      comp.nextTeamCount = 25;
      expect(gameStateSchema.safeParse(state).success).toBe(false);
    });

    it('validates club strength and nextCompetitionId optional fields', () => {
      const state = validState();
      const club = state.clubs['club:a'];
      club.strength = 'strong';
      expect(gameStateSchema.safeParse(state).success).toBe(true);

      (club as unknown as { strength?: string }).strength = 'invalid';
      expect(gameStateSchema.safeParse(state).success).toBe(false);
    });

    it('rejects duplicate leagues with the same country and tier', () => {
      const state = validState();
      const league2 = makeCompetition({
        id: 'competition:mini-2',
        name: 'Mini 2',
        shortName: 'M2',
        countryId: 'country:eng',
        tier: 1,
        type: 'league',
        teamCount: 0,
      });
      state.competitions[league2.id] = league2;
      state.seasons[0].competitionClubs[league2.id] = [];

      expect(() => assertReferentialIntegrity(state)).toThrow(/duplicate league/i);
    });

    it('enforces club explicit strength legality in tier', () => {
      const state = validState();
      const club = state.clubs['club:a'];
      club.tier = 2;
      club.strength = 'strong';
      state.competitions['competition:mini'].tier = 2;

      expect(() => assertReferentialIntegrity(state)).toThrow(/strength strong is not allowed in tier 2/i);

      // Untouched club with high reputation but no explicit strength is valid in tier 2
      delete club.strength;
      club.reputation = 95;
      expect(() => assertReferentialIntegrity(state)).not.toThrow();

      // Explicit weak is allowed in tier 2
      club.strength = 'weak';
      expect(() => assertReferentialIntegrity(state)).not.toThrow();

      // Tier 3 only allows weak
      club.tier = 3;
      state.competitions['competition:mini'].tier = 3;
      club.strength = 'average';
      expect(() => assertReferentialIntegrity(state)).toThrow(/strength average is not allowed in tier 3/i);
    });

    it('validates nextCompetitionId exists, is a league, and has a tier', () => {
      const state = validState();
      const club = state.clubs['club:a'];
      club.nextCompetitionId = 'competition:missing';
      expect(() => assertReferentialIntegrity(state)).toThrow(/nextCompetitionId.*does not exist/i);

      const cup = makeCompetition({
        id: 'competition:cup',
        name: 'FA Cup',
        shortName: 'Cup',
        type: 'cup',
        countryId: 'country:eng',
        tier: null,
        teamCount: 1,
      });
      state.competitions[cup.id] = cup;
      club.nextCompetitionId = cup.id;
      expect(() => assertReferentialIntegrity(state)).toThrow(/must be a league/i);
    });

    it('enforces club explicit strength against nextCompetitionId target tier', () => {
      const state = validState();
      const targetLeague = makeCompetition({
        id: 'competition:target',
        name: 'Target Tier 2',
        shortName: 'T2',
        countryId: 'country:eng',
        tier: 2,
        type: 'league',
        teamCount: 0,
      });
      state.competitions[targetLeague.id] = targetLeague;
      state.seasons[0].competitionClubs[targetLeague.id] = [];

      const club = state.clubs['club:a'];
      club.strength = 'strong'; // allowed in current tier 1
      club.nextCompetitionId = targetLeague.id; // tier 2 does not allow strong

      expect(() => assertReferentialIntegrity(state)).toThrow(/strength strong is not allowed in nextCompetitionId tier 2/i);

      club.strength = 'average'; // allowed in both tier 1 and tier 2
      expect(() => assertReferentialIntegrity(state)).not.toThrow();
    });

    it('validates createdSeasonId and requires league only from createdSeasonId onward', () => {
      const state = validState();
      const customLeague = makeCompetition({
        id: 'competition:custom',
        name: 'Custom League',
        shortName: 'Custom',
        countryId: 'country:eng',
        tier: 2,
        type: 'league',
        teamCount: 0,
        createdSeasonId: 'season:future',
      });
      state.competitions[customLeague.id] = customLeague;

      // Non-existent createdSeasonId fails
      expect(() => assertReferentialIntegrity(state)).toThrow(/createdSeasonId.*does not exist/i);

      // Now set createdSeasonId to a second season (2026-27)
      const season2 = makeSeason({
        id: 'season:2026-27',
        year: 2026,
        competitionClubs: {
          'competition:mini': ['club:a'],
          [customLeague.id]: [],
        },
        fixtures: [],
        standings: { 'competition:mini': [] },
      });
      state.seasons.push(season2);
      customLeague.createdSeasonId = season2.id;

      // In season 1 (2025-26), customLeague is NOT in competitionClubs, which is allowed!
      expect(() => assertReferentialIntegrity(state)).not.toThrow();

      // But in season 2 (2026-27), customLeague IS required in competitionClubs
      delete season2.competitionClubs[customLeague.id];
      expect(() => assertReferentialIntegrity(state)).toThrow(/missing domestic competition competition:custom/i);
    });

    it('checks league teamCount only on the current season', () => {
      const state = validState();
      const comp = state.competitions['competition:mini'];
      comp.teamCount = 2; // current season has 1 club, expects 2 -> throws

      expect(() => assertReferentialIntegrity(state)).toThrow(/expected 2 clubs, got 1/i);

      // If mismatch is in a historical season, it does NOT throw
      comp.teamCount = 1;
      const pastSeason = makeSeason({
        id: 'season:2024-25',
        year: 2024,
        competitionClubs: { [comp.id]: ['club:a', 'club:b'] }, // 2 clubs, but comp.teamCount is 1
        fixtures: [],
        standings: { [comp.id]: [] },
      });
      // Add club:b to clubs so club existence check passes
      const clubB = makeClub({ id: 'club:b', competitionId: comp.id, countryId: 'country:eng' });
      state.clubs[clubB.id] = clubB;
      state.seasons.unshift(pastSeason);

      expect(() => assertReferentialIntegrity(state)).not.toThrow();
    });

    it('treats historical-season free-agent lists as snapshots, not current status', () => {
      const state = validState();
      const pastSeason = makeSeason({
        id: 'season:2024-25',
        year: 2024,
        competitionClubs: { 'competition:mini': ['club:a'] },
        fixtures: [],
        standings: { 'competition:mini': [] },
        // player:a and staff:a were free agents in 2024-25 but have since
        // signed for club:a; the historical snapshot must stay loadable.
        freeAgentPlayerIds: ['player:a'],
        freeAgentStaffIds: ['staff:a'],
      });
      state.seasons.unshift(pastSeason);

      expect(() => assertReferentialIntegrity(state)).not.toThrow();

      // The current season's list is a live working set and must stay accurate.
      state.seasons[1].freeAgentPlayerIds = ['player:a'];
      expect(() => assertReferentialIntegrity(state)).toThrow(/freeAgentPlayerIds: player player:a has a club/);
    });

    it('loads without any of the optional editor fields and accepts them when present', () => {
      const state = validState();
      expect(gameStateSchema.safeParse(state).success).toBe(true);

      const target = makeCompetition({
        id: 'competition:target', name: 'Target', shortName: 'T',
        countryId: 'country:eng', tier: 2, type: 'league', teamCount: 0,
        createdSeasonId: 'season:2025-26', nextTeamCount: 18,
      });
      state.competitions[target.id] = target;
      state.seasons[0].competitionClubs[target.id] = [];
      state.clubs['club:a'].strength = 'average';
      state.clubs['club:a'].nextCompetitionId = target.id;

      expect(gameStateSchema.safeParse(state).success).toBe(true);
      expect(() => assertReferentialIntegrity(state)).not.toThrow();
    });

    it('accepts a 19-team current league', () => {
      const state = validState();
      const comp = state.competitions['competition:mini'];
      const ids = ['club:a'];
      for (let i = 2; i <= 19; i += 1) {
        const club = makeClub({ id: `club:${i}`, competitionId: comp.id, countryId: 'country:eng', tier: 1 });
        state.clubs[club.id] = club;
        ids.push(club.id);
      }
      comp.teamCount = 19;
      state.seasons[0].competitionClubs[comp.id] = ids;

      expect(gameStateSchema.safeParse(state).success).toBe(true);
      expect(() => assertReferentialIntegrity(state)).not.toThrow();
    });

    it('does not compare cup competition club count to teamCount', () => {
      const state = validState();
      const cup = makeCompetition({
        id: 'competition:cup',
        name: 'FA Cup',
        shortName: 'Cup',
        type: 'cup',
        countryId: 'country:eng',
        tier: null,
        teamCount: 64,
      });
      state.competitions[cup.id] = cup;
      // Current season has only 1 club enrolled in the cup
      state.seasons[0].competitionClubs[cup.id] = ['club:a'];

      expect(() => assertReferentialIntegrity(state)).not.toThrow();
    });

    it('accepts optional stoppageMinute, addedTime, and lineup absences and rejects out-of-range stoppageMinute', () => {
      const state = validState();
      const clubB = makeClub({
        id: 'club:b',
        competitionId: 'competition:mini',
        countryId: 'country:eng',
        tier: 1,
      });
      state.clubs[clubB.id] = clubB;
      state.seasons[0].competitionClubs['competition:mini'] = ['club:a', 'club:b'];

      const homeStarters = Array.from({ length: 11 }, (_, i) => `player:h${i}`);
      const awayStarters = Array.from({ length: 11 }, (_, i) => `player:a${i}`);
      const baseMatch = {
        id: 'match:1',
        fixtureId: 'fixture:1',
        competitionId: 'competition:mini',
        week: 1,
        date: '2025-08-16',
        homeClubId: 'club:a',
        awayClubId: 'club:b',
        homeScore: 1,
        awayScore: 0,
        homePenaltyScore: null,
        awayPenaltyScore: null,
        duration: 90 as const,
        status: 'completed' as const,
        homeLineup: {
          formation: '4-3-3' as const,
          starters: homeStarters,
          bench: [],
          captainId: homeStarters[0],
          absences: [
            { playerId: 'player:a', reason: 'injured' as const, detail: 'Hamstring · 2w' },
          ],
        },
        awayLineup: {
          formation: '4-4-2' as const,
          starters: awayStarters,
          bench: [],
          captainId: awayStarters[0],
        },
        homeCoachId: 'staff:a',
        awayCoachId: 'staff:a',
        refereeId: 'referee:a',
        events: [
          {
            id: 'ev:1',
            minute: 90,
            stoppageMinute: 4,
            type: 'goal' as const,
            clubId: 'club:a',
            playerId: homeStarters[9],
            scoreAfter: { home: 1, away: 0 },
          },
        ],
        stats: {
          home: { possession: 50, shots: 10, shotsOnTarget: 4, corners: 5, fouls: 10, offsides: 1, yellowCards: 1, redCards: 0, xg: 1.2 },
          away: { possession: 50, shots: 8, shotsOnTarget: 2, corners: 3, fouls: 12, offsides: 2, yellowCards: 2, redCards: 0, xg: 0.7 },
        },
        playerRatings: { [homeStarters[9]]: 8.0 },
        addedTime: { firstHalf: 2, secondHalf: 6 },
      };

      const withNewFields = structuredClone(state);
      (withNewFields.seasons[0].matches as Record<string, unknown>)['match:1'] = baseMatch;
      const parsed = gameStateSchema.safeParse(withNewFields);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        const m = parsed.data.seasons[0].matches['match:1'] as typeof baseMatch;
        expect(m.addedTime).toEqual({ firstHalf: 2, secondHalf: 6 });
        expect(m.events[0].stoppageMinute).toBe(4);
        expect(m.homeLineup.absences).toHaveLength(1);
      }

      const invalidStoppage = structuredClone(withNewFields);
      (invalidStoppage.seasons[0].matches['match:1'] as typeof baseMatch).events[0].stoppageMinute = 16;
      expect(gameStateSchema.safeParse(invalidStoppage).success).toBe(false);

      const zeroStoppage = structuredClone(withNewFields);
      (zeroStoppage.seasons[0].matches['match:1'] as typeof baseMatch).events[0].stoppageMinute = 0;
      expect(gameStateSchema.safeParse(zeroStoppage).success).toBe(false);
    });
  });

  it('accepts award snapshots and still accepts states without awards', () => {
    const state = validState();
    expect(gameStateSchema.safeParse(state).success).toBe(true);

    const seasonId = state.seasons[0].id;
    const withAwards = structuredClone(state);
    withAwards.awards = {
      [seasonId]: {
        seasonId,
        year: 2025,
        ballonDor: [{ personId: 'player:a', score: 8.4, detail: '8.40 avg rating' }],
        goldenBoot: [],
        youngPlayer: [],
        bestGoalkeeper: [],
        managerOfYear: [],
        legends: [],
        legendTopScorer: [],
      },
    };
    expect(gameStateSchema.safeParse(withAwards).success).toBe(true);

    const envelope = createExportEnvelope(withAwards, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const parsed = parseExportJson(JSON.stringify(envelope));
    expect(parsed.envelope.career.awards?.[seasonId]?.ballonDor[0]?.personId).toBe('player:a');
  });

  it('accepts team-of-tournament snapshots and states without them', () => {
    const state = validState();
    expect(gameStateSchema.safeParse(state).success).toBe(true);

    const seasonId = state.seasons[0].id;
    const withXI = structuredClone(state);
    withXI.teamOfTournament = {
      [seasonId]: {
        'competition:eng-premier-league': {
          seasonId,
          competitionId: 'competition:eng-premier-league',
          formation: '4-5-1',
          players: [
            { playerId: 'player:a', position: 'GK', score: 8.4, detail: '8.40 avg rating · 0 goals · 0 assists' },
          ],
        },
      },
    };
    expect(gameStateSchema.safeParse(withXI).success).toBe(true);

    const envelope = createExportEnvelope(withXI, '0.1.0', '2026-10-29T12:00:00.000Z');
    expect(exportEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const parsed = parseExportJson(JSON.stringify(envelope));
    expect(parsed.envelope.career.teamOfTournament?.[seasonId]?.['competition:eng-premier-league']?.players[0]?.playerId).toBe('player:a');
  });

  it('preserves the historical club id on a tournament XI entry through export and import', () => {
    const state = validState();
    const seasonId = state.seasons[0].id;
    const withXI = structuredClone(state);
    withXI.teamOfTournament = {
      [seasonId]: {
        'competition:eng-premier-league': {
          seasonId,
          competitionId: 'competition:eng-premier-league',
          formation: '4-3-3',
          players: [
            { playerId: 'player:a', position: 'GK', score: 8.4, detail: '8.40 avg rating · 0 goals · 0 assists' },
          ],
        },
      },
    };
    Object.assign(withXI.teamOfTournament[seasonId]['competition:eng-premier-league'].players[0], {
      clubId: 'club:eng-arsenal',
    });

    const envelope = createExportEnvelope(withXI, '0.1.0', '2026-10-29T12:00:00.000Z');
    const parsed = parseExportJson(JSON.stringify(envelope));
    const entry = parsed.envelope.career.teamOfTournament?.[seasonId]?.['competition:eng-premier-league']?.players[0] as { clubId?: string } | undefined;
    expect(entry?.clubId).toBe('club:eng-arsenal');
  });

  it('accepts transfers with optional national-team origin and destination', () => {
    const state = validState();
    const withNt = structuredClone(state);
    const head = withNt.staff['staff:a'];
    withNt.seasons[0].transfers.push({
      id: 'transfer:nt', seasonId: withNt.seasons[0].id, type: 'staff', window: 'offseason', week: 1,
      staffId: head.id, fromClubId: null, toClubId: head.clubId,
      fromNationalTeamId: 'nt:senior:country:eng', toNationalTeamId: null,
      fee: 0, salary: head.salary,
    });
    const parsed = gameStateSchema.safeParse(withNt);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.seasons[0].transfers.find(t => t.id === 'transfer:nt')).toMatchObject({ fromNationalTeamId: 'nt:senior:country:eng', toNationalTeamId: null });
  });

  it('accepts widened 2022 multi-round WCQ stages, wcqRound 3/4, bye teams, and cycle snapshots while remaining backward-compatible with legacy saves', () => {
    const state = validState();
    const comp = makeCompetition({
      id: 'competition:wcq-afc',
      name: 'World Cup Qualifiers (AFC)',
      shortName: 'WCQ AFC',
      countryId: null,
      teamCount: 46,
      tier: 1,
      type: 'international_qualifier',
      format: 'wc_qualifier',
    });
    state.competitions[comp.id] = comp;
    state.nationalTeams = {
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1800,
        fifaRank: 1,
        previousFifaRank: 1,
        strengthTier: 'strong',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      },
      'nt:senior:country:eng2': {
        id: 'nt:senior:country:eng2',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1700,
        fifaRank: 2,
        previousFifaRank: 2,
        strengthTier: 'strong',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      },
    };

    const withNewWcq = structuredClone(state);
    withNewWcq.seasons[0].fixtures.push({
      id: 'fixture:wcq-afc-r4',
      seasonId: withNewWcq.seasons[0].id,
      competitionId: comp.id,
      week: 23,
      round: 1,
      date: '2026-03-01',
      homeClubId: 'nt:senior:country:eng',
      awayClubId: 'nt:senior:country:eng2',
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'playoff',
      leg: null,
      wcqRound: 4,
      isInternational: true,
      isNeutralVenue: true,
    });
    withNewWcq.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: 'nt:senior:country:eng',
      worldCupHostIds: ['nt:senior:country:eng'],
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierStage: {
        'competition:wcq-afc': 'preliminary',
        'competition:wcq-concacaf': 'round3',
      },
      qualifierByeTeams: {
        'competition:wcq-afc': ['nt:senior:country:eng'],
      },
      wcqCycleSnapshots: {
        '2026': {
          targetWorldCupYear: 2026,
          worldCupHostIds: ['nt:senior:country:eng'],
          isCompressed: true,
          qualifierStage: { 'competition:wcq-afc': 'complete' },
          qualifierRound1Groups: { 'competition:wcq-afc': { A: ['nt:senior:country:eng', 'nt:senior:country:eng2'] } },
          qualifierRound1Standings: {},
          qualifierRound2Groups: {},
          qualifierRound2Standings: {},
          qualifierDirectQualified: { AFC: ['nt:senior:country:eng2'] },
          qualifierPlayoffCandidate: {},
          continentalQualifiers: { AFC: ['nt:senior:country:eng', 'nt:senior:country:eng2'] },
        },
      },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    // Must pass both Zod schema and fast-path export/import round-trip
    expect(gameStateSchema.safeParse(withNewWcq).success).toBe(true);
    const parsedNew = parseExportJson(JSON.stringify(createExportEnvelope(withNewWcq, '1.6.6')));
    expect(parsedNew.envelope.career.seasons[0].fixtures[0].wcqRound).toBe(4);
    expect(parsedNew.envelope.career.internationalCycle?.qualifierStage?.['competition:wcq-afc']).toBe('preliminary');

    // Legacy save without qualifierByeTeams or wcqCycleSnapshots must still pass
    const legacy = structuredClone(state);
    legacy.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: 'nt:senior:country:eng',
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierStage: { 'competition:wcq-afc': 'round1' },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    expect(gameStateSchema.safeParse(legacy).success).toBe(true);
    const parsedLegacy = parseExportJson(JSON.stringify(createExportEnvelope(legacy, '1.6.5')));
    expect(parsedLegacy.envelope.career.internationalCycle?.targetWorldCupYear).toBe(2026);
  });
});
