import { describe, expect, it } from 'vitest';
import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import { loadClubs, loadCountries } from '../../data/seedData';
import type { Confederation, GameState, NationalTeam, Season } from '../../domain/types';
import { makeFixture, makeMatch, makeReferee, makeStanding } from '../../test/fixtures';
import { applyMatchResult } from '../season/apply';
import { createRng } from '../rng';
import {
  INTERNATIONAL_COMPETITIONS, WCQ_COMPETITION_BY_CONFEDERATION, WORLD_CUP_SLOTS,
} from './competitions';
import { evaluateBidEligibility, getHostingRequirementSpec } from './hosting';
import { scheduleFriendliesForBreakWeek } from './friendlies';
import {
  advanceWorldCupQualifiers,
  areConfederationQualifiersComplete,
  getConfederationDirectSlots,
  getConfirmedQualifierTeams,
  getQualifierDetailedStatuses,
  getWcqBestRankedSpec,
  getWcqBestRankedSpecs,
  getWorldCupHostIds,
  initializeWorldCupQualifiersForSeason,
  isCompressedWcqCycle,
  isWorldCupQualificationComplete,
  recordIntercontinentalPlayoffWinners,
  resolveWcqCycleView,
  resolveWorldCupQualifiedTeams,
  scheduleIntercontinentalPlayoffs,
  selectWorldCupHosts,
  WCQ_PRE_PLAYOFF_WEEK,
} from './qualifiers';

const WCQ_SIM_WEEKS = [...INTERNATIONAL_BREAK_WEEKS, WCQ_PRE_PLAYOFF_WEEK].sort((a, b) => a - b);
import { revealSummerTournamentDraws, initializeSummerTournaments } from './tournaments';
import { getBestRankedTierRows } from './crossGroup';
import { gameStateSchema } from '../../domain/schema';
import { seedFifaPoints } from './rankings';

function makeQualifiersState(year = 2025): GameState {
  const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
  const nationalTeams: Record<string, NationalTeam> = {};

  // Activate top 60 FIFA nations across confederations
  const sorted = Object.values(countries).sort((a, b) => (a.fifaRank ?? 211) - (b.fifaRank ?? 211));
  for (let i = 0; i < sorted.length; i += 1) {
    const c = sorted[i];
    const rank = c.fifaRank ?? i + 1;
    const active = i < 64 || c.confederation === 'OFC' && rank <= 160;
    nationalTeams[`nt:senior:${c.id}`] = {
      id: `nt:senior:${c.id}`,
      countryId: c.id,
      tier: 'senior',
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

  const season: Season = {
    id: `${year}-${String((year + 1) % 100).padStart(2, '0')}`,
    year,
    currentWeek: 1,
    phase: 'regular',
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
    seed: 'wcq-test',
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

function appendSeason(state: GameState, year: number): Season {
  const template = state.seasons[0];
  const season: Season = {
    ...template,
    id: `${year}-${String((year + 1) % 100).padStart(2, '0')}`,
    year,
    competitionClubs: {},
    continentalStages: {},
    fixtures: [],
    standings: {},
    matches: {},
  };
  state.seasons.push(season);
  return season;
}

describe('sim/international/qualifiers & friendlies', () => {
  it('initializes WCQ Round 1 fixtures across FIFA Days including WC hosts and Russia for continental qualification', () => {
    const state = makeQualifiersState(2025);
    const season = state.seasons[0];

    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-init'));

    const hostIds = getWorldCupHostIds(state);
    expect(hostIds.length).toBeGreaterThanOrEqual(1);

    const wcqFixtures = season.fixtures.filter((f) => f.competitionId.startsWith('competition:wcq-'));
    expect(wcqFixtures.length).toBeGreaterThan(20);
    const teamsInWcq = new Set(wcqFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));
    for (const hostId of hostIds) {
      expect(teamsInWcq.has(hostId)).toBe(true);
    }
    expect(teamsInWcq.has('nt:senior:country:rus')).toBe(true);
    for (const f of wcqFixtures) {
      expect(f.isInternational).toBe(true);
    }
  });

  it('allocates the 2022 confederation slots plus hosts to a 32-team field', () => {
    const allocations = Object.values(WORLD_CUP_SLOTS);
    const direct = allocations.reduce((sum, slots) => sum + slots.direct, 0);
    const playoff = allocations.reduce((sum, slots) => sum + slots.playoff, 0);
    expect(direct).toBe(29);
    expect(playoff).toBe(4);
    expect(direct + playoff / 2 + 1).toBe(32);
  });

  it('only places nations with a full called-up squad into World Cup qualifying groups', () => {
    const state = makeQualifiersState(2025);
    for (const team of Object.values(state.nationalTeams!)) {
      if (team.active) {
        team.squadPlayerIds = Array.from({ length: 23 }, (_, i) => `player:${team.id}:${i}`);
      }
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-squads'));

    const groupTeamIds = season.fixtures
      .filter((f) => f.competitionId.startsWith('competition:wcq-'))
      .flatMap((f) => [f.homeClubId, f.awayClubId]);
    expect(groupTeamIds.length).toBeGreaterThan(0);
    for (const id of new Set(groupTeamIds)) {
      const team = state.nationalTeams![id];
      expect(team.active).toBe(true);
      expect(team.squadPlayerIds.length).toBeGreaterThanOrEqual(21);
    }
  });

  it('resolves 32 unique qualified active nations including every host', () => {
    const state = makeQualifiersState(2025);
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-resolve'));

    const qualified = resolveWorldCupQualifiedTeams(state, season);
    expect(qualified.length).toBe(32);
    expect(new Set(qualified).size).toBe(32);
    for (const hostId of getWorldCupHostIds(state)) {
      expect(qualified).toContain(hostId);
    }
  });

  it('picks 1-4 plausible World Cup hosts from the strongest nations of one confederation', () => {
    const state = makeQualifiersState(2027);
    initializeWorldCupQualifiersForSeason(state, state.seasons[0], createRng('wcq-hosts'));

    const hosts = getWorldCupHostIds(state);
    expect(hosts.length).toBeGreaterThanOrEqual(1);
    expect(hosts.length).toBeLessThanOrEqual(4);

    const hostTeams = hosts.map((id) => state.nationalTeams![id]);
    const confederation = state.countries[hostTeams[0].countryId].confederation;
    for (const team of hostTeams) {
      expect(team.active).toBe(true);
      expect(team.fifaRank).toBeLessThanOrEqual(80);
      expect(state.countries[team.countryId].confederation).toBe(confederation);
    }

    const topSix = Object.values(state.nationalTeams!)
      .filter(
        (t) =>
          t.tier === 'senior' &&
          t.active &&
          state.countries[t.countryId].confederation === confederation,
      )
      .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id))
      .slice(0, 6)
      .map((t) => t.id);
    for (const host of hosts) {
      expect(topSix).toContain(host);
    }
  });

  it('picks World Cup hosts from host-capable nations instead of the highest-ranked ones', () => {
    const state = makeQualifiersState(2025);
    // Venezuela has never hosted a World Cup; Brazil hosted in 1950 and 2014.
    const kept = new Set(['nt:senior:country:ven', 'nt:senior:country:bra']);
    for (const team of Object.values(state.nationalTeams!)) {
      if (team.tier === 'senior') team.active = kept.has(team.id);
    }
    state.nationalTeams!['nt:senior:country:ven'].fifaRank = 1;
    state.nationalTeams!['nt:senior:country:bra'].fifaRank = 20;
    state.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: 0, // next rotation is CONMEBOL
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    const hosts = selectWorldCupHosts(state, 2026, createRng('host-capable'));

    expect(hosts).toEqual(['nt:senior:country:bra']);
  });

  it('hosts the 2025/26 World Cup (2026) in New Zealand and Australia by default', () => {
    for (const seed of ['wc2026-a', 'wc2026-b']) {
      const state = makeQualifiersState(2025);
      state.internationalCycle = {
        targetWorldCupYear: 2026,
        worldCupHostId: null,
        worldCupHostIds: [],
        lastHostConfederationIndex: -1,
        qualifierStandings: {},
        qualifierGroups: {},
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
      };

      const hosts = selectWorldCupHosts(state, 2026, createRng(seed));

      expect(hosts, seed).toEqual(['nt:senior:country:nzl', 'nt:senior:country:aus']);
      expect(getWorldCupHostIds(state)).toEqual(['nt:senior:country:nzl', 'nt:senior:country:aus']);
    }
  });

  it('reports New Zealand and Australia as 2026 hosts even when the stored cycle chose others', () => {
    const state = makeQualifiersState(2025);
    state.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: 'nt:senior:country:bra',
      worldCupHostIds: ['nt:senior:country:bra'],
      lastHostConfederationIndex: 1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    expect(getWorldCupHostIds(state)).toEqual(['nt:senior:country:nzl', 'nt:senior:country:aus']);
  });

  it('shows New Zealand and Australia as hosts in historical 2026 WCQ cycle views', () => {
    const state = makeQualifiersState(2025);
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: 5,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
      wcqCycleSnapshots: {
        2026: {
          targetWorldCupYear: 2026,
          worldCupHostIds: ['nt:senior:country:bra'],
          isCompressed: true,
          qualifierStage: {},
          qualifierRound1Groups: {},
          qualifierRound1Standings: {},
          qualifierRound2Groups: {},
          qualifierRound2Standings: {},
          qualifierDirectQualified: {},
          qualifierPlayoffCandidate: {},
          continentalQualifiers: {},
        },
      },
    };

    const view = resolveWcqCycleView(state, state.seasons[0], 'competition:wcq-afc');
    expect(view?.worldCupHostIds).toEqual(['nt:senior:country:nzl', 'nt:senior:country:aus']);
  });

  it('keeps the random host rotation for World Cups after 2026', () => {
    const state = makeQualifiersState(2025);
    const kept = new Set(['nt:senior:country:ven', 'nt:senior:country:bra']);
    for (const team of Object.values(state.nationalTeams!)) {
      if (team.tier === 'senior') team.active = kept.has(team.id);
    }
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: 0, // next rotation is CONMEBOL
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    expect(selectWorldCupHosts(state, 2030, createRng('host-2030'))).toEqual(['nt:senior:country:bra']);
  });

  it('starts a fresh World Cup cycle outside UEFA', () => {
    for (const seed of ['fresh-a', 'fresh-b', 'fresh-c']) {
      const state = makeQualifiersState(2025);
      initializeWorldCupQualifiersForSeason(state, state.seasons[0], createRng(seed));
      const hosts = getWorldCupHostIds(state);
      const hostTeam = state.nationalTeams![hosts[0]];
      const conf = state.countries[hostTeam.countryId].confederation;
      expect(conf, seed).not.toBe('UEFA');
    }
  });

  it('spreads the 2030 cycle across 2027-2029 and keeps every group round unique', () => {
    const state = makeQualifiersState(2027);
    // The fixture activates the top 64 only; CONMEBOL needs its full 10-team
    // league to exercise the three-season path.
    state.nationalTeams!['nt:senior:country:bol'].active = true;

    const seasons = [state.seasons[0], appendSeason(state, 2028), appendSeason(state, 2029)];
    for (const season of seasons) {
      initializeWorldCupQualifiersForSeason(state, season, createRng(`wcq-${season.year}`));
    }

    expect(state.internationalCycle?.targetWorldCupYear).toBe(2030);

    for (const [compId, groups] of Object.entries(state.internationalCycle!.qualifierGroups)) {
      for (const [groupName, members] of Object.entries(groups)) {
        const fixtures = seasons.flatMap((season) =>
          season.fixtures.filter((f) => f.competitionId === compId && f.group === groupName),
        );
        const rounds = [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b);
        const expectedRoundCount =
          members.length % 2 === 0 ? 2 * (members.length - 1) : 2 * members.length;
        expect(rounds).toEqual(
          Array.from({ length: expectedRoundCount }, (_, index) => index + 1),
        );
        for (const round of rounds) {
          expect(fixtures.filter((f) => f.round === round)).toHaveLength(
            Math.floor(members.length / 2),
          );
        }
      }
    }

    const conmebolFixtures = seasons.flatMap((season) =>
      season.fixtures.filter((f) => f.competitionId === 'competition:wcq-conmebol'),
    );
    expect(conmebolFixtures).toHaveLength(10 * 9);
    for (const season of seasons) {
      const roundsInSeason = new Set(
        season.fixtures
          .filter((f) => f.competitionId === 'competition:wcq-conmebol')
          .map((f) => f.round),
      );
      expect(roundsInSeason.size).toBe(6);
    }
  });

  function completeWcqSchedule(season: Season): void {
    for (const f of season.fixtures) {
      if (f.competitionId.startsWith('competition:wcq-')) f.status = 'completed';
    }
  }

  function stagePlayoffs() {
    const state = makeQualifiersState(2025);
    // Base scenario has no hosts; deactivate the fixed 2026 co-hosts so the
    // getter falls back to the cleared cycle hosts below.
    state.nationalTeams!['nt:senior:country:nzl'].active = false;
    state.nationalTeams!['nt:senior:country:aus'].active = false;
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-pairing'));
    const cycle = state.internationalCycle!;
    cycle.worldCupHostIds = [];
    cycle.worldCupHostId = null;

    const confOf = (teamId: string) => state.countries[state.nationalTeams![teamId].countryId].confederation;
    for (const conf of ['AFC', 'CONMEBOL', 'CONCACAF', 'OFC']) {
      const confKey = conf as keyof typeof WORLD_CUP_SLOTS;
      const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf as keyof typeof WCQ_COMPETITION_BY_CONFEDERATION];
      const teams = Object.values(state.nationalTeams!)
        .filter((t) => t.tier === 'senior' && t.active && confOf(t.id) === conf)
        .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
      const direct = WORLD_CUP_SLOTS[confKey].direct;
      season.standings[compId] = teams.slice(0, direct + 1).map((team) => (
        makeStanding({ competitionId: compId, clubId: team.id, group: 'A' })
      ));
    }

    completeWcqSchedule(season);
    scheduleIntercontinentalPlayoffs(state, season, 25, createRng('playoff-pairing'));
    const fixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:wcq-intercontinental-playoff',
    );
    return { state, season, cycle, fixtures, confOf };
  }

  it('pairs intercontinental playoffs by the 2022 confederation matchups as single legs', () => {
    const { fixtures, confOf } = stagePlayoffs();

    expect(fixtures).toHaveLength(2);
    expect(fixtures.every((f) => f.leg === null && f.stage === 'playoff')).toBe(true);
    expect(fixtures.map((f) => f.round).sort()).toEqual([1, 2]);
    const pairs = fixtures
      .map((f) => [confOf(f.homeClubId), confOf(f.awayClubId)].sort().join('-'))
      .sort();
    expect(pairs).toEqual(['AFC-CONMEBOL', 'CONCACAF-OFC']);
  });

  it('moves the intercontinental playoff berth down when a confederation co-hosts', () => {
    const state = makeQualifiersState(2025);
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-host-shift'));
    const cycle = state.internationalCycle!;
    const confOf = (teamId: string) => state.countries[state.nationalTeams![teamId].countryId].confederation;
    const activeByConf = (conf: string) => Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && confOf(t.id) === conf)
      .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));

    const hosts = activeByConf('AFC').slice(0, 2);
    cycle.worldCupHostId = hosts[0].id;
    cycle.worldCupHostIds = hosts.map((host) => host.id);
    // 2026 hosts are fixed to NZ+AUS; deactivate NZL so this scenario's
    // preset AFC co-hosts are the ones the getter reports.
    state.nationalTeams!['nt:senior:country:nzl'].active = false;

    const setStandings = (
      conf: 'AFC' | 'CONMEBOL' | 'CONCACAF' | 'OFC',
      excluded: Set<string> = new Set(),
    ) => {
      const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
      const teams = activeByConf(conf)
        .filter((team) => !excluded.has(team.id))
        .slice(0, WORLD_CUP_SLOTS[conf].direct + 1);
      season.standings[compId] = teams.map((team, index) => makeStanding({
        competitionId: compId, clubId: team.id, group: 'A', points: teams.length - index,
      }));
      return teams;
    };

    const afcCandidates = setStandings('AFC', new Set(hosts.map((host) => host.id)));
    setStandings('CONMEBOL');
    setStandings('CONCACAF');
    setStandings('OFC');

    completeWcqSchedule(season);
    scheduleIntercontinentalPlayoffs(state, season, 25, createRng('playoff-host-shift'));
    const fixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:wcq-intercontinental-playoff',
    );
    const afcFixture = fixtures.find(
      (f) => confOf(f.homeClubId) === 'AFC' || confOf(f.awayClubId) === 'AFC',
    )!;
    const afcCandidate = confOf(afcFixture.homeClubId) === 'AFC'
      ? afcFixture.homeClubId
      : afcFixture.awayClubId;
    const direct = WORLD_CUP_SLOTS.AFC.direct;

    expect(afcCandidate).toBe(afcCandidates[direct - 1].id);
    expect(afcCandidate).not.toBe(afcCandidates[direct].id);
    const pairs = fixtures
      .map((f) => [confOf(f.homeClubId), confOf(f.awayClubId)].sort().join('-'))
      .sort();
    expect(pairs).toEqual(['AFC-CONMEBOL', 'CONCACAF-OFC']);
  });

  it('records both intercontinental playoff winners in the international cycle', () => {
    const { state, season, cycle, fixtures } = stagePlayoffs();

    for (const fixture of fixtures) {
      const match = makeMatch({
        id: `match:${fixture.id}`, fixtureId: fixture.id, competitionId: fixture.competitionId,
        homeClubId: fixture.homeClubId, awayClubId: fixture.awayClubId,
        homeScore: 1, awayScore: 0, duration: 90,
      });
      season.matches[match.id] = match;
      fixture.status = 'completed';
      fixture.matchId = match.id;
      fixture.homeScore = 1;
      fixture.awayScore = 0;
    }

    const qualified = resolveWorldCupQualifiedTeams(state, season);
    expect([...cycle.playoffWinners].sort()).toEqual(fixtures.map((f) => f.homeClubId).sort());
    for (const fixture of fixtures) expect(qualified).toContain(fixture.homeClubId);
  });

  it('schedules intra- and inter-continental friendlies for idle active nations without double-booking', () => {
    const state = makeQualifiersState(2026); // Non-WCQ friendly break or partially idle
    const season = state.seasons[0];

    const friendlies = scheduleFriendliesForBreakWeek(state, season, 4, createRng('friendlies-1'));
    expect(friendlies.length).toBeGreaterThan(20);

    let intra = 0;
    let inter = 0;
    const seenByDate = new Map<string, Set<string>>();

    for (const f of friendlies) {
      expect(f.competitionId).toBe('competition:international-friendlies');
      expect(f.isInternational).toBe(true);
      const set = seenByDate.get(f.date) ?? new Set<string>();
      expect(set.has(f.homeClubId)).toBe(false);
      expect(set.has(f.awayClubId)).toBe(false);
      set.add(f.homeClubId);
      set.add(f.awayClubId);
      seenByDate.set(f.date, set);

      const hConf = state.countries[state.nationalTeams![f.homeClubId].countryId].confederation;
      const aConf = state.countries[state.nationalTeams![f.awayClubId].countryId].confederation;
      if (hConf === aConf) intra += 1;
      else inter += 1;
    }

    expect(intra).toBeGreaterThan(0);
    expect(inter).toBeGreaterThan(0);
  });

  function completeFixtures(season: Season, competitionFilter: (compId: string) => boolean): void {
    for (const f of season.fixtures) {
      if (!competitionFilter(f.competitionId) || f.status === 'completed') continue;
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

  function advancePreliminaryWeek(state: GameState, season: Season, seed = 'prelim-adv') {
    completeFixtures(season, (id) => id.startsWith('competition:wcq-') && id !== 'competition:wcq-intercontinental-playoff');
    advanceWorldCupQualifiers(state, season, 4, createRng(seed));
  }

  it('aligns compressed 2025/26 qualifier groups with Wikipedia 2022 layouts so all rounds fit before Week 25', () => {
    const state = makeQualifiersState(2025);
    // Activate all 10 CONMEBOL nations so CONMEBOL uses a single 10-team league
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior' && state.countries[nt.countryId]?.confederation === 'CONMEBOL') {
        nt.active = true;
      }
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-compressed'));

    // CONMEBOL uses 1 single group of 10 playing 6 rounds across W4, W8, W14
    const conmebolGroups = state.internationalCycle!.qualifierGroups['competition:wcq-conmebol'];
    expect(Object.keys(conmebolGroups)).toEqual(['A']);
    expect(conmebolGroups.A).toHaveLength(10);
    const conmebolRounds = new Set(
      season.fixtures.filter((f) => f.competitionId === 'competition:wcq-conmebol').map((f) => f.round),
    );
    expect(conmebolRounds.size).toBe(6);
    for (const f of season.fixtures) {
      if (f.competitionId.startsWith('competition:wcq-')) {
        expect(f.week).toBeLessThan(25);
      }
    }
  });

  it('blocks playoffs and World Cup draw/init until confederation qualifiers and playoffs are complete', () => {
    const state = makeQualifiersState(2025);
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-gate'));

    // Qualifiers not completed yet -> playoffs and World Cup must be blocked
    expect(areConfederationQualifiersComplete(state, season)).toBe(false);
    expect(isWorldCupQualificationComplete(state, season)).toBe(false);

    scheduleIntercontinentalPlayoffs(state, season, 25, createRng('playoff-blocked'));
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:wcq-intercontinental-playoff')).toHaveLength(0);

    revealSummerTournamentDraws(state, season, createRng('draw-blocked'));
    expect(season.tournamentDraws?.['competition:fifa-world-cup']).toBeUndefined();

    initializeSummerTournaments(state, season, createRng('wc-blocked'));
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:fifa-world-cup')).toHaveLength(0);

    // Complete confederation qualifiers -> playoffs can now be scheduled, but WC still blocked until playoffs finish
    completeFixtures(season, (id) => id.startsWith('competition:wcq-') && id !== 'competition:wcq-intercontinental-playoff');
    expect(areConfederationQualifiersComplete(state, season)).toBe(true);
    expect(isWorldCupQualificationComplete(state, season)).toBe(false);

    scheduleIntercontinentalPlayoffs(state, season, 25, createRng('playoff-ok'));
    const playoffFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:wcq-intercontinental-playoff');
    expect(playoffFixtures).toHaveLength(2);
    // Each playoff tie must have a distinct round number for KnockoutBracket
    expect(playoffFixtures.map((f) => f.round).sort((a, b) => a - b)).toEqual([1, 2]);

    // Playoff teams must not also be booked into Week 25 matchday 2 friendlies
    const playoffTeamSet = new Set(playoffFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));
    const week25Friendlies = scheduleFriendliesForBreakWeek(state, season, 25, createRng('w25-friendlies'));
    for (const f of week25Friendlies) {
      expect(playoffTeamSet.has(f.homeClubId)).toBe(false);
      expect(playoffTeamSet.has(f.awayClubId)).toBe(false);
    }

    // Still blocked before playoffs finish
    revealSummerTournamentDraws(state, season, createRng('draw-still-blocked'));
    expect(season.tournamentDraws?.['competition:fifa-world-cup']).toBeUndefined();

    // Complete playoffs -> record winners -> WC draw and init now succeed
    completeFixtures(season, (id) => id === 'competition:wcq-intercontinental-playoff');
    const winners = recordIntercontinentalPlayoffWinners(state, season);
    expect(winners).toHaveLength(2);
    expect(state.internationalCycle!.playoffWinners).toEqual(winners);
    expect(isWorldCupQualificationComplete(state, season)).toBe(true);

    revealSummerTournamentDraws(state, season, createRng('draw-ok'));
    expect(season.tournamentDraws?.['competition:fifa-world-cup']).toBeDefined();
  });

  it('fills all 32 World Cup slots purely from hosts + direct + playoff winners with no FIFA-rank fallback', () => {
    const state = makeQualifiersState(2025);
    // Activate enough teams across every confederation
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-exact-32'));
    // Force a 1-host scenario to test the classic 1 + 29 + 2 = 32 case
    const hosts = getWorldCupHostIds(state);
    expect(hosts.length).toBeGreaterThanOrEqual(1);

    // Complete compressed 2025/26 across W4 (prelims + group MDs), W8, W14, and W23 (CAF R3 / AFC MD5 / OFC Final)
    for (const week of WCQ_SIM_WEEKS) {
      completeFixtures(season, (id) => id.startsWith('competition:wcq-') && id !== 'competition:wcq-intercontinental-playoff');
      advanceWorldCupQualifiers(state, season, week, createRng(`wcq-exact-adv:w${week}`));
    }
    scheduleIntercontinentalPlayoffs(state, season, 25, createRng('wcq-exact-po'));
    completeFixtures(season, (id) => id === 'competition:wcq-intercontinental-playoff');
    const playoffWinners = recordIntercontinentalPlayoffWinners(state, season);

    const qualified = resolveWorldCupQualifiedTeams(state, season, 32);
    expect(qualified).toHaveLength(32);

    // Count non-host teams per confederation: must match direct slots + playoff winners exactly
    const playoffWinnerSet = new Set(playoffWinners);
    const hostSet = new Set(hosts);
    for (const pw of playoffWinners) {
      expect(qualified).toContain(pw);
    }
    // Total non-host, non-playoff-winner qualifiers must equal 32 - hosts.length - playoffWinners.length
    const directQualified = qualified.filter((id) => !hostSet.has(id) && !playoffWinnerSet.has(id));
    expect(hosts.length + directQualified.length + playoffWinners.length).toBe(32);
    // Specifically check that UEFA + CAF (which have 0 playoff slots) don't receive an extra fallback team
    const hostConf = state.countries[state.nationalTeams![hosts[0]].countryId].confederation;
    const expectedUefaTotal = 13 + (hostConf === 'UEFA' ? 1 : 0);
    const uefaInQualified = qualified.filter(
      (id) => state.countries[state.nationalTeams![id].countryId].confederation === 'UEFA',
    );
    expect(uefaInQualified.length).toBe(expectedUefaTotal);
  });

  it('gives the top-ranked team a bye when an odd number of teams reach intercontinental playoffs', () => {
    const state = makeQualifiersState(2025);
    // Deactivate all OFC teams so only 3 confederations (AFC, CONMEBOL, CONCACAF) produce a playoff team
    for (const nt of Object.values(state.nationalTeams!)) {
      if (state.countries[nt.countryId]?.confederation === 'OFC') {
        nt.active = false;
      }
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-odd-po'));
    completeFixtures(season, (id) => id.startsWith('competition:wcq-') && id !== 'competition:wcq-intercontinental-playoff');
    scheduleIntercontinentalPlayoffs(state, season, 25, createRng('wcq-odd-po-sched'));

    const playoffFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:wcq-intercontinental-playoff');
    expect(state.internationalCycle!.playoffParticipants).toHaveLength(3);
    expect(playoffFixtures).toHaveLength(1);
    // The 1 team with a bye is already recorded in playoffWinners
    expect(state.internationalCycle!.playoffWinners).toHaveLength(1);
    const byeTeam = state.internationalCycle!.playoffWinners[0];
    expect(playoffFixtures[0].homeClubId).not.toBe(byeTeam);
    expect(playoffFixtures[0].awayClubId).not.toBe(byeTeam);

    completeFixtures(season, (id) => id === 'competition:wcq-intercontinental-playoff');
    const winners = recordIntercontinentalPlayoffWinners(state, season);
    expect(winners).toHaveLength(2);
    expect(winners).toContain(byeTeam);
  });

  it('runs a full 2-round 2030 WCQ cycle across 2027-2029 for all 6 confederations and records continental qualifiers', () => {
    const state = makeQualifiersState(2027);
    // Activate all 210 non-sanctioned nations
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }

    const seasons = [state.seasons[0], appendSeason(state, 2028), appendSeason(state, 2029)];
    const breakWeeks = WCQ_SIM_WEEKS;

    for (const season of seasons) {
      state.currentSeasonId = season.id;
      initializeWorldCupQualifiersForSeason(state, season, createRng(`wcq-2030-${season.year}`));

      for (const week of breakWeeks) {
        for (const f of season.fixtures) {
          if (f.week !== week || !f.competitionId.startsWith('competition:wcq-') || f.status === 'completed') continue;
          f.status = 'completed';
          const hg = f.leg === 2 ? 1 : 2;
          const ag = 1;
          f.homeScore = hg;
          f.awayScore = ag;
          f.matchId = `match:${f.id}`;
          season.matches[f.matchId] = {
            id: f.matchId,
            fixtureId: f.id,
            competitionId: f.competitionId,
            week: f.week,
            date: f.date,
            homeClubId: f.homeClubId,
            awayClubId: f.awayClubId,
            homeScore: hg,
            awayScore: ag,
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
            const wcqStage = state.internationalCycle?.qualifierStage?.[f.competitionId];
            const hasSecondGroup = Boolean(
              state.internationalCycle?.qualifierRound2Groups?.[f.competitionId]
              && Object.keys(state.internationalCycle.qualifierRound2Groups[f.competitionId]).length > 0,
            );
            const skipArchived =
              wcqStage === 'playoff'
              || wcqStage === 'complete'
              || (f.wcqRound === 1 && (wcqStage === 'round2' || wcqStage === 'round3'))
              || (f.wcqRound === 2 && wcqStage === 'round3' && hasSecondGroup);
            const rows = skipArchived ? undefined : season.standings[f.competitionId];
            if (rows) {
              for (const r of rows) {
                if (r.clubId === f.homeClubId) {
                  r.played += 1;
                  r.goalsFor += hg;
                  r.goalsAgainst += ag;
                  if (hg > ag) { r.won += 1; r.points += 3; } else if (hg === ag) { r.drawn += 1; r.points += 1; } else { r.lost += 1; }
                } else if (r.clubId === f.awayClubId) {
                  r.played += 1;
                  r.goalsFor += ag;
                  r.goalsAgainst += hg;
                  if (ag > hg) { r.won += 1; r.points += 3; } else if (ag === hg) { r.drawn += 1; r.points += 1; } else { r.lost += 1; }
                }
              }
            }
          }
        }
        advanceWorldCupQualifiers(state, season, week, createRng(`wcq-adv-${season.year}-w${week}`));
      }
    }

    const cycle = state.internationalCycle!;
    // All 6 confederations completed
    expect(areConfederationQualifiersComplete(state, seasons[2])).toBe(true);
    // AFC & CONCACAF ran Round 3 final group stages
    expect(Object.keys(cycle.qualifierRound2Groups?.['competition:wcq-afc'] ?? {})).toHaveLength(2);
    expect(Object.values(cycle.qualifierRound2Groups?.['competition:wcq-afc'] ?? {}).flat()).toHaveLength(12);
    expect(Object.keys(cycle.qualifierRound2Groups?.['competition:wcq-concacaf'] ?? {})).toHaveLength(1);
    expect(Object.values(cycle.qualifierRound2Groups?.['competition:wcq-concacaf'] ?? {}).flat()).toHaveLength(8);
    // UEFA, CAF, OFC ran knockout play-offs
    const allFixtures = seasons.flatMap((s) => s.fixtures);
    expect(allFixtures.some((f) => f.competitionId === 'competition:wcq-uefa' && f.stage === 'final')).toBe(true);
    expect(allFixtures.some((f) => f.competitionId === 'competition:wcq-caf' && f.stage === 'playoff')).toBe(true);
    expect(allFixtures.some((f) => f.competitionId === 'competition:wcq-ofc' && f.stage === 'final')).toBe(true);
    // WCQ is decoupled from continental cup qualification (owned by Nations League)
    expect(cycle.continentalQualifiers?.AFC).toBeUndefined();
    expect(cycle.continentalQualifiers?.UEFA).toBeUndefined();
    const uefaStatuses = getQualifierDetailedStatuses(state, seasons[2], 'competition:wcq-uefa');
    expect([...uefaStatuses.values()].every((s) => !s.continentalQualified && s.continentalLabel === null)).toBe(true);
    // WC hosts never enter WC-only final group stages or play-off knockouts
    const hostIds = getWorldCupHostIds(state);
    const finalRoundTeams = new Set([
      ...Object.values(cycle.qualifierRound2Groups?.['competition:wcq-afc'] ?? {}).flat(),
      ...Object.values(cycle.qualifierRound2Groups?.['competition:wcq-concacaf'] ?? {}).flat(),
    ]);
    for (const hostId of hostIds) {
      expect(finalRoundTeams.has(hostId)).toBe(false);
      expect(
        allFixtures.some(
          (f) =>
            (f.stage === 'playoff' || f.stage === 'semi_final' || f.stage === 'final')
            && (f.homeClubId === hostId || f.awayClubId === hostId),
        ),
      ).toBe(false);
    }

    // Intercontinental playoffs and final 32 unique WC teams
    scheduleIntercontinentalPlayoffs(state, seasons[2], 25, createRng('po-2030'));
    completeFixtures(seasons[2], (id) => id === 'competition:wcq-intercontinental-playoff');
    recordIntercontinentalPlayoffWinners(state, seasons[2]);
    const qualified = resolveWorldCupQualifiedTeams(state, seasons[2], 32);
    expect(qualified).toHaveLength(32);
    expect(new Set(qualified).size).toBe(32);
    for (const hostId of hostIds) {
      expect(qualified).toContain(hostId);
    }

    // UI status & best-ranked helpers return structured info
    const afcStatuses = getQualifierDetailedStatuses(state, seasons[2], 'competition:wcq-afc', 1);
    expect(afcStatuses.size).toBeGreaterThanOrEqual(24);
    expect(getWcqBestRankedSpec(state, 'competition:wcq-afc', 1)).not.toBeNull();
  });

  it('seeds UEFA Round 2 play-off paths across pots instead of clustering top 4 teams in Path 1', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const seasons = [state.seasons[0], appendSeason(state, 2028)];
    for (const season of seasons) {
      state.currentSeasonId = season.id;
      initializeWorldCupQualifiersForSeason(state, season, createRng(`uefa-seed-${season.year}`));
      for (const week of WCQ_SIM_WEEKS) {
        for (const f of season.fixtures) {
          if (f.week !== week || f.competitionId !== 'competition:wcq-uefa' || f.status === 'completed') continue;
          f.status = 'completed';
          f.homeScore = 2;
          f.awayScore = 0;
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
            awayScore: 0,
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
            const wcqStage = state.internationalCycle?.qualifierStage?.[f.competitionId];
            if (!wcqStage || wcqStage === 'round1') {
              for (const r of season.standings[f.competitionId] ?? []) {
                if (r.clubId === f.homeClubId) {
                  r.played += 1; r.won += 1; r.goalsFor += 2; r.points += 3;
                } else if (r.clubId === f.awayClubId) {
                  r.played += 1; r.lost += 1; r.goalsAgainst += 2;
                }
              }
            }
          }
        }
        advanceWorldCupQualifiers(state, season, week, createRng(`uefa-adv-${season.year}-w${week}`));
      }
    }

    const sfFixtures = seasons
      .flatMap((s) => s.fixtures)
      .filter((f) => f.competitionId === 'competition:wcq-uefa' && f.wcqRound === 2 && f.stage === 'semi_final')
      .sort((a, b) => a.round - b.round);
    expect(sfFixtures.length).toBeGreaterThanOrEqual(4);
    const pathCount = sfFixtures.length / 2;
    // Top seed (SF 1 home) and 2nd seed (SF 3 home, Path 2) must NOT be in the same path (Path 1 = SF 1 & SF 2).
    const path1Teams = new Set([
      sfFixtures[0].homeClubId,
      sfFixtures[0].awayClubId,
      sfFixtures[1].homeClubId,
      sfFixtures[1].awayClubId,
    ]);
    // With pot seeding across k paths, the top k seeds are the home teams of SF 1, SF 3, SF 5, ...
    const topSeed = sfFixtures[0].homeClubId;
    const secondPathTopSeed = pathCount >= 2 ? sfFixtures[2].homeClubId : null;
    expect(topSeed).toBeTruthy();
    if (secondPathTopSeed) {
      expect(path1Teams.has(secondPathTopSeed)).toBe(false);
    }
    // Specifically verify SF 1 home vs SF 2 home are NOT consecutive top-2 pool seeds:
    // In clustered seeding, Path 1 had pool[0] vs pool[3] and pool[1] vs pool[2].
    // With pot seeding, SF 1 is pool[0] vs pool[4k-1] and SF 2 is pool[k] vs pool[3k-1].
    // Check that the 2nd-ranked team in the pool is NOT in Path 1 when pathCount >= 2.
    const cycle = state.internationalCycle!;
    const hostSet = new Set(getWorldCupHostIds(state));
    const directCount = (cycle.qualifierDirectQualified?.UEFA ?? []).length;
    expect(directCount).toBeGreaterThanOrEqual(9);
    // Reconstruct pool[1] (second best non-host, non-R1-winner)
    const r1 = cycle.qualifierRound1Standings?.['competition:wcq-uefa'] ?? [];
    const byGroup = new Map<string, typeof r1>();
    for (const row of r1) {
      const g = row.group ?? 'A';
      byGroup.set(g, [...(byGroup.get(g) ?? []), row]);
    }
    const r1Winners = new Set(
      [...byGroup.values()].map((rows) =>
        [...rows].sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.clubId.localeCompare(b.clubId))
          .find((r) => !hostSet.has(r.clubId))?.clubId,
      ).filter(Boolean),
    );
    const nonWinnerPool = [...byGroup.values()]
      .flatMap((rows) =>
        [...rows].sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.clubId.localeCompare(b.clubId))
          .map((r, idx) => ({ r, idx })),
      )
      .filter(({ r }) => !hostSet.has(r.clubId) && !r1Winners.has(r.clubId))
      .sort((a, b) => a.idx - b.idx || b.r.points / Math.max(1, b.r.played) - a.r.points / Math.max(1, a.r.played) || (b.r.goalsFor - b.r.goalsAgainst) / Math.max(1, b.r.played) - (a.r.goalsFor - a.r.goalsAgainst) / Math.max(1, a.r.played) || a.r.clubId.localeCompare(b.r.clubId))
      .map(({ r }) => r.clubId);

    if (pathCount >= 2) {
      expect(path1Teams.has(nonWinnerPool[1])).toBe(false);
    }
  });

  it('updates UEFA, CAF, OFC, and AFC statuses accurately once Round 2 / play-offs complete', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const seasons = [state.seasons[0], appendSeason(state, 2028), appendSeason(state, 2029)];
    for (const season of seasons) {
      state.currentSeasonId = season.id;
      initializeWorldCupQualifiersForSeason(state, season, createRng(`status-2030-${season.year}`));
      for (const week of WCQ_SIM_WEEKS) {
        for (const f of season.fixtures) {
          if (f.week !== week || !f.competitionId.startsWith('competition:wcq-') || f.status === 'completed') continue;
          f.status = 'completed';
          const hg = f.leg === 2 ? 1 : 2;
          const ag = 1;
          f.homeScore = hg;
          f.awayScore = ag;
          f.matchId = `match:${f.id}`;
          season.matches[f.matchId] = {
            id: f.matchId,
            fixtureId: f.id,
            competitionId: f.competitionId,
            week: f.week,
            date: f.date,
            homeClubId: f.homeClubId,
            awayClubId: f.awayClubId,
            homeScore: hg,
            awayScore: ag,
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
            const wcqStage = state.internationalCycle?.qualifierStage?.[f.competitionId];
            const hasSecondGroup = Boolean(
              state.internationalCycle?.qualifierRound2Groups?.[f.competitionId]
              && Object.keys(state.internationalCycle.qualifierRound2Groups[f.competitionId]).length > 0,
            );
            const skipArchived =
              wcqStage === 'playoff'
              || wcqStage === 'complete'
              || (f.wcqRound === 1 && (wcqStage === 'round2' || wcqStage === 'round3'))
              || (f.wcqRound === 2 && wcqStage === 'round3' && hasSecondGroup);
            if (!skipArchived) {
              const rows = season.standings[f.competitionId];
              if (rows) {
                for (const r of rows) {
                  if (r.clubId === f.homeClubId) {
                    r.played += 1; r.goalsFor += hg; r.goalsAgainst += ag;
                    if (hg > ag) { r.won += 1; r.points += 3; } else if (hg === ag) { r.drawn += 1; r.points += 1; } else { r.lost += 1; }
                  } else if (r.clubId === f.awayClubId) {
                    r.played += 1; r.goalsFor += ag; r.goalsAgainst += hg;
                    if (ag > hg) { r.won += 1; r.points += 3; } else if (ag === hg) { r.drawn += 1; r.points += 1; } else { r.lost += 1; }
                  }
                }
              }
            }
          }
        }
        advanceWorldCupQualifiers(state, season, week, createRng(`status-adv-${season.year}-w${week}`));
      }
    }

    const cycle = state.internationalCycle!;
    const s2 = seasons[2];

    // CAF completed: winners should show 'qualified', NOT 'round2'
    const cafStatuses = getQualifierDetailedStatuses(state, s2, 'competition:wcq-caf', 1);
    const cafQualified = [...cafStatuses.values()].filter((d) => d.wcStatus === 'qualified');
    const cafRound2 = [...cafStatuses.values()].filter((d) => d.wcStatus === 'round2');
    expect(cafQualified.length).toBe(cycle.qualifierDirectQualified!.CAF!.length);
    expect(cafRound2.length).toBe(0);

    // OFC completed: final winner should show 'playoff', NOT 'round2'
    const ofcStatuses = getQualifierDetailedStatuses(state, s2, 'competition:wcq-ofc', 1);
    const ofcPlayoff = [...ofcStatuses.entries()].filter(([, d]) => d.wcStatus === 'playoff').map(([id]) => id);
    expect(ofcPlayoff).toEqual([cycle.qualifierPlayoffCandidate!.OFC]);

    // UEFA completed: all direct qualifiers (R1 winners + R2 play-off winners) show 'qualified', 0 show 'playoff'
    const uefaStatuses = getQualifierDetailedStatuses(state, s2, 'competition:wcq-uefa', 1);
    const uefaQualified = [...uefaStatuses.values()].filter((d) => d.wcStatus === 'qualified');
    const uefaPlayoff = [...uefaStatuses.values()].filter((d) => d.wcStatus === 'playoff');
    expect(uefaQualified.length).toBe(cycle.qualifierDirectQualified!.UEFA!.length);
    expect(uefaPlayoff.length).toBe(0);

    // AFC completed: ONLY the AFC 4th-round play-off winner shows 'playoff' in Round 2 (not the loser)
    const afcR2Statuses = getQualifierDetailedStatuses(state, s2, 'competition:wcq-afc', 2);
    const afcPlayoff = [...afcR2Statuses.entries()].filter(([, d]) => d.wcStatus === 'playoff').map(([id]) => id);
    expect(afcPlayoff).toEqual([cycle.qualifierPlayoffCandidate!.AFC]);
  });

  it('selects top 2 non-hosts per group in OFC Round 1 preview and excludes promoted group winners in AFC Best runners-up', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('host-edge-2027'));
    advancePreliminaryWeek(state, season, 'host-edge-2027-prelim');
    const cycle = state.internationalCycle!;

    // Force OFC Group A's 1st-place team to be the World Cup host, and make Group B's 3rd-place team have higher points than Group A's 3rd-place team
    const ofcStandings = season.standings['competition:wcq-ofc']!;
    const groupA = ofcStandings.filter((r) => r.group === 'A');
    const groupB = ofcStandings.filter((r) => r.group === 'B');
    const ofcHost = groupA[0].clubId;
    cycle.worldCupHostId = ofcHost;
    cycle.worldCupHostIds = [ofcHost];

    groupA.forEach((r, i) => { r.played = 4; r.points = 12 - i * 3; }); // 12 (host), 9, 6, 3...
    groupB.forEach((r, i) => { r.played = 4; r.points = 12 - i * 2; }); // 12, 10, 8 (higher than A's 6!), 6...

    const ofcStatuses = getQualifierDetailedStatuses(state, season, 'competition:wcq-ofc', 1);
    const advancing = [...ofcStatuses.entries()].filter(([, d]) => d.wcStatus === 'round2').map(([id]) => id);
    // Must be A[1], A[2] (top 2 non-hosts of A) and B[0], B[1] (top 2 of B) — NOT B[2]!
    expect(advancing).toContain(groupA[1].clubId);
    expect(advancing).toContain(groupA[2].clubId);
    expect(advancing).toContain(groupB[0].clubId);
    expect(advancing).toContain(groupB[1].clubId);
    expect(advancing).not.toContain(groupB[2].clubId);

    // Force AFC Group A's 1st-place team to be the World Cup host -> Group A's 2nd-place team is promoted to group winner
    const afcStandings = season.standings['competition:wcq-afc']!;
    const afcGroupA = afcStandings.filter((r) => r.group === 'A');
    const afcHost = afcGroupA[0].clubId;
    const afcPromotedRunner = afcGroupA[1].clubId;
    cycle.worldCupHostId = afcHost;
    cycle.worldCupHostIds = [afcHost];
    afcGroupA.forEach((r, i) => { r.played = 4; r.points = 12 - i * 2; });

    const afcSpec = getWcqBestRankedSpec(state, 'competition:wcq-afc', 1);
    expect(afcSpec).not.toBeNull();
    expect(afcSpec!.excludedTeamIds.has(afcHost)).toBe(true);
    expect(afcSpec!.excludedTeamIds.has(afcPromotedRunner)).toBe(true);
  });

  it('uses 10 groups for full-cycle CAF and UEFA (54 teams) so CAF sends 10 group winners and UEFA runs 3 play-off paths', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('ten-groups-2027'));
    advancePreliminaryWeek(state, season, 'ten-groups-2027-prelim');

    const cycle = state.internationalCycle!;
    const cafGroups = cycle.qualifierRound1Groups?.['competition:wcq-caf'] ?? {};
    const uefaGroups = cycle.qualifierRound1Groups?.['competition:wcq-uefa'] ?? {};
    expect(Object.keys(cafGroups)).toHaveLength(10);
    expect(Object.keys(uefaGroups)).toHaveLength(10);

    // Pure WCQ: no continental cup best-3rd tables in UEFA/CAF; CAF targets Round 3 winners (tier 0), UEFA targets R2 play-offs (tier 1) or R1 winners (tier 0)
    expect(getWcqBestRankedSpecs(state, 'competition:wcq-caf', 1).every((s) => s.tierIndex !== 2)).toBe(true);
    expect(getWcqBestRankedSpecs(state, 'competition:wcq-uefa', 1).every((s) => s.tierIndex !== 2)).toBe(true);
  });

  it('provides a Best group winners spec in compressed 2025/26 mode when groups exceed total WC slots', () => {
    const state = makeQualifiersState(2025);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('compressed-winners-2025'));
    advancePreliminaryWeek(state, season, 'compressed-winners-2025-prelim');

    const afcSpec = getWcqBestRankedSpec(state, 'competition:wcq-afc', 1);
    expect(afcSpec).not.toBeNull();
    expect(afcSpec!.tierIndex).toBe(0);
    expect(afcSpec!.title).toMatch(/best group winners/i);
    expect(afcSpec!.qualifyingCount).toBeLessThanOrEqual(4);

    const ofcSpec = getWcqBestRankedSpec(state, 'competition:wcq-ofc', 1);
    expect(ofcSpec).not.toBeNull();
    expect(ofcSpec!.tierIndex).toBe(0);
    expect(ofcSpec!.qualifyingCount).toBe(2);
    expect(ofcSpec!.qualificationLabel).toBe('Final');
  });

  it('draws randomized pot-seeded WCQ Round 1 groups across different world seeds while staying deterministic per seed', () => {
    const build = (seed: string) => {
      const state = makeQualifiersState(2027);
      state.seed = seed;
      for (const nt of Object.values(state.nationalTeams!)) {
        if (nt.tier === 'senior') nt.active = true;
      }
      initializeWorldCupQualifiersForSeason(state, state.seasons[0], createRng(seed));
      advancePreliminaryWeek(state, state.seasons[0], `${seed}-prelim`);
      return state.internationalCycle!.qualifierRound1Groups!;
    };

    const drawA1 = build('world-seed-alpha');
    const drawA2 = build('world-seed-alpha');
    const drawB = build('world-seed-beta');

    // Same seed is 100% deterministic
    expect(drawA1).toEqual(drawA2);

    // Different world seeds produce different group draws across AFC, UEFA, CAF, CONCACAF
    for (const compId of [
      'competition:wcq-afc',
      'competition:wcq-uefa',
      'competition:wcq-caf',
      'competition:wcq-concacaf',
    ]) {
      const groupsA = Object.values(drawA1[compId]).map((g) => [...g].sort().join(',')).sort();
      const groupsB = Object.values(drawB[compId]).map((g) => [...g].sort().join(',')).sort();
      expect(groupsA, compId).not.toEqual(groupsB);
    }

    // Pot 1 top seeds in AFC (top 8 ranked teams) are always placed into 8 distinct groups
    const afcGroups = Object.values(drawA1['competition:wcq-afc']);
    expect(afcGroups).toHaveLength(8);
    const stateCheck = makeQualifiersState(2027);
    const top8Afc = Object.values(stateCheck.nationalTeams!)
      .filter((t) => t.tier === 'senior' && stateCheck.countries[t.countryId]?.confederation === 'AFC')
      .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id))
      .slice(0, 8)
      .map((t) => t.id);
    for (const group of afcGroups) {
      const pot1InGroup = group.filter((id) => top8Afc.includes(id));
      expect(pot1InGroup).toHaveLength(1);
    }
  });

  it('provides Round 1 Group Leaders comparison tables for every multi-group confederation in full and compressed cycles', () => {
    // Full 2030 cycle
    const full = makeQualifiersState(2027);
    for (const nt of Object.values(full.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    initializeWorldCupQualifiersForSeason(full, full.seasons[0], createRng('leaders-full-2027'));
    advancePreliminaryWeek(full, full.seasons[0], 'leaders-full-2027-prelim');

    for (const conf of ['UEFA', 'CAF', 'AFC', 'CONCACAF', 'OFC'] as const) {
      const compId = WCQ_COMPETITION_BY_CONFEDERATION[conf];
      const specs = getWcqBestRankedSpecs(full, compId, 1);
      expect(specs.length, `${conf} specs`).toBeGreaterThanOrEqual(1);
      expect(specs[0].tierIndex, `${conf} leaders table first`).toBe(0);
    }

    // OFC 2030 Round 2 (2x4) must advance both group winners to Round 3 Semi-finals
    const ofcSpecs = getWcqBestRankedSpecs(full, 'competition:wcq-ofc', 1);
    expect(ofcSpecs[0].qualifyingCount).toBe(2);
    expect(ofcSpecs[0].qualificationLabel).toBe('Round 3');
    expect(ofcSpecs[0].playoffCount ?? 0).toBe(0);

    // UEFA 2030 Round 1 exposes pure WCQ tables: Group Leaders (WC direct) and Best Runners-up (Play-offs) — no Euro table
    const uefaSpecs = getWcqBestRankedSpecs(full, 'competition:wcq-uefa', 1);
    expect(uefaSpecs.map((s) => s.tierIndex)).toEqual([0, 1]);
    expect(uefaSpecs[0].qualificationLabel).toBe('Qualified');
    // CONCACAF 2030 Round 1 exposes only Group Leaders (Round 2 Play-offs) — no Gold Cup table
    const concSpecs = getWcqBestRankedSpecs(full, 'competition:wcq-concacaf', 1);
    expect(concSpecs.map((s) => s.tierIndex)).toEqual([0]);

    // Compressed 2025/26 cycle distinguishes direct Qualified vs Play-off slots on Group Leaders table
    const compressed = makeQualifiersState(2025);
    for (const nt of Object.values(compressed.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    // This scenario presets France as host below; deactivate the fixed 2026
    // co-hosts so the getter falls back to that preset.
    compressed.nationalTeams!['nt:senior:country:nzl'].active = false;
    compressed.nationalTeams!['nt:senior:country:aus'].active = false;
    initializeWorldCupQualifiersForSeason(compressed, compressed.seasons[0], createRng('leaders-comp-2025'));
    advancePreliminaryWeek(compressed, compressed.seasons[0], 'leaders-comp-2025-prelim');
    compressed.internationalCycle!.worldCupHostId = 'nt:senior:country:fra';
    compressed.internationalCycle!.worldCupHostIds = ['nt:senior:country:fra'];

    const afcCompSpecs = getWcqBestRankedSpecs(compressed, 'competition:wcq-afc', 1);
    expect(afcCompSpecs[0].tierIndex).toBe(0);
    expect(afcCompSpecs[0].qualifyingCount).toBe(4);
    expect(afcCompSpecs[0].playoffCount).toBe(1);
    expect(afcCompSpecs[0].qualificationLabel).toBe('Qualified');

    // UEFA compressed (10 groups, 13 direct): Group Leaders (10 direct) + Best Runners-up (3 direct)
    const uefaCompSpecs = getWcqBestRankedSpecs(compressed, 'competition:wcq-uefa', 1);
    expect(uefaCompSpecs.map((s) => s.tierIndex)).toEqual([0, 1]);
    expect(uefaCompSpecs[0].qualifyingCount).toBe(9);
    expect(uefaCompSpecs[1].qualifyingCount).toBe(4);

    // CONMEBOL compressed is a single 10-team league table (no cross-group comparison table needed)
    const conmebolCompSpecs = getWcqBestRankedSpecs(compressed, 'competition:wcq-conmebol', 1);
    expect(conmebolCompSpecs).toEqual([]);
  });

  it('includes top UEFA Nations League group winners outside top 2 in 2022-style UEFA Round 2 play-offs', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }

    // Seed a completed 2026-27 UEFA Nations League season before 2027-28 WCQ
    const nlSeason = makeQualifiersState(2026).seasons[0];
    nlSeason.continentalStages['competition:uefa-nations-league'] = 'complete';
    state.seasons.unshift(nlSeason);

    const wcqSeasons = [state.seasons[1], appendSeason(state, 2028)];
    for (const season of wcqSeasons) {
      state.currentSeasonId = season.id;
      initializeWorldCupQualifiersForSeason(state, season, createRng(`uefa-nl-${season.year}`));
    }

    // Pick two UEFA teams that are 4th/5th in their groups and crown them League A Nations League group winners
    const uefaGroups = state.internationalCycle!.qualifierRound1Groups!['competition:wcq-uefa'];
    const nlWinner1 = uefaGroups.A[uefaGroups.A.length - 1];
    const nlWinner2 = uefaGroups.B[uefaGroups.B.length - 1];
    nlSeason.standings['competition:uefa-nations-league'] = [
      makeStanding({ competitionId: 'competition:uefa-nations-league', clubId: nlWinner1, group: 'A1', played: 6, points: 18, goalsFor: 15, goalsAgainst: 2 }),
      makeStanding({ competitionId: 'competition:uefa-nations-league', clubId: nlWinner2, group: 'A2', played: 6, points: 16, goalsFor: 12, goalsAgainst: 3 }),
    ];

    // Force deterministic Round 1 standings so top 2 in each group are indices 0 & 1 (not nlWinner1/2)
    const s1 = wcqSeasons[1];
    state.currentSeasonId = s1.id;
    const hostSet = new Set(getWorldCupHostIds(state));
    // Ensure UEFA is non-host so all 13 direct slots = 10 group winners + 3 play-off paths (12 teams)
    if (hostSet.has(nlWinner1) || hostSet.has(nlWinner2) || Object.values(uefaGroups).flat().some((id) => hostSet.has(id))) {
      state.internationalCycle!.worldCupHostId = 'nt:senior:country:bra';
      state.internationalCycle!.worldCupHostIds = ['nt:senior:country:bra'];
    }
    const r1Rows = s1.standings['competition:wcq-uefa']!;
    for (const [groupName, members] of Object.entries(uefaGroups)) {
      const expectedMatches = 2 * (members.length - 1);
      members.forEach((teamId, idx) => {
        const row = r1Rows.find((r) => r.clubId === teamId && r.group === groupName)!;
        row.played = expectedMatches;
        row.points = (members.length - idx) * 3;
        row.goalsFor = (members.length - idx) * 2;
        row.goalsAgainst = idx;
      });
    }
    for (const season of wcqSeasons) {
      for (const f of season.fixtures) {
        if (f.competitionId === 'competition:wcq-uefa') f.status = 'completed';
      }
    }

    advanceWorldCupQualifiers(state, s1, 4, createRng('uefa-nl-adv'));

    const sfFixtures = s1.fixtures.filter(
      (f) => f.competitionId === 'competition:wcq-uefa' && f.wcqRound === 2 && f.stage === 'semi_final',
    );
    expect(sfFixtures).toHaveLength(6);
    const playoffTeams = new Set(sfFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));
    expect(playoffTeams.size).toBe(12);
    expect(playoffTeams.has(nlWinner1)).toBe(true);
    expect(playoffTeams.has(nlWinner2)).toBe(true);
  });

  it('normalizes 6-team vs 5-team groups on the UEFA Round 2 season-rollover path', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: 'nt:senior:country:bra',
      worldCupHostIds: ['nt:senior:country:bra'],
      lastHostConfederationIndex: 1,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierStage: { 'competition:wcq-uefa': 'round2' },
      qualifierRound1Groups: {},
      qualifierRound1Standings: {},
      qualifierRound2Groups: {},
      qualifierRound2Standings: {},
      qualifierDirectQualified: {},
      qualifierPlayoffCandidate: {},
      continentalQualifiers: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    const uefaTeams = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'UEFA')
      .map((t) => t.id);
    // Group A (6 teams), Group B (5 teams); 1 path needed (direct=2, directFromR1=1 -> 4 playoff teams)
    const groupA = uefaTeams.slice(0, 6);
    const groupB = uefaTeams.slice(6, 11);
    // Group A 3rd (groupA[2]) has 14 raw pts, but 6 of those came against 6th-place groupA[5] -> 8 normalized pts.
    // Group B 3rd (groupB[2]) has 10 pts in 5-team group -> 10 normalized pts (MUST beat groupA[2]!).
    const r1Standings = [
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupA[0], group: 'A', played: 10, points: 24 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupA[1], group: 'A', played: 10, points: 18 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupA[2], group: 'A', played: 10, points: 14 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupA[3], group: 'A', played: 10, points: 9 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupA[4], group: 'A', played: 10, points: 6 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupA[5], group: 'A', played: 10, points: 0 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupB[0], group: 'B', played: 8, points: 20 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupB[1], group: 'B', played: 8, points: 15 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupB[2], group: 'B', played: 8, points: 10 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupB[3], group: 'B', played: 8, points: 6 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupB[4], group: 'B', played: 8, points: 2 }),
    ];
    state.internationalCycle.qualifierRound1Groups!['competition:wcq-uefa'] = { A: groupA, B: groupB };
    state.internationalCycle.qualifierGroups['competition:wcq-uefa'] = { A: groupA, B: groupB };
    state.internationalCycle.qualifierRound1Standings!['competition:wcq-uefa'] = r1Standings;
    // Direct = 13 -> set 12 already locked so remainingDirect = 1 (4 playoff teams: A2, B2, and top 2 of {B3(10), A3(8), A4(9)})
    // Even simpler: lock A1, B1 + 10 dummy UEFA teams so remainingDirect = 1 (4 playoff slots -> A2, B2, B3, and A3/A4)
    state.internationalCycle.qualifierDirectQualified!.UEFA = [groupA[0], groupB[0], ...uefaTeams.slice(11, 21)];

    const season = state.seasons[0];
    // Add Group A fixtures where groupA[2] scored 6 pts vs minnow groupA[5], only 8 pts vs top 5; groupA[3] got 9 pts vs top 5
    const mkFix = (id: string, h: string, a: string, hs: number, as: number) => ({
      id, seasonId: season.id, competitionId: 'competition:wcq-uefa', week: 4, round: 1, date: '2027-09-04',
      homeClubId: h, awayClubId: a, status: 'completed' as const, homeScore: hs, awayScore: as,
      matchId: `m:${id}`, stage: 'group_stage' as const, leg: null, group: 'A', wcqRound: 1 as const,
      isInternational: true, isNeutralVenue: false,
    });
    season.fixtures.push(
      // groupA[2] vs top-5: 2W 2D = 8 pts (plus 2 wins vs groupA[5] = 14 raw)
      mkFix('f1', groupA[2], groupA[4], 1, 0),
      mkFix('f2', groupA[4], groupA[2], 0, 1),
      mkFix('f3', groupA[2], groupA[3], 1, 1),
      mkFix('f4', groupA[3], groupA[2], 1, 1),
      mkFix('f5', groupA[2], groupA[5], 5, 0),
      mkFix('f6', groupA[5], groupA[2], 0, 5),
      // groupA[1] vs top-5: 12 pts
      mkFix('f7', groupA[1], groupA[4], 2, 0),
      mkFix('f8', groupA[4], groupA[1], 0, 2),
      mkFix('f9', groupA[1], groupA[3], 2, 0),
      mkFix('f10', groupA[3], groupA[1], 0, 2),
    );
    // Lock 12 teams so remainingDirect = 1 (4 playoff slots -> A2, B2, B3, A3); with 3 slots needed? No, 1 path = 4 teams:
    // Let's compare the #3 seed (pot3) vs #4 seed (pot4): with normalization B3 (10 pts) > A3 (8 pts), so B3 is pool[2] and A3 is pool[3].
    // Wait: let's lock 12 teams AND make groupA[3] have 9 pts vs top-5 so groupA[3] finishes 4th in group A (tier 3) while A3 is tier 2.
    // Even clearer: put groupA[2] (8 normalized) vs groupB[2] (10 normalized) and make ONLY 3 spots? No, buildUefaPlayoffPairs needs 4 teams!
    // Put 3 groups (A=6 teams, B=5 teams, C=5 teams), lock A1,B1,C1 + 9 others -> 1 path (4 teams): A2, B2, C2 + ONE 3rd-place team!
    const groupC = uefaTeams.slice(21, 26);
    state.internationalCycle.qualifierRound1Groups!['competition:wcq-uefa'] = { A: groupA, B: groupB, C: groupC };
    state.internationalCycle.qualifierGroups['competition:wcq-uefa'] = { A: groupA, B: groupB, C: groupC };
    state.internationalCycle.qualifierRound1Standings!['competition:wcq-uefa'] = [
      ...r1Standings,
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupC[0], group: 'C', played: 8, points: 20 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupC[1], group: 'C', played: 8, points: 15 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupC[2], group: 'C', played: 8, points: 7 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupC[3], group: 'C', played: 8, points: 4 }),
      makeStanding({ competitionId: 'competition:wcq-uefa', clubId: groupC[4], group: 'C', played: 8, points: 1 }),
    ];
    state.internationalCycle.qualifierDirectQualified!.UEFA = [groupA[0], groupB[0], groupC[0], ...uefaTeams.slice(11, 20)];

    advanceWorldCupQualifiers(state, season, 0, createRng('uefa-rollover-norm'));

    const sfFixtures = season.fixtures.filter(
      (f) => f.competitionId === 'competition:wcq-uefa' && f.wcqRound === 2 && f.stage === 'semi_final',
    );
    const playoffTeams = new Set(sfFixtures.flatMap((f) => [f.homeClubId, f.awayClubId]));
    // Normalized 3rd-place: B3 (10 pts) > A3 (8 pts after dropping 6th place) > C3 (7 pts) -> B3 MUST be picked, NOT A3!
    expect(playoffTeams.has(groupB[2])).toBe(true);
    expect(playoffTeams.has(groupA[2])).toBe(false);
  });

  it('does not falsely confirm Group A winner in getConfirmedQualifierTeams when direct slots are fewer than groups', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const uefaTeams = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'UEFA')
      .map((t) => t.id);
    // 10 groups, but force 5 UEFA hosts -> directSlots = 13 - 4 = 9 < 10 groups!
    const hosts = uefaTeams.slice(0, 5);
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: hosts[0],
      worldCupHostIds: hosts,
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierStage: { 'competition:wcq-uefa': 'round1' },
      qualifierRound1Groups: {},
      qualifierRound1Standings: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    const groups: Record<string, string[]> = {};
    const standings: ReturnType<typeof makeStanding>[] = [];
    for (let g = 0; g < 10; g += 1) {
      const letter = String.fromCharCode(65 + g);
      const members = uefaTeams.slice(5 + g * 5, 5 + (g + 1) * 5);
      groups[letter] = members;
      // Group A leader clinched Group A with only 12 pts (all 8 played), while Groups B..J leaders have 24 pts!
      members.forEach((id, idx) => {
        const pts = g === 0 ? (idx === 0 ? 12 : 3) : (idx === 0 ? 24 : 3);
        standings.push(makeStanding({ competitionId: 'competition:wcq-uefa', clubId: id, group: letter, played: 8, points: pts }));
      });
    }
    state.internationalCycle.qualifierGroups['competition:wcq-uefa'] = groups;
    state.internationalCycle.qualifierRound1Groups!['competition:wcq-uefa'] = groups;
    state.seasons[0].standings['competition:wcq-uefa'] = standings;

    const confirmed = getConfirmedQualifierTeams(state, state.seasons[0], 'UEFA');
    // Group A's winner has the LOWEST points (12) of all 10 group winners -> MUST NOT be confirmed among top 9!
    expect(confirmed).not.toContain(groups.A[0]);
  });

  it('keeps total World Cup berths strictly at 32 for cross-confederation co-hosts', () => {
    const confs: Confederation[] = ['UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC'];
    const totalBerths = (counts: Map<Confederation, number>, primaryHostConf?: Confederation) => {
      const hostTotal = [...counts.values()].reduce((a, b) => a + b, 0);
      const directTotal = confs.reduce(
        (sum, conf) => sum + getConfederationDirectSlots(conf, counts, primaryHostConf),
        0,
      );
      return hostTotal + directTotal + 2; // 2 intercontinental playoff winners
    };

    // ESP + POR + MAR on CAF turn -> CAF keeps 5, UEFA drops 13 -> 11
    const iberiaMaghreb = new Map<Confederation, number>([['CAF', 1], ['UEFA', 2]]);
    expect(getConfederationDirectSlots('CAF', iberiaMaghreb, 'CAF')).toBe(5);
    expect(getConfederationDirectSlots('UEFA', iberiaMaghreb, 'CAF')).toBe(11);
    expect(totalBerths(iberiaMaghreb, 'CAF')).toBe(32);

    // ESP + POR + MAR on UEFA turn -> UEFA drops 13 -> 12, CAF drops 5 -> 4
    expect(getConfederationDirectSlots('UEFA', iberiaMaghreb, 'UEFA')).toBe(12);
    expect(getConfederationDirectSlots('CAF', iberiaMaghreb, 'UEFA')).toBe(4);
    expect(totalBerths(iberiaMaghreb, 'UEFA')).toBe(32);

    // AUS + NZL -> OFC stays 0 (base berth), AFC drops 4 -> 3 regardless of primaryHostConf
    const transTasman = new Map<Confederation, number>([['OFC', 1], ['AFC', 1]]);
    expect(getConfederationDirectSlots('OFC', transTasman, 'OFC')).toBe(0);
    expect(getConfederationDirectSlots('AFC', transTasman, 'OFC')).toBe(3);
    expect(totalBerths(transTasman, 'OFC')).toBe(32);
    expect(getConfederationDirectSlots('OFC', transTasman, 'AFC')).toBe(0);
    expect(getConfederationDirectSlots('AFC', transTasman, 'AFC')).toBe(3);
    expect(totalBerths(transTasman, 'AFC')).toBe(32);
  });

  it('selects criteria-eligible World Cup hosts with real clubs, stays outside UEFA on fresh saves, and rotates cycles', () => {
    const state = makeQualifiersState(2025);
    state.clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }

    const wcSpec = getHostingRequirementSpec('competition:fifa-world-cup');
    // Fresh save must have NO UEFA host at all
    initializeWorldCupQualifiersForSeason(state, state.seasons[0], createRng('real-wc-fresh'));
    const firstHosts = getWorldCupHostIds(state);
    expect(firstHosts.length).toBeGreaterThanOrEqual(1);
    expect(firstHosts.length).toBeLessThanOrEqual(4);
    for (const hid of firstHosts) {
      expect(state.countries[state.nationalTeams![hid].countryId].confederation).not.toBe('UEFA');
    }
    expect(
      evaluateBidEligibility(
        state,
        firstHosts.map((id) => state.nationalTeams![id].countryId),
        wcSpec,
        { competitionId: 'competition:fifa-world-cup' },
      ).eligible,
    ).toBe(true);

    // Simulate 5 subsequent World Cup cycles and verify criteria + no immediate host repeat
    let prevHosts = new Set(firstHosts);
    for (let cycleIdx = 1; cycleIdx <= 5; cycleIdx += 1) {
      const wcYear = 2026 + cycleIdx * 4;
      state.seasons.push({
        ...state.seasons[0],
        id: `${wcYear - 5}-${String(wcYear - 4).slice(-2)}`,
        year: wcYear - 5,
        tournamentHosts: { 'competition:fifa-world-cup': [...prevHosts] },
      });
      const nextHosts = selectWorldCupHosts(state, wcYear, createRng(`real-wc-cycle-${cycleIdx}`));
      expect(nextHosts.length).toBeGreaterThanOrEqual(1);
      expect(
        evaluateBidEligibility(
          state,
          nextHosts.map((id) => state.nationalTeams![id].countryId),
          wcSpec,
          { competitionId: 'competition:fifa-world-cup' },
        ).eligible,
      ).toBe(true);
      for (const hid of nextHosts) {
        expect(prevHosts.has(hid), `Cycle ${cycleIdx} repeated previous host ${hid}`).toBe(false);
      }
      prevHosts = new Set(nextHosts);
    }
  });

  it('initializes 2022 preliminary knockouts and Wikipedia group structures for all 211 nations in full 2030 cycle', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    // Fix a non-CONCACAF host (Brazil) to verify exact 0-CONCACAF-host 30-team 6x5 R1 + Top-5 bye
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: 'nt:senior:country:bra',
      worldCupHostIds: ['nt:senior:country:bra'],
      lastHostConfederationIndex: 1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    initializeWorldCupQualifiersForSeason(state, season, createRng('init-2022-full-2030'));
    const cycle = state.internationalCycle!;

    // AFC (46): R1 prelim = 6 two-legged ties (12 fixtures in W4) + 34 byes
    expect(cycle.qualifierStage?.['competition:wcq-afc']).toBe('preliminary');
    const afcPrelim = season.fixtures.filter((f) => f.competitionId === 'competition:wcq-afc' && f.stage === 'preliminary');
    expect(afcPrelim).toHaveLength(12);
    expect(afcPrelim.every((f) => f.week === 4 && f.wcqRound === 1)).toBe(true);
    expect(cycle.qualifierByeTeams?.['competition:wcq-afc']).toHaveLength(34);

    // CAF (54): R1 prelim = 14 two-legged ties (28 fixtures in W4) + 26 byes
    expect(cycle.qualifierStage?.['competition:wcq-caf']).toBe('preliminary');
    const cafPrelim = season.fixtures.filter((f) => f.competitionId === 'competition:wcq-caf' && f.stage === 'preliminary');
    expect(cafPrelim).toHaveLength(28);
    expect(cycle.qualifierByeTeams?.['competition:wcq-caf']).toHaveLength(26);

    // OFC (11): R1 prelim = 3 two-legged ties (6 fixtures in W4) + 5 byes
    expect(cycle.qualifierStage?.['competition:wcq-ofc']).toBe('preliminary');
    const ofcPrelim = season.fixtures.filter((f) => f.competitionId === 'competition:wcq-ofc' && f.stage === 'preliminary');
    expect(ofcPrelim).toHaveLength(6);
    expect(cycle.qualifierByeTeams?.['competition:wcq-ofc']).toHaveLength(5);

    // UEFA (55): 10 groups (5x5 + 5x6)
    expect(cycle.qualifierStage?.['competition:wcq-uefa']).toBe('round1');
    const uefaGroups = cycle.qualifierRound1Groups?.['competition:wcq-uefa'] ?? {};
    expect(Object.keys(uefaGroups)).toHaveLength(10);
    const uefaSizes = Object.values(uefaGroups).map((g) => g.length).sort((a, b) => a - b);
    expect(uefaSizes).toEqual([5, 5, 5, 5, 5, 6, 6, 6, 6, 6]);

    // CONMEBOL (10): 1 group of 10
    expect(cycle.qualifierStage?.['competition:wcq-conmebol']).toBe('round1');
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-conmebol'] ?? {})).toHaveLength(1);
    expect(cycle.qualifierRound1Groups?.['competition:wcq-conmebol']?.A).toHaveLength(10);

    // CONCACAF (35): Top-5 bye + 6 groups of 5 (30 teams), single RR
    expect(cycle.qualifierStage?.['competition:wcq-concacaf']).toBe('round1');
    expect(cycle.qualifierByeTeams?.['competition:wcq-concacaf']).toHaveLength(5);
    const concGroups = cycle.qualifierRound1Groups?.['competition:wcq-concacaf'] ?? {};
    expect(Object.keys(concGroups)).toHaveLength(6);
    expect(Object.values(concGroups).every((g) => g.length === 5)).toBe(true);
  });

  it('excludes CONCACAF co-hosts from full-cycle WCQ so Top-5 non-hosts get Octagonal byes and hosts keep Gold Cup credit', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    const coHosts = ['nt:senior:country:usa', 'nt:senior:country:mex', 'nt:senior:country:can'];
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: coHosts[0],
      worldCupHostIds: coHosts,
      lastHostConfederationIndex: 2,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    initializeWorldCupQualifiersForSeason(state, season, createRng('concacaf-3-hosts-2030'));
    const cycle = state.internationalCycle!;
    const byes = cycle.qualifierByeTeams?.['competition:wcq-concacaf'] ?? [];
    const r1Teams = Object.values(cycle.qualifierRound1Groups?.['competition:wcq-concacaf'] ?? {}).flat();
    expect(byes).toHaveLength(5);
    expect(r1Teams).toHaveLength(27);
    for (const host of coHosts) {
      expect(byes).not.toContain(host);
      expect(r1Teams).not.toContain(host);
    }
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-concacaf'] ?? {})).toHaveLength(6);
  });

  it('uses Wikipedia 2022 group layouts and preliminary rounds even in compressed 2025/26 inaugural season', () => {
    const state = makeQualifiersState(2025);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('compressed-wiki-2025'));
    const cycle = state.internationalCycle!;

    // UEFA: 10 groups (5x5 + 5x6), single RR (5 matchdays)
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-uefa'] ?? {})).toHaveLength(10);
    // CONMEBOL: 1 group of 10, 6 matchdays (30 fixtures across W4, W8, W14)
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-conmebol'] ?? {})).toHaveLength(1);
    expect(cycle.qualifierRound1Groups?.['competition:wcq-conmebol']?.A).toHaveLength(10);
    const conmebolFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:wcq-conmebol');
    expect(conmebolFixtures).toHaveLength(30);
    // CONCACAF: 6 groups (A-F)
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-concacaf'] ?? {})).toHaveLength(6);
    // AFC, CAF, OFC start in R1 preliminary knockouts (6, 14, 3 two-legged ties)
    expect(cycle.qualifierStage?.['competition:wcq-afc']).toBe('preliminary');
    expect(cycle.qualifierStage?.['competition:wcq-caf']).toBe('preliminary');
    expect(cycle.qualifierStage?.['competition:wcq-ofc']).toBe('preliminary');
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:wcq-afc' && f.stage === 'preliminary')).toHaveLength(12);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:wcq-caf' && f.stage === 'preliminary')).toHaveLength(28);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:wcq-ofc' && f.stage === 'preliminary')).toHaveLength(6);
  });

  it('guarantees exactly 32 total World Cup berths for every 1-4 co-host configuration including multi-OFC overflow', () => {
    const confs: Confederation[] = ['UEFA', 'CONMEBOL', 'CONCACAF', 'CAF', 'AFC', 'OFC'];
    const totalBerths = (counts: Map<Confederation, number>, primaryHostConf?: Confederation) => {
      const hostTotal = [...counts.values()].reduce((a, b) => a + b, 0);
      const directTotal = confs.reduce(
        (sum, conf) => sum + getConfederationDirectSlots(conf, counts, primaryHostConf),
        0,
      );
      return hostTotal + directTotal + 2;
    };

    // 4 co-hosts in CONCACAF (direct drops 3 -> 0)
    const fourConcacaf = new Map<Confederation, number>([['CONCACAF', 4]]);
    expect(getConfederationDirectSlots('CONCACAF', fourConcacaf, 'CONCACAF')).toBe(0);
    expect(totalBerths(fourConcacaf, 'CONCACAF')).toBe(32);

    // 4 co-hosts in AFC (direct drops 4 -> 1)
    const fourAfc = new Map<Confederation, number>([['AFC', 4]]);
    expect(getConfederationDirectSlots('AFC', fourAfc, 'AFC')).toBe(1);
    expect(totalBerths(fourAfc, 'AFC')).toBe(32);

    // 2 co-hosts in OFC (direct is 0 -> overflow deducted from UEFA so total stays 32)
    const twoOfc = new Map<Confederation, number>([['OFC', 2]]);
    expect(getConfederationDirectSlots('OFC', twoOfc, 'OFC')).toBe(0);
    expect(getConfederationDirectSlots('UEFA', twoOfc, 'OFC')).toBe(12);
    expect(totalBerths(twoOfc, 'OFC')).toBe(32);
  });

  it('completes the full 2022 multi-round 2030 cycle across all 6 confederations (211 nations) with 32 unique WC finalists', () => {
    const state = makeQualifiersState(2027);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: 'nt:senior:country:bra',
      worldCupHostIds: ['nt:senior:country:bra'],
      lastHostConfederationIndex: 1,
      qualifierStandings: {},
      qualifierGroups: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };

    const seasons = [state.seasons[0], appendSeason(state, 2028), appendSeason(state, 2029)];
    const simWeeks = WCQ_SIM_WEEKS;

    const simulateWcqWeek = (season: Season, week: number) => {
      for (const f of season.fixtures) {
        if (f.week !== week || !f.competitionId.startsWith('competition:wcq-') || f.status === 'completed') continue;
        f.status = 'completed';
        // Give leg 1 and leg 2 non-tied aggregate (2-1, 1-1 => leg1 home wins 3-2)
        const homeGoals = f.leg === 2 ? 1 : 2;
        const awayGoals = 1;
        f.homeScore = homeGoals;
        f.awayScore = awayGoals;
        f.matchId = `match:${f.id}`;
        season.matches[f.matchId] = makeMatch({
          id: f.matchId,
          fixtureId: f.id,
          competitionId: f.competitionId,
          week: f.week,
          date: f.date,
          homeClubId: f.homeClubId,
          awayClubId: f.awayClubId,
          homeScore: homeGoals,
          awayScore: awayGoals,
        });
        if (f.stage === 'group_stage') {
          const rows = season.standings[f.competitionId] ?? [];
          for (const row of rows) {
            if (row.clubId === f.homeClubId) {
              row.played += 1;
              row.goalsFor += homeGoals;
              row.goalsAgainst += awayGoals;
              if (homeGoals > awayGoals) { row.won += 1; row.points += 3; }
              else if (homeGoals === awayGoals) { row.drawn += 1; row.points += 1; }
              else { row.lost += 1; }
            } else if (row.clubId === f.awayClubId) {
              row.played += 1;
              row.goalsFor += awayGoals;
              row.goalsAgainst += homeGoals;
              if (awayGoals > homeGoals) { row.won += 1; row.points += 3; }
              else if (awayGoals === homeGoals) { row.drawn += 1; row.points += 1; }
              else { row.lost += 1; }
            }
          }
        }
      }
      advanceWorldCupQualifiers(state, season, week, createRng(`adv-2030:${season.year}:w${week}`));
    };

    for (const season of seasons) {
      state.currentSeasonId = season.id;
      initializeWorldCupQualifiersForSeason(state, season, createRng(`init-2030:${season.year}`));
      for (const week of simWeeks) {
        if (season.year === 2029 && week === 25) {
          expect(areConfederationQualifiersComplete(state, season)).toBe(true);
          scheduleIntercontinentalPlayoffs(state, season, 25, createRng('ic-po-2030'));
        }
        simulateWcqWeek(season, week);
      }
    }

    const cycle = state.internationalCycle!;
    // AFC: R2 = 8 groups of 5, R3 = 2 groups of 6, R4 single-leg playoff played in 2029 W23
    const afcR2Groups = cycle.qualifierRound1Groups?.['competition:wcq-afc'] ?? {};
    expect(Object.keys(afcR2Groups)).toHaveLength(8);
    expect(Object.values(afcR2Groups).every((g) => g.length === 5)).toBe(true);
    const afcR3Groups = cycle.qualifierRound2Groups?.['competition:wcq-afc'] ?? {};
    expect(Object.keys(afcR3Groups)).toHaveLength(2);
    expect(Object.values(afcR3Groups).every((g) => g.length === 6)).toBe(true);
    // With six break windows per season the AFC R3 group stage can finish in
    // 2028, so the R4 decider is scheduled at the next break (2028 W31)
    // instead of the WC-summer pre-playoff week.
    const afcR4 = seasons.flatMap((s) => s.fixtures.filter((f) => f.competitionId === 'competition:wcq-afc' && f.stage === 'playoff'));
    expect(afcR4).toHaveLength(1);
    expect(afcR4[0].week).toBe(31);

    // CAF: R2 = 10 groups of 4, R3 = 5 two-legged ties -> 5 direct
    const cafR2Groups = cycle.qualifierRound1Groups?.['competition:wcq-caf'] ?? {};
    expect(Object.keys(cafR2Groups)).toHaveLength(10);
    expect(Object.values(cafR2Groups).every((g) => g.length === 4)).toBe(true);
    expect(cycle.qualifierDirectQualified?.CAF).toHaveLength(5);

    // CONCACAF: R1 = 6 groups of 5 -> R2 = 3 two-legged ties (6 fixtures) -> R3 Octagonal = 1 group of 8
    const concR2Ties = seasons.flatMap((s) =>
      s.fixtures.filter((f) => f.competitionId === 'competition:wcq-concacaf' && f.stage === 'playoff'),
    );
    expect(concR2Ties).toHaveLength(6);
    const concOct = cycle.qualifierRound2Groups?.['competition:wcq-concacaf'] ?? {};
    expect(Object.keys(concOct)).toEqual(['A']);
    expect(concOct.A).toHaveLength(8);
    expect(cycle.qualifierDirectQualified?.CONCACAF).toHaveLength(3);
    expect(cycle.qualifierPlayoffCandidate?.CONCACAF).toBeDefined();

    // OFC: R2 = 2 groups of 4 -> R3 SF + Final -> 1 playoff candidate
    const ofcR2Groups = cycle.qualifierRound1Groups?.['competition:wcq-ofc'] ?? {};
    expect(Object.keys(ofcR2Groups)).toHaveLength(2);
    expect(Object.values(ofcR2Groups).every((g) => g.length === 4)).toBe(true);
    expect(cycle.qualifierPlayoffCandidate?.OFC).toBeDefined();

    // UEFA: 13 direct qualifiers; CONMEBOL: 4 direct + 1 PO
    expect(cycle.qualifierDirectQualified?.UEFA).toHaveLength(13);
    expect(cycle.qualifierDirectQualified?.CONMEBOL).toHaveLength(4);
    expect(cycle.qualifierPlayoffCandidate?.CONMEBOL).toBeDefined();

    // Final World Cup field: exactly 32 unique active nations
    recordIntercontinentalPlayoffWinners(state, seasons[2]);
    const qualified = resolveWorldCupQualifiedTeams(state, seasons[2], 32);
    expect(qualified).toHaveLength(32);
    expect(new Set(qualified).size).toBe(32);
    expect(cycle.wcqCycleSnapshots?.['2030']).toBeDefined();
  });

  it('completes compressed 2025/26 with Wikipedia group formats (AFC 8x5, CAF 10x4 + R3, OFC 2x4 + Final) and 32 WC teams', () => {
    const state = makeQualifiersState(2025);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('comp-2025-full'));

    for (const week of WCQ_SIM_WEEKS) {
      if (week === 25) {
        expect(areConfederationQualifiersComplete(state, season)).toBe(true);
        scheduleIntercontinentalPlayoffs(state, season, 25, createRng('ic-po-2026'));
      }
      for (const f of season.fixtures) {
        if (f.week !== week || !f.competitionId.startsWith('competition:wcq-') || f.status === 'completed') continue;
        f.status = 'completed';
        const homeGoals = f.leg === 2 ? 1 : 2;
        const awayGoals = 1;
        f.homeScore = homeGoals;
        f.awayScore = awayGoals;
        f.matchId = `match:${f.id}`;
        season.matches[f.matchId] = makeMatch({
          id: f.matchId,
          fixtureId: f.id,
          competitionId: f.competitionId,
          week: f.week,
          date: f.date,
          homeClubId: f.homeClubId,
          awayClubId: f.awayClubId,
          homeScore: homeGoals,
          awayScore: awayGoals,
        });
        if (f.stage === 'group_stage') {
          const rows = season.standings[f.competitionId] ?? [];
          for (const row of rows) {
            if (row.clubId === f.homeClubId) {
              row.played += 1; row.goalsFor += homeGoals; row.goalsAgainst += awayGoals;
              if (homeGoals > awayGoals) { row.won += 1; row.points += 3; }
              else if (homeGoals === awayGoals) { row.drawn += 1; row.points += 1; }
              else { row.lost += 1; }
            } else if (row.clubId === f.awayClubId) {
              row.played += 1; row.goalsFor += awayGoals; row.goalsAgainst += homeGoals;
              if (awayGoals > homeGoals) { row.won += 1; row.points += 3; }
              else if (awayGoals === homeGoals) { row.drawn += 1; row.points += 1; }
              else { row.lost += 1; }
            }
          }
        }
      }
      advanceWorldCupQualifiers(state, season, week, createRng(`comp-2025-adv:w${week}`));
    }

    const cycle = state.internationalCycle!;
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-afc'] ?? {})).toHaveLength(8);
    expect(Object.values(cycle.qualifierRound1Groups?.['competition:wcq-afc'] ?? {}).every((g) => g.length === 5)).toBe(true);
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-caf'] ?? {})).toHaveLength(10);
    expect(Object.values(cycle.qualifierRound1Groups?.['competition:wcq-caf'] ?? {}).every((g) => g.length === 4)).toBe(true);
    expect(Object.keys(cycle.qualifierRound1Groups?.['competition:wcq-ofc'] ?? {})).toHaveLength(2);
    expect(Object.values(cycle.qualifierRound1Groups?.['competition:wcq-ofc'] ?? {}).every((g) => g.length === 4)).toBe(true);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:wcq-caf' && f.stage === 'playoff' && f.week === 23).length).toBeGreaterThanOrEqual(4);
    expect(season.fixtures.filter((f) => f.competitionId === 'competition:wcq-ofc' && f.stage === 'final' && f.week === 23)).toHaveLength(1);

    recordIntercontinentalPlayoffWinners(state, season);
    const qualified = resolveWorldCupQualifiedTeams(state, season, 32);
    expect(qualified).toHaveLength(32);
    expect(new Set(qualified).size).toBe(32);
  });

  it('balances 4 AFC co-hosts (direct=1), 3 CAF co-hosts (direct=3), 4 CONCACAF co-hosts (direct=0), and 4 UEFA co-hosts (direct=10) cleanly', () => {
    const runCoHostScenario = (hosts: string[]) => {
      const state = makeQualifiersState(2027);
      for (const nt of Object.values(state.nationalTeams!)) {
        if (nt.tier === 'senior') nt.active = true;
      }
      state.internationalCycle = {
        targetWorldCupYear: 2030,
        worldCupHostId: hosts[0],
        worldCupHostIds: hosts,
        lastHostConfederationIndex: 0,
        qualifierStandings: {},
        qualifierGroups: {},
        playoffParticipants: [],
        playoffWinners: [],
        completedTournaments: {},
      };
      const seasons = [state.seasons[0], appendSeason(state, 2028), appendSeason(state, 2029)];
      for (const season of seasons) {
        state.currentSeasonId = season.id;
        initializeWorldCupQualifiersForSeason(state, season, createRng(`cohost:${hosts.join(',')}:${season.year}`));
        for (const week of WCQ_SIM_WEEKS) {
          if (season.year === 2029 && week === 25) {
            scheduleIntercontinentalPlayoffs(state, season, 25, createRng(`cohost-po:${hosts.join(',')}`));
          }
          for (const f of season.fixtures) {
            if (f.week !== week || !f.competitionId.startsWith('competition:wcq-') || f.status === 'completed') continue;
            f.status = 'completed';
            const hg = f.leg === 2 ? 1 : 2;
            const ag = 1;
            f.homeScore = hg; f.awayScore = ag;
            f.matchId = `match:${f.id}`;
            season.matches[f.matchId] = makeMatch({
              id: f.matchId, fixtureId: f.id, competitionId: f.competitionId,
              week: f.week, date: f.date, homeClubId: f.homeClubId, awayClubId: f.awayClubId,
              homeScore: hg, awayScore: ag,
            });
            if (f.stage === 'group_stage') {
              for (const row of season.standings[f.competitionId] ?? []) {
                if (row.clubId === f.homeClubId) {
                  row.played += 1; row.goalsFor += hg; row.goalsAgainst += ag;
                  if (hg > ag) { row.won += 1; row.points += 3; } else if (hg === ag) { row.drawn += 1; row.points += 1; } else { row.lost += 1; }
                } else if (row.clubId === f.awayClubId) {
                  row.played += 1; row.goalsFor += ag; row.goalsAgainst += hg;
                  if (ag > hg) { row.won += 1; row.points += 3; } else if (ag === hg) { row.drawn += 1; row.points += 1; } else { row.lost += 1; }
                }
              }
            }
          }
          advanceWorldCupQualifiers(state, season, week, createRng(`cohost-adv:${hosts.join(',')}:${season.year}:${week}`));
        }
      }
      recordIntercontinentalPlayoffWinners(state, seasons[2]);
      return { state, finalSeason: seasons[2], qualified: resolveWorldCupQualifiedTeams(state, seasons[2], 32) };
    };

    // 4 AFC hosts (direct = 1): R4 decider between the 2 R3 winners -> winner direct, loser IC PO
    const afc4 = runCoHostScenario([
      'nt:senior:country:jpn', 'nt:senior:country:kor', 'nt:senior:country:aus', 'nt:senior:country:ksa',
    ]);
    expect(afc4.state.internationalCycle!.qualifierDirectQualified?.AFC).toHaveLength(1);
    expect(afc4.state.internationalCycle!.qualifierPlayoffCandidate?.AFC).toBeDefined();
    expect(afc4.state.internationalCycle!.qualifierDirectQualified?.AFC?.[0]).not.toBe(
      afc4.state.internationalCycle!.qualifierPlayoffCandidate?.AFC,
    );
    expect(afc4.qualified).toHaveLength(32);
    expect(new Set(afc4.qualified).size).toBe(32);

    // 3 CAF hosts (direct = 3): 3 two-legged R3 ties -> 3 direct qualifiers
    const caf3 = runCoHostScenario([
      'nt:senior:country:mar', 'nt:senior:country:egy', 'nt:senior:country:tun',
    ]);
    expect(caf3.state.internationalCycle!.qualifierDirectQualified?.CAF).toHaveLength(3);
    expect(caf3.qualified).toHaveLength(32);
    expect(new Set(caf3.qualified).size).toBe(32);

    // 4 CONCACAF hosts (direct = 0): Octagonal still 8 non-hosts, 1st -> IC PO, hosts top Gold Cup list
    const conc4 = runCoHostScenario([
      'nt:senior:country:usa', 'nt:senior:country:mex', 'nt:senior:country:can', 'nt:senior:country:crc',
    ]);
    expect(conc4.state.internationalCycle!.qualifierDirectQualified?.CONCACAF).toHaveLength(0);
    expect(conc4.state.internationalCycle!.qualifierPlayoffCandidate?.CONCACAF).toBeDefined();
    expect(conc4.state.internationalCycle!.qualifierRound2Groups?.['competition:wcq-concacaf']?.A).toHaveLength(8);
    expect(conc4.qualified).toHaveLength(32);
    expect(new Set(conc4.qualified).size).toBe(32);

    // 4 UEFA hosts (direct = 10): 10 R1 winners direct, no R2 play-offs scheduled
    const uefa4 = runCoHostScenario([
      'nt:senior:country:esp', 'nt:senior:country:por', 'nt:senior:country:ita', 'nt:senior:country:fra',
    ]);
    expect(uefa4.state.internationalCycle!.qualifierDirectQualified?.UEFA).toHaveLength(10);
    expect(uefa4.state.seasons.flatMap((s) => s.fixtures).filter(
      (f) => f.competitionId === 'competition:wcq-uefa' && (f.stage === 'semi_final' || f.stage === 'final'),
    )).toHaveLength(0);
    expect(uefa4.qualified).toHaveLength(32);
    expect(new Set(uefa4.qualified).size).toBe(32);
  });

  it('preserves Best Group Winners / Best Runners-Up specs across non-WC off-years (2026/27) and historical seasons', () => {
    const state = makeQualifiersState(2025);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season2025 = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season2025, createRng('snapshot-2025'));
    for (const week of WCQ_SIM_WEEKS) {
      for (const f of season2025.fixtures) {
        if (f.week !== week || !f.competitionId.startsWith('competition:wcq-') || f.status === 'completed') continue;
        f.status = 'completed';
        f.homeScore = f.leg === 2 ? 1 : 2;
        f.awayScore = 1;
        f.matchId = `match:${f.id}`;
        season2025.matches[f.matchId] = makeMatch({
          id: f.matchId, fixtureId: f.id, competitionId: f.competitionId,
          week: f.week, date: f.date, homeClubId: f.homeClubId, awayClubId: f.awayClubId,
          homeScore: f.homeScore, awayScore: f.awayScore,
        });
        if (f.stage === 'group_stage') {
          for (const row of season2025.standings[f.competitionId] ?? []) {
            if (row.clubId === f.homeClubId) { row.played += 1; row.won += 1; row.points += 3; row.goalsFor += 2; row.goalsAgainst += 1; }
            else if (row.clubId === f.awayClubId) { row.played += 1; row.lost += 1; row.goalsFor += 1; row.goalsAgainst += 2; }
          }
        }
      }
      advanceWorldCupQualifiers(state, season2025, week, createRng(`snapshot-adv:${week}`));
    }

    // Roll into off-year 2026/27 (no new WCQ matches yet)
    const season2026 = appendSeason(state, 2026);
    state.currentSeasonId = season2026.id;
    initializeWorldCupQualifiersForSeason(state, season2026, createRng('offyear-2026'));

    const afcOffYearSpecs = getWcqBestRankedSpecs(state, 'competition:wcq-afc', 1, season2026);
    expect(afcOffYearSpecs.length).toBeGreaterThanOrEqual(1);
    expect(afcOffYearSpecs[0].tierIndex).toBe(0);

    // Roll into 2027/28 (new 2030 cycle starts), then inspect historical 2025/26
    const season2027 = appendSeason(state, 2027);
    state.currentSeasonId = season2027.id;
    initializeWorldCupQualifiersForSeason(state, season2027, createRng('cycle-2030'));

    const uefaHistoricalSpecs = getWcqBestRankedSpecs(state, 'competition:wcq-uefa', 1, season2025);
    expect(uefaHistoricalSpecs.some((s) => s.tierIndex === 0)).toBe(true);
    expect(uefaHistoricalSpecs.some((s) => s.tierIndex === 1)).toBe(true);
    const uefaHistoricalStatuses = getQualifierDetailedStatuses(state, season2025, 'competition:wcq-uefa', 1);
    expect([...uefaHistoricalStatuses.values()].filter((v) => v.wcStatus === 'qualified').length).toBeGreaterThanOrEqual(10);
  });

  it('migrates legacy pre-update AFC round2 saves to round3 and allows remaining :r2: fixtures to complete without deadlocking', () => {
    const state = makeQualifiersState(2028);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    const compId = 'competition:wcq-afc';
    const afcTeams = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'AFC')
      .map((t) => t.id);
    const groupA = afcTeams.slice(0, 2);
    const groupB = afcTeams.slice(2, 4);

    // Pre-update save state: stage is still 'round2', qualifierRound2Groups is populated,
    // and remaining :r2: group fixtures carry legacy wcqRound: 2
    state.internationalCycle = {
      targetWorldCupYear: 2030,
      worldCupHostId: 'nt:senior:country:esp',
      worldCupHostIds: ['nt:senior:country:esp'],
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: { [compId]: { A: groupA, B: groupB } },
      qualifierRound1Groups: { [compId]: { A: afcTeams.slice(0, 6), B: afcTeams.slice(6, 12) } },
      qualifierRound1Standings: { [compId]: [] },
      qualifierRound2Groups: { [compId]: { A: groupA, B: groupB } },
      qualifierStage: { [compId]: 'round2' },
      qualifierDirectQualified: {},
      qualifierPlayoffCandidate: {},
      continentalQualifiers: {},
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    season.standings[compId] = [
      makeStanding({ competitionId: compId, clubId: groupA[0], group: 'A', played: 1, won: 1, points: 3 }),
      makeStanding({ competitionId: compId, clubId: groupA[1], group: 'A', played: 1, lost: 1, points: 0 }),
      makeStanding({ competitionId: compId, clubId: groupB[0], group: 'B', played: 1, won: 1, points: 3 }),
      makeStanding({ competitionId: compId, clubId: groupB[1], group: 'B', played: 1, lost: 1, points: 0 }),
    ];
    const fixA = makeFixture({
      id: `fixture:${season.id}:${compId}:r2:A:2:${groupA[1]}:${groupA[0]}`,
      seasonId: season.id,
      competitionId: compId,
      week: 8,
      round: 2,
      date: '2028-10-12',
      homeClubId: groupA[1],
      awayClubId: groupA[0],
      stage: 'group_stage',
      group: 'A',
      wcqRound: 2,
      isInternational: true,
    });
    const fixB = makeFixture({
      id: `fixture:${season.id}:${compId}:r2:B:2:${groupB[1]}:${groupB[0]}`,
      seasonId: season.id,
      competitionId: compId,
      week: 8,
      round: 2,
      date: '2028-10-12',
      homeClubId: groupB[1],
      awayClubId: groupB[0],
      stage: 'group_stage',
      group: 'B',
      wcqRound: 2,
      isInternational: true,
    });
    season.fixtures.push(fixA, fixB);

    // Week 4 advance triggers legacy round2 -> round3 migration
    advanceWorldCupQualifiers(state, season, 4, createRng('legacy-mig-w4'));
    expect(state.internationalCycle.qualifierStage?.[compId]).toBe('round3');
    expect(fixA.wcqRound).toBe(3);
    expect(fixB.wcqRound).toBe(3);

    // Week 8 matches complete via applyMatchResult and advanceWorldCupQualifiers finishes Round 3
    const referee = makeReferee({ id: 'referee:1', matches: 1 });
    applyMatchResult(state, fixA, {
      match: makeMatch({ id: 'match:mig-a', fixtureId: fixA.id, competitionId: compId, homeClubId: fixA.homeClubId, awayClubId: fixA.awayClubId, homeScore: 0, awayScore: 2 }),
      playerUpdates: {},
      refereeUpdate: referee,
    });
    applyMatchResult(state, fixB, {
      match: makeMatch({ id: 'match:mig-b', fixtureId: fixB.id, competitionId: compId, homeClubId: fixB.homeClubId, awayClubId: fixB.awayClubId, homeScore: 0, awayScore: 1 }),
      playerUpdates: {},
      refereeUpdate: referee,
    });
    advanceWorldCupQualifiers(state, season, 8, createRng('legacy-mig-w8'));
    expect(season.standings[compId][0].played).toBe(2);
    expect(state.internationalCycle.qualifierDirectQualified?.AFC).toContain(groupA[0]);
    expect(state.internationalCycle.qualifierDirectQualified?.AFC).toContain(groupB[0]);
  });

  it('does not exclude a host group runner-up from compressed Best runners-up table when the host finishes 1st', () => {
    const state = makeQualifiersState(2025);
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'senior') nt.active = true;
    }
    const season = state.seasons[0];
    const compId = 'competition:wcq-uefa';
    const uefaTeams = Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && state.countries[t.countryId]?.confederation === 'UEFA')
      .map((t) => t.id);
    const hostId = uefaTeams[0];
    state.internationalCycle = {
      targetWorldCupYear: 2026,
      worldCupHostId: hostId,
      worldCupHostIds: [hostId],
      lastHostConfederationIndex: 0,
      qualifierStandings: {},
      qualifierGroups: {},
      qualifierRound1Groups: {},
      qualifierRound1Standings: {},
      qualifierStage: { [compId]: 'round1' },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    const groups: Record<string, string[]> = {};
    const standings: ReturnType<typeof makeStanding>[] = [];
    for (let g = 0; g < 10; g += 1) {
      const letter = String.fromCharCode(65 + g);
      const members = uefaTeams.slice(g * 5, (g + 1) * 5);
      groups[letter] = members;
      members.forEach((clubId, idx) => {
        // Host finishes 1st in Group A; Group A runner-up (members[1]) has 12 pts (the best runner-up across all 10 groups!)
        const points = idx === 0 ? 15 : idx === 1 ? (g === 0 ? 12 : 9 - Math.min(g, 8)) : 3;
        standings.push(makeStanding({ competitionId: compId, clubId, group: letter, played: 4, points }));
      });
    }
    state.internationalCycle.qualifierGroups[compId] = groups;
    state.internationalCycle.qualifierRound1Groups![compId] = groups;
    season.standings[compId] = standings;

    const specs = getWcqBestRankedSpecs(state, compId, 1, season);
    const runnersSpec = specs.find((s) => s.tierIndex === 1);
    expect(runnersSpec).toBeDefined();
    const hostGroupRunnerUp = groups.A[1];
    expect(runnersSpec!.excludedTeamIds.has(hostGroupRunnerUp)).toBe(false);

    const rows = getBestRankedTierRows(
      standings,
      1,
      runnersSpec!.qualifyingCount,
      runnersSpec!.excludedTeamIds,
      undefined,
      runnersSpec!.playoffCount ?? 0,
    );
    const hostRunnerRow = rows.find((r) => r.clubId === hostGroupRunnerUp);
    expect(hostRunnerRow?.excluded).toBe(false);
    expect(hostRunnerRow?.qualified).toBe(true);
  });

  it('detects compressed WCQ dynamically from world start year (2022/23 gets full 3-season 2026 cycle; legacy 2025/26 stays compressed)', () => {
    const fresh2022 = makeQualifiersState(2022);
    expect(isCompressedWcqCycle(fresh2022, 2026)).toBe(false);
    expect(isCompressedWcqCycle(fresh2022, 2030)).toBe(false);

    const legacy2025 = makeQualifiersState(2025);
    expect(isCompressedWcqCycle(legacy2025, 2026)).toBe(true);
    expect(isCompressedWcqCycle(legacy2025, 2030)).toBe(false);
  });

  it('validates optional continentalQualifiersByEdition and targetWorldCupYear >= 2022 in gameStateSchema', () => {
    const state = makeQualifiersState(2022);
    state.internationalCycle = {
      targetWorldCupYear: 2022,
      worldCupHostId: null,
      worldCupHostIds: [],
      lastHostConfederationIndex: -1,
      qualifierStandings: {},
      qualifierGroups: {},
      continentalQualifiersByEdition: { 'UEFA:2022': ['nt:senior:country:esp'] },
      playoffParticipants: [],
      playoffWinners: [],
      completedTournaments: {},
    };
    const parsed = gameStateSchema.safeParse(state);
    expect(parsed.success).toBe(true);
  });
});
