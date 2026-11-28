import { describe, expect, it } from 'vitest';
import { makeClub, makeCountry, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
import type { Confederation } from '../../domain/types';
import { createRng } from '../rng';
import { getClubHonors } from '../../features/queries';
import { makeFixture } from '../../test/fixtures';
import { loadClubs, loadCountries } from '../../data/seedData';
import { makePlayer, makeReferee } from '../../test/fixtures';
import { applyMatchResult } from '../season/apply';
import { advanceClubWorldCup, CLUB_WORLD_CUP, initializeClubWorldCup, registerClubWorldCup } from './clubWorldCup';

function world(year = 2028) {
  const season = makeSeason({ year, fixtures: [], competitionClubs: {}, standings: {}, phase: 'offseason' });
  const state = makeGameState({ seasons: [season], currentSeasonId: season.id, countries: {}, clubs: {} });
  const confederations: Confederation[] = ['UEFA', 'CONMEBOL', 'AFC', 'CAF', 'CONCACAF', 'OFC'];
  for (const conf of confederations) {
    for (let i = 0; i < 16; i++) {
      const countryId = conf === 'CONCACAF' && i === 0 ? 'country:usa' : `country:${conf}-${i}`;
      state.countries[countryId] = makeCountry({ id: countryId, confederation: conf });
      const club = makeClub({ id: `club:${conf}-${i}`, countryId, reputation: 99 - i });
      state.clubs[club.id] = club;
    }
  }
  return { state, season };
}

describe('Club World Cup', () => {
  it('adds summer player stats to the archived club season without carrying them into the next season', () => {
    const { state, season } = world();
    registerClubWorldCup(state);
    const player = makePlayer({ clubId: 'club:UEFA-0', clubHistory: [{ seasonId: season.id, clubId: 'club:UEFA-0', appearances: 30, goals: 10, assists: 5, ratingSum: 210 }] });
    player.seasonStats = { appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0, minutes: 0, ratingSum: 0 };
    state.players = { [player.id]: player };
    const f = makeFixture({ competitionId: CLUB_WORLD_CUP, homeClubId: player.clubId!, awayClubId: 'club:AFC-0', stage: 'final', leg: null });
    const updated = structuredClone(player);
    updated.seasonStats = { ...updated.seasonStats, appearances: 1, goals: 2, minutes: 90, ratingSum: 8 };
    applyMatchResult(state, f, { match: makeMatch({ competitionId: CLUB_WORLD_CUP }), playerUpdates: { [player.id]: updated }, refereeUpdate: makeReferee() });
    expect(state.players[player.id].clubHistory[0]).toMatchObject({ appearances: 31, goals: 12, assists: 5, ratingSum: 218 });
    expect(state.players[player.id].seasonStats.appearances).toBe(0);
  });
  it('can draw the real club database without exceeding the per-country cap', () => {
    const { state, season } = world();
    state.clubs = Object.fromEntries(loadClubs().map(c => [c.id, c]));
    state.countries = Object.fromEntries(loadCountries().map(c => [c.id, c]));
    initializeClubWorldCup(state, season, createRng('real-clubs'));
    expect(season.competitionClubs[CLUB_WORLD_CUP]).toHaveLength(32);
    expect(season.fixtures).toHaveLength(48);
  });
  it('registers for existing saves without adding fixtures or changing domestic membership', () => {
    const { state, season } = world();
    registerClubWorldCup(state);
    registerClubWorldCup(state);
    expect(state.competitions[CLUB_WORLD_CUP].teamCount).toBe(32);
    expect(season.fixtures).toHaveLength(0);
  });

  it('runs every four years from 2025, with 32 clubs, eight groups and 48 neutral group games', () => {
    for (const year of [2024, 2025, 2026, 2027, 2028, 2032]) {
      const { state, season } = world(year);
      initializeClubWorldCup(state, season, createRng('cwc'));
      const isEdition = (year + 1 - 2025) % 4 === 0;
      expect(season.fixtures).toHaveLength(isEdition ? 48 : 0);
      if (!isEdition) continue;
      const participants = season.competitionClubs[CLUB_WORLD_CUP];
      expect(new Set(participants).size).toBe(32);
      const counts = participants.reduce<Record<string, number>>((acc, id) => {
        const conf = state.countries[state.clubs[id].countryId].confederation;
        acc[conf] = (acc[conf] ?? 0) + 1;
        return acc;
      }, {});
      const expected = { UEFA: 12, CONMEBOL: 6, AFC: 4, CAF: 4, CONCACAF: 4, OFC: 1 };
      const host = season.tournamentHosts![CLUB_WORLD_CUP][0];
      expected[state.countries[state.clubs[host].countryId].confederation]++;
      expect(counts).toEqual(expected);
      for (const group of 'ABCDEFGH') {
        const rows = season.standings[CLUB_WORLD_CUP].filter(r => r.group === group);
        expect(rows).toHaveLength(4);
        const confs = rows.map(r => state.countries[state.clubs[r.clubId].countryId].confederation);
        for (const conf of new Set(confs)) expect(confs.filter(c => c === conf).length).toBeLessThanOrEqual(conf === 'UEFA' ? 2 : 1);
        expect(new Set(rows.map(r => state.clubs[r.clubId].countryId)).size).toBe(4);
        const fixtures = season.fixtures.filter(f => f.group === group);
        expect(fixtures).toHaveLength(6);
        expect(new Set(fixtures.map(f => [f.homeClubId, f.awayClubId].sort().join('|'))).size).toBe(6);
      }
      expect(season.fixtures.every(f => f.isNeutralVenue && !f.isInternational && f.week >= 35 && f.week <= 37)).toBe(true);
      initializeClubWorldCup(state, season, createRng('cwc'));
      expect(season.fixtures).toHaveLength(48);
    }
  });

  it('advances top two to a single-leg bracket, ends after 63 matches and records a club honor', () => {
    const { state, season } = world();
    initializeClubWorldCup(state, season, createRng('cwc'));
    for (let offWeek = 1; offWeek <= 7; offWeek++) {
      for (const f of season.fixtures.filter(f => f.week === 34 + offWeek)) {
        f.status = 'completed';
        f.homeScore = 1;
        f.awayScore = 0;
        f.matchId = `match:${f.id}`;
        season.matches[f.matchId] = makeMatch({ id: f.matchId, fixtureId: f.id, competitionId: CLUB_WORLD_CUP, homeClubId: f.homeClubId, awayClubId: f.awayClubId, homeScore: 1, awayScore: 0 });
      }
      advanceClubWorldCup(state, season, offWeek);
      advanceClubWorldCup(state, season, offWeek);
    }
    expect(season.continentalStages[CLUB_WORLD_CUP]).toBe('complete');
    expect(season.fixtures).toHaveLength(63);
    expect(season.fixtures.filter(f => f.stage === 'round_of_16')).toHaveLength(8);
    expect(season.fixtures.filter(f => f.stage === 'third_place')).toHaveLength(0);
    expect(season.fixtures.every(f => f.leg === null)).toBe(true);
    const final = season.fixtures.find(f => f.stage === 'final')!;
    expect(getClubHonors(state, final.homeClubId)).toContainEqual({ seasonId: season.id, competitionId: CLUB_WORLD_CUP, label: 'FIFA Club World Cup' });
  });

  it('prioritizes a continental champion over reputation and restores the same seeded draw', () => {
    const { state, season } = world();
    const id = 'club:UEFA-15';
    const c1 = 'competition:uefa-champions-league';
    const f = makeFixture({ id: 'fixture:ucl-final', competitionId: c1, stage: 'final', status: 'completed', homeClubId: id, awayClubId: 'club:UEFA-0', homeScore: 2, awayScore: 0, matchId: 'match:ucl-final' });
    season.fixtures.push(f);
    season.matches[f.matchId!] = makeMatch({ id: f.matchId!, homeClubId: id, awayClubId: f.awayClubId, homeScore: 2, awayScore: 0 });
    const copy = structuredClone(state);
    initializeClubWorldCup(state, season, createRng('champions'));
    initializeClubWorldCup(copy, copy.seasons[0], createRng('champions'));
    expect(season.competitionClubs[CLUB_WORLD_CUP]).toContain(id);
    expect(season.tournamentDraws).toEqual(copy.seasons[0].tournamentDraws);
  });

  it('leaves small worlds intact when there are fewer than 32 eligible clubs', () => {
    const state = makeGameState();
    state.seasons[0].year = 2028;
    initializeClubWorldCup(state, state.seasons[0], createRng('cwc'));
    expect(state.seasons[0].competitionClubs[CLUB_WORLD_CUP]).toBeUndefined();
  });
});
