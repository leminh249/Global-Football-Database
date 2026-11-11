import { describe, expect, it } from 'vitest';
import { loadNamePools } from '../../data/seedData';
import { buildDisplayName } from '../../domain/personName';
import { getRecruitmentTier } from './foreignOrigins';
import { createNewGame } from './world';

const namePools = loadNamePools();

describe('createNewGame', () => {
  it('builds the full 922-club, 45,178-player world with senior and U19 squads', () => {
    const game = createNewGame('world-seed');
    expect(Object.keys(game.clubs)).toHaveLength(922);
    expect(Object.keys(game.players)).toHaveLength(45178);
    expect(Object.keys(game.staff)).toHaveLength(1844);
    expect(Object.keys(game.referees)).toHaveLength(240);
    const tier1Clubs = Object.values(game.clubs).filter((c) => c.tier === 1);
    const tier2Clubs = Object.values(game.clubs).filter((c) => c.tier === 2);
    expect(tier1Clubs).toHaveLength(820);
    expect(tier2Clubs).toHaveLength(102);
    expect(game.seasons).toHaveLength(1);
    expect(game.seasons[0].year).toBe(2025);
    for (const club of Object.values(game.clubs)) {
      const allClubPlayers = Object.values(game.players).filter((p) => p.clubId === club.id);
      expect(allClubPlayers).toHaveLength(49);
      const seniorSquad = allClubPlayers.filter((p) => (p.squad ?? 'senior') === 'senior');
      const youthSquad = allClubPlayers.filter((p) => p.squad === 'u19');
      expect(seniorSquad).toHaveLength(26);
      expect(youthSquad).toHaveLength(23);
      for (const yp of youthSquad) {
        const birthYear = Number.parseInt(yp.birthDate.slice(0, 4), 10);
        const age = 2025 - birthYear;
        expect(age).toBeLessThanOrEqual(19);
      }
      expect(Object.values(game.staff).filter((s) => s.clubId === club.id)).toHaveLength(2);
    }
  }, 240_000);

  it('is deterministic for the same seed', () => {
    const a = createNewGame('same-seed');
    const b = createNewGame('same-seed');
    expect(a.players).toEqual(b.players);
    expect(a.staff).toEqual(b.staff);
    expect(a.referees).toEqual(b.referees);
    expect(a.seasons).toEqual(b.seasons);
  }, 240_000);

  it('meets squad, nationality, and naming invariants across the world', () => {
    const game = createNewGame('world-invariants');
    const players = Object.values(game.players);
    const tierOne = new Set(Object.values(game.clubs).filter((club) => club.tier === 1).map((club) => club.id));
    const tierTwo = new Set(Object.values(game.clubs).filter((club) => club.tier === 2).map((club) => club.id));
    let tierOnePlayers = 0;
    let tierOneForeigners = 0;
    let tierTwoPlayers = 0;
    let tierTwoForeigners = 0;
    let totalClubs = 0;
    let clubsWithNaturalized = 0;

    for (const club of Object.values(game.clubs)) {
      const allPlayers = players.filter((player) => player.clubId === club.id);
      const seniorSquad = allPlayers.filter((p) => (p.squad ?? 'senior') === 'senior');
      const youthSquad = allPlayers.filter((p) => p.squad === 'u19');
      totalClubs += 1;
      if (allPlayers.some((player) => player.naturalized)) clubsWithNaturalized += 1;
      expect(seniorSquad).toHaveLength(26);
      expect(youthSquad).toHaveLength(23);

      const seniorCounts = seniorSquad.reduce<Record<string, number>>((acc, player) => {
        const group = player.position === 'GK' ? 'GK'
          : ['CB', 'LB', 'RB'].includes(player.position) ? 'DEF'
            : ['DM', 'CM', 'AM'].includes(player.position) ? 'MID' : 'FWD';
        acc[group] = (acc[group] ?? 0) + 1;
        return acc;
      }, {});
      expect(seniorCounts).toEqual({ GK: 3, DEF: 8, MID: 8, FWD: 7 });

      const youthCounts = youthSquad.reduce<Record<string, number>>((acc, player) => {
        const group = player.position === 'GK' ? 'GK'
          : ['CB', 'LB', 'RB'].includes(player.position) ? 'DEF'
            : ['DM', 'CM', 'AM'].includes(player.position) ? 'MID' : 'FWD';
        acc[group] = (acc[group] ?? 0) + 1;
        return acc;
      }, {});
      expect(youthCounts).toEqual({ GK: 3, DEF: 7, MID: 7, FWD: 6 });

      const recruitmentTier = getRecruitmentTier(club.reputation);
      const seniorForeigners = seniorSquad.filter((p) => p.nationalityId !== club.countryId);
      const seniorNaturalized = seniorSquad.filter((p) => p.naturalized);
      const youthForeigners = youthSquad.filter((p) => p.nationalityId !== club.countryId);
      const youthNaturalized = youthSquad.filter((p) => p.naturalized);

      switch (recruitmentTier) {
        case 'elite':
          expect(seniorForeigners.length).toBeGreaterThanOrEqual(10);
          expect(seniorForeigners.length).toBeLessThanOrEqual(14);
          expect(seniorNaturalized.length).toBeLessThanOrEqual(1);
          expect(youthForeigners.length).toBeGreaterThanOrEqual(3);
          expect(youthForeigners.length).toBeLessThanOrEqual(5);
          expect(youthNaturalized.length).toBeLessThanOrEqual(1);
          break;
        case 'strong':
          expect(seniorForeigners.length).toBeGreaterThanOrEqual(7);
          expect(seniorForeigners.length).toBeLessThanOrEqual(11);
          expect(seniorNaturalized.length).toBeLessThanOrEqual(1);
          expect(youthForeigners.length).toBeGreaterThanOrEqual(2);
          expect(youthForeigners.length).toBeLessThanOrEqual(4);
          expect(youthNaturalized.length).toBeLessThanOrEqual(1);
          break;
        case 'mid':
          expect(seniorForeigners.length).toBeGreaterThanOrEqual(4);
          expect(seniorForeigners.length).toBeLessThanOrEqual(7);
          expect(seniorNaturalized.length).toBeLessThanOrEqual(1);
          expect(youthForeigners.length).toBeGreaterThanOrEqual(1);
          expect(youthForeigners.length).toBeLessThanOrEqual(3);
          expect(youthNaturalized.length).toBeLessThanOrEqual(1);
          break;
        case 'lower':
          if (club.reputation < 50) {
            expect(seniorForeigners.length).toBeGreaterThanOrEqual(0);
            expect(seniorForeigners.length).toBeLessThanOrEqual(2);
            expect(seniorNaturalized).toHaveLength(0);
            expect(youthForeigners.length).toBeGreaterThanOrEqual(0);
            expect(youthForeigners.length).toBeLessThanOrEqual(1);
            expect(youthNaturalized).toHaveLength(0);
          } else {
            expect(seniorForeigners.length).toBeGreaterThanOrEqual(2);
            expect(seniorForeigners.length).toBeLessThanOrEqual(4);
            expect(seniorNaturalized.length).toBeLessThanOrEqual(1);
            expect(youthForeigners.length).toBeGreaterThanOrEqual(0);
            expect(youthForeigners.length).toBeLessThanOrEqual(2);
            expect(youthNaturalized).toHaveLength(0);
          }
          break;
      }
    }

    for (const player of players) {
      expect(player.displayName).toBe(buildDisplayName(
        player, namePools[player.birthCountryId]!.nameOrder ?? 'given-first',
      ));
      for (const countryId of [player.nationalityId, player.secondNationalityId, player.birthCountryId]) {
        if (!countryId) continue;
        const country = game.countries[countryId];
        expect(country).toBeDefined();
        expect(country.flagCode).toMatch(/^[a-z]{2}(-[a-z]{3})?$/);
      }
      if (player.clubId && (player.squad ?? 'senior') === 'senior' && tierOne.has(player.clubId)) {
        tierOnePlayers += 1;
        if (player.nationalityId !== game.clubs[player.clubId].countryId) tierOneForeigners += 1;
      }
      if (player.clubId && (player.squad ?? 'senior') === 'senior' && tierTwo.has(player.clubId)) {
        tierTwoPlayers += 1;
        if (player.nationalityId !== game.clubs[player.clubId].countryId) tierTwoForeigners += 1;
      }
      if (player.clubId) {
        const club = game.clubs[player.clubId];
        const imported = player.nationalityId !== club.countryId || player.naturalized;
        if (imported) {
          const birthCountry = game.countries[player.birthCountryId];
          expect(birthCountry, `birthCountryId ${player.birthCountryId} defined`).toBeDefined();
          expect(namePools[player.birthCountryId], `namePool for ${player.birthCountryId} defined`).toBeDefined();
          expect(player.birthCountryId).not.toBe(club.countryId);
          if (player.naturalized) {
            expect(player.nationalityId).toBe(club.countryId);
            expect(player.secondNationalityId).toBe(player.birthCountryId);
          }
        }
      }
    }

    expect(tierOneForeigners / tierOnePlayers).toBeGreaterThanOrEqual(0.18);
    expect(tierOneForeigners / tierOnePlayers).toBeLessThanOrEqual(0.25);
    expect(tierTwoForeigners / tierTwoPlayers).toBeGreaterThanOrEqual(0.15);
    expect(tierTwoForeigners / tierTwoPlayers).toBeLessThanOrEqual(0.35);

    // Naturalized players are an occasional accent, not a fixture of most squads.
    expect(clubsWithNaturalized / totalClubs).toBeGreaterThanOrEqual(0.03);
    expect(clubsWithNaturalized / totalClubs).toBeLessThanOrEqual(0.35);
    const naturalized = players.filter((player) => player.naturalized);
    expect(naturalized.length / players.length).toBeGreaterThanOrEqual(0.001);
    expect(naturalized.length / players.length).toBeLessThanOrEqual(0.02);
    expect(naturalized.every((player) => Boolean(player.secondNationalityId) && player.birthCountryId !== player.nationalityId)).toBe(true);
  }, 60_000);

  it('creates the initial season with domestic tables and all 18 continental league phases across 6 confederations', () => {
    const game = createNewGame('shell-seed');
    const season = game.seasons[0];
    expect(season.id).toBe('season:2025-26');
    expect(game.currentSeasonId).toBe(season.id);
    expect(season.currentWeek).toBe(1);
    expect(season.phase).toBe('regular');
    expect(season.offseasonWeek).toBe(0);
    expect(season.fixtures).toHaveLength(14917);
    expect(season.matches).toEqual({});
    expect(season.transfers).toEqual([]);
    expect(season.freeAgentPlayerIds).toEqual([]);
    expect(season.freeAgentStaffIds).toEqual([]);

    const domestic = Object.values(game.competitions).filter((competition) => competition.type === 'league');
    expect(domestic).toHaveLength(68);
    for (const competition of domestic) {
      const clubIds = Object.values(game.clubs)
        .filter((club) => club.competitionId === competition.id)
        .map((club) => club.id)
        .sort();
      expect([...season.competitionClubs[competition.id]].sort()).toEqual(clubIds);
      expect(season.standings[competition.id]).toHaveLength(clubIds.length);
      expect(season.standings[competition.id].every((row) =>
        row.competitionId === competition.id
        && row.played === 0
        && row.points === 0
        && row.form.length === 0)).toBe(true);
    }

    expect(Object.keys(season.continentalStages)).toHaveLength(156);
    expect(season.continentalStages['competition:uefa-champions-league']).toBe('league_phase');
    expect(season.continentalStages['competition:conmebol-libertadores']).toBe('league_phase');
    expect(season.continentalStages['competition:concacaf-champions-cup']).toBe('league_phase');
    expect(season.continentalStages['competition:afc-champions-league-elite']).toBe('league_phase');
    expect(season.continentalStages['competition:caf-champions-league']).toBe('league_phase');
    expect(season.continentalStages['competition:ofc-champions-league']).toBe('league_phase');
    expect(season.continentalStages['competition:bel-croky-cup']).toBe('round_of_16');
    expect(season.continentalStages['competition:eng-fa-cup']).toBe('preliminary');
    expect(season.continentalStages['competition:uefa-youth-league']).toBe('group_stage');
    expect(season.continentalStages['competition:conmebol-youth-league']).toBe('group_stage');
    expect(season.continentalStages['competition:ofc-youth-league']).toBe('group_stage');

    for (const competition of Object.values(game.competitions).filter((entry) => entry.type === 'continental')) {
      expect(season.competitionClubs[competition.id]).toHaveLength(competition.teamCount);
      expect(season.standings[competition.id]).toHaveLength(competition.teamCount);
      expect(season.fixtures.filter((fixture) => fixture.competitionId === competition.id)).toHaveLength(competition.teamCount * 4);
    }
  }, 60_000);

  it('applies pre-career history only to players aged 20 or older', () => {
    const game = createNewGame('history-world');
    let olderPlayers = 0;
    for (const player of Object.values(game.players)) {
      const age = 2025 - Number(player.birthDate.slice(0, 4));
      if (age < 20) {
        expect(player.clubHistory).toEqual([]);
      } else {
        olderPlayers += 1;
        expect(player.clubHistory.length).toBeGreaterThan(0);
        expect(player.clubHistory.every((entry) => Boolean(game.clubs[entry.clubId]))).toBe(true);
      }
    }
    expect(olderPlayers).toBeGreaterThan(0);
  }, 60_000);

  it('adds all three 36-team UEFA league phases, 63 domestic cups, and 14,917 total fixtures', () => {
    const game = createNewGame('world-seed');
    const season = game.seasons[0];
    expect(season.competitionClubs['competition:uefa-champions-league']).toHaveLength(36);
    expect(season.competitionClubs['competition:uefa-europa-league']).toHaveLength(36);
    expect(season.competitionClubs['competition:uefa-conference-league']).toHaveLength(36);
    expect(new Set([
      ...season.competitionClubs['competition:uefa-champions-league'],
      ...season.competitionClubs['competition:uefa-europa-league'],
      ...season.competitionClubs['competition:uefa-conference-league'],
    ]).size).toBe(108);
    expect(season.fixtures).toHaveLength(14917);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-champions-league')).toHaveLength(144);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-europa-league')).toHaveLength(144);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-conference-league')).toHaveLength(144);
  }, 60_000);

  it('keeps the generated combined calendar free of date clashes and short rests across all 922 clubs', () => {
    const game = createNewGame('world-calendar');
    const fixtures = game.seasons[0].fixtures.filter((fixture) => {
      const type = game.competitions[fixture.competitionId]?.type;
      return type === 'league' || type === 'continental' || type === 'domestic_cup' || type === 'cup';
    });
    expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(fixtures.length);

    const byClub = new Map<string, string[]>();
    for (const fixture of fixtures) {
      for (const clubId of [fixture.homeClubId, fixture.awayClubId]) {
        byClub.set(clubId, [...(byClub.get(clubId) ?? []), fixture.date]);
      }
    }
    expect(byClub.size).toBe(922);
    for (const dates of byClub.values()) {
      const unique = [...new Set(dates)].sort();
      expect(dates).toHaveLength(unique.length);
      for (let index = 1; index < unique.length; index += 1) {
        const gap = (Date.parse(unique[index]) - Date.parse(unique[index - 1])) / 86_400_000;
        expect(gap).toBeGreaterThanOrEqual(2);
      }
    }
  }, 60_000);
});
