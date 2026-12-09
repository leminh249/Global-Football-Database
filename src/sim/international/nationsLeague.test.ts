import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import type { Confederation, GameState, NationalTeam, Position, Season } from '../../domain/types';
import {
  getPlayerInternationalHistory,
  getPlayerInternationalTotals,
  getPlayerNationalHonors,
} from '../../features/queries';
import { makeGameState, makePlayer, makeReferee, makeSeason, makeStaff } from '../../test/fixtures';
import { createRng } from '../rng';
import { advanceWeek } from '../season/advance';
import { advanceMidseasonWeek } from '../season/midseason';
import { ensureInternationalState } from './index';
import {
  INTERNATIONAL_COMPETITIONS,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import {
  advanceNationsLeagueStages,
  getContinentalQualifiersForSummer,
  getFeedingNationsLeagueYear,
  getNationsLeagueContinentalQualifiedSet,
  getNationsLeagueTierSizes,
  initializeNationsLeagueForSeason,
  isNationsLeagueSeason,
} from './nationsLeague';
import { seedFifaPoints } from './rankings';

function makeNationsLeagueState(seasonYear: number): GameState {
  const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
  const nationalTeams: Record<string, NationalTeam> = {};
  const sorted = Object.values(countries).sort((a, b) => (a.fifaRank ?? 211) - (b.fifaRank ?? 211));

  for (let i = 0; i < sorted.length; i += 1) {
    const c = sorted[i];
    const rank = c.fifaRank ?? i + 1;
    const id = `nt:senior:${c.id}`;
    nationalTeams[id] = {
      id,
      countryId: c.id,
      tier: 'senior',
      active: true,
      fifaPoints: seedFifaPoints(rank),
      fifaRank: rank,
      previousFifaRank: rank,
      strengthTier: rank <= 30 ? 'strong' : rank <= 100 ? 'average' : 'weak',
      headCoachId: null,
      assistantCoachId: null,
      squadPlayerIds: [],
      form: [],
      honors: [],
    };
  }

  const season: Season = makeSeason({
    id: `${seasonYear}-${String((seasonYear + 1) % 100).padStart(2, '0')}`,
    year: seasonYear,
    currentWeek: 1,
    phase: 'regular',
    fixtures: [],
    standings: {},
    continentalStages: {},
  });

  return makeGameState({
    seed: `nl-test-${seasonYear}`,
    countries,
    competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, { ...c }])),
    nationalTeams,
    seasons: [season],
    currentSeasonId: season.id,
    internationalCycle: {
      targetWorldCupYear: 2030,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    },
  });
}

function fakeCompleteWeek(season: Season, week: number): void {
  for (const f of season.fixtures) {
    if (f.week !== week || f.status === 'completed') continue;
    f.status = 'completed';
    // Deterministic result: home team wins 2-1, except Leg 2 gives home 1-0 (so Leg 1 winner advances on 2-2/pens or 3-1)
    const homeScore = f.leg === 2 ? 1 : 2;
    const awayScore = f.leg === 2 ? 0 : 1;
    f.homeScore = homeScore;
    f.awayScore = awayScore;
    f.matchId = `match:${f.id}`;
    season.matches[f.matchId] = {
      id: f.matchId,
      fixtureId: f.id,
      competitionId: f.competitionId,
      week: f.week,
      date: f.date,
      homeClubId: f.homeClubId,
      awayClubId: f.awayClubId,
      homeScore,
      awayScore,
      homePenaltyScore: f.leg === 2 ? 5 : null,
      awayPenaltyScore: f.leg === 2 ? 4 : null,
      duration: f.leg === 2 ? 120 : 90,
      status: 'completed',
      homeLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      homeCoachId: 'staff:1',
      awayCoachId: 'staff:2',
      refereeId: 'ref:1',
      events: [],
      stats: {
        home: { possession: 52, shots: 12, shotsOnTarget: 5, corners: 5, fouls: 10, offsides: 1, yellowCards: 1, redCards: 0, xg: 1.6 },
        away: { possession: 48, shots: 8, shotsOnTarget: 3, corners: 3, fouls: 11, offsides: 2, yellowCards: 2, redCards: 0, xg: 0.9 },
      },
      playerRatings: {},
    };

    if (f.stage === 'group_stage') {
      const rows = season.standings[f.competitionId];
      if (rows) {
        for (const r of rows) {
          if (r.clubId === f.homeClubId) {
            r.played += 1;
            r.won += 1;
            r.goalsFor += homeScore;
            r.goalsAgainst += awayScore;
            r.points += 3;
            r.form = [...r.form.slice(-4), 'W'];
          } else if (r.clubId === f.awayClubId) {
            r.played += 1;
            r.lost += 1;
            r.goalsFor += awayScore;
            r.goalsAgainst += homeScore;
            r.form = [...r.form.slice(-4), 'L'];
          }
        }
      }
    }
  }
}

describe('sim/international/nationsLeague', () => {
  it('runs strictly on biennial even-start seasons (2026-27, 2028-29, ...) and skips odd seasons like 2025-26', () => {
    expect(isNationsLeagueSeason(2025)).toBe(false);
    expect(isNationsLeagueSeason(2026)).toBe(true);
    expect(isNationsLeagueSeason(2027)).toBe(false);
    expect(isNationsLeagueSeason(2028)).toBe(true);

    const oddState = makeNationsLeagueState(2025);
    initializeNationsLeagueForSeason(oddState, oddState.seasons[0], createRng('nl-2025'));
    expect(oddState.seasons[0].fixtures).toHaveLength(0);
  });

  it('initializes all 6 confederations with UEFA-style Leagues A-D including Russia in UEFA', () => {
    const state = makeNationsLeagueState(2026);
    const season = state.seasons[0];
    initializeNationsLeagueForSeason(state, season, createRng('nl-2026'));

    const expectedCounts: Record<Confederation, number> = {
      UEFA: 55,
      CAF: 54,
      AFC: 46,
      CONCACAF: 35,
      OFC: 11,
      CONMEBOL: 10,
    };

    for (const [conf, expectedTotal] of Object.entries(expectedCounts) as Array<[Confederation, number]>) {
      const compId = NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION[conf];
      const teams = season.competitionClubs[compId] ?? [];
      expect(teams, `${conf} total teams`).toHaveLength(expectedTotal);

      const standings = season.standings[compId] ?? [];
      expect(standings).toHaveLength(expectedTotal);
      const groups = new Set(standings.map((r) => r.group));
      expect(groups.size).toBeGreaterThanOrEqual(3);
      expect([...groups].some((g) => g?.startsWith('A'))).toBe(true);
      expect([...groups].some((g) => g?.startsWith('B'))).toBe(true);
    }

    // Russia is active and included in UEFA Nations League
    expect(season.competitionClubs['competition:uefa-nations-league']).toContain('nt:senior:country:rus');
    const uefaGroups = new Set(season.standings['competition:uefa-nations-league'].map((r) => r.group));
    expect(uefaGroups).toEqual(new Set(['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D1', 'D2']));
  });

  it('schedules 2026-27 group stage in weeks [4, 8, 14] leaving week 25 free for friendlies, and 2028-29 outside FIFA break weeks', () => {
    const state2026 = makeNationsLeagueState(2026);
    initializeNationsLeagueForSeason(state2026, state2026.seasons[0], createRng('nl-2026'));
    const weeks2026 = new Set(state2026.seasons[0].fixtures.map((f) => f.week));
    expect([...weeks2026].sort((a, b) => a - b)).toEqual([4, 8, 14]);
    expect(weeks2026.has(25)).toBe(false);

    const state2028 = makeNationsLeagueState(2028);
    initializeNationsLeagueForSeason(state2028, state2028.seasons[0], createRng('nl-2028'));
    const weeks2028 = new Set(state2028.seasons[0].fixtures.map((f) => f.week));
    const breakSet = new Set<number>(INTERNATIONAL_BREAK_WEEKS);
    for (const w of weeks2028) {
      expect(breakSet.has(w), `2028-29 week ${w} must not collide with WCQ break weeks`).toBe(false);
      expect(w).toBeGreaterThanOrEqual(1);
      expect(w).toBeLessThanOrEqual(26);
    }
    // 3 two-match in-season windows (Weeks 6, 14, 20), each with MD1 & MD2
    expect([...weeks2028].sort((a, b) => a - b)).toEqual([6, 14, 20]);
  });

  it('runs League A Quarter-Finals, Promotion/Relegation Play-offs, Semi-Finals, Final & 3rd Place in-season and persists promotion/relegation', () => {
    const state = makeNationsLeagueState(2026);
    const season = state.seasons[0];
    initializeNationsLeagueForSeason(state, season, createRng('nl-2026-full'));

    const initialUefaTiers = Object.fromEntries(
      season.standings['competition:uefa-nations-league'].map((r) => [r.clubId, r.group![0]]),
    );

    for (let week = 1; week <= 34; week += 1) {
      fakeCompleteWeek(season, week);
      advanceNationsLeagueStages(state, season, week, createRng(`nl-adv:${week}`));
    }

    for (const compId of Object.values(NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION)) {
      expect(season.continentalStages[compId], `${compId} should finish in-season`).toBe('complete');

      const compFixtures = season.fixtures.filter((f) => f.competitionId === compId);
      // Every fixture occurs inside the 34-week regular season (not offseason)
      for (const f of compFixtures) {
        expect(f.week).toBeLessThanOrEqual(34);
      }

      expect(compFixtures.some((f) => f.stage === 'semi_final' && f.status === 'completed')).toBe(true);
      expect(compFixtures.some((f) => f.stage === 'third_place' && f.status === 'completed')).toBe(true);
      expect(compFixtures.some((f) => f.stage === 'final' && f.status === 'completed')).toBe(true);
      expect(compFixtures.some((f) => f.stage === 'playoff' && f.status === 'completed')).toBe(true);

      // Winner, runner-up, and third-place honors recorded
      const winners = Object.values(state.nationalTeams!).filter((t) =>
        t.honors.some((h) => h.competitionId === compId && h.placement === 'winner'),
      );
      expect(winners, `${compId} winner`).toHaveLength(1);
      expect(state.internationalCycle?.completedTournaments[`${compId}:2027`]).toBe(winners[0].id);
    }

    // UEFA (4 League A groups) ran two-legged Quarter-Finals (8 fixtures = 4 ties x 2 legs)
    const uefaQf = season.fixtures.filter(
      (f) => f.competitionId === 'competition:uefa-nations-league' && f.stage === 'quarter_final',
    );
    expect(uefaQf).toHaveLength(8);

    // Persisted tiers for 2028-29 reflect actual promotions & relegations from 2026-27
    const nextUefaTiers = state.internationalCycle?.nationsLeagueTiers?.['competition:uefa-nations-league'];
    expect(nextUefaTiers).toBeDefined();
    let movedCount = 0;
    for (const [teamId, prevTier] of Object.entries(initialUefaTiers)) {
      if (nextUefaTiers![teamId] && nextUefaTiers![teamId] !== prevTier) movedCount += 1;
    }
    expect(movedCount).toBeGreaterThanOrEqual(8);

    // Next edition (2028-29) seeds teams using persisted tiers
    const season2028 = makeSeason({ id: '2028-29', year: 2028, currentWeek: 1, phase: 'regular' });
    state.seasons.push(season2028);
    state.currentSeasonId = season2028.id;
    initializeNationsLeagueForSeason(state, season2028, createRng('nl-2028-next'));
    for (const row of season2028.standings['competition:uefa-nations-league']) {
      expect(row.group![0]).toBe(nextUefaTiers![row.clubId]);
    }
  });

  it('wires Nations League into ensureInternationalState & advanceWeek, keeps friendlies active, and records player caps/goals/assists/honors for PlayerPage', () => {
    const state = makeNationsLeagueState(2026);
    const season = state.seasons[0];
    // Keep a focused 4-team CONMEBOL world so simulating full matches is fast
    const keepCountries = new Set(['country:arg', 'country:bra', 'country:uru', 'country:col']);
    for (const id of Object.keys(state.nationalTeams!)) {
      if (!keepCountries.has(state.nationalTeams![id].countryId)) {
        state.nationalTeams![id].active = false;
      }
    }
    const positions: Position[] = [
      'GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB',
      'DM', 'DM', 'CM', 'CM', 'CM', 'CM', 'AM', 'AM', 'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST',
    ];
    state.referees['ref:1'] = makeReferee({ id: 'ref:1' });
    for (const countryId of keepCountries) {
      const ntId = `nt:senior:${countryId}`;
      const nt = state.nationalTeams![ntId];
      const staffId = `staff:${ntId}`;
      state.staff[staffId] = makeStaff({ id: staffId, clubId: null, nationalTeamId: ntId });
      nt.headCoachId = staffId;
      for (let i = 0; i < 23; i += 1) {
        const pid = `player:${countryId}:${i}`;
        const pos = positions[i];
        state.players[pid] = makePlayer({
          id: pid,
          clubId: null,
          nationalityId: countryId,
          birthCountryId: countryId,
          birthDate: '2000-01-01',
          position: pos,
          fitness: 98,
          form: 7.5,
          morale: 80,
          attributes: {
            pace: 80, shooting: 82, passing: 80, dribbling: 80,
            defending: 78, physical: 78, goalkeeping: pos === 'GK' ? 82 : 20, potential: 84,
          },
        });
        nt.squadPlayerIds.push(pid);
      }
    }

    ensureInternationalState(state);
    expect(
      season.fixtures.some((f) => f.competitionId === 'competition:conmebol-nations-league'),
    ).toBe(true);

    for (let w = 1; w <= 34; w += 1) {
      advanceWeek(state);
      if (season.phase === 'midseason') {
        for (let mw = 0; mw < 4; mw += 1) advanceMidseasonWeek(state);
      }
    }

    // Completed in-season AND Week 25 friendlies still ran normally
    expect(season.continentalStages['competition:conmebol-nations-league']).toBe('complete');
    const friendlies = season.fixtures.filter(
      (f) => f.competitionId === 'competition:international-friendlies' && f.status === 'completed',
    );
    expect(friendlies.length).toBeGreaterThan(0);

    // Winner players have Nations League caps, goals/assists tracked, and Nations League honor on PlayerPage queries
    const winnerNt = Object.values(state.nationalTeams!).find((nt) =>
      nt.honors.some((h) => h.competitionId === 'competition:conmebol-nations-league' && h.placement === 'winner'),
    )!;
    expect(winnerNt).toBeDefined();

    const winnerPlayers = winnerNt.squadPlayerIds.map((pid) => state.players[pid]);
    const cappedWinner = winnerPlayers.find((p) => (p.internationalCaps ?? 0) > 0)!;
    expect(cappedWinner).toBeDefined();
    expect(cappedWinner.capTiedCountryId).toBe(winnerNt.countryId);

    const totals = getPlayerInternationalTotals(state, cappedWinner.id);
    expect(totals.internationalCaps).toBeGreaterThanOrEqual(4);
    const history = getPlayerInternationalHistory(state, cappedWinner.id);
    expect(history.length).toBeGreaterThan(0);
    const honors = getPlayerNationalHonors(state, cappedWinner.id);
    expect(
      honors.some((h) => h.competitionId === 'competition:conmebol-nations-league' && h.placement === 'winner'),
    ).toBe(true);
  });

  it('calls up a fresh squad for each 2-match Nations League window rather than locking one squad for the whole edition', () => {
    const state = makeNationsLeagueState(2026);
    const keepCountries = new Set(['country:arg', 'country:bra', 'country:uru', 'country:col']);
    for (const id of Object.keys(state.nationalTeams!)) {
      if (!keepCountries.has(state.nationalTeams![id].countryId)) {
        state.nationalTeams![id].active = false;
      }
    }
    const positions: Position[] = [
      'GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB',
      'DM', 'DM', 'CM', 'CM', 'CM', 'CM', 'AM', 'AM', 'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST',
    ];
    state.referees['ref:1'] = makeReferee({ id: 'ref:1' });
    for (const countryId of keepCountries) {
      const ntId = `nt:senior:${countryId}`;
      const nt = state.nationalTeams![ntId];
      const staffId = `staff:${ntId}`;
      state.staff[staffId] = makeStaff({ id: staffId, clubId: null, nationalTeamId: ntId });
      nt.headCoachId = staffId;
      // 30 players per nation so new call-ups can rotate in between windows
      for (let i = 0; i < 30; i += 1) {
        const pid = `player:${countryId}:${i}`;
        const pos = positions[i % positions.length];
        const rating = i < 23 ? 82 : 68;
        state.players[pid] = makePlayer({
          id: pid,
          clubId: null,
          nationalityId: countryId,
          birthCountryId: countryId,
          birthDate: '2000-01-01',
          position: pos,
          fitness: 98,
          form: i < 23 ? 7.5 : 5.5,
          morale: 80,
          attributes: {
            pace: rating, shooting: rating, passing: rating, dribbling: rating,
            defending: rating, physical: rating, goalkeeping: pos === 'GK' ? rating : 20, potential: rating,
          },
        });
      }
    }

    ensureInternationalState(state);

    // Advance through Window 1 (Week 4: Matchdays 1 & 2)
    for (let w = 1; w <= 4; w += 1) advanceWeek(state);
    const argWindow1Squad = [...state.nationalTeams!['nt:senior:country:arg'].squadPlayerIds];
    expect(argWindow1Squad).toHaveLength(23);
    expect(argWindow1Squad).not.toContain('player:country:arg:29');

    // Between Window 1 (Week 4) and Window 2 (Week 8), reserve striker surges in form & rating
    const risingStar = state.players['player:country:arg:29'];
    risingStar.form = 9.8;
    risingStar.attributes = {
      pace: 95, shooting: 95, passing: 92, dribbling: 95,
      defending: 60, physical: 90, goalkeeping: 20, potential: 96,
    };

    // Advance through Window 2 (Week 8: Matchdays 3 & 4)
    for (let w = 5; w <= 8; w += 1) advanceWeek(state);
    const argWindow2Squad = [...state.nationalTeams!['nt:senior:country:arg'].squadPlayerIds];
    expect(argWindow2Squad).toContain('player:country:arg:29');
    expect(argWindow2Squad).not.toEqual(argWindow1Squad);
  });

  it('produces tier sizes >= 2 summing to teamCount for all counts 4..60', () => {
    for (let count = 4; count <= 60; count += 1) {
      const specs = getNationsLeagueTierSizes(count);
      expect(specs.length).toBeGreaterThan(0);
      expect(specs.every((s) => s.size >= 2)).toBe(true);
      expect(specs.reduce((sum, s) => sum + s.size, 0)).toBe(count);
    }
  });

  it('maps each continental cup summer year to its feeding Nations League season year', () => {
    expect(getFeedingNationsLeagueYear(2023)).toBe(2022);
    expect(getFeedingNationsLeagueYear(2024)).toBe(2022);
    expect(getFeedingNationsLeagueYear(2025)).toBe(2024);
    expect(getFeedingNationsLeagueYear(2027)).toBe(2026);
    expect(getFeedingNationsLeagueYear(2028)).toBe(2026);
  });

  it('locks continental cup qualifiers from Nations League group stage with promotion priority (CONCACAF 16, UEFA 24)', () => {
    const state = makeNationsLeagueState(2022);
    const season = state.seasons[0];
    initializeNationsLeagueForSeason(state, season, createRng('nl-qual-2022'));

    // Complete all group stage matches deterministically (home wins 2-0 so group order is clean)
    for (const f of season.fixtures) {
      if (f.stage !== 'group_stage') continue;
      f.status = 'completed';
      f.homeScore = 2;
      f.awayScore = 0;
    }
    // Populate standings deterministically by group slot index (0=1st, 1=2nd, 2=3rd, 3=4th)
    for (const compId of Object.values(NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION)) {
      const rows = season.standings[compId] ?? [];
      const byGroup = new Map<string, typeof rows>();
      for (const row of rows) {
        const g = row.group ?? 'A1';
        const list = byGroup.get(g) ?? [];
        list.push(row);
        byGroup.set(g, list);
      }
      for (const members of byGroup.values()) {
        members.forEach((row, idx) => {
          row.played = 6;
          row.won = Math.max(0, 5 - idx);
          row.lost = idx;
          row.goalsFor = 10 - idx * 2;
          row.goalsAgainst = idx * 2;
          row.points = row.won * 3;
        });
      }
    }

    advanceNationsLeagueStages(state, season, 14, createRng('nl-qual-adv'));

    // CONCACAF (35 teams: A=16 in 4 groups, B=12 in 3 groups): 13 retained A + 3 promoted B winners = top 16
    const concOrder = state.internationalCycle?.continentalQualifiersByEdition?.['CONCACAF:2022'] ?? [];
    expect(concOrder).toHaveLength(35);
    const concStandings = season.standings['competition:concacaf-nations-league'] ?? [];
    const concBWinners = ['B1', 'B2', 'B3'].map(
      (g) => concStandings.filter((r) => r.group === g).sort((a, b) => b.points - a.points)[0].clubId,
    );
    const top16Conc = new Set(concOrder.slice(0, 16));
    for (const bWinner of concBWinners) {
      expect(top16Conc.has(bWinner)).toBe(true);
    }

    // UEFA (55 teams: A=16, B=16): top 24 includes 12 retained A + 4 B winners + 4 A 4th + 4 B runners-up
    const uefaOrder = state.internationalCycle?.continentalQualifiersByEdition?.['UEFA:2022'] ?? [];
    expect(uefaOrder).toHaveLength(55);
    const uefaQualSet = getNationsLeagueContinentalQualifiedSet(state, season, 'UEFA');
    expect(uefaQualSet.size).toBe(24);
    expect(getContinentalQualifiersForSummer(state, 'UEFA', 2024).slice(0, 24)).toEqual(uefaOrder.slice(0, 24));
  });

  it('only records continental qualification and badges on feeding Nations League editions (2024/25 feeds CAF/CONCACAF, not UEFA/AFC/CONMEBOL/OFC)', () => {
    const state = makeNationsLeagueState(2024);
    const season = state.seasons[0];
    state.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: null,
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      continentalQualifiers: { UEFA: ['nt:senior:country:esp'] },
      continentalQualifiersByEdition: { 'UEFA:2022': ['nt:senior:country:esp'] },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    initializeNationsLeagueForSeason(state, season, createRng('nl-nonfeed-2024'));
    for (const f of season.fixtures) {
      if (f.stage !== 'group_stage') continue;
      f.status = 'completed';
      f.homeScore = 1;
      f.awayScore = 0;
    }
    advanceNationsLeagueStages(state, season, 20, createRng('nl-nonfeed-adv'));

    // Biennial cups (CAF AFCON 2025, CONCACAF Gold Cup 2025) ARE fed by 2024/25
    expect(state.internationalCycle.continentalQualifiersByEdition?.['CAF:2024']?.length).toBeGreaterThanOrEqual(24);
    expect(getNationsLeagueContinentalQualifiedSet(state, season, 'CAF').size).toBe(24);
    expect(state.internationalCycle.continentalQualifiersByEdition?.['CONCACAF:2024']?.length).toBeGreaterThanOrEqual(16);
    expect(getNationsLeagueContinentalQualifiedSet(state, season, 'CONCACAF').size).toBe(16);

    // Quadrennial cups (UEFA Euro, AFC Asian Cup, Copa America, OFC Cup) are NOT fed by 2024/25
    for (const conf of ['UEFA', 'AFC', 'CONMEBOL', 'OFC'] as const) {
      expect(state.internationalCycle.continentalQualifiersByEdition?.[`${conf}:2024`]).toBeUndefined();
      expect(getNationsLeagueContinentalQualifiedSet(state, season, conf).size).toBe(0);
    }
    expect(state.internationalCycle.continentalQualifiers?.UEFA).toEqual(['nt:senior:country:esp']);
  });
});
