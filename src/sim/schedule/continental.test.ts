import { describe, expect, it } from 'vitest';
import type { Club } from '../../domain/types';
import { loadClubs, loadCompetitions } from '../../data/seedData';
import { makeGameState, makeSeason, makeStanding, makeClub } from '../../test/fixtures';
import { createRng } from '../rng';
import {
  generateContinentalLeaguePhase,
  initializeContinentalCompetitions,
  selectEuropeanClubs,
  selectConfederationClubs,
  UEFA_SLOTS,
  CONFEDERATION_PYRAMIDS,
} from './continental';
import { generateDomesticFixtures } from './domestic';

const UCL = 'competition:uefa-champions-league';
const UEL = 'competition:uefa-europa-league';
const UECL = 'competition:uefa-conference-league';
const clubs = loadClubs();
const competitions = loadCompetitions();
const topLeagueIds = competitions.filter((c) => c.type === 'league' && c.tier === 1).map((c) => c.id);
const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  competitionClubs: Object.fromEntries(
    competitions.filter((c) => c.type === 'league').map((c) => [c.id, clubs.filter((club) => club.competitionId === c.id).map((club) => club.id)]),
  ),
});

describe('selectEuropeanClubs', () => {
  it('selects 36 disjoint clubs for each competition from the five top leagues', () => {
    const { ucl, uel } = selectEuropeanClubs({ clubs, season });
    expect(ucl).toHaveLength(36);
    expect(uel).toHaveLength(36);
    expect(new Set([...ucl, ...uel]).size).toBe(72);
    expect([...ucl, ...uel].every((id) => topLeagueIds.includes(clubs.find((c) => c.id === id)!.competitionId))).toBe(true);
    for (const [competitionId, slots] of Object.entries(UEFA_SLOTS)) {
      const count = (ids: string[]) => ids.filter((id) => clubs.find((c) => c.id === id)!.competitionId === competitionId).length;
      expect(count(ucl)).toBe(slots.ucl);
      expect(count(uel)).toBe(slots.uel);
    }
  });

  it('selects 36 disjoint Conference League clubs from the remaining pool', () => {
    const { ucl, uel, uecl } = selectEuropeanClubs({ clubs, season });
    expect(uecl).toHaveLength(36);
    expect(new Set([...ucl, ...uel, ...uecl]).size).toBe(108);
    for (const id of uecl) {
      expect(ucl).not.toContain(id);
      expect(uel).not.toContain(id);
    }
  });

  it('uses the previous season table when one is available', () => {
    const premierClubs = season.competitionClubs['competition:eng-premier-league'];
    const slots = UEFA_SLOTS['competition:eng-premier-league'];
    const previousSeason = makeSeason({
      id: 'season:2024-25',
      standings: {
        'competition:eng-premier-league': premierClubs.map((clubId, index) => makeStanding({
          competitionId: 'competition:eng-premier-league',
          clubId,
          points: 100 - index,
        })),
      },
    });
    const { ucl, uel } = selectEuropeanClubs({ clubs, season, previousSeason });
    const premierUcl = ucl.filter((id) => premierClubs.includes(id));
    const premierUel = uel.filter((id) => premierClubs.includes(id));
    expect(premierUcl).toEqual(premierClubs.slice(0, slots.ucl));
    expect(premierUel).toEqual(premierClubs.slice(slots.ucl, slots.ucl + slots.uel));
  });

  it('ranks every current club with previous-season points ahead of unranked clubs', () => {
    const premierClubs = season.competitionClubs['competition:eng-premier-league'];
    const slots = UEFA_SLOTS['competition:eng-premier-league'];
    const ranked = premierClubs.slice(10);
    const previousSeason = makeSeason({
      id: 'season:2024-25',
      standings: {
        'competition:eng-premier-league': ranked.map((clubId, index) => makeStanding({
          competitionId: 'competition:eng-premier-league',
          clubId,
          points: 50 - index,
        })),
      },
    });
    const { ucl } = selectEuropeanClubs({ clubs, season, previousSeason });
    const premierUcl = ucl.filter((id) => premierClubs.includes(id));
    expect(premierUcl).toEqual(ranked.slice(0, slots.ucl));
    expect(premierUcl).not.toContain(premierClubs[0]);
  });
});

describe('generateContinentalLeaguePhase', () => {
  it.each(CONFEDERATION_PYRAMIDS)('keeps domestic opponents apart across all three $confederation cups', (config) => {
    const field = selectConfederationClubs(config, { clubs, season });
    const byId = Object.fromEntries(clubs.map((club) => [club.id, club]));
    for (const tier of ['c1', 'c2', 'c3'] as const) {
      const { fixtures } = generateContinentalLeaguePhase({
        competitionId: config[tier], clubIds: field[tier], clubs: byId,
        seasonId: season.id, seasonYear: season.year, rng: createRng(config[tier]),
      });
      for (const f of fixtures) {
        expect(byId[f.homeClubId].competitionId).not.toBe(byId[f.awayClubId].competitionId);
      }
      for (const id of field[tier]) {
        const own = fixtures.filter((f) => f.homeClubId === id || f.awayClubId === id);
        expect(new Set(own.map((f) => f.round)).size).toBe(8);
        expect(own.filter((f) => f.homeClubId === id)).toHaveLength(4);
        if (config.clubCount > 8) {
          expect(new Set(own.map((f) => f.homeClubId === id ? f.awayClubId : f.homeClubId)).size).toBe(8);
        }
      }
    }
  });

  it('creates eight balanced league-phase rounds', () => {
    const allTop = clubs.filter((c) => topLeagueIds.includes(c.competitionId)).slice(0, 36).map((c) => c.id);
    const { fixtures, standings } = generateContinentalLeaguePhase({
      competitionId: 'competition:uefa-champions-league',
      clubIds: allTop,
      seasonId: 'season:2025-26',
      seasonYear: 2025,
      rng: createRng('ucl'),
    });
    expect(fixtures).toHaveLength(144);
    expect(standings).toHaveLength(36);
    for (const clubId of allTop) {
      const own = fixtures.filter((f) => f.homeClubId === clubId || f.awayClubId === clubId);
      expect(own).toHaveLength(8);
      expect(own.filter((f) => f.homeClubId === clubId)).toHaveLength(4);
      expect(own.filter((f) => f.awayClubId === clubId)).toHaveLength(4);
      expect(new Set(own.map((f) => (f.homeClubId === clubId ? f.awayClubId : f.homeClubId))).size).toBe(8);
      expect(new Set(own.map((f) => f.date)).size).toBe(8);
    }
    expect(fixtures.every((f) => f.stage === 'league_phase')).toBe(true);
    expect(fixtures.every((f) => [3, 5, 7, 9, 11, 13, 15, 17].includes(f.week))).toBe(true);
  });

  it('creates zeroed standings, unique IDs, and deterministic fixtures', () => {
    const allTop = clubs.filter((c) => topLeagueIds.includes(c.competitionId)).slice(0, 36).map((c) => c.id);
    const input = {
      competitionId: 'competition:uefa-champions-league' as const,
      clubIds: allTop,
      seasonId: 'season:2025-26',
      seasonYear: 2025,
      rng: createRng('ucl-invariants'),
    };
    const first = generateContinentalLeaguePhase(input);
    const second = generateContinentalLeaguePhase({ ...input, rng: createRng('ucl-invariants') });
    expect(first).toEqual(second);

    expect(new Set(first.fixtures.map((fixture) => fixture.id)).size).toBe(144);
    expect(first.standings.map((standing) => standing.clubId)).toEqual(allTop);
    for (const standing of first.standings) {
      expect(standing).toMatchObject({
        competitionId: input.competitionId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
        form: [],
      });
    }
    for (const fixture of first.fixtures) {
      expect(fixture.status).toBe('scheduled');
      expect(fixture.homeScore).toBeNull();
      expect(fixture.awayScore).toBeNull();
      expect(fixture.matchId).toBeNull();
      expect(fixture.leg).toBeNull();
      expect(fixture.date).toMatch(/^2025-\d{2}-\d{2}$/);
    }

    expect(() => generateContinentalLeaguePhase({ ...input, clubIds: allTop.slice(0, 35) })).toThrow();
  });

  it('supports 24-club, 16-club, and 8-club continental league phases with 4 home and 4 away games per club', () => {
    for (const size of [24, 16, 8] as const) {
      const slice = clubs.slice(0, size).map((c) => c.id);
      const { fixtures, standings } = generateContinentalLeaguePhase({
        competitionId: `competition:test-${size}`,
        clubIds: slice,
        seasonId: 'season:2025-26',
        seasonYear: 2025,
        rng: createRng(`cont-${size}`),
      });
      expect(standings).toHaveLength(size);
      expect(fixtures).toHaveLength((size / 2) * 8);
      for (const clubId of slice) {
        const own = fixtures.filter((f) => f.homeClubId === clubId || f.awayClubId === clubId);
        expect(own).toHaveLength(8);
        expect(own.filter((f) => f.homeClubId === clubId)).toHaveLength(4);
        expect(own.filter((f) => f.awayClubId === clubId)).toHaveLength(4);
      }
    }
  });
});

describe('initializeContinentalCompetitions', () => {
  it('initializes two-legged C1, C2, and C3 qualification (preliminary) rounds for Weeks 1 and 2 across all 6 confederations', () => {
    const game = makeGameState({
      clubs: Object.fromEntries(clubs.map((club) => [club.id, club])),
      competitions: Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
      seasons: [structuredClone(season)],
      currentSeasonId: season.id,
    });
    const current = game.seasons[0];
    initializeContinentalCompetitions(game, createRng('continental-init'));

    for (const config of CONFEDERATION_PYRAMIDS) {
      for (const competitionId of [config.c1, config.c2, config.c3]) {
        expect(current.continentalStages[competitionId]).toBe('preliminary');
      }
      const c1Prelim = current.fixtures.filter((f) => f.competitionId === config.c1 && f.stage === 'preliminary');
      const c2Prelim = current.fixtures.filter((f) => f.competitionId === config.c2 && f.stage === 'preliminary');
      const c3Prelim = current.fixtures.filter((f) => f.competitionId === config.c3 && f.stage === 'preliminary');
      expect(c1Prelim).toHaveLength(config.qualifyingTies.c1 * 2);
      expect(c2Prelim).toHaveLength(config.qualifyingTies.c2 * 2);
      expect(c3Prelim).toHaveLength(config.qualifyingTies.c3 * 2);
      expect(c3Prelim.filter((f) => f.leg === 1 && f.week === 1)).toHaveLength(config.qualifyingTies.c3);
      expect(c3Prelim.filter((f) => f.leg === 2 && f.week === 2)).toHaveLength(config.qualifyingTies.c3);

      const allConfClubs = [
        ...current.competitionClubs[config.c1],
        ...current.competitionClubs[config.c2],
        ...current.competitionClubs[config.c3],
      ];
      expect(new Set(allConfClubs).size).toBe(config.clubCount * 3 + config.qualifyingTies.c3);
    }

    // UEFA: 29 direct + 14 qualifying (7 ties) = 43 in UCL;
    //       21 direct + 16 qualifying (8 ties) = 37 in UEL;
    //       20 direct + 16 qualifying (8 ties) = 36 in UECL (total = 116 disjoint)
    expect(current.competitionClubs[UCL]).toHaveLength(43);
    expect(current.competitionClubs[UEL]).toHaveLength(37);
    expect(current.competitionClubs[UECL]).toHaveLength(36);
    expect(new Set([
      ...current.competitionClubs[UCL],
      ...current.competitionClubs[UEL],
      ...current.competitionClubs[UECL],
    ]).size).toBe(116);

    const uclPrelim = current.fixtures.filter((fixture) => fixture.competitionId === UCL && fixture.stage === 'preliminary');
    const uelPrelim = current.fixtures.filter((fixture) => fixture.competitionId === UEL && fixture.stage === 'preliminary');
    const ueclPrelim = current.fixtures.filter((fixture) => fixture.competitionId === UECL && fixture.stage === 'preliminary');
    expect(uclPrelim).toHaveLength(14);
    expect(uelPrelim).toHaveLength(16);
    expect(ueclPrelim).toHaveLength(16);
    expect(uclPrelim.filter((f) => f.leg === 1 && f.week === 1)).toHaveLength(7);
    expect(uclPrelim.filter((f) => f.leg === 2 && f.week === 2)).toHaveLength(7);
    expect(uelPrelim.filter((f) => f.leg === 1 && f.week === 1)).toHaveLength(8);
    expect(uelPrelim.filter((f) => f.leg === 2 && f.week === 2)).toHaveLength(8);
    expect(ueclPrelim.filter((f) => f.leg === 1 && f.week === 1)).toHaveLength(8);
    expect(ueclPrelim.filter((f) => f.leg === 2 && f.week === 2)).toHaveLength(8);
  });

  it('skips a confederation when it lacks clubCount * 3 existing clubs without throwing', () => {
    const uefaConfig = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'UEFA')!;
    const uefaCountries = new Set(uefaConfig.countries);
    const reducedClubs = clubs.filter((club) => !uefaCountries.has(club.countryId));
    const reducedSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: Object.fromEntries(
        competitions.filter((c) => c.type === 'league').map((c) => [
          c.id,
          reducedClubs.filter((club) => club.competitionId === c.id).map((club) => club.id),
        ]),
      ),
    });
    const game = makeGameState({
      clubs: Object.fromEntries(reducedClubs.map((club) => [club.id, club])),
      competitions: Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
      seasons: [reducedSeason],
      currentSeasonId: reducedSeason.id,
    });

    expect(() => initializeContinentalCompetitions(game, createRng('continental-skip'))).not.toThrow();
    expect(reducedSeason.competitionClubs[UCL]).toBeUndefined();
    expect(reducedSeason.competitionClubs[UEL]).toBeUndefined();
    expect(reducedSeason.competitionClubs[UECL]).toBeUndefined();
    expect(reducedSeason.competitionClubs['competition:conmebol-libertadores']).toHaveLength(28);
  });

  it('excludes clubs currently in a custom league from the continental selection pool', () => {
    const uefaConfig = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'UEFA')!;
    const customCompId = 'competition:custom:eng-tier-3';
    const customClub = makeClub({
      id: 'club:custom-supergiant',
      name: 'Custom Supergiant FC',
      countryId: 'country:eng',
      competitionId: customCompId,
      tier: 1,
      reputation: 9999,
    });
    const game = makeGameState({
      clubs: {
        ...Object.fromEntries(clubs.map((club) => [club.id, club])),
        [customClub.id]: customClub,
      },
      competitions: {
        ...Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
        [customCompId]: {
          id: customCompId,
          name: 'Custom League',
          shortName: 'CL',
          countryId: 'country:eng',
          type: 'league',
          tier: 3,
          teamCount: 3,
          logo: '',
          format: 'double_round_robin',
          createdSeasonId: 'season:2025-26',
        },
      },
      seasons: [structuredClone(season)],
      currentSeasonId: season.id,
    });

    const { c1, c2, c3 } = selectConfederationClubs(uefaConfig, {
      clubs: Object.values(game.clubs),
      season: game.seasons[0],
    });
    expect([...c1, ...c2, ...c3]).not.toContain(customClub.id);

    initializeContinentalCompetitions(game, createRng('continental-custom-exclude'));
    for (const competitionId of [UCL, UEL, UECL]) {
      expect(game.seasons[0].competitionClubs[competitionId]).not.toContain(customClub.id);
    }
  });

  it('initializes the ASEAN Club Championship: 16 AFF clubs in an 8-round league phase', () => {
    const ACC = 'competition:asean-club-championship';
    const game = makeGameState({
      clubs: Object.fromEntries(clubs.map((club) => [club.id, club])),
      competitions: Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
      seasons: [structuredClone(season)],
      currentSeasonId: season.id,
    });
    const current = game.seasons[0];

    initializeContinentalCompetitions(game, createRng('asean-club-init'));

    expect(game.competitions[ACC]).toMatchObject({ type: 'continental', format: 'continental_league_phase', teamCount: 16 });
    expect(current.continentalStages[ACC]).toBe('league_phase');
    const accClubs = current.competitionClubs[ACC] ?? [];
    expect(accClubs).toHaveLength(16);
    expect(new Set(accClubs).size).toBe(16);
    const affCountries = new Set([
      'country:vie', 'country:tha', 'country:idn', 'country:mas', 'country:sgp',
      'country:phi', 'country:mya', 'country:cam', 'country:lao', 'country:bru', 'country:tls',
    ]);
    const byId = new Map(clubs.map((club) => [club.id, club]));
    expect(accClubs.every((id) => affCountries.has(byId.get(id)!.countryId))).toBe(true);
    // One continental competition per club: no overlap with the AFC pyramids.
    const afcClubs = new Set([
      ...(current.competitionClubs['competition:afc-champions-league-elite'] ?? []),
      ...(current.competitionClubs['competition:afc-champions-league-two'] ?? []),
      ...(current.competitionClubs['competition:afc-challenge-league'] ?? []),
    ]);
    expect(accClubs.some((id) => afcClubs.has(id))).toBe(false);
    const fixtures = current.fixtures.filter((f) => f.competitionId === ACC);
    expect(fixtures).toHaveLength(64);
    expect(fixtures.every((f) => f.stage === 'league_phase')).toBe(true);
    expect(current.standings[ACC]).toHaveLength(16);
  });

  it('registers the ASEAN Club Championship on legacy saves without it', () => {
    const ACC = 'competition:asean-club-championship';
    const legacyCompetitions = Object.fromEntries(
      competitions.filter((c) => c.id !== ACC).map((c) => [c.id, c]),
    );
    const game = makeGameState({
      clubs: Object.fromEntries(clubs.map((club) => [club.id, club])),
      competitions: legacyCompetitions,
      seasons: [structuredClone(season)],
      currentSeasonId: season.id,
    });

    initializeContinentalCompetitions(game, createRng('asean-club-legacy'));

    expect(game.competitions[ACC]).toBeDefined();
    expect(game.seasons[0].competitionClubs[ACC]).toHaveLength(16);
  });
});

describe('combined calendar', () => {
  it('never gives a club two matches on one date or fewer than two rest days', () => {
    const domestic = competitions
      .filter((competition) => competition.type === 'league' && clubs.some((club) => club.competitionId === competition.id))
      .flatMap((competition) => generateDomesticFixtures({
        competition,
        clubIds: clubs.filter((club) => club.competitionId === competition.id).map((club) => club.id),
        seasonId: season.id,
        seasonYear: season.year,
        rng: createRng(`domestic:${competition.id}`),
      }));
    const { ucl, uel, uecl } = selectEuropeanClubs({ clubs, season });
    const european = [
      generateContinentalLeaguePhase({
        competitionId: UCL,
        clubIds: ucl, seasonId: season.id, seasonYear: season.year, rng: createRng('ucl'),
      }),
      generateContinentalLeaguePhase({
        competitionId: UEL,
        clubIds: uel, seasonId: season.id, seasonYear: season.year, rng: createRng('uel'),
      }),
      generateContinentalLeaguePhase({
        competitionId: UECL,
        clubIds: uecl, seasonId: season.id, seasonYear: season.year, rng: createRng('uecl'),
      }),
    ].flatMap((result) => result.fixtures);

    const byClub = new Map<string, string[]>();
    for (const fixture of [...domestic, ...european]) {
      for (const id of [fixture.homeClubId, fixture.awayClubId]) {
        byClub.set(id, [...(byClub.get(id) ?? []), fixture.date]);
      }
    }
    for (const dates of byClub.values()) {
      const unique = [...new Set(dates)].sort();
      expect(dates).toHaveLength(unique.length);
      for (let index = 1; index < unique.length; index += 1) {
        const gap = (Date.parse(unique[index]) - Date.parse(unique[index - 1])) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('CONFEDERATION_PYRAMIDS youth club counts', () => {
  it('allocates 32 youth clubs (8 groups of 4) for all 6 confederations including OFC', () => {
    expect(CONFEDERATION_PYRAMIDS).toHaveLength(6);
    for (const pyramid of CONFEDERATION_PYRAMIDS) {
      expect(pyramid.youthClubCount).toBe(32);
    }
  });
});

describe('CONFEDERATION_PYRAMIDS 211-nation expansion and slot redistribution', () => {
  it('contains all 211 countries across the 6 confederation pyramids', () => {
    const expectedCounts: Record<string, number> = {
      UEFA: 55,
      CONMEBOL: 10,
      CONCACAF: 35,
      AFC: 46,
      CAF: 54,
      OFC: 11,
    };
    for (const pyramid of CONFEDERATION_PYRAMIDS) {
      expect(pyramid.countries).toHaveLength(expectedCounts[pyramid.confederation]);
    }
    const totalCountries = CONFEDERATION_PYRAMIDS.reduce((acc, p) => acc + p.countries.length, 0);
    expect(totalCountries).toBe(211);
  });

  it('balances C1 and C2 slot sums to exact clubCount for all 6 confederations', () => {
    for (const pyramid of CONFEDERATION_PYRAMIDS) {
      const c1Sum = Object.values(pyramid.slots).reduce((sum, s) => sum + s.c1, 0);
      const c2Sum = Object.values(pyramid.slots).reduce((sum, s) => sum + s.c2, 0);
      expect(c1Sum).toBe(pyramid.clubCount);
      expect(c2Sum).toBe(pyramid.clubCount);
    }
  });

  it('guarantees at least one club per country in C3 when candidates exist', () => {
    const uefaConfig = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'UEFA')!;
    const mockClubs: Club[] = [];
    const compClubs: Record<string, string[]> = {};
    for (const [leagueId, slots] of Object.entries(uefaConfig.slots)) {
      const comp = competitions.find((c) => c.id === leagueId)!;
      const countryId = comp.countryId!;
      const cIds: string[] = [];
      const count = slots.c1 + slots.c2 + 3;
      for (let i = 0; i < count; i++) {
        const id = `club:mock-${countryId.replace('country:', '')}-${i + 1}`;
        mockClubs.push(
          makeClub({
            id,
            name: `Mock Club ${countryId} ${i + 1}`,
            countryId,
            competitionId: leagueId,
            tier: 1,
            reputation: 50 + (countryId === 'country:eng' ? 40 : 0) - i,
          }),
        );
        cIds.push(id);
      }
      compClubs[leagueId] = cIds;
    }

    const testSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: compClubs,
    });

    const { c1, c2, c3 } = selectConfederationClubs(uefaConfig, {
      clubs: mockClubs,
      season: testSeason,
    });

    expect(c1).toHaveLength(36);
    expect(c2).toHaveLength(36);
    expect(c3).toHaveLength(36);
    expect(new Set([...c1, ...c2, ...c3]).size).toBe(108);

    const c3ClubCountryIds = new Set(c3.map((id) => mockClubs.find((c) => c.id === id)!.countryId));
    // Only countries with a configured league have mock candidates here.
    const countriesWithCandidates = new Set(mockClubs.map((club) => club.countryId));
    for (const countryId of countriesWithCandidates) {
      expect(c3ClubCountryIds.has(countryId)).toBe(true);
    }
  });

  it('selects C1, C2, and C3 strictly from Tier 1 leagues using previous-season Tier 1 standings and excludes newly promoted Tier 2 clubs', () => {
    const afcConfig = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'AFC')!;
    const testClubs = structuredClone(clubs);
    const testSeason = structuredClone(season);

    // Simulate Phù Đổng Ninh Bình (rep 58) winning V.League 2 and being promoted to V.League 1,
    // replacing SHB Đà Nẵng (relegated to V.League 2).
    const ninhBinh = testClubs.find((c) => c.id === 'club:vie-phu-dong-ninh-binh')!;
    const daNang = testClubs.find((c) => c.id === 'club:vie-shb-da-nang')!;
    ninhBinh.tier = 1;
    ninhBinh.competitionId = 'competition:vie-v-league-1';
    ninhBinh.promotionHistory = [
      { seasonId: 'season:2024-25', fromCompetitionId: 'competition:vie-v-league-2', toCompetitionId: 'competition:vie-v-league-1', type: 'promoted' },
    ];
    daNang.tier = 2;
    daNang.competitionId = 'competition:vie-v-league-2';
    daNang.promotionHistory = [
      { seasonId: 'season:2024-25', fromCompetitionId: 'competition:vie-v-league-1', toCompetitionId: 'competition:vie-v-league-2', type: 'relegated' },
    ];

    const vLeague1PreviousClubs = testSeason.competitionClubs['competition:vie-v-league-1'];
    testSeason.competitionClubs['competition:vie-v-league-1'] = [
      ...vLeague1PreviousClubs.filter((id) => id !== daNang.id),
      ninhBinh.id,
    ];
    testSeason.competitionClubs['competition:vie-v-league-2'] = [
      ...testSeason.competitionClubs['competition:vie-v-league-2'].filter((id) => id !== ninhBinh.id),
      daNang.id,
    ];

    // Previous season V.League 1 standings: Thể Công - Viettel (rep 52) won the league (1st place)!
    const orderedPrevVLeague = [
      'club:vie-the-cong-viettel',
      ...vLeague1PreviousClubs.filter((id) => id !== 'club:vie-the-cong-viettel'),
    ];
    const previousSeason = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      standings: {
        'competition:vie-v-league-1': orderedPrevVLeague.map((clubId, index) => makeStanding({
          competitionId: 'competition:vie-v-league-1',
          clubId,
          points: 70 - index * 3,
        })),
      },
    });

    // Give Vietnam 0 C1/C2 slots (as if ranked 15th-16th in AFC) so its champion enters C3
    const slotTableOverride = {
      ...afcConfig.slots,
      'competition:vie-v-league-1': { c1: 0, c2: 0 },
      'competition:oma-professional-league': { c1: 1, c2: 1 },
    };

    const { c1, c2, c3, c3Extras } = selectConfederationClubs(afcConfig, {
      clubs: testClubs,
      season: testSeason,
      previousSeason,
      slotTableOverride,
    });

    // V.League 1 champion Viettel MUST enter AFC Challenge League (C3), NOT newly promoted Ninh Bình
    expect(c3).toContain('club:vie-the-cong-viettel');
    expect([...c1, ...c2, ...c3, ...c3Extras]).not.toContain(ninhBinh.id);

    // Every club selected for C1, C2, C3, and C3 qualification must be Tier 1
    const byId = new Map(testClubs.map((c) => [c.id, c]));
    for (const id of [...c1, ...c2, ...c3, ...c3Extras]) {
      expect(byId.get(id)?.tier).toBe(1);
    }
  });
});
