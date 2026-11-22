import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import type { GameState, NationalTeam, Season } from '../../domain/types';
import { makeMatch, makeStanding } from '../../test/fixtures';
import { createRng } from '../rng';
import {
  INTERNATIONAL_COMPETITIONS, WCQ_COMPETITION_BY_CONFEDERATION, WORLD_CUP_SLOTS,
} from './competitions';
import { scheduleFriendliesForBreakWeek } from './friendlies';
import {
  getWorldCupHostIds,
  initializeWorldCupQualifiersForSeason,
  resolveWorldCupQualifiedTeams,
  scheduleIntercontinentalPlayoffs,
} from './qualifiers';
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
  it('initializes WCQ fixtures across FIFA Days excluding the auto-qualified WC host', () => {
    const state = makeQualifiersState(2025);
    const season = state.seasons[0];

    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-init'));

    const hostIds = getWorldCupHostIds(state);
    expect(hostIds.length).toBeGreaterThanOrEqual(1);

    const wcqFixtures = season.fixtures.filter((f) => f.competitionId.startsWith('competition:wcq-'));
    expect(wcqFixtures.length).toBeGreaterThan(20);
    for (const f of wcqFixtures) {
      expect(hostIds).not.toContain(f.homeClubId);
      expect(hostIds).not.toContain(f.awayClubId);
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

  function stagePlayoffs() {
    const state = makeQualifiersState(2025);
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

  it('moves the intercontinental playoff berth down when a confederation hosts', () => {
    const state = makeQualifiersState(2025);
    const season = state.seasons[0];
    initializeWorldCupQualifiersForSeason(state, season, createRng('wcq-host-shift'));
    const cycle = state.internationalCycle!;
    const confOf = (teamId: string) => state.countries[state.nationalTeams![teamId].countryId].confederation;
    const activeByConf = (conf: string) => Object.values(state.nationalTeams!)
      .filter((t) => t.tier === 'senior' && t.active && confOf(t.id) === conf)
      .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));

    const host = activeByConf('AFC')[0];
    cycle.worldCupHostId = host.id;
    cycle.worldCupHostIds = [host.id];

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

    const afcCandidates = setStandings('AFC', new Set([host.id]));
    setStandings('CONMEBOL');
    setStandings('CONCACAF');
    setStandings('OFC');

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
});
