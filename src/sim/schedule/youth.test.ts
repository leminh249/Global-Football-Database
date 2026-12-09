import { describe, expect, it } from 'vitest';
import { currentSeason, getClubYouthPlayers } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { createRng } from '../rng';
import { simulateFixture } from '../season/advance';
import {
  advanceYouthLeague,
  selectConfederationYouthClubs,
  CONFEDERATION_YOUTH_SLOTS,
  YOUTH_LEAGUE_ID,
} from './youth';
import { CONFEDERATION_PYRAMIDS } from './continental';

describe('UEFA Youth League Scheduling and Simulation', () => {
  it('selects 32 U19 teams from UCL/domestic clubs and schedules 8 groups across weeks 3, 5, 7, 9, 11, 13', () => {
    const game = createNewGame('youth-test-seed');
    const season = currentSeason(game);

    expect(season.competitionClubs[YOUTH_LEAGUE_ID]).toHaveLength(32);
    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('group_stage');

    const groupFixtures = season.fixtures.filter(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'group_stage',
    );
    // 8 groups * 12 fixtures per group = 96 fixtures
    expect(groupFixtures).toHaveLength(96);

    const standings = season.standings[YOUTH_LEAGUE_ID];
    expect(standings).toHaveLength(32);
    const groups = new Set(standings.map((s) => s.group));
    expect([...groups].sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);

    for (const { youthLeague } of CONFEDERATION_PYRAMIDS) {
      const rows = season.standings[youthLeague];
      for (const group of groups) {
        const inGroup = rows.filter((s) => s.group === group);
        expect(inGroup).toHaveLength(4);
        expect(new Set(inGroup.map((s) => game.clubs[s.clubId].competitionId)).size).toBe(4);
      }
    }
  });

  it('exclusively fields U19 players when simulating a Youth League group match', () => {
    const game = createNewGame('youth-lineup-seed');
    const season = currentSeason(game);

    const youthFixture = season.fixtures.find(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'group_stage',
    )!;

    const result = simulateFixture(game, youthFixture, createRng('test-rng'));
    expect(result.match.homeScore).toBeGreaterThanOrEqual(0);
    expect(result.match.awayScore).toBeGreaterThanOrEqual(0);

    const homeYouthPlayerIds = new Set(
      getClubYouthPlayers(game.players, youthFixture.homeClubId).map((p) => p.id),
    );
    const awayYouthPlayerIds = new Set(
      getClubYouthPlayers(game.players, youthFixture.awayClubId).map((p) => p.id),
    );

    // Every player who participated in the match must be from the youth squad
    for (const playerId of result.match.homeLineup.starters) {
      expect(homeYouthPlayerIds.has(playerId)).toBe(true);
      expect(game.players[playerId].squad).toBe('u19');
    }
    for (const playerId of result.match.awayLineup.starters) {
      expect(awayYouthPlayerIds.has(playerId)).toBe(true);
      expect(game.players[playerId].squad).toBe('u19');
    }
  });

  it('selects 32 clubs for UEFA based on domestic slot quotas and varies participation when league standings change', () => {
    const game = createNewGame('youth-rotation-seed');
    const season = currentSeason(game);
    const uefaConfig = CONFEDERATION_PYRAMIDS[0];

    const initialClubs = selectConfederationYouthClubs(uefaConfig, game, season);
    expect(initialClubs).toHaveLength(32);

    // Simulate a previous season where EPL standings are inverted
    const eplId = 'competition:eng-premier-league';
    const eplClubs = season.competitionClubs[eplId];
    const previousSeason = {
      ...season,
      id: 'season:2024-25',
      standings: {
        ...season.standings,
        [eplId]: [...eplClubs].reverse().map((clubId, idx) => ({
          competitionId: eplId,
          clubId,
          played: 38,
          won: 38 - idx,
          drawn: 0,
          lost: idx,
          goalsFor: 100 - idx,
          goalsAgainst: idx,
          points: (38 - idx) * 3,
          form: ['W' as const, 'W' as const, 'W' as const, 'W' as const, 'W' as const],
        })),
      },
    };

    const nextClubs = selectConfederationYouthClubs(uefaConfig, game, season, previousSeason);
    expect(nextClubs).toHaveLength(32);
    // Top clubs from inverted EPL standings based on slot allocation must be in nextClubs
    const topInverted = [...eplClubs].reverse().slice(0, CONFEDERATION_YOUTH_SLOTS[eplId]);
    for (const clubId of topInverted) {
      expect(nextClubs).toContain(clubId);
    }
    // And clubs that finished at the bottom of the inverted table should NOT be in nextClubs
    const bottomEpl = [...eplClubs].reverse().slice(10);
    for (const clubId of bottomEpl) {
      expect(nextClubs).not.toContain(clubId);
    }
  });

  it('selects 32 clubs (8 groups of 4) for OFC youth league', () => {
    const game = createNewGame('youth-ofc-seed');
    const season = currentSeason(game);
    const ofcConfig = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'OFC')!;
    const ofcClubs = selectConfederationYouthClubs(ofcConfig, game, season);
    expect(ofcClubs).toHaveLength(32);
    const ofcGroups = new Set(season.standings[ofcConfig.youthLeague].map((s) => s.group));
    expect(ofcGroups.size).toBe(8);
  });

  it('allocates youth club slots dynamically from league coefficient rankings (including newly rising leagues like Wales)', () => {
    const game = createNewGame('youth-ranking-slots-seed');
    const season = currentSeason(game);
    const uefaConfig = CONFEDERATION_PYRAMIDS.find((p) => p.confederation === 'UEFA')!;
    const walLeagueId = 'competition:wal-cymru-premier';
    const walClubs = season.competitionClubs[walLeagueId] ?? [];
    expect(walClubs.length).toBeGreaterThanOrEqual(2);

    // Boost Wales league's baseline strength & club reputations so it ranks #1 in UEFA coefficients
    game.countries['country:wal'].strength = 5;
    game.countries['country:wal'].fifaRank = 1;
    for (const clubId of walClubs) {
      game.clubs[clubId].reputation = 99;
    }

    const selected = selectConfederationYouthClubs(uefaConfig, game, season);
    expect(selected).toHaveLength(32);
    const walSelected = selected.filter((clubId) => game.clubs[clubId].countryId === 'country:wal');
    expect(walSelected).toHaveLength(2);
  });

  it('progresses from group stage to 2-legged knockouts and single-leg final', () => {
    const game = createNewGame('youth-progression-seed');
    const season = currentSeason(game);
    const rng = createRng('test-progression');

    // Simulate group stage matches up to week 13
    for (let week = 1; week <= 13; week++) {
      season.currentWeek = week;
      const fixtures = season.fixtures.filter(
        (f) => f.competitionId === YOUTH_LEAGUE_ID && f.week === week && f.status === 'scheduled',
      );
      for (const fix of fixtures) {
        const res = simulateFixture(game, fix, rng);
        season.matches[res.match.id] = res.match;
        fix.status = 'completed';
        fix.homeScore = res.match.homeScore;
        fix.awayScore = res.match.awayScore;
        fix.matchId = res.match.id;
      }
    }

    // Now advance at week 13
    advanceYouthLeague(game, rng);

    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('round_of_16');
    const r16Fixtures = season.fixtures.filter(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'round_of_16',
    );
    // 8 ties * 2 legs = 16 fixtures
    expect(r16Fixtures).toHaveLength(16);
    expect(r16Fixtures.filter((f) => f.leg === 1)).toHaveLength(8);
    expect(r16Fixtures.filter((f) => f.leg === 2)).toHaveLength(8);

    // Simulate R16 up to week 18 and advance to QF
    for (let week = 14; week <= 18; week++) {
      season.currentWeek = week;
      const fixtures = season.fixtures.filter(
        (f) => f.competitionId === YOUTH_LEAGUE_ID && f.week === week && f.status === 'scheduled',
      );
      for (const fix of fixtures) {
        const res = simulateFixture(game, fix, rng);
        season.matches[res.match.id] = res.match;
        fix.status = 'completed';
        fix.homeScore = res.match.homeScore;
        fix.awayScore = res.match.awayScore;
        fix.matchId = res.match.id;
      }
    }
    advanceYouthLeague(game, rng);
    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('quarter_final');
    const qfFixtures = season.fixtures.filter(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'quarter_final',
    );
    expect(qfFixtures).toHaveLength(8);

    // Simulate QF up to week 23 and advance to SF
    for (let week = 19; week <= 23; week++) {
      season.currentWeek = week;
      const fixtures = season.fixtures.filter(
        (f) => f.competitionId === YOUTH_LEAGUE_ID && f.week === week && f.status === 'scheduled',
      );
      for (const fix of fixtures) {
        const res = simulateFixture(game, fix, rng);
        season.matches[res.match.id] = res.match;
        fix.status = 'completed';
        fix.homeScore = res.match.homeScore;
        fix.awayScore = res.match.awayScore;
        fix.matchId = res.match.id;
      }
    }
    advanceYouthLeague(game, rng);
    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('semi_final');
    const sfFixtures = season.fixtures.filter(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'semi_final',
    );
    expect(sfFixtures).toHaveLength(4);

    // Simulate SF up to week 28 and advance to Final
    for (let week = 24; week <= 28; week++) {
      season.currentWeek = week;
      const fixtures = season.fixtures.filter(
        (f) => f.competitionId === YOUTH_LEAGUE_ID && f.week === week && f.status === 'scheduled',
      );
      for (const fix of fixtures) {
        const res = simulateFixture(game, fix, rng);
        season.matches[res.match.id] = res.match;
        fix.status = 'completed';
        fix.homeScore = res.match.homeScore;
        fix.awayScore = res.match.awayScore;
        fix.matchId = res.match.id;
      }
    }
    advanceYouthLeague(game, rng);
    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('final');
    const finalFixtures = season.fixtures.filter(
      (f) => f.competitionId === YOUTH_LEAGUE_ID && f.stage === 'final',
    );
    expect(finalFixtures).toHaveLength(1);
    expect(finalFixtures[0].leg).toBeNull();
    expect(finalFixtures[0].week).toBe(32);

    // Simulate Final at week 32 and advance to Complete
    season.currentWeek = 32;
    for (const fix of finalFixtures) {
      const res = simulateFixture(game, fix, rng);
      season.matches[res.match.id] = res.match;
      fix.status = 'completed';
      fix.homeScore = res.match.homeScore;
      fix.awayScore = res.match.awayScore;
      fix.matchId = res.match.id;
    }
    advanceYouthLeague(game, rng);
    expect(season.continentalStages[YOUTH_LEAGUE_ID]).toBe('complete');
  }, 300_000);
});

it('puts both club assistants in charge across all six Youth Leagues', () => {
  const game = createNewGame('youth-coaches');
  const { fixtures } = currentSeason(game);
  expect(CONFEDERATION_PYRAMIDS).toHaveLength(6);
  for (const { youthLeague } of CONFEDERATION_PYRAMIDS) {
    const fixture = fixtures.find((candidate) => candidate.competitionId === youthLeague)!;
    const { match } = simulateFixture(game, fixture, createRng(fixture.id));
    expect(game.staff[match.homeCoachId]).toMatchObject({ clubId: fixture.homeClubId, role: 'assistant' });
    expect(game.staff[match.awayCoachId]).toMatchObject({ clubId: fixture.awayClubId, role: 'assistant' });
  }
});

describe('CONFEDERATION_YOUTH_SLOTS slot quotas', () => {
  it('sums to exact youthClubCount (32 for all 6 confederations including OFC)', () => {
    for (const pyramid of CONFEDERATION_PYRAMIDS) {
      const leagueIds = Object.keys(pyramid.slots);
      const totalYouthSlots = leagueIds.reduce(
        (sum, id) => sum + (CONFEDERATION_YOUTH_SLOTS[id] ?? 0),
        0,
      );
      expect(totalYouthSlots).toBe(pyramid.youthClubCount);
    }
  });

  it('allocates expected youth slots for domestic leagues', () => {
    expect(CONFEDERATION_YOUTH_SLOTS['competition:sui-super-league']).toBe(1);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:cro-hnl']).toBe(1);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:ecu-ligapro']).toBe(3);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:can-canadian-premier-league']).toBe(3);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:irn-persian-gulf-pro-league']).toBe(2);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:sen-ligue-1']).toBe(2);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:sol-telekom-s-league']).toBe(4);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:ncl-super-ligue']).toBe(4);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:hun-nb-i']).toBe(1);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:tha-thai-league-1']).toBe(2);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:tun-ligue-1']).toBe(2);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:tah-ligue-1']).toBe(3);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:van-national-super-league']).toBe(3);
    expect(CONFEDERATION_YOUTH_SLOTS['competition:sam-national-league']).toBe(3);
  });
});

