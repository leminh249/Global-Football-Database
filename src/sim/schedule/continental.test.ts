import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions } from '../../data/seedData';
import { makeSeason, makeStanding } from '../../test/fixtures';
import { createRng } from '../rng';
import { generateContinentalLeaguePhase, selectEuropeanClubs, UEFA_SLOTS } from './continental';
import { generateDomesticFixtures } from './domestic';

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

  it('uses the previous season table when one is available', () => {
    const premierClubs = season.competitionClubs['competition:eng-premier-league'];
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
    expect(premierUcl).toEqual(premierClubs.slice(0, 8));
    expect(premierUel).toEqual(premierClubs.slice(8, 16));
  });

  it('ranks every current club with previous-season points ahead of unranked clubs', () => {
    const premierClubs = season.competitionClubs['competition:eng-premier-league'];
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
    expect(premierUcl).toEqual(ranked.slice(0, 8));
    expect(premierUcl).not.toContain(premierClubs[0]);
  });
});

describe('generateContinentalLeaguePhase', () => {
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

    expect(() => generateContinentalLeaguePhase({ ...input, clubIds: allTop.slice(0, 35) })).toThrow(/36/);
  });
});

describe('combined calendar', () => {
  it('never gives a club two matches on one date or fewer than two rest days', () => {
    const domestic = competitions
      .filter((competition) => competition.type === 'league')
      .flatMap((competition) => generateDomesticFixtures({
        competition,
        clubIds: clubs.filter((club) => club.competitionId === competition.id).map((club) => club.id),
        seasonId: season.id,
        seasonYear: season.year,
        rng: createRng(`domestic:${competition.id}`),
      }));
    const { ucl, uel } = selectEuropeanClubs({ clubs, season });
    const european = [
      generateContinentalLeaguePhase({
        competitionId: 'competition:uefa-champions-league',
        clubIds: ucl, seasonId: season.id, seasonYear: season.year, rng: createRng('ucl'),
      }),
      generateContinentalLeaguePhase({
        competitionId: 'competition:uefa-europa-league',
        clubIds: uel, seasonId: season.id, seasonYear: season.year, rng: createRng('uel'),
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
