import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import { gameStateSchema, parseGameStateFast } from '../../domain/schema';
import { makeFixture, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { buildDomesticSlots } from '../schedule/domestic';
import {
  getSummerTournamentsForYear,
  INTERNATIONAL_COMPETITIONS,
  isDrawnTournament,
  isInternationalCompetition,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
  REGIONAL_MEMBERSHIP,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20_WORLD_CUP_SLOTS,
  U20Q_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import { registerInternationalCompetitions } from './index';

describe('sim/international/competitions & FIFA Days calendar', () => {
  it('maps multi-year summer tournaments accurately across 2026-2030', () => {
    const y2026 = getSummerTournamentsForYear(2026).map((t) => t.competitionId);
    expect(y2026).toContain('competition:fifa-world-cup');
    expect(y2026).toContain('competition:aff-championship');
    expect(y2026).toContain('competition:waff-championship');
    expect(y2026).toContain('competition:saff-championship');
    expect(y2026).not.toContain('competition:afc-asian-cup');
    expect(y2026).not.toContain('competition:fifa-u20-world-cup');

    const y2027 = getSummerTournamentsForYear(2027).map((t) => t.competitionId);
    expect(y2027).toContain('competition:afc-asian-cup');
    expect(y2027).toContain('competition:caf-afcon');
    expect(y2027).toContain('competition:concacaf-gold-cup');
    expect(y2027).toContain('competition:fifa-u20-world-cup');
    expect(y2027).not.toContain('competition:fifa-world-cup');
    expect(y2027).not.toContain('competition:aff-championship');

    const y2028 = getSummerTournamentsForYear(2028).map((t) => t.competitionId);
    expect(y2028).toContain('competition:uefa-euro');
    expect(y2028).toContain('competition:conmebol-copa-america');
    expect(y2028).toContain('competition:ofc-nations-cup');
    expect(y2028).toContain('competition:aff-championship');

    const y2029 = getSummerTournamentsForYear(2029).map((t) => t.competitionId);
    expect(y2029).toContain('competition:caf-afcon');
    expect(y2029).toContain('competition:concacaf-gold-cup');
    expect(y2029).toContain('competition:fifa-u20-world-cup');
  });

  it('schedules all 46 domestic rounds while skipping the 4 FIFA break weeks', () => {
    const slots = buildDomesticSlots('competition:eng-championship', 2025, 46);
    expect(slots.length).toBe(46);
    const breakSet = new Set<number>(INTERNATIONAL_BREAK_WEEKS);
    for (const slot of slots) {
      expect(breakSet.has(slot.week)).toBe(false);
    }
  });

  it('validates all regional membership country IDs exist in countries.json', () => {
    const countryIds = new Set(loadCountries().map((c) => c.id));
    for (const [region, members] of Object.entries(REGIONAL_MEMBERSHIP)) {
      expect(members.length, `${region} has members`).toBeGreaterThanOrEqual(4);
      for (const id of members) {
        expect(countryIds.has(id), `${region} includes valid ${id}`).toBe(true);
      }
    }
    expect(INTERNATIONAL_COMPETITIONS.length).toBeGreaterThanOrEqual(18);
  });

  it('marks all 7 senior international tournaments plus FIFA U-20 World Cup as drawn and excludes regional/qualifiers', () => {
    const expectedDrawn = [
      'competition:fifa-world-cup',
      'competition:fifa-u20-world-cup',
      'competition:uefa-euro',
      'competition:afc-asian-cup',
      'competition:conmebol-copa-america',
      'competition:caf-afcon',
      'competition:concacaf-gold-cup',
      'competition:ofc-nations-cup',
    ];
    for (const id of expectedDrawn) {
      expect(isDrawnTournament(id)).toBe(true);
    }
    expect(isDrawnTournament('competition:aff-championship')).toBe(false);
    expect(isDrawnTournament('competition:wcq-uefa')).toBe(false);
    expect(isDrawnTournament('competition:u20q-uefa')).toBe(false);
  });

  it('configures 48-team FIFA U-20 World Cup slots, expanded continental finals, and 6 U-20 qualifiers', () => {
    expect(U20_WORLD_CUP_SLOTS).toEqual({
      UEFA: 11,
      CAF: 10,
      AFC: 9,
      CONCACAF: 8,
      CONMEBOL: 7,
      OFC: 3,
    });
    expect(Object.values(U20_WORLD_CUP_SLOTS).reduce((sum, n) => sum + n, 0)).toBe(48);

    const u20Wc = INTERNATIONAL_COMPETITIONS.find((c) => c.id === 'competition:fifa-u20-world-cup');
    expect(u20Wc?.teamCount).toBe(48);
    expect(u20Wc?.format).toBe('world_cup_48');

    const confs = ['UEFA', 'CAF', 'AFC', 'CONCACAF', 'CONMEBOL', 'OFC'] as const;
    for (const conf of confs) {
      const qId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
      const qComp = INTERNATIONAL_COMPETITIONS.find((c) => c.id === qId);
      expect(qComp, `missing qualifier ${qId}`).toBeDefined();
      expect(qComp?.type).toBe('international_u20');
      expect(qComp?.format).toBe('u20_qualifier');
      expect(U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf]).toBeTruthy();
    }

    const evenSpecs = Object.fromEntries(
      getSummerTournamentsForYear(2026).map((s) => [s.competitionId, s]),
    );
    expect(evenSpecs['competition:uefa-u19-championship']?.targetTeams).toBe(16);
    expect(evenSpecs['competition:caf-u20-afcon']?.targetTeams).toBe(16);
    expect(evenSpecs['competition:afc-u20-asian-cup']?.targetTeams).toBe(16);
    expect(evenSpecs['competition:concacaf-u20-championship']?.targetTeams).toBe(12);
    expect(evenSpecs['competition:conmebol-u20-championship']?.targetTeams).toBe(8);
    expect(evenSpecs['competition:conmebol-u20-championship']?.groupSize).toBe(4);
    expect(evenSpecs['competition:ofc-u19-championship']?.targetTeams).toBe(8);

    const oddSpecs = Object.fromEntries(
      getSummerTournamentsForYear(2027).map((s) => [s.competitionId, s]),
    );
    expect(oddSpecs['competition:fifa-u20-world-cup']?.targetTeams).toBe(48);
  });

  it('validates u20Assists, u20ContinentalQualifiers, and new formats in gameStateSchema', () => {
    const player = makePlayer({ id: 'player:1', u20Caps: 5, u20Goals: 2, u20Assists: 3 });
    const season = makeSeason({ id: 'season:2025-26', year: 2025 });
    const state = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      players: { [player.id]: player },
      competitions: {
        'competition:fifa-u20-world-cup': {
          id: 'competition:fifa-u20-world-cup',
          name: 'FIFA U-20 World Cup',
          shortName: 'U-20 WC',
          type: 'international_u20',
          countryId: null,
          tier: 1,
          logo: null,
          teamCount: 48,
          format: 'world_cup_48',
        },
        'competition:u20q-afc': {
          id: 'competition:u20q-afc',
          name: 'AFC U-20 Asian Cup Qualifiers',
          shortName: 'AFC U-20 Q',
          type: 'international_u20',
          countryId: null,
          tier: 1,
          logo: null,
          teamCount: 46,
          format: 'u20_qualifier',
        },
      },
      internationalCycle: {
        targetWorldCupYear: 2026,
        worldCupHostId: null,
        lastHostConfederationIndex: -1,
        qualifierStandings: {},
        qualifierGroups: {},
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
        u20ContinentalQualifiers: { 'AFC:2026': ['nt:u20:country:jpn'] },
      },
    });
    const parsed = gameStateSchema.safeParse(state);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.players['player:1'].u20Assists).toBe(3);
      expect(parsed.data.internationalCycle?.u20ContinentalQualifiers?.['AFC:2026']).toEqual([
        'nt:u20:country:jpn',
      ]);
    }
  });

  it('safely upgrades competition metadata on pre-update saves unless current-season fixtures exist', () => {
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      fixtures: [makeFixture({ competitionId: 'competition:uefa-u19-championship' })],
    });
    const state = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      competitions: {
        'competition:fifa-u20-world-cup': {
          id: 'competition:fifa-u20-world-cup',
          name: 'FIFA U-20 World Cup',
          shortName: 'U-20 WC',
          type: 'international_u20',
          countryId: null,
          tier: 1,
          logo: null,
          teamCount: 24,
          format: 'group_knockout',
        },
        'competition:uefa-u19-championship': {
          id: 'competition:uefa-u19-championship',
          name: 'UEFA European Under-19 Championship',
          shortName: 'UEFA U-19',
          type: 'international_u20',
          countryId: null,
          tier: 1,
          logo: null,
          teamCount: 8,
          format: 'group_knockout',
        },
      },
    });

    registerInternationalCompetitions(state);

    // No fixtures for U-20 WC yet -> safely upgraded to 48 / world_cup_48
    expect(state.competitions['competition:fifa-u20-world-cup'].teamCount).toBe(48);
    expect(state.competitions['competition:fifa-u20-world-cup'].format).toBe('world_cup_48');
    // Existing fixture for UEFA U-19 -> keep in-progress metadata untouched
    expect(state.competitions['competition:uefa-u19-championship'].teamCount).toBe(8);
    // New 6 U-20 qualifiers registered
    expect(state.competitions['competition:u20q-uefa']?.format).toBe('u20_qualifier');

    // Revealed legacy 24-team draw before fixtures exist -> must NOT overwrite teamCount/format
    const drawnSeason = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      fixtures: [],
      tournamentDraws: {
        'competition:fifa-u20-world-cup': {
          hosts: ['nt:u20:country:arg'],
          groups: { A: ['nt:u20:country:arg'] },
        },
      },
    });
    const drawnState = makeGameState({
      seasons: [drawnSeason],
      currentSeasonId: drawnSeason.id,
      competitions: {
        'competition:fifa-u20-world-cup': {
          id: 'competition:fifa-u20-world-cup',
          name: 'FIFA U-20 World Cup',
          shortName: 'U-20 WC',
          type: 'international_u20',
          countryId: null,
          tier: 1,
          logo: null,
          teamCount: 24,
          format: 'group_knockout',
        },
      },
    });
    registerInternationalCompetitions(drawnState);
    expect(drawnState.competitions['competition:fifa-u20-world-cup'].teamCount).toBe(24);
    expect(drawnState.competitions['competition:fifa-u20-world-cup'].format).toBe('group_knockout');
  });

  it('configures Copa America as 10 CONMEBOL teams in 2 groups of 5 with no guests', () => {
    const copaComp = INTERNATIONAL_COMPETITIONS.find((c) => c.id === 'competition:conmebol-copa-america');
    expect(copaComp?.teamCount).toBe(10);
    const copaSpec = getSummerTournamentsForYear(2028).find(
      (s) => s.competitionId === 'competition:conmebol-copa-america',
    );
    expect(copaSpec?.targetTeams).toBe(10);
    expect(copaSpec?.groupSize).toBe(5);
    expect(copaSpec?.allowGuestsFrom).toBeUndefined();
  });

  it('accepts both legacy and populated venue/pot fields in gameStateSchema', () => {
    const legacySeason = makeSeason({
      fixtures: [makeFixture({ venueHostId: 'nt:senior:country:bra' })],
      tournamentDraws: {
        'competition:fifa-world-cup': {
          hosts: ['nt:senior:country:bra'],
          groups: { A: ['nt:senior:country:bra', 'nt:senior:country:arg'] },
        },
      },
    });
    const legacyState = makeGameState({ seasons: [legacySeason], currentSeasonId: legacySeason.id });
    expect(gameStateSchema.safeParse(legacyState).success).toBe(true);

    const populatedSeason = makeSeason({
      fixtures: [
        makeFixture({
          venueHostId: 'nt:senior:country:bra',
          venueStadium: 'Maracana',
          venueCity: 'Rio de Janeiro',
        }),
      ],
      tournamentDraws: {
        'competition:fifa-world-cup': {
          hosts: ['nt:senior:country:bra'],
          pots: [['nt:senior:country:bra'], ['nt:senior:country:arg']],
          groups: { A: ['nt:senior:country:bra', 'nt:senior:country:arg'] },
        },
      },
    });
    const populatedState = makeGameState({ seasons: [populatedSeason], currentSeasonId: populatedSeason.id });
    const parsed = gameStateSchema.safeParse(populatedState);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.seasons[0].fixtures[0].venueStadium).toBe('Maracana');
      expect(parsed.data.seasons[0].fixtures[0].venueCity).toBe('Rio de Janeiro');
      expect(parsed.data.seasons[0].tournamentDraws?.['competition:fifa-world-cup']?.pots).toEqual([
        ['nt:senior:country:bra'],
        ['nt:senior:country:arg'],
      ]);
    }
  });

  it('registers all 6 confederation Nations League competitions and validates schema fields', () => {
    const confs = ['UEFA', 'AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC'] as const;
    for (const conf of confs) {
      const compId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf];
      const comp = INTERNATIONAL_COMPETITIONS.find((c) => c.id === compId);
      expect(comp, `missing Nations League for ${conf}`).toBeDefined();
      expect(comp?.type).toBe('international_nations_league');
      expect(comp?.format).toBe('nations_league');
      expect(isInternationalCompetition(comp)).toBe(true);
      expect(isDrawnTournament(compId)).toBe(false);
    }

    const season = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      regionalAlternateSquads: { 'nt:senior:country:kor': ['player:1'] },
    });
    const state = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      competitions: Object.fromEntries(
        confs.map((conf) => {
          const comp = INTERNATIONAL_COMPETITIONS.find(
            (c) => c.id === NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf],
          )!;
          return [comp.id, comp];
        }),
      ),
      internationalCycle: {
        targetWorldCupYear: 2030,
        worldCupHostId: null,
        lastHostConfederationIndex: -1,
        qualifierStandings: {},
        qualifierGroups: {},
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
        nationsLeagueTiers: {
          'competition:uefa-nations-league': { 'nt:senior:country:rus': 'B' },
        },
      },
    });
    expect(gameStateSchema.safeParse(state).success).toBe(true);
    expect(parseGameStateFast(state)).not.toBeNull();
  });
});
