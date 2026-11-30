import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions, loadCountries } from '../../data/seedData';
import type { GameState, Season } from '../../domain/types';
import { makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
import { createRng } from '../rng';
import { computeConfederationCoefficientTable, type LeagueSlotAllocation } from './coefficients';
import { CONFEDERATION_PYRAMIDS, initializeContinentalCompetitions } from './continental';

const clubs = loadClubs();
const competitions = loadCompetitions();
const countries = loadCountries();

function makeWorld(seasons?: Season[]): GameState {
  const season = makeSeason({
    fixtures: [],
    competitionClubs: Object.fromEntries(competitions
      .filter((competition) => competition.type === 'league')
      .map((competition) => [competition.id, clubs
        .filter((club) => club.competitionId === competition.id).map((club) => club.id)])),
  });
  return makeGameState({
    clubs: Object.fromEntries(clubs.map((club) => [club.id, structuredClone(club)])),
    competitions: Object.fromEntries(competitions.map((competition) => [competition.id, competition])),
    countries: Object.fromEntries(countries.map((country) => [country.id, country])),
    seasons: seasons ?? [season],
    currentSeasonId: seasons?.at(-1)?.id ?? season.id,
  });
}

function rankings(game: GameState, config: typeof CONFEDERATION_PYRAMIDS[number], year: number) {
  return computeConfederationCoefficientTable(config, { ...game, currentYear: year });
}

function actualSlots(game: GameState, season: Season, config: typeof CONFEDERATION_PYRAMIDS[number]) {
  const result = new Map<string, LeagueSlotAllocation>();
  for (const [competitionId, directKey, qualKey] of [
    [config.c1, 'c1Direct', 'c1Qual'],
    [config.c2, 'c2Direct', 'c2Qual'],
    [config.c3, 'c3Direct', 'c3Qual'],
  ] as const) {
    const qualifiers = new Set(season.fixtures
      .filter((fixture) => fixture.competitionId === competitionId && fixture.stage === 'preliminary')
      .flatMap((fixture) => [fixture.homeClubId, fixture.awayClubId]));
    for (const clubId of season.competitionClubs[competitionId] ?? []) {
      const leagueId = game.clubs[clubId].competitionId;
      const slots = result.get(leagueId) ?? {
        c1Direct: 0, c1Qual: 0, c2Direct: 0, c2Qual: 0, c3Direct: 0, c3Qual: 0,
      };
      slots[qualifiers.has(clubId) ? qualKey : directKey] += 1;
      result.set(leagueId, slots);
    }
  }
  return result;
}

describe('league coefficients and continental entry', () => {
  it.each(CONFEDERATION_PYRAMIDS)('$confederation displays the actual direct and qualifying entries for every league', (config) => {
    const game = makeWorld();
    const season = game.seasons[0];
    const rows = rankings(game, config, season.year);
    initializeContinentalCompetitions(game, createRng('rankings-entries'));
    const entries = actualSlots(game, season, config);
    const noSlots: LeagueSlotAllocation = {
      c1Direct: 0, c1Qual: 0, c2Direct: 0, c2Qual: 0, c3Direct: 0, c3Qual: 0,
    };
    for (const row of rows) {
      expect(entries.get(row.competitionId) ?? noSlots, row.competitionName).toEqual(row.slots);
    }
    const totals = [...entries.values()].reduce((sum, row) => ({
      direct: sum.direct + row.c1Direct + row.c2Direct + row.c3Direct,
      qualifying: sum.qualifying + row.c1Qual + row.c2Qual + row.c3Qual,
    }), { direct: 0, qualifying: 0 });
    expect(totals.qualifying).toBe(2 * (config.qualifyingTies.c1 + config.qualifyingTies.c2 + config.qualifyingTies.c3));
    expect(totals.direct + totals.qualifying).toBe(3 * config.clubCount + config.qualifyingTies.c3);
  });

  it.each(CONFEDERATION_PYRAMIDS)('$confederation gives every league a way to earn continental points', (config) => {
    const game = makeWorld();
    const season = game.seasons[0];
    initializeContinentalCompetitions(game, createRng('all-leagues-have-access'));
    const entries = actualSlots(game, season, config);
    for (const row of rankings(game, config, season.year)) {
      const s = row.slots;
      const hasSlots = s.c1Direct + s.c1Qual + s.c2Direct + s.c2Qual + s.c3Direct + s.c3Qual > 0;
      if (hasSlots) expect(entries.has(row.competitionId), row.competitionName).toBe(true);
    }
  });

  it('keeps earned points with the league represented that season after a club is relegated', () => {
    const game = makeWorld();
    const config = CONFEDERATION_PYRAMIDS[0];
    const club = game.clubs['club:eng-arsenal'];
    const match = makeMatch({ competitionId: config.c3, homeClubId: club.id, homeScore: 2, awayScore: 0 });
    game.seasons[0].matches = { [match.id]: match };
    const before = rankings(game, config, 2025).find((row) => row.competitionId === club.competitionId)!;
    const leagueId = club.competitionId;
    club.competitionId = 'competition:eng-championship';
    club.tier = 2;
    const after = rankings(game, config, 2025).find((row) => row.competitionId === leagueId)!;
    expect(after.seasonPoints.at(-1)?.points).toBe(before.seasonPoints.at(-1)?.points);
  });

  it('starts an unplayed season with zero earned points instead of awarding baseline points', () => {
    const game = makeWorld();
    expect(rankings(game, CONFEDERATION_PYRAMIDS[0], 2025)[0].seasonPoints.at(-1)).toEqual({ year: 2025, points: 0 });
  });

  it('excludes custom leagues from continental allocations', () => {
    const game = makeWorld();
    const id = 'competition:custom:eng';
    game.competitions[id] = {
      ...game.competitions['competition:eng-premier-league'], id, createdSeasonId: game.currentSeasonId,
    };
    expect(rankings(game, CONFEDERATION_PYRAMIDS[0], 2025).some((row) => row.competitionId === id)).toBe(false);
  });

  it('continues all AFC cups when an eight-club league rises to first place', () => {
    const game = makeWorld();
    const config = CONFEDERATION_PYRAMIDS.find((pyramid) => pyramid.confederation === 'AFC')!;
    const leagueId = 'competition:bhr-premier-league';
    const leagueClubs = Object.values(game.clubs).filter((club) => club.competitionId === leagueId);
    for (const club of leagueClubs.slice(8)) delete game.clubs[club.id];
    game.seasons[0].competitionClubs[leagueId] = leagueClubs.slice(0, 8).map((club) => club.id);
    const wins = Array.from({ length: 100 }, (_, index) => makeMatch({
      id: `match:afc:${index}`, competitionId: config.c3,
      homeClubId: leagueClubs[0].id, awayClubId: 'club:vie-ha-noi', homeScore: 3, awayScore: 0,
    }));
    game.seasons[0].matches = Object.fromEntries(wins.map((match) => [match.id, match]));
    const rows = rankings(game, config, 2025);
    expect(rows[0].competitionId).toBe(leagueId);
    initializeContinentalCompetitions(game, createRng('small-league-first'));
    const entries = actualSlots(game, game.seasons[0], config);
    expect(entries.get(leagueId)?.c1Direct).toBeGreaterThan(0);
    const noSlots: LeagueSlotAllocation = {
      c1Direct: 0, c1Qual: 0, c2Direct: 0, c2Qual: 0, c3Direct: 0, c3Qual: 0,
    };
    for (const row of rows) expect(entries.get(row.competitionId) ?? noSlots, row.competitionName).toEqual(row.slots);
  });

  it('uses the completed five-season ranking for next-season entries, letting a C3 league earn C1 access', () => {
    const game = makeWorld();
    const config = CONFEDERATION_PYRAMIDS[0];
    const initial = rankings(game, config, 2025);
    const low = initial.at(-1)!;
    expect(low.slots.c1Direct + low.slots.c1Qual + low.slots.c2Direct + low.slots.c2Qual).toBe(0);
    const champion = clubs.find((club) => club.competitionId === low.competitionId)!;
    const opponent = clubs.find((club) => club.competitionId === initial[0].competitionId)!;
    const domesticClubs = game.seasons[0].competitionClubs;
    game.seasons = Array.from({ length: 5 }, (_, index) => {
      const year = 2021 + index;
      const matches = Array.from({ length: index === 0 ? 8 : 1 }, (_, matchIndex) => makeMatch({
        id: `match:${year}:${matchIndex}`,
        competitionId: index === 0 ? config.c3 : initial[0].competitionId,
        homeClubId: champion.id,
        awayClubId: opponent.id,
        homeScore: 2,
        awayScore: 0,
      }));
      return makeSeason({
        id: `season:${year}`, year, phase: 'offseason', fixtures: [],
        competitionClubs: domesticClubs,
        matches: Object.fromEntries(matches.map((match) => [match.id, match])),
      });
    });
    const finalRows = rankings(game, config, 2025);
    expect(finalRows[0].competitionId).toBe(low.competitionId);
    expect(finalRows[0].slots.c1Direct).toBeGreaterThan(0);
    const previousSeason = game.seasons.at(-1)!;
    const nextSeason = makeSeason({ id: 'season:2026', year: 2026, fixtures: [], competitionClubs: domesticClubs });
    game.seasons.push(nextSeason);
    game.currentSeasonId = nextSeason.id;
    initializeContinentalCompetitions(game, createRng('earned-next-season-access'), previousSeason);
    const entries = actualSlots(game, nextSeason, config);
    expect(nextSeason.competitionClubs[config.c1]).toContain(champion.id);
    for (const row of finalRows) {
      expect(entries.get(row.competitionId), row.competitionName).toEqual(row.slots);
    }
  });

  it('weights baseline continental seeding by FIFA ranking, playstyle, physique, and stamina and includes Russia in UEFA', () => {
    const game = makeWorld();
    const uefaConfig = CONFEDERATION_PYRAMIDS[0];

    // Equalize club reputations, strength, and FIFA rank between Russia (strong playstyle/physique/stamina override)
    // and Poland (UEFA base profile) to verify profile traits affect initial C1/C2/C3 seeding.
    game.countries['country:rus'] = { ...game.countries['country:rus'], strength: 3, fifaRank: 35 };
    game.countries['country:pol'] = { ...game.countries['country:pol'], strength: 3, fifaRank: 35 };
    for (const club of Object.values(game.clubs)) {
      if (club.countryId === 'country:rus' || club.countryId === 'country:pol') {
        club.reputation = 72;
      }
    }

    const rows = rankings(game, uefaConfig, 2025);
    const rusRow = rows.find((row) => row.countryId === 'country:rus');
    const polRow = rows.find((row) => row.countryId === 'country:pol');
    expect(rusRow).toBeDefined();
    expect(polRow).toBeDefined();
    expect(rusRow!.totalPoints).toBeGreaterThan(polRow!.totalPoints);
    const rusTotalSlots = rusRow!.slots.c1Direct + rusRow!.slots.c1Qual
      + rusRow!.slots.c2Direct + rusRow!.slots.c2Qual
      + rusRow!.slots.c3Direct + rusRow!.slots.c3Qual;
    expect(rusTotalSlots).toBeGreaterThan(0);
  });
});
