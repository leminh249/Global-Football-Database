import { describe, expect, it } from 'vitest';
import { createNewGame } from './world';

describe('createNewGame', () => {
  it('builds the full 198-club, 5.148-player world', () => {
    const game = createNewGame('world-seed');
    expect(Object.keys(game.clubs)).toHaveLength(198);
    expect(Object.keys(game.players)).toHaveLength(5148);
    expect(Object.keys(game.staff)).toHaveLength(396);
    expect(Object.keys(game.referees)).toHaveLength(60);
    expect(game.seasons).toHaveLength(1);
    expect(game.seasons[0].year).toBe(2025);
    for (const club of Object.values(game.clubs)) {
      expect(Object.values(game.players).filter((p) => p.clubId === club.id)).toHaveLength(26);
      expect(Object.values(game.staff).filter((s) => s.clubId === club.id)).toHaveLength(2);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = createNewGame('same-seed');
    const b = createNewGame('same-seed');
    expect(a.players).toEqual(b.players);
    expect(a.staff).toEqual(b.staff);
    expect(a.referees).toEqual(b.referees);
    expect(a.seasons).toEqual(b.seasons);
  });

  it('meets squad, nationality, and naming invariants across the world', () => {
    const game = createNewGame('world-invariants');
    const players = Object.values(game.players);
    const tierOne = new Set(Object.values(game.clubs).filter((club) => club.tier === 1).map((club) => club.id));
    const tierTwo = new Set(Object.values(game.clubs).filter((club) => club.tier === 2).map((club) => club.id));
    let tierOnePlayers = 0;
    let tierOneForeigners = 0;
    let tierTwoPlayers = 0;
    let tierTwoForeigners = 0;

    for (const club of Object.values(game.clubs)) {
      const squad = players.filter((player) => player.clubId === club.id);
      expect(squad).toHaveLength(26);
      const counts = squad.reduce<Record<string, number>>((acc, player) => {
        const group = player.position === 'GK' ? 'GK'
          : ['CB', 'LB', 'RB'].includes(player.position) ? 'DEF'
            : ['DM', 'CM', 'AM'].includes(player.position) ? 'MID' : 'FWD';
        acc[group] = (acc[group] ?? 0) + 1;
        return acc;
      }, {});
      expect(counts).toEqual({ GK: 3, DEF: 8, MID: 8, FWD: 7 });
    }

    for (const player of players) {
      expect(player.displayName.length).toBeLessThanOrEqual(20);
      for (const countryId of [player.nationalityId, player.secondNationalityId, player.birthCountryId]) {
        if (!countryId) continue;
        const country = game.countries[countryId];
        expect(country).toBeDefined();
        expect(country.flagCode).toMatch(/^[a-z]{2}(-[a-z]{3})?$/);
      }
      if (player.clubId && tierOne.has(player.clubId)) {
        tierOnePlayers += 1;
        if (player.nationalityId !== game.clubs[player.clubId].countryId) tierOneForeigners += 1;
      }
      if (player.clubId && tierTwo.has(player.clubId)) {
        tierTwoPlayers += 1;
        if (player.nationalityId !== game.clubs[player.clubId].countryId) tierTwoForeigners += 1;
      }
    }

    expect(tierOneForeigners / tierOnePlayers).toBeGreaterThanOrEqual(0.30);
    expect(tierOneForeigners / tierOnePlayers).toBeLessThanOrEqual(0.50);
    expect(tierTwoForeigners / tierTwoPlayers).toBeGreaterThanOrEqual(0.15);
    expect(tierTwoForeigners / tierTwoPlayers).toBeLessThanOrEqual(0.35);

    const naturalized = players.filter((player) => player.naturalized);
    expect(naturalized.length / players.length).toBeGreaterThanOrEqual(0.05);
    expect(naturalized.length / players.length).toBeLessThanOrEqual(0.08);
    expect(naturalized.every((player) => Boolean(player.secondNationalityId) && player.birthCountryId !== player.nationalityId)).toBe(true);
  }, 60_000);

  it('creates the initial season with domestic tables and both UEFA league phases', () => {
    const game = createNewGame('shell-seed');
    const season = game.seasons[0];
    expect(season.id).toBe('season:2025-26');
    expect(game.currentSeasonId).toBe(season.id);
    expect(season.currentWeek).toBe(1);
    expect(season.phase).toBe('regular');
    expect(season.offseasonWeek).toBe(0);
    expect(season.fixtures).toHaveLength(4046);
    expect(season.matches).toEqual({});
    expect(season.transfers).toEqual([]);
    expect(season.freeAgentPlayerIds).toEqual([]);
    expect(season.freeAgentStaffIds).toEqual([]);

    const domestic = Object.values(game.competitions).filter((competition) => competition.type === 'league');
    expect(domestic).toHaveLength(10);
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

    expect(season.continentalStages).toEqual({
      'competition:uefa-champions-league': 'league_phase',
      'competition:uefa-europa-league': 'league_phase',
    });
    for (const competition of Object.values(game.competitions).filter((entry) => entry.type === 'continental')) {
      expect(season.competitionClubs[competition.id]).toHaveLength(36);
      expect(season.standings[competition.id]).toHaveLength(36);
      expect(season.fixtures.filter((fixture) => fixture.competitionId === competition.id)).toHaveLength(144);
    }
  });

  it('applies pre-career history only to players aged 24 or older', () => {
    const game = createNewGame('history-world');
    let olderPlayers = 0;
    for (const player of Object.values(game.players)) {
      const age = 2025 - Number(player.birthDate.slice(0, 4));
      if (age < 24) {
        expect(player.clubHistory).toEqual([]);
      } else {
        olderPlayers += 1;
        expect(player.clubHistory.length).toBeLessThanOrEqual(3);
        expect(player.clubHistory.every((entry) => Boolean(game.clubs[entry.clubId]))).toBe(true);
      }
    }
    expect(olderPlayers).toBeGreaterThan(0);
  }, 60_000);

  it('adds both 36-team UEFA league phases and 4,046 total fixtures', () => {
    const game = createNewGame('world-seed');
    const season = game.seasons[0];
    expect(season.competitionClubs['competition:uefa-champions-league']).toHaveLength(36);
    expect(season.competitionClubs['competition:uefa-europa-league']).toHaveLength(36);
    expect(new Set([
      ...season.competitionClubs['competition:uefa-champions-league'],
      ...season.competitionClubs['competition:uefa-europa-league'],
    ]).size).toBe(72);
    expect(season.fixtures).toHaveLength(4046);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-champions-league')).toHaveLength(144);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:uefa-europa-league')).toHaveLength(144);
  });

  it('keeps the generated combined calendar free of date clashes and short rests', () => {
    const game = createNewGame('world-calendar');
    const fixtures = game.seasons[0].fixtures;
    expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(fixtures.length);

    const byClub = new Map<string, string[]>();
    for (const fixture of fixtures) {
      for (const clubId of [fixture.homeClubId, fixture.awayClubId]) {
        byClub.set(clubId, [...(byClub.get(clubId) ?? []), fixture.date]);
      }
    }
    expect(byClub.size).toBe(198);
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
