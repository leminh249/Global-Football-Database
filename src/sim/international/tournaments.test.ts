import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import { SEASON_WEEKS } from '../../domain/constants';
import type { Fixture, GameState, NationalTeam, Season } from '../../domain/types';
import { createRng } from '../rng';
import { INTERNATIONAL_COMPETITIONS } from './competitions';
import { seedFifaPoints } from './rankings';
import {
  advanceSummerTournamentStages,
  initializeSummerTournaments,
  revealSummerTournamentDraws,
} from './tournaments';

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

  it('runs U-20 World Cup with 6 groups of 4 teams (24 teams -> R16 -> QF -> SF -> 3rd & Final) in summer 2027', () => {
    const state = makeTournamentState(2026, 160);
    const season = state.seasons[0];
    const rng = createRng('u20-2027');

    initializeSummerTournaments(state, season, rng);

    const u20Teams = season.competitionClubs['competition:fifa-u20-world-cup'];
    expect(u20Teams).toHaveLength(24);

    const u20Standings = season.standings['competition:fifa-u20-world-cup'];
    const groupCounts = new Map<string, number>();
    for (const row of u20Standings) {
      groupCounts.set(row.group!, (groupCounts.get(row.group!) ?? 0) + 1);
    }
    expect(groupCounts.size).toBe(6);
    for (const count of groupCounts.values()) {
      expect(count).toBe(4);
    }

    // Confederation quotas: UEFA 5, CONMEBOL 4, CONCACAF 4, CAF 4, AFC 4, OFC 2 (+1 host = 24)
    const confCounts = new Map<string, number>();
    for (const id of u20Teams) {
      const conf = state.countries[state.nationalTeams![id].countryId].confederation;
      confCounts.set(conf, (confCounts.get(conf) ?? 0) + 1);
    }
    expect(confCounts.get('UEFA')).toBeGreaterThanOrEqual(5);
    expect(confCounts.get('CONMEBOL')).toBeGreaterThanOrEqual(4);
    expect(confCounts.get('CONCACAF')).toBeGreaterThanOrEqual(4);
    expect(confCounts.get('CAF')).toBeGreaterThanOrEqual(4);
    expect(confCounts.get('AFC')).toBeGreaterThanOrEqual(4);
    expect(confCounts.get('OFC')).toBeGreaterThanOrEqual(2);

    for (let offWeek = 1; offWeek <= 8; offWeek += 1) {
      fakeCompleteWeek(season, SEASON_WEEKS + offWeek);
      advanceSummerTournamentStages(state, season, offWeek, rng);
    }

    const u20Fixtures = season.fixtures.filter((f) => f.competitionId === 'competition:fifa-u20-world-cup');
    expect(u20Fixtures.filter((f) => f.stage === 'round_of_16')).toHaveLength(8);
    expect(u20Fixtures.some((f) => f.stage === 'quarter_final')).toBe(true);
    expect(u20Fixtures.some((f) => f.stage === 'semi_final')).toBe(true);
    expect(u20Fixtures.some((f) => f.stage === 'third_place')).toBe(true);
    expect(u20Fixtures.some((f) => f.stage === 'final' && f.status === 'completed')).toBe(true);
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
    expect(u20Field).toHaveLength(24);
    // Champions of UEFA U-19 and OFC U-19 must be in the 2027 FIFA U-20 World Cup
    expect(u20Field).toContain(state.internationalCycle!.u20Qualifiers!['UEFA:2027'][0]);
    expect(u20Field).toContain(state.internationalCycle!.u20Qualifiers!['OFC:2027'][0]);
  });

  it('assigns hosts only to the World Cup and Euro, not other tournaments', () => {
    const state = makeTournamentState(2027, 160);
    const season = state.seasons[0];
    initializeSummerTournaments(state, season, createRng('hosts-2028'));

    const euroHosts = season.tournamentHosts?.['competition:uefa-euro'] ?? [];
    expect(euroHosts.length).toBeGreaterThanOrEqual(1);
    expect(euroHosts.length).toBeLessThanOrEqual(4);
    const euroTeams = season.competitionClubs['competition:uefa-euro'];
    for (const host of euroHosts) {
      expect(euroTeams).toContain(host);
      expect(state.countries[state.nationalTeams![host].countryId].confederation).toBe('UEFA');
    }

    // Hosts and host venues are scoped to the World Cup and Euro only.
    expect(season.tournamentHosts?.['competition:conmebol-copa-america']).toBeUndefined();
    expect(season.tournamentHosts?.['competition:ofc-nations-cup']).toBeUndefined();
    expect(season.fixtures.some(
      (f) => f.competitionId === 'competition:conmebol-copa-america' && f.venueHostId,
    )).toBe(false);

    const asiaState = makeTournamentState(2026, 160);
    const asiaSeason = asiaState.seasons[0];
    initializeSummerTournaments(asiaState, asiaSeason, createRng('hosts-2027'));

    expect(asiaSeason.tournamentHosts?.['competition:afc-asian-cup']).toBeUndefined();
  });
});

describe('sim/international/tournaments early draw', () => {
  const WC = 'competition:fifa-world-cup';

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

    expect(new Set(season2026.competitionClubs['competition:afc-asian-cup'])).toEqual(
      new Set(allAfc.slice(0, 24)),
    );
    expect(new Set(season2026.competitionClubs['competition:caf-afcon'])).toEqual(
      new Set(allCaf.slice(0, 24)),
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

    expect(new Set(season2028.competitionClubs['competition:caf-afcon'])).toEqual(
      new Set(allCaf.slice(0, 24)),
    );
  });

  it('fills Copa America CONCACAF guests from continentalQualifiers.CONCACAF first', () => {
    // Summer 2028 (seasonYear = 2027): Copa America
    const state = makeTournamentState(2027, 211);
    const reverseConcacaf = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'CONCACAF')
      .sort((a, b) => b.fifaRank - a.fifaRank)
      .map((t) => t.id);

    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: null,
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      continentalQualifiers: {
        CONCACAF: reverseConcacaf.slice(0, 16),
      },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    const season = state.seasons[0];
    initializeSummerTournaments(state, season, createRng('copa-guests-2028'));
    const copaTeams = season.competitionClubs['competition:conmebol-copa-america'] ?? [];
    expect(copaTeams).toHaveLength(16);
    for (const guest of reverseConcacaf.slice(0, 6)) {
      expect(copaTeams).toContain(guest);
    }
  });
});
