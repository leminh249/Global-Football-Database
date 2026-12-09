import { describe, expect, it } from 'vitest';
import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import type { Confederation, Country, GameState, NationalTeam } from '../../domain/types';
import { makeGameState, makeSeason } from '../../test/fixtures';
import { createRng } from '../rng';
import {
  INTERNATIONAL_COMPETITIONS,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20_WORLD_CUP_SLOTS,
  U20Q_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import { ensureInternationalState } from './index';
import { resolveU20WorldCupParticipants } from './tournaments';
import {
  advanceU20Qualifiers,
  computeFootballDevelopmentScore,
  getU20QualifierQualifiedTeams,
  getU20QualifierTargetSlots,
  initializeU20QualifiersForSeason,
  isInauguralU20WcQualifierSeason,
  isU20QualifierCompetition,
  selectContinentalU20Hosts,
} from './u20Qualifiers';

function buildU20World(
  countsByConf: Partial<Record<Confederation, number>>,
  seasonYear = 2025,
  currentWeek = 1,
): GameState {
  const countries: Record<string, Country> = {};
  const nationalTeams: Record<string, NationalTeam> = {};
  let rank = 1;

  for (const [conf, count] of Object.entries(countsByConf) as Array<[Confederation, number]>) {
    for (let i = 1; i <= count; i += 1) {
      const code = `${conf.slice(0, 2).toLowerCase()}${String(i).padStart(2, '0')}`;
      const countryId = `country:${code}`;
      countries[countryId] = {
        id: countryId,
        name: `${conf} Nation ${i}`,
        code: code.toUpperCase(),
        flagCode: 'un',
        confederation: conf,
        strength: 3,
        fifaRank: rank,
      };
      const ntId = `nt:u20:${countryId}`;
      nationalTeams[ntId] = {
        id: ntId,
        countryId,
        tier: 'u20',
        active: true,
        fifaPoints: 1500 - rank * 5,
        fifaRank: rank,
        previousFifaRank: rank,
        strengthTier: rank <= 20 ? 'strong' : 'average',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      };
      rank += 1;
    }
  }

  const season = makeSeason({
    id: `season:${seasonYear}-${String(seasonYear + 1).slice(-2)}`,
    year: seasonYear,
    currentWeek,
    fixtures: [],
    standings: {},
    matches: {},
  });

  return makeGameState({
    countries,
    competitions: Object.fromEntries(INTERNATIONAL_COMPETITIONS.map((c) => [c.id, { ...c }])),
    nationalTeams,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function completeFixturesInComp(state: GameState, compId: string): void {
  const season = state.seasons[0];
  const standingsByTeam = new Map((season.standings[compId] ?? []).map((s) => [s.clubId, s]));

  for (const f of season.fixtures) {
    if (f.competitionId !== compId || f.status === 'completed') continue;
    const homeRank = state.nationalTeams?.[f.homeClubId]?.fifaRank ?? 100;
    const awayRank = state.nationalTeams?.[f.awayClubId]?.fifaRank ?? 100;
    // Higher-ranked team wins 2-0 so outcome is deterministic and verifiable.
    const homeWins = homeRank < awayRank;
    f.status = 'completed';
    f.homeScore = homeWins ? 2 : 0;
    f.awayScore = homeWins ? 0 : 2;
    f.matchId = `match:${f.id}`;
    season.matches[f.matchId] = {
      id: f.matchId,
      fixtureId: f.id,
      competitionId: compId,
      week: f.week,
      date: f.date,
      homeClubId: f.homeClubId,
      awayClubId: f.awayClubId,
      homeScore: f.homeScore,
      awayScore: f.awayScore,
      homePenaltyScore: null,
      awayPenaltyScore: null,
      duration: 90,
      status: 'completed',
      homeLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: '' },
      homeCoachId: 'staff:h',
      awayCoachId: 'staff:a',
      refereeId: 'ref:1',
      events: [],
      stats: {
        home: { possession: 50, shots: 10, shotsOnTarget: 4, corners: 4, fouls: 8, offsides: 1, yellowCards: 1, redCards: 0, xg: 1.5 },
        away: { possession: 50, shots: 8, shotsOnTarget: 3, corners: 3, fouls: 8, offsides: 1, yellowCards: 1, redCards: 0, xg: 0.8 },
      },
      playerRatings: {},
    };

    if (f.stage === 'group_stage') {
      const hRow = standingsByTeam.get(f.homeClubId);
      const aRow = standingsByTeam.get(f.awayClubId);
      if (hRow && aRow) {
        hRow.played += 1;
        aRow.played += 1;
        hRow.goalsFor += f.homeScore;
        hRow.goalsAgainst += f.awayScore;
        aRow.goalsFor += f.awayScore;
        aRow.goalsAgainst += f.homeScore;
        if (homeWins) {
          hRow.won += 1;
          hRow.points += 3;
          aRow.lost += 1;
        } else {
          aRow.won += 1;
          aRow.points += 3;
          hRow.lost += 1;
        }
      }
    }
  }
}

describe('sim/international/u20Qualifiers', () => {
  it('identifies all 6 U-20 qualifier competitions and runs only on even-summer seasons', () => {
    for (const compId of Object.values(U20Q_COMPETITION_BY_CONFEDERATION)) {
      expect(isU20QualifierCompetition(compId)).toBe(true);
    }
    expect(isU20QualifierCompetition('competition:afc-u20-asian-cup')).toBe(false);

    // 2026/27 -> odd summer 2027 -> no continental U-20 qualifiers
    const oddState = buildU20World({ AFC: 30, UEFA: 30 }, 2026);
    initializeU20QualifiersForSeason(oddState, oddState.seasons[0], createRng('odd'));
    expect(oddState.seasons[0].fixtures).toHaveLength(0);
  });

  it('selects 1-4 random host nations from the entire active confederation pool, not just top-6', () => {
    const state = buildU20World({ AFC: 30 }, 2025);
    const activeAfc = Object.values(state.nationalTeams!);
    const sawOutsideTop6 = new Set<string>();
    const counts = new Set<number>();

    for (let i = 0; i < 40; i += 1) {
      const hosts = selectContinentalU20Hosts(state, 'AFC', activeAfc, 16, createRng(`host-seed-${i}`));
      expect(hosts.length).toBeGreaterThanOrEqual(1);
      expect(hosts.length).toBeLessThanOrEqual(4);
      counts.add(hosts.length);
      for (const h of hosts) {
        if ((state.nationalTeams![h].fifaRank ?? 0) > 6) sawOutsideTop6.add(h);
      }
    }

    expect(sawOutsideTop6.size).toBeGreaterThan(0);
    expect(counts.size).toBeGreaterThan(1);
  });

  it('excludes undeveloped football nations from continental U-20 hosting and dynamically admits them once football develops', () => {
    const state = buildU20World({ AFC: 20 }, 2025);
    const teams = Object.values(state.nationalTeams!).sort((a, b) => a.fifaRank - b.fifaRank);

    // Top 8 are developing/established (rank 15..85, strength 2..4); bottom 12 are undeveloped (rank 175..205, strength 1)
    const developedIds = new Set<string>();
    const undevelopedIds = new Set<string>();
    teams.forEach((team, idx) => {
      const country = state.countries[team.countryId];
      if (idx < 8) {
        country.strength = idx < 3 ? 4 : 2;
        team.fifaRank = 15 + idx * 10;
        team.previousFifaRank = team.fifaRank;
        developedIds.add(team.id);
      } else {
        country.strength = 1;
        team.fifaRank = 175 + (idx - 8) * 3;
        team.previousFifaRank = team.fifaRank;
        undevelopedIds.add(team.id);
      }
    });

    for (let i = 0; i < 60; i += 1) {
      const hosts = selectContinentalU20Hosts(state, 'AFC', teams, 16, createRng(`dev-filter-${i}`));
      expect(hosts.length).toBeGreaterThanOrEqual(1);
      expect(hosts.length).toBeLessThanOrEqual(4);
      for (const h of hosts) {
        expect(developedIds.has(h)).toBe(true);
        expect(undevelopedIds.has(h)).toBe(false);
      }
    }

    // Now simulate football genuinely developing in one formerly undeveloped country (rank climbs + winning form)
    const risingTeam = teams[8];
    const risingCountry = state.countries[risingTeam.countryId];
    const scoreBefore = computeFootballDevelopmentScore(state, risingCountry.id);
    risingTeam.previousFifaRank = 140;
    risingTeam.fifaRank = 75;
    risingTeam.form = ['W', 'W', 'W', 'W', 'D'];
    risingCountry.strength = 2;
    const scoreAfter = computeFootballDevelopmentScore(state, risingCountry.id);
    expect(scoreAfter).toBeGreaterThan(scoreBefore + 20);

    let sawRisingHost = false;
    for (let i = 0; i < 80; i += 1) {
      const hosts = selectContinentalU20Hosts(state, 'AFC', teams, 16, createRng(`rising-host-${i}`));
      if (hosts.includes(risingTeam.id)) {
        sawRisingHost = true;
        break;
      }
    }
    expect(sawRisingHost).toBe(true);
  });

  it('schedules and resolves group-stage U-20 qualifiers for UEFA, AFC, CAF, CONCACAF, and CONMEBOL', () => {
    const state = buildU20World(
      { UEFA: 40, AFC: 36, CAF: 40, CONCACAF: 28, CONMEBOL: 10 },
      2025,
    );
    const season = state.seasons[0];
    initializeU20QualifiersForSeason(state, season, createRng('u20q-all-6'));

    const breakWeeks = new Set<number>(INTERNATIONAL_BREAK_WEEKS);
    const targets: Record<Exclude<Confederation, 'OFC'>, number> = {
      UEFA: 16,
      AFC: 16,
      CAF: 16,
      CONCACAF: 12,
      CONMEBOL: 8,
    };

    for (const [conf, expectedFinalists] of Object.entries(targets) as Array<[Exclude<Confederation, 'OFC'>, number]>) {
      const qCompId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
      const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION[conf];
      const hosts = season.tournamentHosts?.[finalsCompId] ?? [];
      expect(hosts.length).toBeGreaterThanOrEqual(1);
      expect(hosts.length).toBeLessThanOrEqual(4);

      const qFixtures = season.fixtures.filter((f) => f.competitionId === qCompId);
      expect(qFixtures.length, `${conf} qualifier fixtures`).toBeGreaterThan(0);
      for (const f of qFixtures) {
        expect(breakWeeks.has(f.week)).toBe(true);
        expect(hosts).not.toContain(f.homeClubId);
        expect(hosts).not.toContain(f.awayClubId);
      }

      expect(getU20QualifierTargetSlots(state, season, conf)).toBe(expectedFinalists - hosts.length);

      completeFixturesInComp(state, qCompId);
      advanceU20Qualifiers(state, season, 25);

      const qualified = getU20QualifierQualifiedTeams(state, season, conf);
      expect(qualified).toHaveLength(expectedFinalists);
      expect(new Set(qualified).size).toBe(expectedFinalists);
      for (const h of hosts) {
        expect(qualified).toContain(h);
      }
      expect(state.internationalCycle?.u20ContinentalQualifiers?.[`${conf}:2026`]).toEqual(qualified);
    }
  });

  it('uses a 2-legged play-off between only the 2 weakest non-host OFC teams when OFC has 9 active teams', () => {
    const state = buildU20World({ OFC: 9 }, 2025);
    const season = state.seasons[0];
    initializeU20QualifiersForSeason(state, season, createRng('ofc-9'));

    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION.OFC;
    const finalsCompId = U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION.OFC;
    const hosts = season.tournamentHosts?.[finalsCompId] ?? [];
    const qFixtures = season.fixtures.filter((f) => f.competitionId === qCompId);

    // Exactly 2 legs between the 2 weakest OFC nations (ranks 8 & 9)
    expect(qFixtures).toHaveLength(2);
    expect(qFixtures.every((f) => f.stage === 'playoff')).toBe(true);
    expect(qFixtures.map((f) => f.leg).sort()).toEqual([1, 2]);
    const participants = new Set(qFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));
    expect(participants.size).toBe(2);
    expect(participants.has('nt:u20:country:of08')).toBe(true);
    expect(participants.has('nt:u20:country:of09')).toBe(true);
    for (const h of hosts) expect(participants.has(h)).toBe(false);

    completeFixturesInComp(state, qCompId);
    advanceU20Qualifiers(state, season, 4);

    const qualified = getU20QualifierQualifiedTeams(state, season, 'OFC');
    expect(qualified).toHaveLength(8);
    expect(qualified).toContain('nt:u20:country:of08');
    expect(qualified).not.toContain('nt:u20:country:of09');
  });

  it('never truncates the OFC preliminary play-off winner if an inactive OFC nation activates mid-season', () => {
    const state = buildU20World({ OFC: 10 }, 2025);
    // Start season with 10th OFC nation inactive -> 9 active teams -> ranks 8 & 9 contest the 2-legged play-off
    state.nationalTeams!['nt:u20:country:of10'].active = false;
    const season = state.seasons[0];
    initializeU20QualifiersForSeason(state, season, createRng('ofc-late-activate'));

    // 10th nation activates mid-season before the play-off concludes
    state.nationalTeams!['nt:u20:country:of10'].active = true;
    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION.OFC;
    completeFixturesInComp(state, qCompId);
    advanceU20Qualifiers(state, season, 4);

    const qualified = getU20QualifierQualifiedTeams(state, season, 'OFC');
    expect(qualified).toHaveLength(8);
    expect(qualified).toContain('nt:u20:country:of08');
  });

  it('uses a mini preliminary group of only the 4 weakest OFC teams when OFC has 11 active teams', () => {
    const state = buildU20World({ OFC: 11 }, 2025);
    const season = state.seasons[0];
    initializeU20QualifiersForSeason(state, season, createRng('ofc-11'));

    const qCompId = U20Q_COMPETITION_BY_CONFEDERATION.OFC;
    const qFixtures = season.fixtures.filter((f) => f.competitionId === qCompId);
    const participants = new Set(qFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));

    // 4 weakest teams (ranks 8, 9, 10, 11) play single round-robin (6 matches) for the 8th finals spot
    expect(participants.size).toBe(4);
    expect(qFixtures).toHaveLength(6);
    expect(qFixtures.every((f) => f.stage === 'group_stage')).toBe(true);

    completeFixturesInComp(state, qCompId);
    advanceU20Qualifiers(state, season, 8);

    const qualified = getU20QualifierQualifiedTeams(state, season, 'OFC');
    expect(qualified).toHaveLength(8);
    expect(qualified).toContain('nt:u20:country:of08');
    expect(qualified).not.toContain('nt:u20:country:of11');
  });

  it('skips elimination matches when OFC has 8 or fewer active teams', () => {
    const state = buildU20World({ OFC: 8 }, 2025);
    const season = state.seasons[0];
    initializeU20QualifiersForSeason(state, season, createRng('ofc-8'));

    const qFixtures = season.fixtures.filter((f) => f.competitionId === U20Q_COMPETITION_BY_CONFEDERATION.OFC);
    expect(qFixtures).toHaveLength(0);
    expect(getU20QualifierQualifiedTeams(state, season, 'OFC')).toHaveLength(8);
  });

  it('does not initialize U-20 qualifiers when loading a pre-update save mid-season past week 4', () => {
    const state = buildU20World({ AFC: 24, UEFA: 24 }, 2025, 10);
    ensureInternationalState(state);

    const u20qFixtures = state.seasons[0].fixtures.filter((f) => isU20QualifierCompetition(f.competitionId));
    expect(u20qFixtures).toHaveLength(0);
    // Competitions are still registered cleanly in the catalog
    expect(state.competitions['competition:u20q-afc']?.format).toBe('u20_qualifier');
  });

  it('runs inaugural 2022/23 U-20 qualifiers across all 6 confederations directly for the 48-team FIFA U-20 World Cup 2023', () => {
    const state = buildU20World(
      { UEFA: 54, CAF: 54, AFC: 46, CONCACAF: 35, CONMEBOL: 10, OFC: 11 },
      2022,
    );
    const season = state.seasons[0];
    expect(isInauguralU20WcQualifierSeason(state, season)).toBe(true);

    // Non-inaugural even season in same world is NOT inaugural
    const season2024 = makeSeason({ id: 'season:2024-25', year: 2024 });
    expect(isInauguralU20WcQualifierSeason(state, season2024)).toBe(false);

    ensureInternationalState(state);

    const wcHosts = season.tournamentHosts?.['competition:fifa-u20-world-cup'] ?? [];
    expect(wcHosts.length).toBeGreaterThanOrEqual(1);
    expect(wcHosts.length).toBeLessThanOrEqual(4);

    for (const conf of ['UEFA', 'CAF', 'AFC', 'CONCACAF', 'CONMEBOL', 'OFC'] as const) {
      const qCompId = U20Q_COMPETITION_BY_CONFEDERATION[conf];
      const qFixtures = season.fixtures.filter((f) => f.competitionId === qCompId);
      expect(qFixtures.length, `${conf} 2022/23 U-20 Q fixtures`).toBeGreaterThan(0);
      // Every matchday finishes strictly before Week 25 draw reveal
      expect(qFixtures.every((f) => f.week < 25)).toBe(true);
      const confHosts = wcHosts.filter((id) => state.countries[state.nationalTeams![id].countryId]?.confederation === conf);
      for (const h of confHosts) {
        expect(qFixtures.some((f) => f.homeClubId === h || f.awayClubId === h)).toBe(false);
      }
      expect(getU20QualifierTargetSlots(state, season, conf)).toBe(U20_WORLD_CUP_SLOTS[conf] - confHosts.length);

      completeFixturesInComp(state, qCompId);
      advanceU20Qualifiers(state, season, 14);

      const qualified = getU20QualifierQualifiedTeams(state, season, conf);
      expect(qualified).toHaveLength(U20_WORLD_CUP_SLOTS[conf]);
      expect(new Set(qualified).size).toBe(U20_WORLD_CUP_SLOTS[conf]);
      for (const h of confHosts) expect(qualified).toContain(h);
      expect(state.internationalCycle?.u20Qualifiers?.[`${conf}:2023`]).toEqual(qualified);
    }

    const resolved = resolveU20WorldCupParticipants(state, 2023, createRng('u20-wc-2023'));
    expect(resolved.participants).toHaveLength(48);
    expect(new Set(resolved.participants).size).toBe(48);
    for (const conf of ['UEFA', 'CAF', 'AFC', 'CONCACAF', 'CONMEBOL', 'OFC'] as const) {
      for (const id of state.internationalCycle!.u20Qualifiers![`${conf}:2023`]) {
        expect(resolved.participants).toContain(id);
      }
    }
  });
});
