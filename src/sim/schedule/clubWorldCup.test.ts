import { describe, expect, it } from 'vitest';
import { makeClub, makeCountry, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
import type { Confederation } from '../../domain/types';
import { createRng } from '../rng';
import { getClubHonors } from '../../features/queries';
import { makeFixture } from '../../test/fixtures';
import { loadClubs, loadCountries } from '../../data/seedData';
import { makePlayer, makeReferee } from '../../test/fixtures';
import { applyMatchResult } from '../season/apply';
import {
  advanceClubWorldCup,
  CLUB_WORLD_CUP,
  getClubWorldCupConfederationSlots,
  initializeClubWorldCup,
  registerClubWorldCup,
  selectClubWorldCupHostCountries,
} from './clubWorldCup';
import { getHostingRequirementSpec } from '../international/hosting';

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

  it('elects 1-4 strong random host nations (not hardcoded USA or weak nations), picks strong domestic host clubs, balances 32 clubs, and uses multi-stadium venues', () => {
    const clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const spec = getHostingRequirementSpec(CLUB_WORLD_CUP);
    expect(spec.allowedHostCounts).toEqual([1, 2, 3, 4]);

    const seenHostSets = new Set<string>();
    const seenHostCounts = new Set<number>();
    const weakNations = new Set(['country:aia', 'country:aru', 'country:smr', 'country:gib', 'country:asa', 'country:vgb']);

    for (let i = 0; i < 20; i += 1) {
      const season = makeSeason({ year: 2024, fixtures: [], competitionClubs: {}, standings: {}, phase: 'offseason' });
      const state = makeGameState({ seasons: [season], currentSeasonId: season.id, countries, clubs });
      initializeClubWorldCup(state, season, createRng(`cwc-real-2025-${i}`));

      const hosts = season.tournamentHosts?.[CLUB_WORLD_CUP] ?? [];
      expect(hosts.length).toBeGreaterThanOrEqual(1);
      expect(hosts.length).toBeLessThanOrEqual(4);
      seenHostCounts.add(hosts.length);

      const hostCountries = hosts.map((id) => state.clubs[id].countryId);
      seenHostSets.add([...hostCountries].sort().join('+'));
      expect(new Set(hostCountries).size).toBe(hosts.length);

      for (const hostId of hosts) {
        const club = state.clubs[hostId];
        expect(weakNations.has(club.countryId)).toBe(false);
        expect(club.tier).toBe(1);
        expect(club.reputation).toBeGreaterThanOrEqual(65);
      }

      const participants = season.competitionClubs[CLUB_WORLD_CUP] ?? [];
      expect(participants).toHaveLength(32);
      expect(new Set(participants).size).toBe(32);

      // Every host club is placed in a distinct group in Pot 1
      const draw = season.tournamentDraws![CLUB_WORLD_CUP];
      expect(draw.hosts).toEqual(hosts);
      const hostGroups = new Set<string>();
      for (const hostId of hosts) {
        expect(draw.pots![0]).toContain(hostId);
        const groupKey = Object.entries(draw.groups).find(([, members]) => members.includes(hostId))?.[0];
        expect(groupKey).toBeDefined();
        hostGroups.add(groupKey!);
      }
      expect(hostGroups.size).toBe(hosts.length);

      // Multi-stadium venue pool across host country/countries
      const stadiums = new Set(season.fixtures.map((f) => f.venueStadium).filter(Boolean));
      expect(stadiums.size).toBeGreaterThanOrEqual(4);
    }

    // Must not hardcode USA across all seeds; should produce variety in host countries & 1-4 host counts
    expect(seenHostSets.size).toBeGreaterThan(3);
    expect(seenHostCounts.size).toBeGreaterThan(1);
  });

  it('picks the current season Tier-1 domestic champion for each host nation and avoids consecutive repeat hosts', () => {
    const clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const season2024 = makeSeason({ id: 'season:2024-25', year: 2024, fixtures: [], competitionClubs: {}, standings: {}, phase: 'offseason' });
    const state = makeGameState({ seasons: [season2024], currentSeasonId: season2024.id, countries, clubs });

    const firstHostCountries = selectClubWorldCupHostCountries(state, season2024, createRng('cwc-champ-test'));
    expect(firstHostCountries.length).toBeGreaterThanOrEqual(1);

    // Register Tier-1 domestic league + champion for the first elected host country
    const firstCountry = firstHostCountries[0];
    const countryTier1Clubs = Object.values(clubs)
      .filter((c) => c.countryId === firstCountry && c.tier === 1)
      .sort((a, b) => b.reputation - a.reputation);
    const championClub = countryTier1Clubs[Math.min(1, countryTier1Clubs.length - 1)];
    const leagueId = championClub.competitionId;
    state.competitions[leagueId] = {
      id: leagueId,
      name: 'Top League',
      shortName: 'Top',
      type: 'league',
      countryId: firstCountry,
      tier: 1,
      logo: null,
      teamCount: countryTier1Clubs.length,
      format: 'round_robin',
    };
    season2024.standings[leagueId] = [
      { competitionId: leagueId, clubId: championClub.id, played: 38, won: 30, drawn: 5, lost: 3, goalsFor: 80, goalsAgainst: 20, points: 95, form: [] },
      ...countryTier1Clubs
        .filter((c) => c.id !== championClub.id)
        .map((c) => ({ competitionId: leagueId, clubId: c.id, played: 38, won: 10, drawn: 10, lost: 18, goalsFor: 40, goalsAgainst: 55, points: 40, form: [] })),
    ];

    initializeClubWorldCup(state, season2024, createRng('cwc-champ-test'));
    expect(season2024.tournamentHosts![CLUB_WORLD_CUP]).toContain(championClub.id);

    // Next edition (2029) avoids repeating the exact same solo/primary host when alternatives exist
    const season2028 = makeSeason({ id: 'season:2028-29', year: 2028, fixtures: [], competitionClubs: {}, standings: {}, phase: 'offseason' });
    state.seasons.push(season2028);
    state.currentSeasonId = season2028.id;
    const nextHosts = selectClubWorldCupHostCountries(state, season2028, createRng('cwc-next-2029'));
    expect(nextHosts.some((c) => firstHostCountries.includes(c))).toBe(false);
  });

  it('balances confederation quotas to strictly 32 clubs for any 1-4 host configuration', () => {
    const fourUefa = new Map<Confederation, number>([['UEFA', 4]]);
    const slotsUefa = getClubWorldCupConfederationSlots(fourUefa, 'UEFA');
    expect(slotsUefa.UEFA).toBe(9);
    expect(Object.values(slotsUefa).reduce((a, b) => a + b, 0) + 4).toBe(32);

    const crossConf = new Map<Confederation, number>([['UEFA', 2], ['CAF', 1]]);
    const slotsCross = getClubWorldCupConfederationSlots(crossConf, 'UEFA');
    expect(slotsCross.UEFA).toBe(11);
    expect(slotsCross.CAF).toBe(3);
    expect(Object.values(slotsCross).reduce((a, b) => a + b, 0) + 3).toBe(32);
  });
});
