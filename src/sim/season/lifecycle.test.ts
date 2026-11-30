import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeGameState, makeMatch, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { getOverallRating } from '../../domain/ratings';
import { createRng, type Rng } from '../rng';
import {
  developPlayers,
  ensureClubStaff,
  finalizeSeasonHistory,
  processContracts,
  processResidencyNaturalization,
  processRetirements,
  processYouthIntake,
} from './lifecycle';

function constantRng(value: number): Rng {
  return {
    next: () => value,
    int: (min, max) => Math.floor(value * (max - min + 1)) + min,
    chance: (probability) => value < probability,
    pick: (items) => items[0],
    shuffle: (items) => [...items],
    weighted: (items) => items[0].value,
  };
}

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const club = makeClub({ id: 'club:a', name: 'A', competitionId: competition.id, reputation: 60 });

function gameWith(players: ReturnType<typeof makePlayer>[], staff: ReturnType<typeof makeStaff>[] = []) {
  const season = makeSeason({ id: 'season:2025-26', year: 2025, competitionClubs: { [competition.id]: [club.id] } });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: structuredClone(club) },
    players: Object.fromEntries(players.map((player) => [player.id, player])),
    staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('lifecycle', () => {
  function performanceGame(rating: number, homeScore: number, awayScore: number, international = false, count = 10) {
    const player = makePlayer({ id: 'player:performance', clubId: club.id, birthDate: '2000-01-01',
      attributes: { pace: 70, shooting: 70, passing: 70, dribbling: 70, defending: 70, physical: 70, goalkeeping: 25, potential: 85 },
    });
    const game = gameWith([player]);
    game.seasons[0].matches = Object.fromEntries(Array.from({ length: count }, (_, i) => {
      const match = makeMatch({ id: `match:performance-${i}`, competitionId: competition.id,
        homeClubId: international ? 'nt:u20:country:eng' : club.id, awayClubId: international ? 'nt:u20:country:ger' : 'club:b',
        homeScore, awayScore, playerRatings: { [player.id]: rating },
        homeLineup: { formation: '4-3-3', starters: [player.id], bench: [], captainId: player.id },
        awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      });
      return [match.id, match];
    }));
    return { game, player };
  }

  it.each([[7.8, 2, 0, 1], [6.6, 1, 1, 0], [5.3, 0, 2, -1]])(
    'adjusts OVR by season performance after club totals were archived (%s rating)', (rating, homeScore, awayScore, delta) => {
      const { game, player } = performanceGame(rating, homeScore, awayScore);
      finalizeSeasonHistory(game);
      expect(player.seasonStats.appearances).toBe(0);
      developPlayers(game, constantRng(0.5));
      expect(getOverallRating(player)).toBe(70 + delta);
    },
  );

  it('uses team results to distinguish otherwise identical borderline seasons', () => {
    const win = performanceGame(7, 2, 0);
    const loss = performanceGame(7, 0, 2);
    developPlayers(win.game, constantRng(0.5));
    developPlayers(loss.game, constantRng(0.5));
    expect(getOverallRating(win.player)).toBeGreaterThan(getOverallRating(loss.player));
  });

  it('includes U20 and senior international form without changing unused players or overreacting to cameos', () => {
    for (const tier of ['senior', 'u20']) {
      const { game, player } = performanceGame(8, 2, 0, true, 4);
      for (const match of Object.values(game.seasons[0].matches)) match.homeClubId = `nt:${tier}:country:eng`;
      const unused = structuredClone({ ...player, id: 'player:unused' });
      game.players[unused.id] = unused;
      developPlayers(game, constantRng(0.5));
      expect(getOverallRating(player)).toBe(71);
      expect(getOverallRating(unused)).toBe(70);
    }
    const cameo = performanceGame(10, 5, 0);
    for (const match of Object.values(cameo.game.seasons[0].matches)) {
      match.homeLineup.starters = [];
      match.homeLineup.bench = [cameo.player.id];
      match.events = [{ id: `sub:${match.id}`, minute: 89, type: 'substitution', playerId: 'player:off', relatedPlayerId: cameo.player.id }];
    }
    developPlayers(cameo.game, constantRng(0.5));
    expect(getOverallRating(cameo.player)).toBe(70);
  });

  it('caps international influence when a full club season and national-team form disagree', () => {
    const goodClub = performanceGame(7.8, 2, 0);
    const poorInternational = performanceGame(4, 0, 3, true, 4);
    for (const match of Object.values(poorInternational.game.seasons[0].matches)) {
      goodClub.game.seasons[0].matches[`international:${match.id}`] = match;
    }
    developPlayers(goodClub.game, constantRng(0.5));
    expect(getOverallRating(goodClub.player)).toBe(71);
  });

  it.each(['red_card', 'second_yellow', 'injury'] as const)('does not treat early %s exits as a full season of poor form', (type) => {
    const { game, player } = performanceGame(3, 0, 3);
    for (const match of Object.values(game.seasons[0].matches)) {
      match.events = [{ id: `exit:${match.id}`, minute: 5, type, playerId: player.id }];
    }
    developPlayers(game, constantRng(0.5));
    expect(getOverallRating(player)).toBe(70);
  });

  it('keeps performance gains within potential and skips retired players', () => {
    const capped = performanceGame(10, 5, 0);
    capped.player.attributes.potential = 70;
    developPlayers(capped.game, constantRng(0.5));
    expect(getOverallRating(capped.player)).toBe(70);
    const retired = performanceGame(10, 5, 0);
    retired.player.retired = true;
    developPlayers(retired.game, constantRng(0.5));
    expect(getOverallRating(retired.player)).toBe(70);
  });
  it('keeps unemployed years empty when a coach and player return after three seasons away', () => {
    const staff = makeStaff({ clubId: null, clubHistory: [{ seasonId: 'season:2025-26', clubId: club.id, role: 'head_coach' }] });
    const player = makePlayer({ clubId: null, clubHistory: [{ seasonId: 'season:2025-26', clubId: club.id, appearances: 1, goals: 0, assists: 0, ratingSum: 7 }] });
    const game = gameWith([player], [staff]);
    for (const year of [2026, 2027, 2028, 2029]) {
      const season = makeSeason({ id: `season:${year}-${String(year + 1).slice(2)}`, year });
      game.seasons.push(season);
      game.currentSeasonId = season.id;
      if (year === 2029) {
        staff.clubId = club.id;
        player.clubId = club.id;
        player.seasonStats.appearances = 1;
      }
      finalizeSeasonHistory(game);
    }
    expect(staff.clubHistory.map(entry => entry.seasonId)).toEqual(['season:2025-26', 'season:2029-30']);
    expect(player.clubHistory.map(entry => entry.seasonId)).toEqual(['season:2025-26', 'season:2029-30']);
  });

  it.each(['head_coach', 'assistant'] as const)('generates a replacement club %s for the upcoming season during offseason', (role) => {
    const otherRole = role === 'head_coach' ? 'assistant' : 'head_coach';
    const game = gameWith([], [makeStaff({ clubId: club.id, role: otherRole })]);
    game.seasons[0].phase = 'offseason';
    game.seasons[0].offseasonWeek = 8;
    ensureClubStaff(game, createRng('summer-replacement'));
    const replacement = Object.values(game.staff).find(member => member.clubId === club.id && member.role === role)!;
    expect(replacement.clubHistory.filter(entry => entry.seasonId === 'season:2026-27')).toEqual([{ seasonId: 'season:2026-27', clubId: club.id, role }]);
    expect(replacement.clubHistory.filter(entry => entry.clubId === club.id)).toEqual([{ seasonId: 'season:2026-27', clubId: club.id, role }]);
  });

  it('archives the borrowing club stats with a persistent loan marker', () => {
    const player = makePlayer({ clubId: club.id, loan: { fromClubId: 'club:parent', untilSeason: 2025, transferId: 'transfer:loan' } });
    player.seasonStats = { appearances: 10, goals: 4, assists: 2, minutes: 900, yellowCards: 1, redCards: 0, ratingSum: 75 };
    const game = gameWith([player]);
    finalizeSeasonHistory(game);
    expect(player.clubHistory).toContainEqual(expect.objectContaining({ clubId: club.id, appearances: 10, goals: 4, assists: 2, isLoan: true }));
    expect(player.seasonStats.appearances).toBe(0);
  });

  it('develops young players and declines old ones', () => {
    const young = makePlayer({ id: 'player:young', clubId: club.id, birthDate: '2007-01-01', attributes: { pace: 50, shooting: 50, passing: 50, dribbling: 50, defending: 50, physical: 50, goalkeeping: 5, potential: 92 } });
    const old = makePlayer({ id: 'player:old', clubId: club.id, birthDate: '1990-01-01', attributes: { pace: 80, shooting: 70, passing: 70, dribbling: 70, defending: 60, physical: 80, goalkeeping: 5, potential: 80 } });
    const game = gameWith([young, old]);
    developPlayers(game, createRng('develop'));
    const youngAfter = game.players['player:young'];
    const oldAfter = game.players['player:old'];
    const sum = (player: typeof young) => Object.entries(player.attributes).filter(([key]) => key !== 'potential').reduce((total, [, value]) => total + value, 0);
    expect(sum(youngAfter)).toBeGreaterThanOrEqual(sum(young));
    expect(oldAfter.attributes.pace).toBeLessThanOrEqual(old.attributes.pace);
    expect(youngAfter.value).toBeGreaterThan(0);
  });

  it('renews or releases expiring contracts and moves releases to free agency', () => {
    const expiring = makePlayer({ id: 'player:expiring', clubId: club.id, birthDate: '2000-01-01', contractUntilSeason: 2026, salary: 100_000 });
    const game = gameWith([expiring]);
    processContracts(game, constantRng(0.999));
    expect(game.players['player:expiring'].clubId).toBeNull();
    expect(game.seasons[0].freeAgentPlayerIds).toContain('player:expiring');
    expect(Object.values(game.players).every((player) => player.clubId === null || player.contractUntilSeason > 2026)).toBe(true);
  });

  it('clears a loan when an expiring contract releases the player to free agency', () => {
    const loaned = makePlayer({
      id: 'player:expiring-loanee',
      clubId: club.id,
      birthDate: '2000-01-01',
      contractUntilSeason: 2026,
      salary: 100_000,
      loan: { fromClubId: 'club:parent', untilSeason: 2027, transferId: 'transfer:expiring-loanee' },
    });
    const game = gameWith([loaned]);
    processContracts(game, constantRng(0.999));

    expect(loaned.clubId).toBeNull();
    expect(game.seasons[0].freeAgentPlayerIds).toContain(loaned.id);
    expect(loaned.loan).toBeUndefined();
  });

  it('renews an expiring contract instead of releasing the player', () => {
    const expiring = makePlayer({ id: 'player:renew', clubId: club.id, birthDate: '2002-01-01', contractUntilSeason: 2026, salary: 100_000 });
    const game = gameWith([expiring]);
    processContracts(game, constantRng(0));
    const renewed = game.players['player:renew'];
    expect(renewed.clubId).toBe(club.id);
    expect(renewed.contractUntilSeason).toBeGreaterThanOrEqual(2027);
    expect(renewed.salary).toBe(110_000);
    expect(game.seasons[0].freeAgentPlayerIds).not.toContain(renewed.id);
  });

  it('retires old players and removes them from clubs', () => {
    const veteran = makePlayer({ id: 'player:veteran', clubId: club.id, birthDate: '1985-01-01' });
    const game = gameWith([veteran]);
    processRetirements(game, constantRng(0));
    expect(game.players['player:veteran'].retired).toBe(true);
    expect(game.players['player:veteran'].clubId).toBeNull();
  });

  it('fills squads to 22–26 and creates staff when missing', () => {
    const players = Array.from({ length: 21 }, (_, index) => makePlayer({ id: `player:${index}`, clubId: club.id, birthDate: '2002-01-01' }));
    const game = gameWith(players);
    game.clubs['club:previous'] = makeClub({ id: 'club:previous', countryId: club.countryId, competitionId: competition.id });
    processYouthIntake(game, createRng('youth'));
    const seniorCount = Object.values(game.players).filter(
      (player) => player.clubId === club.id && (player.squad ?? 'senior') === 'senior',
    ).length;
    const u19Count = Object.values(game.players).filter(
      (player) => player.clubId === club.id && player.squad === 'u19',
    ).length;
    expect(seniorCount).toBeGreaterThanOrEqual(22);
    expect(seniorCount).toBeLessThanOrEqual(26);
    expect(u19Count).toBeGreaterThanOrEqual(18);
    expect(u19Count).toBeLessThanOrEqual(23);
    ensureClubStaff(game, createRng('staff'));
    expect(Object.values(game.staff).filter((member) => member.clubId === club.id)).toHaveLength(2);
    expect(Object.values(game.staff).some(member => member.clubHistory.some(entry => entry.seasonId === 'season:2024-25'))).toBe(true);
  });

  it('trims an overfull squad to 26 and releases the lowest-rated players', () => {
    const players = Array.from({ length: 28 }, (_, index) => makePlayer({
      id: `player:extra-${index}`,
      clubId: club.id,
      birthDate: '2002-01-01',
      attributes: { ...makePlayer().attributes, shooting: 40 + index },
    }));
    const game = gameWith(players);
    processYouthIntake(game, createRng('youth-trim'));
    const squad = Object.values(game.players).filter(
      (player) => player.clubId === club.id && (player.squad ?? 'senior') === 'senior',
    );
    expect(squad).toHaveLength(26);
    // Two trims take 28 to 26; one more make room for the mandatory goalkeeper.
    expect(game.seasons[0].freeAgentPlayerIds).toHaveLength(3);
    expect(game.seasons[0].freeAgentPlayerIds).toContain('player:extra-0');
    expect(game.seasons[0].freeAgentPlayerIds).toContain('player:extra-1');
    expect(game.seasons[0].freeAgentPlayerIds).toContain('player:extra-2');
  });

  it('adds a goalkeeper when the club has none', () => {
    const players = Array.from({ length: 22 }, (_, index) => makePlayer({
      id: `player:outfield-${index}`,
      clubId: club.id,
      position: 'ST',
      birthDate: '2002-01-01',
    }));
    const game = gameWith(players);
    processYouthIntake(game, createRng('youth-gk'));
    const squad = Object.values(game.players).filter(
      (player) => player.clubId === club.id && (player.squad ?? 'senior') === 'senior',
    );
    expect(squad.some((player) => player.position === 'GK')).toBe(true);
    expect(squad.length).toBeGreaterThanOrEqual(22);
    expect(squad.length).toBeLessThanOrEqual(26);
  });

  it('graduates overage U19 players to senior and replenishes depleted U19 squads with GKs', () => {
    const overageYouth = makePlayer({
      id: 'player:u19-overage',
      clubId: club.id,
      squad: 'u19',
      birthDate: '2005-01-01', // 21 on 2026-07-01
    });
    const eligibleYouth = makePlayer({
      id: 'player:u19-young',
      clubId: club.id,
      squad: 'u19',
      birthDate: '2009-03-01', // 17 on 2026-07-01
    });
    const game = gameWith([overageYouth, eligibleYouth]);
    processYouthIntake(game, createRng('u19-replenish'));

    expect(game.players['player:u19-overage'].squad).toBe('senior');
    const u19Squad = Object.values(game.players).filter(
      (player) => player.clubId === club.id && player.squad === 'u19',
    );
    expect(u19Squad.length).toBeGreaterThanOrEqual(18);
    expect(u19Squad.length).toBeLessThanOrEqual(23);
    expect(u19Squad.filter((p) => p.position === 'GK').length).toBeGreaterThanOrEqual(2);
    expect(u19Squad.some((p) => p.id === 'player:u19-overage')).toBe(false);
    expect(u19Squad.some((p) => p.id === 'player:u19-young')).toBe(true);
  });

  it('keeps an existing head coach and only fills the missing role', () => {
    const head = makeStaff({ id: 'staff:head', clubId: club.id, role: 'head_coach' });
    const game = gameWith([], [head]);
    ensureClubStaff(game, createRng('staff-one'));
    const staff = Object.values(game.staff).filter((member) => member.clubId === club.id);
    expect(staff.filter((member) => member.role === 'head_coach')).toHaveLength(1);
    expect(staff.filter((member) => member.role === 'assistant')).toHaveLength(1);
    expect(staff.find((member) => member.role === 'head_coach')?.id).toBe('staff:head');
  });

  it('archives season stats into club history and resets the current stats', () => {
    const player = makePlayer({
      id: 'player:history',
      clubId: club.id,
      seasonStats: { appearances: 10, goals: 4, assists: 2, yellowCards: 1, redCards: 0, minutes: 900, ratingSum: 73 },
    });
    const game = gameWith([player]);
    finalizeSeasonHistory(game);
    expect(game.players['player:history'].clubHistory).toContainEqual(expect.objectContaining({
      seasonId: 'season:2025-26',
      clubId: club.id,
      appearances: 10,
      goals: 4,
      assists: 2,
      ratingSum: 73,
    }));
    expect(game.players['player:history'].seasonStats.appearances).toBe(0);
  });

  it('is idempotent when season history is finalized twice', () => {
    const player = makePlayer({
      id: 'player:history-twice',
      clubId: club.id,
      seasonStats: { appearances: 10, goals: 4, assists: 2, yellowCards: 1, redCards: 0, minutes: 900, ratingSum: 70 },
    });
    const staff = makeStaff({ id: 'staff:history', clubId: club.id, role: 'head_coach' });
    const game = gameWith([player], [staff]);
    finalizeSeasonHistory(game);
    finalizeSeasonHistory(game);
    const history = game.players['player:history-twice'].clubHistory;
    expect(history.filter((entry) => entry.seasonId === 'season:2025-26')).toHaveLength(1);
    expect(history[0]).toMatchObject({ appearances: 10, goals: 4, assists: 2 });
    expect(game.players['player:history-twice'].seasonStats.appearances).toBe(0);
    expect(game.staff['staff:history'].clubHistory.filter((entry) => entry.seasonId === 'season:2025-26')).toHaveLength(1);
  });

  it('records ongoing national team coaching stints in nationalTeamHistory without duplicating', () => {
    const ntCoach = makeStaff({
      id: 'staff:nt-coach',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      role: 'head_coach',
      nationalTeamHistory: [
        { seasonId: 'season:2024-25', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const game = gameWith([], [ntCoach]);
    finalizeSeasonHistory(game);
    finalizeSeasonHistory(game);
    const history = game.staff['staff:nt-coach'].nationalTeamHistory ?? [];
    expect(history).toContainEqual({
      seasonId: 'season:2025-26',
      nationalTeamId: 'nt:senior:country:eng',
      role: 'head_coach',
    });
    expect(history.filter((entry) => entry.seasonId === 'season:2025-26')).toHaveLength(1);
  });

  it('clears nationalTeamId when a national team coach retires and skips retired staff in finalizeSeasonHistory', () => {
    const retiringNtCoach = makeStaff({
      id: 'staff:nt-retiring',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      role: 'head_coach',
      birthDate: '1958-01-01',
      nationalTeamHistory: [
        { seasonId: 'season:2024-25', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const game = gameWith([], [retiringNtCoach]);
    processRetirements(game, constantRng(0));

    expect(game.staff[retiringNtCoach.id].retired).toBe(true);
    expect(game.staff[retiringNtCoach.id].nationalTeamId).toBeNull();

    finalizeSeasonHistory(game);
    expect(game.staff[retiringNtCoach.id].nationalTeamHistory).toEqual([
      { seasonId: 'season:2024-25', nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
    ]);
  });

  it('naturalizes foreign players probabilistically after 5 continuous seasons at clubs in a host country', () => {
    const braInEng = makePlayer({
      id: 'player:res-5yr',
      clubId: club.id,
      nationalityId: 'country:bra',
      birthCountryId: 'country:bra',
      birthDate: '2000-03-10',
      naturalized: false,
      residencyCountryId: club.countryId,
      residencySeasons: 4,
    });
    const capTied = makePlayer({
      id: 'player:res-captied',
      clubId: club.id,
      nationalityId: 'country:bra',
      birthCountryId: 'country:bra',
      birthDate: '2000-03-10',
      naturalized: false,
      capTiedCountryId: 'country:bra',
      residencyCountryId: club.countryId,
      residencySeasons: 4,
    });
    const switchedCountry = makePlayer({
      id: 'player:res-switch',
      clubId: club.id,
      nationalityId: 'country:bra',
      birthCountryId: 'country:bra',
      birthDate: '2000-03-10',
      naturalized: false,
      residencyCountryId: 'country:esp',
      residencySeasons: 4,
    });
    const tooYoung = makePlayer({
      id: 'player:res-young',
      clubId: club.id,
      nationalityId: 'country:bra',
      birthCountryId: 'country:bra',
      birthDate: '2006-08-01',
      naturalized: false,
      residencyCountryId: club.countryId,
      residencySeasons: 4,
    });

    const game = gameWith([braInEng, capTied, switchedCountry, tooYoung]);
    const count = processResidencyNaturalization(game, constantRng(0.01));

    expect(count).toBe(1);
    expect(game.players['player:res-5yr'].naturalized).toBe(true);
    expect(game.players['player:res-5yr'].nationalityId).toBe(club.countryId);
    expect(game.players['player:res-5yr'].secondNationalityId).toBe('country:bra');
    expect(game.players['player:res-5yr'].birthCountryId).toBe('country:bra');
    expect(game.players['player:res-5yr'].residencySeasons).toBeUndefined();

    // Cap-tied player never switches
    expect(game.players['player:res-captied'].naturalized).toBe(false);
    expect(game.players['player:res-captied'].nationalityId).toBe('country:bra');

    // Moving from Spain to England resets residency streak to 1
    expect(game.players['player:res-switch'].naturalized).toBe(false);
    expect(game.players['player:res-switch'].residencyCountryId).toBe(club.countryId);
    expect(game.players['player:res-switch'].residencySeasons).toBe(1);

    // Under-21 player stays ineligible even at 5 seasons
    expect(game.players['player:res-young'].naturalized).toBe(false);
    expect(game.players['player:res-young'].residencySeasons).toBe(5);
  });

  it('rolls residency naturalization randomly so not every 5-year foreign player switches', () => {
    const players = Array.from({ length: 40 }, (_, i) => makePlayer({
      id: `player:res-batch-${i}`,
      clubId: club.id,
      nationalityId: 'country:bra',
      birthCountryId: 'country:bra',
      birthDate: '1999-05-01',
      naturalized: false,
      residencyCountryId: club.countryId,
      residencySeasons: 4,
    }));
    const game = gameWith(players);
    const naturalized = processResidencyNaturalization(game, createRng('residency-random-check'));
    expect(naturalized).toBeGreaterThan(0);
    expect(naturalized).toBeLessThan(40);
  });

  it('stops residency naturalization at two active senior players per club across repeated seasons', () => {
    const players = Array.from({ length: 8 }, (_, i) => makePlayer({
      id: `player:res-limit-${i}`, clubId: club.id,
      nationalityId: i === 0 ? club.countryId : 'country:bra',
      birthCountryId: 'country:bra', birthDate: '1999-05-01',
      naturalized: i === 0, residencyCountryId: club.countryId, residencySeasons: 4,
    }));
    const game = gameWith(players);
    expect(processResidencyNaturalization(game, constantRng(0.01))).toBe(1);
    expect(processResidencyNaturalization(game, constantRng(0.01))).toBe(0);
    expect(Object.values(game.players).filter((player) => player.naturalized)).toHaveLength(2);
    expect(game.players['player:res-limit-7'].residencySeasons).toBe(6);
  });
});
