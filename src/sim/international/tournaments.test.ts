import { describe, expect, it } from 'vitest';
import { loadClubs, loadCompetitions, loadCountries } from '../../data/seedData';
import { SEASON_WEEKS } from '../../domain/constants';
import type { Fixture, GameState, NationalTeam, Position, Season } from '../../domain/types';
import { makePlayer, makeReferee, makeStaff } from '../../test/fixtures';
import { createRng } from '../rng';
import { simulateFixture } from '../season/advance';
import { INTERNATIONAL_COMPETITIONS, REGIONAL_MEMBERSHIP } from './competitions';
import { seedFifaPoints } from './rankings';
import {
  advanceMidseasonTournamentStages,
  advanceSummerTournamentStages,
  drawWorldCup48Groups,
  ensureMidseasonTournamentHosts,
  ensureSummerTournamentHosts,
  initializeMidseasonTournaments,
  initializeSummerTournaments,
  resolveArabCupDefendingChampion,
  resolveU20WorldCupParticipants,
  revealSummerTournamentDraws,
  selectArabCupHost,
} from './tournaments';
import { evaluateBidEligibility, getHostingRequirementSpec } from './hosting';
import { getCountryStadiumPool } from './venues';
import { computeFootballDevelopmentScore } from './u20Qualifiers';

function makeTournamentState(seasonYear: number, activeCount = 120): GameState {
  const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
  const nationalTeams: Record<string, NationalTeam> = {};
  const sorted = Object.values(countries).sort((a, b) => (a.fifaRank ?? 211) - (b.fifaRank ?? 211));

  for (let i = 0; i < sorted.length; i += 1) {
    const c = sorted[i];
    const rank = c.fifaRank ?? i + 1;
    const active = i < activeCount;
    for (const tier of ['senior', 'u20'] as const) {
      nationalTeams[`nt:${tier}:${c.id}`] = {
        id: `nt:${tier}:${c.id}`,
        countryId: c.id,
        tier,
        active,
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
  }

  const season: Season = {
    id: `${seasonYear}-${String((seasonYear + 1) % 100).padStart(2, '0')}`,
    year: seasonYear,
    currentWeek: SEASON_WEEKS,
    phase: 'offseason',
    midseasonWeek: 0,
    offseasonWeek: 0,
    competitionClubs: {},
    continentalStages: {},
    fixtures: [],
    standings: {},
    matches: {},
    transfers: [],
    freeAgentPlayerIds: [],
    freeAgentStaffIds: [],
  };

  return {
    schemaVersion: 1,
    seed: `tourney-${seasonYear}`,
    createdAt: '2025-08-01T00:00:00Z',
    updatedAt: '2025-08-01T00:00:00Z',
    countries,
    competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, c])),
    clubs: {},
    nationalTeams,
    players: {},
    staff: {},
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  };
}

function fakeCompleteWeek(season: Season, week: number): void {
  for (const f of season.fixtures) {
    if (f.week !== week || f.status === 'completed') continue;
    f.status = 'completed';
    f.homeScore = 2;
    f.awayScore = 1;
    f.matchId = `match:${f.id}`;
    season.matches[f.matchId] = {
      id: f.matchId,
      fixtureId: f.id,
      competitionId: f.competitionId,
      week: f.week,
      date: f.date,
      homeClubId: f.homeClubId,
      awayClubId: f.awayClubId,
      homeScore: 2,
      awayScore: 1,
      homePenaltyScore: null,
      awayPenaltyScore: null,
      duration: 90,
      status: 'completed',
      homeLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      homeCoachId: 'staff:1',
      awayCoachId: 'staff:2',
      refereeId: 'ref:1',
      events: [],
      stats: {
        home: { possession: 50, shots: 10, shotsOnTarget: 5, corners: 4, fouls: 10, offsides: 1, yellowCards: 1, redCards: 0, xg: 1.5 },
        away: { possession: 50, shots: 8, shotsOnTarget: 3, corners: 3, fouls: 10, offsides: 1, yellowCards: 1, redCards: 0, xg: 0.9 },
      },
      playerRatings: {},
    };

    if (f.stage === 'group_stage') {
      const rows = season.standings[f.competitionId];
      if (rows) {
        for (const r of rows) {
          if (r.clubId === f.homeClubId) {
            r.played += 1; r.won += 1; r.goalsFor += 2; r.goalsAgainst += 1; r.points += 3;
          } else if (r.clubId === f.awayClubId) {
            r.played += 1; r.lost += 1; r.goalsFor += 1; r.goalsAgainst += 2;
          }
        }
      }
    }
  }
}

describe('sim/international/tournaments', () => {
  it('runs 32-team FIFA World Cup (8 groups of 4 -> R16 -> QF -> SF -> 3rd & Final) in summer 2026', () => {
    const state = makeTournamentState(2025, 160);
    const season = state.seasons[0];
    const rng = createRng('wc-2026');

    initializeSummerTournaments(state, season, rng);

    const wcTeams = season.competitionClubs['competition:fifa-world-cup'];
    expect(wcTeams).toHaveLength(32);

    const hosts = season.tournamentHosts?.['competition:fifa-world-cup'] ?? [];
    expect(hosts.length).toBeGreaterThanOrEqual(1);
    expect(hosts.length).toBeLessThanOrEqual(4);
    for (const host of hosts) {
      expect(wcTeams).toContain(host);
    }

    const wcStandings = season.standings['competition:fifa-world-cup'];
    const groups = new Set(wcStandings.map((r) => r.group));
    expect(groups.size).toBe(8);

    // Every host is seeded into its own group.
    const hostGroups = new Set(
      wcStandings.filter((r) => hosts.includes(r.clubId)).map((r) => r.group),
    );
    expect(hostGroups.size).toBe(hosts.length);
    const primaryGroupLetters = ['A', 'B', 'C', 'D'].slice(0, hosts.length);
    expect(hosts.map((id) => wcStandings.find((r) => r.clubId === id)!.group))
      .toEqual(primaryGroupLetters);

    // Verify Wiki World Cup draw rules: 4 teams per group, max 1 per non-UEFA confed, max 2 UEFA
    for (const g of groups) {
      const members = wcStandings.filter((r) => r.group === g);
      expect(members).toHaveLength(4);
      const confCounts = new Map<string, number>();
      for (const m of members) {
        const nt = state.nationalTeams![m.clubId];
        const conf = state.countries[nt.countryId].confederation;
        confCounts.set(conf, (confCounts.get(conf) ?? 0) + 1);
      }
      for (const [conf, count] of confCounts) {
        if (conf === 'UEFA') expect(count).toBeLessThanOrEqual(2);
        else expect(count).toBeLessThanOrEqual(1);
      }
    }

    for (let offWeek = 1; offWeek <= 8; offWeek += 1) {
      fakeCompleteWeek(season, SEASON_WEEKS + offWeek);
      advanceSummerTournamentStages(state, season, offWeek, rng);
    }

    const wcFixtures = season.fixtures.filter((f: Fixture) => f.competitionId === 'competition:fifa-world-cup');
    expect(wcFixtures.some((f) => f.stage === 'round_of_16')).toBe(true);
    expect(wcFixtures.some((f) => f.stage === 'quarter_final')).toBe(true);
    expect(wcFixtures.some((f) => f.stage === 'semi_final')).toBe(true);
    expect(wcFixtures.some((f) => f.stage === 'third_place')).toBe(true);
    expect(wcFixtures.some((f) => f.stage === 'final' && f.status === 'completed')).toBe(true);

    const winners = Object.values(state.nationalTeams!).filter((t) =>
      t.honors.some((h) => h.competitionId === 'competition:fifa-world-cup' && h.placement === 'winner'),
    );
    expect(winners).toHaveLength(1);
  });

  it('runs 48-team FIFA U-20 World Cup with 12 groups of 4 (R32 -> R16 -> QF -> SF -> 3rd & Final) in summer 2027', () => {
    const state = makeTournamentState(2026, 211);
    const season = state.seasons[0];
    const rng = createRng('u20-2027-48');

    initializeSummerTournaments(state, season, rng);

    const u20Teams = season.competitionClubs['competition:fifa-u20-world-cup'];
    expect(u20Teams).toHaveLength(48);

    const hosts = season.tournamentHosts?.['competition:fifa-u20-world-cup'] ?? [];
    expect(hosts.length).toBeGreaterThanOrEqual(1);
    expect(hosts.length).toBeLessThanOrEqual(4);
    for (const host of hosts) expect(u20Teams).toContain(host);

    const u20Standings = season.standings['competition:fifa-u20-world-cup'];
    const groupCounts = new Map<string, number>();
    for (const row of u20Standings) {
      groupCounts.set(row.group!, (groupCounts.get(row.group!) ?? 0) + 1);
    }
    expect(groupCounts.size).toBe(12);
    for (const count of groupCounts.values()) {
      expect(count).toBe(4);
    }

    // No two teams from the same confederation in any of the 12 groups
    for (const groupName of groupCounts.keys()) {
      const members = u20Standings.filter((r) => r.group === groupName);
      const confs = members.map((m) => state.countries[state.nationalTeams![m.clubId].countryId].confederation);
      expect(new Set(confs).size).toBe(4);
    }

    // Exact 2026 FIFA U-17 World Cup 48-team confederation slot quotas (no intercontinental play-offs)
    const confCounts = new Map<string, number>();
    for (const id of u20Teams) {
      const conf = state.countries[state.nationalTeams![id].countryId].confederation;
      confCounts.set(conf, (confCounts.get(conf) ?? 0) + 1);
    }
    expect(confCounts.get('UEFA')).toBe(11);
    expect(confCounts.get('CAF')).toBe(10);
    expect(confCounts.get('AFC')).toBe(9);
    expect(confCounts.get('CONCACAF')).toBe(8);
    expect(confCounts.get('CONMEBOL')).toBe(7);
    expect(confCounts.get('OFC')).toBe(3);

    for (let offWeek = 1; offWeek <= 8; offWeek += 1) {
      fakeCompleteWeek(season, SEASON_WEEKS + offWeek);
      advanceSummerTournamentStages(state, season, offWeek, rng);
    }

    const u20Fixtures = season.fixtures.filter((f) => f.competitionId === 'competition:fifa-u20-world-cup');
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_32')).toHaveLength(16);
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_16')).toHaveLength(8);
    expect(u20Fixtures.filter((f) => f.stage === 'quarter_final')).toHaveLength(4);
    expect(u20Fixtures.filter((f) => f.stage === 'semi_final')).toHaveLength(2);
    expect(u20Fixtures.filter((f) => f.stage === 'third_place')).toHaveLength(1);
    expect(u20Fixtures.some((f) => f.stage === 'final' && f.status === 'completed')).toBe(true);

    const winners = Object.values(state.nationalTeams!).filter((t) =>
      t.honors.some((h) => h.competitionId === 'competition:fifa-u20-world-cup' && h.placement === 'winner'),
    );
    expect(winners).toHaveLength(1);
  });

  it('picks 1-4 active U-20 World Cup hosts only from developing/established football nations and caps OFC hosts at 3', () => {
    const undevelopedMinnows = new Set([
      'country:smr', // San Marino
      'country:gib', // Gibraltar
      'country:and', // Andorra
      'country:aia', // Anguilla
      'country:msr', // Montserrat
      'country:bhu', // Bhutan
      'country:tls', // Timor-Leste
      'country:asa', // American Samoa
      'country:cok', // Cook Islands
      'country:tga', // Tonga
      'country:dji', // Djibouti
      'country:som', // Somalia
    ]);
    let sawDevelopingHost = false;
    let sawMultiHost = false;

    for (let i = 0; i < 60; i += 1) {
      const state = makeTournamentState(2026, 211);
      state.seed = `developing-u20-host-${i}`;
      const season = state.seasons[0];
      ensureSummerTournamentHosts(state, season);
      const hosts = season.tournamentHosts?.['competition:fifa-u20-world-cup'] ?? [];
      expect(hosts.length).toBeGreaterThanOrEqual(1);
      expect(hosts.length).toBeLessThanOrEqual(4);
      if (hosts.length >= 2) sawMultiHost = true;
      for (const h of hosts) {
        const nt = state.nationalTeams![h];
        const country = state.countries[nt.countryId];
        expect(undevelopedMinnows.has(country.id), `${country.name} should not host U-20 WC`).toBe(false);
        expect(nt.fifaRank).toBeLessThanOrEqual(140);
        if (country.confederation === 'OFC') expect(hosts.length).toBeLessThanOrEqual(3);
        if (nt.fifaRank > 30) sawDevelopingHost = true;
      }
    }

    expect(sawDevelopingHost).toBe(true);
    expect(sawMultiHost).toBe(true);
  });

  it('terminates quickly in drawWorldCup48Groups even under an unsolvable Pot 4 confederation conflict and caps OFC hosts at 3', () => {
    // 1. Adversarial unsolvable draw: 14 UEFA teams (> 12 groups) guarantees a Pot 4 conflict -> must NOT hang
    const state = makeTournamentState(2026, 211);
    const uefaIds = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'u20' && t.active && state.countries[t.countryId].confederation === 'UEFA')
      .map((t) => t.id)
      .slice(0, 14);
    const otherIds = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'u20' && t.active && state.countries[t.countryId].confederation !== 'UEFA')
      .map((t) => t.id)
      .slice(0, 34);
    // Assign ranks so 12 UEFA teams land in Pots 1-3 and 2 UEFA teams land in Pot 4
    uefaIds.slice(0, 12).forEach((id, idx) => { state.nationalTeams![id].fifaRank = idx + 1; });
    otherIds.slice(0, 24).forEach((id, idx) => { state.nationalTeams![id].fifaRank = 13 + idx; });
    uefaIds.slice(12, 14).forEach((id, idx) => { state.nationalTeams![id].fifaRank = 37 + idx; });
    otherIds.slice(24, 34).forEach((id, idx) => { state.nationalTeams![id].fifaRank = 39 + idx; });
    const teams48 = [...uefaIds, ...otherIds];
    expect(teams48).toHaveLength(48);

    const start = performance.now();
    const built = drawWorldCup48Groups(state, teams48, createRng('adversarial-48-draw'), [uefaIds[0]]);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(200);
    expect(Object.keys(built.groups)).toHaveLength(12);
    const placed = Object.values(built.groups).flat();
    expect(placed).toHaveLength(48);
    expect(new Set(placed).size).toBe(48);
    for (const members of Object.values(built.groups)) {
      expect(members).toHaveLength(4);
    }

    // 2. Deterministic OFC 4-host roll (when 4 OFC nations are developed) -> capped at 3 hosts, 48 total participants
    const ofcState = makeTournamentState(2026, 211);
    const ofcU20 = Object.values(ofcState.nationalTeams!)
      .filter((t) => t.tier === 'u20' && ofcState.countries[t.countryId]?.confederation === 'OFC')
      .slice(0, 4);
    ofcU20.forEach((team, idx) => {
      team.fifaRank = 45 + idx;
      ofcState.countries[team.countryId].strength = 2;
      const senior = ofcState.nationalTeams![`nt:senior:${team.countryId}`];
      if (senior) senior.fifaRank = 45 + idx;
    });
    const ofcHostsRng = {
      next: () => 0.99, // pickHostCount -> 4
      int: (min: number) => min,
      chance: () => true,
      pick: <T,>(items: readonly T[]) => items[0],
      weighted: <T,>(items: readonly { value: T; weight: number }[]) => {
        const ofcItem = items.find((entry) => entry.value === ('OFC' as unknown as T));
        return ofcItem ? ofcItem.value : items[0].value;
      },
      shuffle: <T,>(items: readonly T[]) => [...items],
    };
    const resolved = resolveU20WorldCupParticipants(ofcState, 2027, ofcHostsRng);
    expect(resolved.hostIds).toHaveLength(3);
    expect(resolved.participants).toHaveLength(48);
    for (const h of resolved.hostIds) {
      expect(ofcState.countries[ofcState.nationalTeams![h].countryId].confederation).toBe('OFC');
    }

    // 3. Real clubs + competitions development scoring separates developing/established nations from undeveloped minnows
    const fullInfraState = makeTournamentState(2026, 211);
    fullInfraState.clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    for (const comp of loadCompetitions()) fullInfraState.competitions[comp.id] = comp;

    for (const developingId of [
      'country:vie', 'country:idn', 'country:tha', 'country:uzb',
      'country:mar', 'country:pol', 'country:nzl',
    ]) {
      expect(computeFootballDevelopmentScore(fullInfraState, developingId), developingId).toBeGreaterThanOrEqual(32);
    }
    for (const undevelopedId of [
      'country:smr', 'country:gib', 'country:tls', 'country:bhu',
      'country:dji', 'country:som', 'country:aia', 'country:asa', 'country:cok',
    ]) {
      expect(computeFootballDevelopmentScore(fullInfraState, undevelopedId), undevelopedId).toBeLessThan(24);
    }
  });

  it('reveals 48-team FIFA U-20 World Cup draw (hosts, 4 pots of 12, 12 groups) before summer', () => {
    const state = makeTournamentState(2026, 211);
    const season = state.seasons[0];
    revealSummerTournamentDraws(state, season, createRng('u20-draw-2027'));

    const draw = season.tournamentDraws?.['competition:fifa-u20-world-cup'];
    expect(draw).toBeDefined();
    expect(draw!.hosts.length).toBeGreaterThanOrEqual(1);
    expect(draw!.hosts.length).toBeLessThanOrEqual(4);
    expect(draw!.pots).toHaveLength(4);
    expect(draw!.pots!.every((p) => p.length === 12)).toBe(true);
    expect(Object.keys(draw!.groups)).toHaveLength(12);
    expect(Object.values(draw!.groups).flat()).toHaveLength(48);
  });

  it('uses u20ContinentalQualifiers to populate even-year continental U-20 finals', () => {
    const state = makeTournamentState(2025, 211);
    const season = state.seasons[0];
    const afcU20 = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'u20' && t.active && state.countries[t.countryId].confederation === 'AFC')
      .map((t) => t.id);
    // Deliberately pick bottom 16 AFC teams as qualified to prove qualifiers override rank fallback
    const customQualified = afcU20.slice(-16);
    state.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: null,
      lastHostConfederationIndex: -1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
      u20ContinentalQualifiers: { 'AFC:2026': customQualified },
    };
    season.tournamentHosts = { 'competition:afc-u20-asian-cup': [customQualified[0]] };

    initializeSummerTournaments(state, season, createRng('u20-from-qual'));

    expect(new Set(season.competitionClubs['competition:afc-u20-asian-cup'])).toEqual(new Set(customQualified));
  });

  it('scales down U-20 World Cup cleanly to 12 teams (3 groups of 4) when sparse', () => {
    const state = makeTournamentState(2026, 14);
    const season = state.seasons[0];
    const rng = createRng('u20-sparse');

    initializeSummerTournaments(state, season, rng);

    const u20Teams = season.competitionClubs['competition:fifa-u20-world-cup'];
    expect(u20Teams).toHaveLength(12);
    const groupCounts = new Map<string, number>();
    for (const row of season.standings['competition:fifa-u20-world-cup']) {
      groupCounts.set(row.group!, (groupCounts.get(row.group!) ?? 0) + 1);
    }
    expect(groupCounts.size).toBe(3);
    for (const count of groupCounts.values()) {
      expect(count).toBe(4);
    }
  });

  it('runs continental U-19/U-20 championships in even years and qualifies winners into next odd-year U-20 World Cup', () => {
    const state = makeTournamentState(2025, 180); // summer 2026
    const season2025 = state.seasons[0];
    const rng2026 = createRng('u20-qualifiers-2026');

    initializeSummerTournaments(state, season2025, rng2026);
    const continentalU20Ids = [
      'competition:uefa-u19-championship',
      'competition:afc-u20-asian-cup',
      'competition:conmebol-u20-championship',
      'competition:caf-u20-afcon',
      'competition:concacaf-u20-championship',
      'competition:ofc-u19-championship',
    ];
    for (const compId of continentalU20Ids) {
      expect(season2025.competitionClubs[compId]?.length ?? 0).toBeGreaterThanOrEqual(4);
    }

    for (let offWeek = 1; offWeek <= 8; offWeek += 1) {
      fakeCompleteWeek(season2025, SEASON_WEEKS + offWeek);
      advanceSummerTournamentStages(state, season2025, offWeek, rng2026);
    }

    for (const conf of ['UEFA', 'AFC', 'CONMEBOL', 'CAF', 'CONCACAF', 'OFC']) {
      expect(state.internationalCycle?.u20Qualifiers?.[`${conf}:2027`]?.length ?? 0).toBeGreaterThanOrEqual(2);
    }

    // Advance to season 2026-27 (summer 2027 U-20 World Cup) and verify qualifiers flow into the 24-team field.
    const season2026: Season = {
      id: '2026-27',
      year: 2026,
      currentWeek: SEASON_WEEKS,
      phase: 'offseason',
      midseasonWeek: 0,
      offseasonWeek: 0,
      competitionClubs: {},
      continentalStages: {},
      fixtures: [],
      standings: {},
      matches: {},
      transfers: [],
      freeAgentPlayerIds: [],
      freeAgentStaffIds: [],
    };
    state.seasons.push(season2026);
    state.currentSeasonId = season2026.id;

    initializeSummerTournaments(state, season2026, createRng('u20-wc-2027'));
    const u20Field = season2026.competitionClubs['competition:fifa-u20-world-cup'];
    expect(u20Field).toHaveLength(48);
    // Champions of UEFA U-19 and OFC U-19 must be in the 2027 FIFA U-20 World Cup
    expect(u20Field).toContain(state.internationalCycle!.u20Qualifiers!['UEFA:2027'][0]);
    expect(u20Field).toContain(state.internationalCycle!.u20Qualifiers!['OFC:2027'][0]);
  });

  it('gives the U-20 World Cup 1-4 random hosts from active U-20 nations including non-pedigree countries', () => {
    const state = makeTournamentState(2026, 211);
    const kept = new Set([
      'nt:u20:country:ven',
      'nt:u20:country:chi',
      'nt:u20:country:arg',
      'nt:u20:country:bra',
    ]);
    for (const team of Object.values(state.nationalTeams!)) {
      team.active = kept.has(team.id);
    }

    let sawVenezuelaHost = false;
    for (let i = 0; i < 30; i += 1) {
      const cloned = structuredClone(state);
      cloned.seed = `u20-random-ven-${i}`;
      initializeSummerTournaments(cloned, cloned.seasons[0], createRng(`u20-hosts-${i}`));
      const hosts = cloned.seasons[0].tournamentHosts?.['competition:fifa-u20-world-cup'] ?? [];
      const field = cloned.seasons[0].competitionClubs['competition:fifa-u20-world-cup'];
      expect(hosts.length).toBeGreaterThanOrEqual(1);
      expect(hosts.length).toBeLessThanOrEqual(4);
      for (const host of hosts) expect(field).toContain(host);
      if (hosts.includes('nt:u20:country:ven')) sawVenezuelaHost = true;
    }
    expect(sawVenezuelaHost).toBe(true);
  });

  it('assigns 1-4 hosts, draws, and venue stadiums to all 7 senior international tournaments and FIFA U-20 World Cup', () => {
    const state = makeTournamentState(2027, 211);
    const season = state.seasons[0];
    initializeSummerTournaments(state, season, createRng('hosts-2028'));

    for (const [compId, conf] of [
      ['competition:uefa-euro', 'UEFA'],
      ['competition:conmebol-copa-america', 'CONMEBOL'],
      ['competition:ofc-nations-cup', 'OFC'],
    ] as const) {
      const hosts = season.tournamentHosts?.[compId] ?? [];
      expect(hosts.length, `${compId} host count`).toBeGreaterThanOrEqual(1);
      expect(hosts.length, `${compId} host count`).toBeLessThanOrEqual(4);
      const teams = season.competitionClubs[compId];
      for (const host of hosts) {
        expect(teams).toContain(host);
        expect(state.countries[state.nationalTeams![host].countryId].confederation).toBe(conf);
      }
      expect(season.tournamentDraws?.[compId]).toBeDefined();
      const fixtures = season.fixtures.filter((f) => f.competitionId === compId);
      expect(fixtures.length).toBeGreaterThan(0);
      expect(fixtures.every((f) => Boolean(f.venueHostId && f.venueStadium && f.venueCity))).toBe(true);
    }

    // Regional and U-20 tournaments do not use senior tournamentDraws.
    expect(season.tournamentDraws?.['competition:aff-championship']).toBeUndefined();
    expect(season.tournamentDraws?.['competition:uefa-u19-championship']).toBeUndefined();

    const asiaState = makeTournamentState(2026, 211);
    const asiaSeason = asiaState.seasons[0];
    initializeSummerTournaments(asiaState, asiaSeason, createRng('hosts-2027'));

    for (const compId of [
      'competition:afc-asian-cup',
      'competition:caf-afcon',
      'competition:concacaf-gold-cup',
    ] as const) {
      const hosts = asiaSeason.tournamentHosts?.[compId] ?? [];
      expect(hosts.length, `${compId} host count`).toBeGreaterThanOrEqual(1);
      expect(hosts.length, `${compId} host count`).toBeLessThanOrEqual(4);
      expect(asiaSeason.tournamentDraws?.[compId]).toBeDefined();
    }
    expect(asiaSeason.tournamentDraws?.['competition:fifa-u20-world-cup']).toBeDefined();
  });
});

describe('sim/international/tournaments early draw', () => {
  const WC = 'competition:fifa-world-cup';

  it('announces stable hosts before the draw and automatically admits a host outside the qualified field', () => {
    const state = makeTournamentState(2027, 160);
    const season = state.seasons[0];
    const euro = 'competition:uefa-euro';
    const teams = Object.values(state.nationalTeams!).filter((team) => team.active && team.tier === 'senior' && state.countries[team.countryId]?.confederation === 'UEFA');
    const hostId = teams[teams.length - 1].id;
    season.tournamentHosts = { [euro]: [hostId] };
    ensureSummerTournamentHosts(state, season);
    const announced = structuredClone(season.tournamentHosts);
    ensureSummerTournamentHosts(state, season);
    expect(season.tournamentHosts).toEqual(announced);
    expect(season.tournamentDraws).toBeUndefined();
    expect(season.fixtures).toHaveLength(0);

    revealSummerTournamentDraws(state, season, createRng('early-host'));
    expect(season.tournamentDraws![euro].hosts).toEqual([hostId]);
    expect(Object.values(season.tournamentDraws![euro].groups).flat()).toContain(hostId);
    initializeSummerTournaments(state, season, createRng('later-host'));
    expect(season.competitionClubs[euro]).toHaveLength(24);
    expect(season.competitionClubs[euro]).toContain(hostId);
    expect(season.tournamentHosts![euro]).toEqual([hostId]);
  });

  it('keeps announced U20 hosts when the youth World Cup starts', () => {
    const state = makeTournamentState(2026, 160);
    const season = state.seasons[0];
    const id = 'competition:fifa-u20-world-cup';
    ensureSummerTournamentHosts(state, season);
    const hosts = [...season.tournamentHosts![id]];
    expect(hosts.length).toBeGreaterThan(0);
    initializeSummerTournaments(state, season, createRng('u20-start'));
    expect(season.tournamentHosts![id]).toEqual(hosts);
    for (const host of hosts) expect(season.competitionClubs[id]).toContain(host);
  });

  it('reveals World Cup hosts and groups without creating fixtures', () => {
    const state = makeTournamentState(2025, 160);
    const season = state.seasons[0];

    revealSummerTournamentDraws(state, season, createRng('reveal-wc'));

    const draw = season.tournamentDraws?.[WC];
    expect(draw).toBeDefined();
    expect(draw!.hosts.length).toBeGreaterThanOrEqual(1);
    expect(draw!.hosts.length).toBeLessThanOrEqual(4);
    expect(Object.keys(draw!.groups)).toHaveLength(8);
    expect(Object.values(draw!.groups).flat()).toHaveLength(32);
    expect(season.fixtures.filter((f) => f.competitionId === WC)).toHaveLength(0);
  });

  it('does not redraw an already revealed tournament', () => {
    const state = makeTournamentState(2025, 160);
    const season = state.seasons[0];
    revealSummerTournamentDraws(state, season, createRng('reveal-once'));
    const revealed = JSON.stringify(season.tournamentDraws?.[WC]);

    revealSummerTournamentDraws(state, season, createRng('reveal-twice'));

    expect(JSON.stringify(season.tournamentDraws?.[WC])).toBe(revealed);
  });

  it('uses the revealed groups when the tournament is initialized', () => {
    const state = makeTournamentState(2025, 160);
    const season = state.seasons[0];
    revealSummerTournamentDraws(state, season, createRng('reveal-consumed'));
    const draw = season.tournamentDraws![WC];
    const revealed = JSON.stringify(draw);

    initializeSummerTournaments(state, season, createRng('different-draw-rng'));

    expect(JSON.stringify(season.tournamentDraws?.[WC])).toBe(revealed);
    const groupFixtures = season.fixtures.filter((f) => f.competitionId === WC && f.stage === 'group_stage');
    expect(groupFixtures.length).toBeGreaterThan(0);
    for (const fixture of groupFixtures) {
      const members = draw.groups[fixture.group ?? ''] ?? [];
      expect(members).toContain(fixture.homeClubId);
      expect(members).toContain(fixture.awayClubId);
    }
  });

  it('skips the draw in a world with too few active teams', () => {
    const state = makeTournamentState(2025, 3);
    const season = state.seasons[0];

    expect(() => revealSummerTournamentDraws(state, season, createRng('sparse-draw'))).not.toThrow();
    expect(season.tournamentDraws?.[WC]).toBeUndefined();
  });

  it('persists a draw for a legacy save that never revealed one', () => {
    const state = makeTournamentState(2025, 160);
    const season = state.seasons[0];

    initializeSummerTournaments(state, season, createRng('legacy-draw'));

    const draw = season.tournamentDraws?.[WC];
    expect(draw).toBeDefined();
    expect(Object.values(draw!.groups).flat().sort()).toEqual([...season.competitionClubs[WC]].sort());
  });

  it('replaces drawn teams that went inactive before the off-season', () => {
    const state = makeTournamentState(2025, 160);
    const season = state.seasons[0];
    revealSummerTournamentDraws(state, season, createRng('stale-draw'));
    const drawn = Object.values(season.tournamentDraws![WC].groups).flat();
    const deactivated = drawn[drawn.length - 1];
    state.nationalTeams![deactivated].active = false;

    initializeSummerTournaments(state, season, createRng('revalidate-draw'));

    const field = Object.values(season.tournamentDraws![WC].groups).flat();
    expect(field).not.toContain(deactivated);
    expect(field.every((id) => state.nationalTeams![id].active)).toBe(true);
    const potTeams = (season.tournamentDraws![WC].pots ?? []).flat();
    expect(potTeams).toHaveLength(32);
    expect(potTeams).not.toContain(deactivated);
    expect(potTeams.every((id) => state.nationalTeams![id].active)).toBe(true);
    expect(season.fixtures.some(
      (f) => f.competitionId === WC && (f.homeClubId === deactivated || f.awayClubId === deactivated),
    )).toBe(false);
  });

  it('selects AFC Asian Cup and biennial AFCON/Gold Cup participants from WCQ continentalQualifiers', () => {
    // Summer 2027 (seasonYear = 2026): AFC Asian Cup, CAF AFCON, CONCACAF Gold Cup
    const state = makeTournamentState(2026, 211);
    const allAfc = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'AFC')
      .sort((a, b) => b.fifaRank - a.fifaRank) // reverse FIFA order so we prove WCQ overrides FIFA rank
      .map((t) => t.id);
    const allCaf = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'CAF')
      .sort((a, b) => b.fifaRank - a.fifaRank)
      .map((t) => t.id);

    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: null,
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      continentalQualifiers: {
        AFC: allAfc.slice(0, 24),
        CAF: allCaf.slice(0, 24),
      },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    const season2026 = state.seasons[0];
    initializeSummerTournaments(state, season2026, createRng('continental-2027'));

    const afcHosts = season2026.tournamentHosts?.['competition:afc-asian-cup'] ?? [];
    const expectedAfc = [...afcHosts, ...allAfc.slice(0, 24).filter((id) => !afcHosts.includes(id))].slice(0, 24);
    expect(new Set(season2026.competitionClubs['competition:afc-asian-cup'])).toEqual(
      new Set(expectedAfc),
    );
    const cafHosts = season2026.tournamentHosts?.['competition:caf-afcon'] ?? [];
    const expectedCaf = [...cafHosts, ...allCaf.slice(0, 24).filter((id) => !cafHosts.includes(id))].slice(0, 24);
    expect(new Set(season2026.competitionClubs['competition:caf-afcon'])).toEqual(
      new Set(expectedCaf),
    );

    // Biennial second AFCON in summer 2029 (seasonYear = 2028) reuses the same WCQ continentalQualifiers
    const season2028: Season = {
      ...season2026,
      id: '2028-29',
      year: 2028,
      competitionClubs: {},
      continentalStages: {},
      fixtures: [],
      standings: {},
      matches: {},
    };
    state.seasons.push(season2028);
    state.currentSeasonId = season2028.id;
    initializeSummerTournaments(state, season2028, createRng('continental-2029'));

    const cafHosts2028 = season2028.tournamentHosts?.['competition:caf-afcon'] ?? [];
    const expectedCaf2028 = [...cafHosts2028, ...allCaf.slice(0, 24).filter((id) => !cafHosts2028.includes(id))].slice(0, 24);
    expect(new Set(season2028.competitionClubs['competition:caf-afcon'])).toEqual(
      new Set(expectedCaf2028),
    );
  });

  it('runs Copa America with 10 CONMEBOL teams only (no guests) in 2 groups of 5', () => {
    // Summer 2028 (seasonYear = 2027): Copa America
    const state = makeTournamentState(2027, 211);
    const season = state.seasons[0];
    initializeSummerTournaments(state, season, createRng('copa-no-guests-2028'));

    const copaId = 'competition:conmebol-copa-america';
    const copaTeams = season.competitionClubs[copaId] ?? [];
    expect(copaTeams).toHaveLength(10);
    for (const teamId of copaTeams) {
      const countryId = state.nationalTeams![teamId].countryId;
      expect(state.countries[countryId].confederation).toBe('CONMEBOL');
    }

    const draw = season.tournamentDraws?.[copaId];
    expect(draw).toBeDefined();
    expect(Object.keys(draw!.groups)).toEqual(['A', 'B']);
    expect(draw!.groups.A).toHaveLength(5);
    expect(draw!.groups.B).toHaveLength(5);

    const groupFixtures = season.fixtures.filter((f) => f.competitionId === copaId && f.stage === 'group_stage');
    expect(groupFixtures).toHaveLength(20);
  });

  it('keeps Pot 1 in slot X1 and randomizes Pots 2..N across slots X2..XN while preserving World Cup confederation constraints', () => {
    const pot2Slots = new Set<number>();
    for (let s = 0; s < 12; s += 1) {
      const state = makeTournamentState(2025, 200);
      const season = state.seasons[0];
      revealSummerTournamentDraws(state, season, createRng(`wc-pot-slots-${s}`));
      const draw = season.tournamentDraws![WC];
      expect(draw.pots).toBeDefined();
      expect(draw.pots).toHaveLength(4);

      const pot1Set = new Set(draw.pots![0]);
      const pot2Set = new Set(draw.pots![1]);
      for (const members of Object.values(draw.groups)) {
        expect(members).toHaveLength(4);
        // Pot 1 is always slot 1 (index 0)
        expect(pot1Set.has(members[0])).toBe(true);
        // Track where the Pot 2 team landed (indices 1..3)
        const p2Idx = members.findIndex((id) => pot2Set.has(id));
        expect(p2Idx).toBeGreaterThanOrEqual(1);
        expect(p2Idx).toBeLessThanOrEqual(3);
        pot2Slots.add(p2Idx);

        // Preserve FIFA confederation limits: max 2 UEFA, max 1 any other confederation
        const confCounts = new Map<string, number>();
        for (const id of members) {
          const conf = state.countries[state.nationalTeams![id].countryId].confederation;
          confCounts.set(conf, (confCounts.get(conf) ?? 0) + 1);
        }
        for (const [conf, count] of confCounts) {
          expect(count).toBeLessThanOrEqual(conf === 'UEFA' ? 2 : 1);
        }
      }
    }
    expect(pot2Slots.size).toBeGreaterThan(1);
  });

  it('handles 3-4 co-hosts in 2-group tournaments without duplicating teams', () => {
    let sawMoreThanTwoHosts = false;
    for (let s = 0; s < 40; s += 1) {
      const state = makeTournamentState(2027, 211);
      const season = state.seasons[0];
      revealSummerTournamentDraws(state, season, createRng(`ofc-cohosts-${s}`));
      const draw = season.tournamentDraws?.['competition:ofc-nations-cup'];
      expect(draw).toBeDefined();
      const allGroupTeams = Object.values(draw!.groups).flat();
      expect(new Set(allGroupTeams).size).toBe(allGroupTeams.length);
      expect(allGroupTeams).toHaveLength(8);
      if (draw!.hosts.length >= 3) {
        sawMoreThanTwoHosts = true;
        expect(draw!.groups.A[0]).toBe(draw!.hosts[0]);
        expect(draw!.groups.B[0]).toBe(draw!.hosts[1]);
        for (const host of draw!.hosts) {
          expect(allGroupTeams).toContain(host);
        }
      }
    }
    expect(sawMoreThanTwoHosts).toBe(true);
  });

  it('uses fixed slot-based group schedules for 4-team and 5-team drawn tournaments', () => {
    const state = makeTournamentState(2027, 211);
    const season = state.seasons[0];
    initializeSummerTournaments(state, season, createRng('fixed-schedule-2028'));

    // 4-team group (UEFA Euro Group A)
    const euroId = 'competition:uefa-euro';
    const [e1, e2, e3, e4] = season.tournamentDraws![euroId].groups.A;
    const euroGroupA = season.fixtures.filter(
      (f) => f.competitionId === euroId && f.stage === 'group_stage' && f.group === 'A',
    );
    const pairsByRound = (fixtures: typeof euroGroupA, round: number) =>
      fixtures.filter((f) => f.round === round).map((f) => [f.homeClubId, f.awayClubId]);

    expect(pairsByRound(euroGroupA, 1)).toEqual([[e1, e2], [e3, e4]]);
    expect(pairsByRound(euroGroupA, 2)).toEqual([[e1, e3], [e2, e4]]);
    expect(pairsByRound(euroGroupA, 3)).toEqual([[e4, e1], [e2, e3]]);

    // 5-team group (Copa America Group A)
    const copaId = 'competition:conmebol-copa-america';
    const [c1, c2, c3, c4, c5] = season.tournamentDraws![copaId].groups.A;
    const copaGroupA = season.fixtures.filter(
      (f) => f.competitionId === copaId && f.stage === 'group_stage' && f.group === 'A',
    );
    expect(pairsByRound(copaGroupA, 1)).toEqual([[c1, c2], [c3, c4]]);
    expect(pairsByRound(copaGroupA, 2)).toEqual([[c1, c3], [c2, c5]]);
    expect(pairsByRound(copaGroupA, 3)).toEqual([[c4, c1], [c3, c5]]);
    expect(pairsByRound(copaGroupA, 4)).toEqual([[c1, c5], [c2, c4]]);
    expect(pairsByRound(copaGroupA, 5)).toEqual([[c2, c3], [c4, c5]]);
  });

  it('assigns multiple distinct host stadiums across fixtures of a drawn tournament', () => {
    const state = makeTournamentState(2027, 211);
    const season = state.seasons[0];
    // Give every country 4 distinct club stadiums so any picked host has multiple venues
    for (const country of Object.values(state.countries)) {
      for (let k = 1; k <= 4; k += 1) {
        const clubId = `club:${country.id}:v${k}`;
        state.clubs[clubId] = {
          id: clubId,
          name: `${country.name} FC ${k}`,
          shortName: `FC${k}`,
          countryId: country.id,
          city: `${country.name} City ${k}`,
          stadium: `${country.name} Arena ${k}`,
          capacity: 60_000 - k * 5_000,
          founded: 1900,
          colors: { primary: '#111111', secondary: '#ffffff' },
          logo: null,
          reputation: 70,
          transferBudget: 0,
          wageBudget: 0,
          competitionId: 'competition:test',
          tier: 1,
          promotionHistory: [],
        };
      }
    }

    initializeSummerTournaments(state, season, createRng('multi-stadium-euro'));
    const euroFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:uefa-euro');
    const stadiums = new Set(euroFixtures.map((f) => f.venueStadium).filter(Boolean));
    expect(stadiums.size).toBeGreaterThan(1);
  });

  it('draws randomized pot-seeded groups for continental and regional cups across different seeds', () => {
    const runEuro = (seed: string) => {
      const state = makeTournamentState(2027, 200);
      state.seed = seed;
      const season = state.seasons[0];
      initializeSummerTournaments(state, season, createRng(seed));
      const standings = season.standings['competition:uefa-euro'] ?? [];
      const byGroup = new Map<string, string[]>();
      for (const row of standings) {
        const g = row.group ?? 'A';
        byGroup.set(g, [...(byGroup.get(g) ?? []), row.clubId]);
      }
      return [...byGroup.values()].map((members) => members.sort().join(',')).sort();
    };

    const euroA1 = runEuro('euro-seed-one');
    const euroA2 = runEuro('euro-seed-one');
    const euroB = runEuro('euro-seed-two');
    expect(euroA1).toEqual(euroA2);
    expect(euroA1).not.toEqual(euroB);
  });

  it('separates same-group 1st and 2nd place teams onto opposite knockout halves in World Cup, Euro, and Gold Cup', () => {
    const verifyOppositeHalves = (
      seasonYear: number,
      compId: string,
      knockoutStage: 'round_of_16' | 'quarter_final',
      expectedTieCount: number,
    ) => {
      const state = makeTournamentState(seasonYear, 211);
      const season = state.seasons[0];
      const rng = createRng(`bracket-sep-${compId}`);
      initializeSummerTournaments(state, season, rng);

      for (let ow = 1; ow <= 3; ow += 1) {
        fakeCompleteWeek(season, SEASON_WEEKS + ow);
        advanceSummerTournamentStages(state, season, ow, rng);
      }

      const knockoutFixtures = season.fixtures
        .filter((f) => f.competitionId === compId && f.stage === knockoutStage)
        .sort((a, b) => a.round - b.round);
      expect(knockoutFixtures).toHaveLength(expectedTieCount);

      const groupOf = new Map<string, string>();
      const byGroup = new Map<string, typeof season.standings[string]>();
      for (const row of season.standings[compId] ?? []) {
        if (!row.group) continue;
        groupOf.set(row.clubId, row.group);
        byGroup.set(row.group, [...(byGroup.get(row.group) ?? []), row]);
      }

      // Zero same-group rematches in the opening knockout round
      for (const f of knockoutFixtures) {
        expect(groupOf.get(f.homeClubId)).not.toBe(groupOf.get(f.awayClubId));
      }

      // Top half vs bottom half must separate every group's 1st and 2nd place team
      const half = expectedTieCount / 2;
      const topHalfTeams = new Set(
        knockoutFixtures.slice(0, half).flatMap((f) => [f.homeClubId, f.awayClubId]),
      );
      for (const rows of byGroup.values()) {
        const sorted = [...rows].sort((a, b) =>
          b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor,
        );
        const first = sorted[0].clubId;
        const second = sorted[1].clubId;
        expect(topHalfTeams.has(first), `${compId} group ${sorted[0].group}`).not.toBe(
          topHalfTeams.has(second),
        );
      }
    };

    verifyOppositeHalves(2025, 'competition:fifa-world-cup', 'round_of_16', 8);
    verifyOppositeHalves(2027, 'competition:uefa-euro', 'round_of_16', 8);
    verifyOppositeHalves(2026, 'competition:concacaf-gold-cup', 'quarter_final', 4);
  });

  it('uses disjoint alternate squads for mid-season regional cups (e.g. EAFF) while keeping the primary squad on the NT roster', () => {
    const state = makeTournamentState(2025, 211);
    const season = state.seasons[0];
    season.phase = 'regular';
    season.currentWeek = 18;
    const korId = 'nt:senior:country:kor';
    const positions: Position[] = [
      'GK', 'GK', 'GK',
      'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB',
      'DM', 'DM', 'CM', 'CM', 'CM', 'CM', 'AM', 'AM',
      'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST',
    ];

    const seedNationPlayers = (countryId: string, count: number, prefix: string) => {
      const ids: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const pid = `player:${prefix}:${i}`;
        const pos = positions[i % positions.length];
        const rating = Math.max(55, 86 - Math.floor(i / 2));
        const isYouth = i >= 40;
        state.players[pid] = makePlayer({
          id: pid,
          nationalityId: countryId,
          birthCountryId: countryId,
          birthDate: isYouth ? '2007-05-01' : '1999-05-01',
          position: pos,
          fitness: 95,
          form: 7,
          morale: 75,
          attributes: {
            pace: rating, shooting: rating, passing: rating, dribbling: rating,
            defending: rating, physical: rating, goalkeeping: pos === 'GK' ? rating : 20, potential: rating,
          },
        });
        ids.push(pid);
      }
      return ids;
    };

    const korPlayers = seedNationPlayers('country:kor', 60, 'kor');
    const jpnPlayers = seedNationPlayers('country:jpn', 60, 'jpn');
    const chnPlayers = seedNationPlayers('country:chn', 60, 'chn');
    const prkPlayers = seedNationPlayers('country:prk', 60, 'prk');

    state.referees['ref:1'] = makeReferee({ id: 'ref:1' });
    for (const nt of Object.values(state.nationalTeams!)) {
      const headId = `staff:${nt.id}`;
      const asstId = `staff:${nt.id}:asst`;
      state.staff[headId] = makeStaff({ id: headId, clubId: null, nationalTeamId: nt.id, role: 'head_coach' });
      state.staff[asstId] = makeStaff({ id: asstId, clubId: null, nationalTeamId: nt.id, role: 'assistant' });
      nt.headCoachId = headId;
      nt.assistantCoachId = asstId;
    }

    const korPrimarySquad = korPlayers.slice(0, 26);
    state.nationalTeams![korId].squadPlayerIds = [...korPrimarySquad];
    state.nationalTeams!['nt:senior:country:jpn'].squadPlayerIds = jpnPlayers.slice(0, 26);
    state.nationalTeams!['nt:senior:country:chn'].squadPlayerIds = chnPlayers.slice(0, 26);
    state.nationalTeams!['nt:senior:country:prk'].squadPlayerIds = prkPlayers.slice(0, 26);
    state.nationalTeams![korId].fifaRank = 10;

    initializeMidseasonTournaments(state, season, 18, createRng('midseason-eaff-alt'));

    const eaffTeams = season.competitionClubs['competition:eaff-e1-championship'] ?? [];
    expect(eaffTeams).toContain(korId);

    // Primary squad stays untouched on the National Team roster
    expect(state.nationalTeams![korId].squadPlayerIds).toEqual(korPrimarySquad);

    // Disjoint alternate squad is built for South Korea's EAFF campaign (even with no World Cup active)
    const altSquad = season.regionalAlternateSquads?.[korId] ?? [];
    expect(altSquad.length).toBeGreaterThanOrEqual(21);
    const primarySet = new Set(korPrimarySquad);
    for (const pid of altSquad) {
      expect(primarySet.has(pid), `regional alternate player ${pid} must not be in primary squad`).toBe(false);
    }

    // Simulating an EAFF fixture for South Korea fields ONLY alternate players
    const korEaffFixture = season.fixtures.find(
      (f) => f.competitionId === 'competition:eaff-e1-championship'
        && (f.homeClubId === korId || f.awayClubId === korId),
    )!;
    expect(korEaffFixture).toBeDefined();
    const res = simulateFixture(state, korEaffFixture, createRng('sim-kor-eaff'));
    const korIsHome = korEaffFixture.homeClubId === korId;
    const korLineup = korIsHome ? res.match.homeLineup : res.match.awayLineup;
    for (const pid of [...korLineup.starters, ...korLineup.bench]) {
      expect(primarySet.has(pid), `EAFF match player ${pid} must not overlap with primary squad`).toBe(false);
    }
    // Mid-season alternate-squad regional cup is led by the assistant manager when available.
    expect(korIsHome ? res.match.homeCoachId : res.match.awayCoachId).toBe(
      state.nationalTeams![korId].assistantCoachId,
    );
    expect(korIsHome ? res.match.homeAssistantCoachId : res.match.awayAssistantCoachId).toBeUndefined();

    // Small-nation emergency fallback with non-empty regionalAlternateSquads (usingAltSquad === true):
    // Case A: only 5 fit alternate players exist -> relaxes primary exclusion just enough to field 11 starters + GK.
    const smallId = 'nt:senior:country:dji';
    const djiPlayers = seedNationPlayers('country:dji', 18, 'dji');
    state.nationalTeams![smallId].squadPlayerIds = djiPlayers.slice(0, 13);
    season.regionalAlternateSquads![smallId] = djiPlayers.slice(13, 18);
    const smallFixture: Fixture = {
      id: 'fixture:small-arab-test',
      seasonId: season.id,
      competitionId: 'competition:fifa-arab-cup',
      week: 17,
      round: 1,
      date: '2025-11-27',
      homeClubId: smallId,
      awayClubId: korId,
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'preliminary',
      leg: null,
      isInternational: true,
      isNeutralVenue: true,
    };
    const smallRes = simulateFixture(state, smallFixture, createRng('sim-small-arab'));
    expect(smallRes.match.homeLineup.starters).toHaveLength(11);
    expect(smallRes.match.homeLineup.starters.some((pid) => state.players[pid]?.position === 'GK')).toBe(true);

    // Case B: alternate squad has 12 fit outfielders and 0 fit GKs -> pulls ONLY a primary GK,
    // never leaking primary-squad outfielders into the alternate lineup.
    const somId = 'nt:senior:country:som';
    const somPrimaryIds = seedNationPlayers('country:som', 15, 'som-primary');
    const somAltOutfieldIds: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const pid = `player:som-alt:${i}`;
      state.players[pid] = makePlayer({
        id: pid,
        nationalityId: 'country:som',
        birthCountryId: 'country:som',
        birthDate: '2000-05-01',
        position: i < 4 ? 'CB' : i < 8 ? 'CM' : 'ST',
        fitness: 95,
        form: 7,
        morale: 75,
        attributes: {
          pace: 62, shooting: 62, passing: 62, dribbling: 62,
          defending: 62, physical: 62, goalkeeping: 20, potential: 65,
        },
      });
      somAltOutfieldIds.push(pid);
    }
    state.nationalTeams![somId].squadPlayerIds = somPrimaryIds;
    season.regionalAlternateSquads![somId] = somAltOutfieldIds;
    const somFixture: Fixture = {
      ...smallFixture,
      id: 'fixture:som-gk-only-fallback',
      homeClubId: somId,
    };
    const somRes = simulateFixture(state, somFixture, createRng('sim-som-gk-only'));
    const somPlayed = [...somRes.match.homeLineup.starters, ...somRes.match.homeLineup.bench];
    const somPrimaryOutfieldSet = new Set(somPrimaryIds.filter((pid) => state.players[pid]?.position !== 'GK'));
    expect(somRes.match.homeLineup.starters).toHaveLength(11);
    expect(somRes.match.homeLineup.starters.some((pid) => state.players[pid]?.position === 'GK')).toBe(true);
    for (const pid of somPlayed) {
      expect(somPrimaryOutfieldSet.has(pid), `primary outfielder ${pid} must not leak when only GK was missing`).toBe(false);
    }
  });

  it('guarantees at least 1 and at most 2 UEFA teams in every 32-team FIFA World Cup group (2022 FIFA draw rule)', () => {
    for (let s = 0; s < 30; s += 1) {
      const state = makeTournamentState(2025, 211);
      const season = state.seasons[0];
      revealSummerTournamentDraws(state, season, createRng(`wc-uefa-min1-${s}`));
      const draw = season.tournamentDraws!['competition:fifa-world-cup'];
      expect(draw).toBeDefined();
      for (const [groupName, members] of Object.entries(draw.groups)) {
        const uefaCount = members.filter(
          (id) => state.countries[state.nationalTeams![id].countryId].confederation === 'UEFA',
        ).length;
        expect(uefaCount, `seed=${s} group=${groupName}`).toBeGreaterThanOrEqual(1);
        expect(uefaCount, `seed=${s} group=${groupName}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it('retains intercontinental play-off winners in the World Cup draw even if hosts are selected on demand', () => {
    const state = makeTournamentState(2025, 211);
    const season = state.seasons[0];
    const ofcTeam = 'nt:senior:country:nzl';
    const afcTeam = 'nt:senior:country:aus';
    state.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: 0, // next host confed is CONMEBOL
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [ofcTeam, afcTeam],
      playoffWinners: [ofcTeam, afcTeam],
      completedTournaments: {},
    };
    revealSummerTournamentDraws(state, season, createRng('wc-keep-playoff-winners'));
    const draw = season.tournamentDraws!['competition:fifa-world-cup'];
    const field = Object.values(draw.groups).flat();
    expect(field).toHaveLength(32);
    expect(field).toContain(ofcTeam);
    expect(field).toContain(afcTeam);
  });

  it('rotates FIFA Arab Cup single host across ranked, developed Arab nations without consecutive repeats', () => {
    const state = makeTournamentState(2025, 211);
    const clubs = loadClubs();
    const comps = loadCompetitions();
    state.clubs = Object.fromEntries(clubs.map((c) => [c.id, c]));
    for (const c of comps) state.competitions[c.id] = c;

    const arabMemberSet = new Set(REGIONAL_MEMBERSHIP.arab);
    const activeArab = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && arabMemberSet.has(t.countryId))
      .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));

    const undeveloped = new Set([
      'nt:senior:country:som',
      'nt:senior:country:dji',
      'nt:senior:country:ssd',
      'nt:senior:country:yem',
      'nt:senior:country:com',
    ]);

    const pickedHosts = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      const hosts = selectArabCupHost(state, activeArab, 2025, createRng(`arab-host-${i}`));
      expect(hosts).toHaveLength(1);
      const hostId = hosts[0];
      expect(undeveloped.has(hostId), `should not pick undeveloped host ${hostId}`).toBe(false);
      const nt = state.nationalTeams![hostId];
      expect(nt.fifaRank).toBeLessThanOrEqual(85);
      expect(computeFootballDevelopmentScore(state, nt.countryId)).toBeGreaterThanOrEqual(42);
      pickedHosts.add(hostId);
    }
    expect(pickedHosts.size).toBeGreaterThan(1);

    // Rotation: 2029 must not repeat 2025's host, and 2033 must not repeat 2029's host.
    const host2025 = selectArabCupHost(state, activeArab, 2025, createRng('arab-rot-2025'));
    state.seasons[0].tournamentHosts = { 'competition:fifa-arab-cup': host2025 };
    const host2029 = selectArabCupHost(state, activeArab, 2029, createRng('arab-rot-2025'));
    expect(host2029).toHaveLength(1);
    expect(host2029[0]).not.toBe(host2025[0]);

    const season2029: Season = {
      ...state.seasons[0],
      id: '2029-30',
      year: 2029,
      tournamentHosts: { 'competition:fifa-arab-cup': host2029 },
    };
    state.seasons.push(season2029);
    const host2033 = selectArabCupHost(state, activeArab, 2033, createRng('arab-rot-2025'));
    expect(host2033).toHaveLength(1);
    expect(host2033[0]).not.toBe(host2029[0]);
  });

  it('runs the full 23-team FIFA Arab Cup (W17 preliminary -> draw -> W18-W19 groups -> W20 QF -> W21 SF -> W22 Final & 3rd)', () => {
    const state = makeTournamentState(2025, 211);
    const clubs = loadClubs();
    state.clubs = Object.fromEntries(clubs.map((c) => [c.id, c]));
    const season = state.seasons[0];
    season.phase = 'regular';
    season.currentWeek = 17;

    expect(resolveArabCupDefendingChampion(state, 2025)).toBe('nt:senior:country:alg');

    ensureMidseasonTournamentHosts(state, season);
    const announcedHost = season.tournamentHosts?.['competition:fifa-arab-cup'];
    expect(announcedHost).toHaveLength(1);

    initializeMidseasonTournaments(state, season, 17, createRng('arab-2025-init'));

    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('preliminary');
    const prelimFixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'preliminary',
    );
    expect(prelimFixtures).toHaveLength(7);
    expect(prelimFixtures.every((f) => f.week === 17 && f.isNeutralVenue && f.leg === null)).toBe(true);
    const prelimTeams = new Set(prelimFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));
    expect(prelimTeams.size).toBe(14);
    expect(prelimTeams.has(announcedHost![0])).toBe(false);
    expect(prelimTeams.has('nt:senior:country:alg')).toBe(false);

    // WAFF must NOT run in a FIFA Arab Cup season
    initializeMidseasonTournaments(state, season, 18, createRng('midseason-2025-w18'));
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:waff-championship')).toHaveLength(0);

    // Complete Week 17 preliminary -> draws 16 teams into 4 pots & 4 groups of 4
    fakeCompleteWeek(season, 17);
    advanceMidseasonTournamentStages(state, season, 17, createRng('arab-2025-after-prelim'));

    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('group_stage');
    const draw = season.tournamentDraws?.['competition:fifa-arab-cup'];
    expect(draw).toBeDefined();
    expect(draw!.hosts).toEqual(announcedHost);
    expect(draw!.pots).toHaveLength(4);
    expect(draw!.pots!.every((pot) => pot.length === 4)).toBe(true);
    expect(draw!.pots![0]).toContain(announcedHost![0]);
    expect(draw!.pots![0]).toContain('nt:senior:country:alg');
    expect(draw!.groups.A[0]).toBe(announcedHost![0]);
    expect(Object.keys(draw!.groups).sort()).toEqual(['A', 'B', 'C', 'D']);
    const finalists = Object.values(draw!.groups).flat();
    expect(finalists).toHaveLength(16);
    expect(new Set(finalists).size).toBe(16);
    expect(season.competitionClubs['competition:fifa-arab-cup']).toHaveLength(16);

    const groupFixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'group_stage',
    );
    expect(groupFixtures).toHaveLength(24);
    expect(groupFixtures.every((f) => f.week === 18 || f.week === 19)).toBe(true);

    // Complete Weeks 18-19 -> Quarter-finals at Week 20
    fakeCompleteWeek(season, 18);
    advanceMidseasonTournamentStages(state, season, 18, createRng('arab-w18'));
    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('group_stage');
    fakeCompleteWeek(season, 19);
    advanceMidseasonTournamentStages(state, season, 19, createRng('arab-w19'));
    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('quarter_final');
    const qfFixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'quarter_final',
    );
    expect(qfFixtures).toHaveLength(4);
    expect(qfFixtures.every((f) => f.week === 20)).toBe(true);

    // Complete Week 20 -> Semi-finals at Week 21
    fakeCompleteWeek(season, 20);
    advanceMidseasonTournamentStages(state, season, 20, createRng('arab-w20'));
    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('semi_final');
    const sfFixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'semi_final',
    );
    expect(sfFixtures).toHaveLength(2);
    expect(sfFixtures.every((f) => f.week === 21)).toBe(true);

    // Complete Week 21 -> Final + Third-place at Week 22
    fakeCompleteWeek(season, 21);
    advanceMidseasonTournamentStages(state, season, 21, createRng('arab-w21'));
    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('final');
    const finalFix = season.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'final',
    );
    const thirdFix = season.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'third_place',
    );
    expect(finalFix).toHaveLength(1);
    expect(thirdFix).toHaveLength(1);
    expect(finalFix[0].week).toBe(22);
    expect(thirdFix[0].week).toBe(22);

    // Complete Week 22 -> Honors dated 2025 + completedTournaments recorded
    fakeCompleteWeek(season, 22);
    advanceMidseasonTournamentStages(state, season, 22, createRng('arab-w22'));
    expect(season.continentalStages['competition:fifa-arab-cup']).toBe('complete');
    const winnerId = finalFix[0].homeClubId;
    const winnerHonor = state.nationalTeams![winnerId].honors.find(
      (h) => h.competitionId === 'competition:fifa-arab-cup' && h.placement === 'winner',
    );
    expect(winnerHonor?.year).toBe(2025);
    expect(state.internationalCycle?.completedTournaments['competition:fifa-arab-cup:2025']).toBe(winnerId);

    // 2029 defending champion resolves to the 2025 in-game winner
    expect(resolveArabCupDefendingChampion(state, 2029)).toBe(winnerId);
  });

  it('handles Arab Cup edge cases: host == defending champion, partial active count (20 teams), and <=16 direct entry', () => {
    // Case 1: Host IS defending champion Algeria -> still 9 distinct automatic qualifiers + 14 play-off
    const state1 = makeTournamentState(2025, 211);
    const season1 = state1.seasons[0];
    season1.tournamentHosts = { 'competition:fifa-arab-cup': ['nt:senior:country:alg'] };
    initializeMidseasonTournaments(state1, season1, 17, createRng('arab-host-is-champ'));
    const prelim1 = season1.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'preliminary',
    );
    expect(prelim1).toHaveLength(7);
    expect(prelim1.flatMap((f) => [f.homeClubId, f.awayClubId])).not.toContain('nt:senior:country:alg');

    // Case 2: 20 active Arab teams -> 4 play-off ties (8 teams) + 12 automatic = 16 finalists
    const state2 = makeTournamentState(2025, 211);
    const season2 = state2.seasons[0];
    for (const cid of ['country:som', 'country:dji', 'country:ssd']) {
      state2.nationalTeams![`nt:senior:${cid}`].active = false;
    }
    initializeMidseasonTournaments(state2, season2, 17, createRng('arab-20-teams'));
    const prelim2 = season2.fixtures.filter(
      (f) => f.competitionId === 'competition:fifa-arab-cup' && f.stage === 'preliminary',
    );
    expect(prelim2).toHaveLength(4);
    fakeCompleteWeek(season2, 17);
    advanceMidseasonTournamentStages(state2, season2, 17, createRng('arab-20-after'));
    expect(season2.competitionClubs['competition:fifa-arab-cup']).toHaveLength(16);

    // Case 3: 16 active Arab teams -> skips preliminary and starts group_stage at Week 18
    const state3 = makeTournamentState(2025, 211);
    const season3 = state3.seasons[0];
    for (const cid of ['country:som', 'country:dji', 'country:ssd', 'country:yem', 'country:kuw', 'country:sdn', 'country:lby']) {
      state3.nationalTeams![`nt:senior:${cid}`].active = false;
    }
    initializeMidseasonTournaments(state3, season3, 17, createRng('arab-16-w17'));
    expect(season3.fixtures.filter((f) => f.competitionId === 'competition:fifa-arab-cup')).toHaveLength(0);
    initializeMidseasonTournaments(state3, season3, 18, createRng('arab-16-w18'));
    expect(season3.continentalStages['competition:fifa-arab-cup']).toBe('group_stage');
    expect(season3.competitionClubs['competition:fifa-arab-cup']).toHaveLength(16);
  });

  it('runs mid-season WAFF in 2027 (without Arab Cup) and AFF/SAFF/EAFF/CAFA cleanly within Weeks 18-24', () => {
    const state = makeTournamentState(2027, 211);
    const season = state.seasons[0];
    season.phase = 'regular';
    season.currentWeek = 18;

    initializeMidseasonTournaments(state, season, 17, createRng('mid-2027-w17'));
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:fifa-arab-cup')).toHaveLength(0);

    initializeMidseasonTournaments(state, season, 18, createRng('mid-2027-w18'));
    const expectedComps = [
      'competition:waff-championship',
      'competition:aff-championship',
      'competition:saff-championship',
      'competition:eaff-e1-championship',
      'competition:cafa-nations-cup',
    ];
    for (const cid of expectedComps) {
      expect(season.continentalStages[cid], `stage for ${cid}`).toBe('group_stage');
    }

    for (let week = 18; week <= 24; week += 1) {
      fakeCompleteWeek(season, week);
      advanceMidseasonTournamentStages(state, season, week, createRng(`mid-2027-adv-${week}`));
    }

    for (const cid of expectedComps) {
      expect(season.continentalStages[cid], `completed ${cid}`).toBe('complete');
      const anyWinner = Object.values(state.nationalTeams!).some((nt) =>
        nt.honors.some((h) => h.competitionId === cid && h.placement === 'winner' && h.year === 2027),
      );
      expect(anyWinner, `honor year 2027 for ${cid}`).toBe(true);
    }
  });

  it('stages a full World Cup across 8-12 distinct stadiums with marquee Opening/Final and >=60k Semi-Finals', () => {
    // Generic multi-host staging scenario on the 2030 rotation cycle
    // (the 2026 hosts are fixed to New Zealand + Australia).
    const state = makeTournamentState(2029, 211);
    state.clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const season = state.seasons[0];
    const coHosts = ['nt:senior:country:usa', 'nt:senior:country:can', 'nt:senior:country:mex'];
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: coHosts[0],
      worldCupHostIds: coHosts,
      lastHostConfederationIndex: 2,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierStage: {
        'competition:wcq-uefa': 'complete',
        'competition:wcq-conmebol': 'complete',
        'competition:wcq-concacaf': 'complete',
        'competition:wcq-caf': 'complete',
        'competition:wcq-afc': 'complete',
        'competition:wcq-ofc': 'complete',
      },
      playoffParticipants: [],
      playoffWinners: ['nt:senior:country:per', 'nt:senior:country:aus'],
      completedTournaments: {},
    };

    initializeSummerTournaments(state, season, createRng('wc-2026-venues'));
    for (let offWeek = 1; offWeek <= 8; offWeek += 1) {
      fakeCompleteWeek(season, SEASON_WEEKS + offWeek);
      advanceSummerTournamentStages(state, season, offWeek, createRng(`wc-2026-adv-${offWeek}`));
    }

    const wcFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:fifa-world-cup');
    expect(wcFixtures.length).toBeGreaterThanOrEqual(64);

    const distinctStadiums = new Set(wcFixtures.map((f) => f.venueStadium).filter(Boolean));
    expect(distinctStadiums.size).toBeGreaterThanOrEqual(8);
    expect(distinctStadiums.size).toBeLessThanOrEqual(12);

    const hostUsage = new Set(wcFixtures.map((f) => f.venueHostId).filter(Boolean));
    for (const h of coHosts) {
      expect(hostUsage.has(h), `Co-host ${h} should stage matches`).toBe(true);
    }

    const capOf = (f: Fixture) => {
      const hostNt = f.venueHostId ? state.nationalTeams?.[f.venueHostId] : undefined;
      if (!hostNt || !f.venueStadium) return 0;
      return getCountryStadiumPool(state, hostNt.countryId).find((v) => v.stadium === f.venueStadium)?.capacity ?? 0;
    };

    const openingMatch = wcFixtures.find((f) => f.stage === 'group_stage' && f.group === 'A' && f.round === 1);
    expect(openingMatch).toBeDefined();
    expect(capOf(openingMatch!)).toBeGreaterThanOrEqual(75_000);

    const finalMatch = wcFixtures.find((f) => f.stage === 'final');
    expect(finalMatch).toBeDefined();
    expect(capOf(finalMatch!)).toBeGreaterThanOrEqual(75_000);

    const semiFinals = wcFixtures.filter((f) => f.stage === 'semi_final');
    expect(semiFinals).toHaveLength(2);
    for (const sf of semiFinals) {
      expect(capOf(sf)).toBeGreaterThanOrEqual(60_000);
    }
  });

  it('hosts the first edition of each continental cup in its fixed host, then rotates', () => {
    const cases = [
      [2022, 'competition:afc-asian-cup', 'nt:senior:country:qat'],
      [2022, 'competition:caf-afcon', 'nt:senior:country:civ'],
      [2022, 'competition:concacaf-gold-cup', 'nt:senior:country:crc'],
      [2023, 'competition:conmebol-copa-america', 'nt:senior:country:chi'],
      [2023, 'competition:uefa-euro', 'nt:senior:country:aut'],
    ] as const;
    for (const [seasonYear, compId, hostId] of cases) {
      const state = makeTournamentState(seasonYear, 211);
      ensureSummerTournamentHosts(state, state.seasons[0]);
      expect(state.seasons[0].tournamentHosts?.[compId], compId).toEqual([hostId]);
    }

    // Later editions rotate randomly (previous hosts excluded), e.g. Asian Cup 2027.
    const state = makeTournamentState(2022, 211);
    const firstSeason = state.seasons[0];
    ensureSummerTournamentHosts(state, firstSeason);
    const nextSeason: Season = { ...firstSeason, id: '2026-27', year: 2026, tournamentHosts: {} };
    state.seasons = [firstSeason, nextSeason];
    state.currentSeasonId = nextSeason.id;
    ensureSummerTournamentHosts(state, nextSeason);
    const nextHosts = nextSeason.tournamentHosts?.['competition:afc-asian-cup'] ?? [];
    expect(nextHosts.length).toBeGreaterThanOrEqual(1);
    expect(nextHosts).not.toContain('nt:senior:country:qat');
  });

  it('picks criteria-qualified hosts from qualified teams and spreads Euro/Asian Cup/AFCON across multi-stadium pools', () => {
    const runContinentalCheck = (
      seasonYear: number,
      compId: 'competition:uefa-euro' | 'competition:afc-asian-cup' | 'competition:caf-afcon',
      minVenues: number,
      maxVenues: number,
      minFinalCap: number,
    ) => {
      const state = makeTournamentState(seasonYear, 211);
      // The first Euro is hosted by Austria (covered by its own test); this
      // generic criteria check needs the rotation to pick the hosts instead.
      if (compId === 'competition:uefa-euro') {
        state.nationalTeams!['nt:senior:country:aut'].active = false;
      }
      state.clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
      const season = state.seasons[0];

      initializeSummerTournaments(state, season, createRng(`${compId}-${seasonYear}`));
      for (let offWeek = 1; offWeek <= 8; offWeek += 1) {
        fakeCompleteWeek(season, SEASON_WEEKS + offWeek);
        advanceSummerTournamentStages(state, season, offWeek, createRng(`${compId}-adv-${offWeek}`));
      }

      const hosts = season.tournamentHosts?.[compId] ?? [];
      expect(hosts.length, `${compId} host count`).toBeGreaterThanOrEqual(1);
      const spec = getHostingRequirementSpec(compId);
      expect(
        evaluateBidEligibility(
          state,
          hosts.map((id) => state.nationalTeams![id].countryId),
          spec,
          { competitionId: compId },
        ).eligible,
        `${compId} hosts ${hosts.join(',')} should meet criteria`,
      ).toBe(true);

      const fixtures = season.fixtures.filter((f) => f.competitionId === compId);
      const stadiums = new Set(fixtures.map((f) => f.venueStadium).filter(Boolean));
      expect(stadiums.size, `${compId} venue count`).toBeGreaterThanOrEqual(minVenues);
      expect(stadiums.size, `${compId} venue max`).toBeLessThanOrEqual(maxVenues);

      const finalMatch = fixtures.find((f) => f.stage === 'final');
      expect(finalMatch).toBeDefined();
      const hostNt = finalMatch?.venueHostId ? state.nationalTeams?.[finalMatch.venueHostId] : undefined;
      const finalCap = hostNt
        ? (getCountryStadiumPool(state, hostNt.countryId).find((v) => v.stadium === finalMatch?.venueStadium)?.capacity ?? 0)
        : 0;
      expect(finalCap, `${compId} final stadium capacity`).toBeGreaterThanOrEqual(minFinalCap);
    };

    runContinentalCheck(2027, 'competition:uefa-euro', 8, 10, 60_000);
    runContinentalCheck(2026, 'competition:afc-asian-cup', 8, 10, 40_000);
    runContinentalCheck(2026, 'competition:caf-afcon', 6, 8, 40_000);
  });
});
