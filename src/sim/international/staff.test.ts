import { describe, expect, it, vi } from 'vitest';
import { loadCountries } from '../../data/seedData';
import type { Club, GameState, NationalTeam, Season, Staff } from '../../domain/types';
import { ELITE_COACHING_NATIONS } from '../generation/staff';
import { createRng } from '../rng';
import {
  ensureNationalTeamStaff,
  FOREIGN_NATIONAL_COACH_RATIO,
  processNationalStaffContracts,
} from './staff';

function makeMinimalState(): GameState {
  const countryList = loadCountries();
  const countries = Object.fromEntries(countryList.map((c) => [c.id, c]));
  const club: Club = {
    id: 'club:test-fc',
    name: 'Test FC',
    shortName: 'TFC',
    countryId: 'country:eng',
    city: 'London',
    stadium: 'Test Park',
    capacity: 30000,
    founded: 1900,
    colors: { primary: '#111111', secondary: '#ffffff' },
    logo: null,
    reputation: 75,
    transferBudget: 10_000_000,
    wageBudget: 5_000_000,
    competitionId: 'competition:eng-premier-league',
    tier: 1,
    promotionHistory: [],
  };

  const clubCoach: Staff = {
    id: 'staff:club-coach-1',
    clubId: club.id,
    nationalTeamId: null,
    retired: false,
    role: 'head_coach',
    firstName: 'John',
    lastName: 'Smith',
    displayName: 'J. Smith',
    fullName: 'John Smith',
    birthDate: '1978-04-10',
    nationalityId: 'country:eng',
    attributes: { tactics: 80, motivation: 78, youth: 72, negotiation: 70 },
    preferredFormation: '4-3-3',
    style: 'attacking',
    salary: 200_000,
    contractUntilSeason: 2028,
    clubHistory: [{ seasonId: '2025-26', clubId: club.id, role: 'head_coach' }],
  };

  const clubAssistant: Staff = {
    ...clubCoach,
    id: 'staff:club-asst-1',
    role: 'assistant',
    firstName: 'Paul',
    lastName: 'Jones',
    displayName: 'P. Jones',
    fullName: 'Paul Jones',
    clubHistory: [{ seasonId: '2025-26', clubId: club.id, role: 'assistant' }],
  };

  const nationalTeams: Record<string, NationalTeam> = {};
  const activeCountryIds = [
    'country:eng', 'country:fra', 'country:bra', 'country:arg', 'country:jpn',
    'country:vie', 'country:tha', 'country:idn', 'country:mar', 'country:usa',
    'country:mex', 'country:aus', 'country:kor', 'country:ger', 'country:esp',
    'country:ita', 'country:por', 'country:ned', 'country:bel', 'country:cro',
  ];

  for (const cid of activeCountryIds) {
    const c = countries[cid];
    nationalTeams[`nt:senior:${cid}`] = {
      id: `nt:senior:${cid}`,
      countryId: cid,
      tier: 'senior',
      active: true,
      fifaPoints: 1500,
      fifaRank: c.fifaRank ?? 50,
      previousFifaRank: c.fifaRank ?? 50,
      strengthTier: (c.fifaRank ?? 50) <= 30 ? 'strong' : (c.fifaRank ?? 50) <= 100 ? 'average' : 'weak',
      headCoachId: null,
      assistantCoachId: null,
      squadPlayerIds: [],
      form: [],
      honors: [],
    };
  }

  nationalTeams['nt:senior:country:smr'] = {
    id: 'nt:senior:country:smr',
    countryId: 'country:smr',
    tier: 'senior',
    active: false,
    fifaPoints: 810,
    fifaRank: 210,
    previousFifaRank: 210,
    strengthTier: 'weak',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
  };

  const season: Season = {
    id: '2025-26',
    year: 2025,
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
    seed: 'nt-staff-test',
    createdAt: '2025-08-01T00:00:00Z',
    updatedAt: '2025-08-01T00:00:00Z',
    countries,
    competitions: {},
    clubs: { [club.id]: club },
    nationalTeams,
    players: {},
    staff: { [clubCoach.id]: clubCoach, [clubAssistant.id]: clubAssistant },
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  };
}

describe('sim/international/staff', () => {
  it('gives most newly generated national staff previous jobs instead of making every replacement a career debut', () => {
    const state = makeMinimalState();
    state.staff = {};
    ensureNationalTeamStaff(state, createRng('experienced-national-staff'), 2025);
    const members = Object.values(state.staff);
    const experienced = members.filter(member => member.clubHistory.length > 0);
    expect(experienced.length / members.length).toBeGreaterThan(0.8);
    expect(members.every(member => member.nationalTeamHistory?.length === 1)).toBe(true);
  });

  it.each([
    { role: 'head_coach', hireExisting: false }, { role: 'head_coach', hireExisting: true },
    { role: 'assistant', hireExisting: false }, { role: 'assistant', hireExisting: true },
  ] as const)('records summer $role appointments in the coming season (hire existing: $hireExisting)', ({ role, hireExisting }) => {
    const state = makeMinimalState();
    state.seasons[0].phase = 'offseason';
    state.seasons[0].offseasonWeek = 7;
    const team = state.nationalTeams!['nt:senior:country:eng'];
    state.nationalTeams = { [team.id]: team };
    const occupied = {
      ...state.staff['staff:club-coach-1'], id: 'staff:occupied', clubId: null,
      nationalTeamId: team.id, nationalityId: 'country:fra',
      role: role === 'head_coach' ? 'assistant' as const : 'head_coach' as const,
    };
    state.staff[occupied.id] = occupied;
    if (role === 'head_coach') team.assistantCoachId = occupied.id;
    else team.headCoachId = occupied.id;
    const rng = createRng('summer-national-appointments');
    vi.spyOn(rng, 'chance').mockReturnValue(hireExisting);
    ensureNationalTeamStaff(state, rng, 2025);
    const member = state.staff[(role === 'head_coach' ? team.headCoachId : team.assistantCoachId)!];
    expect(member.nationalTeamHistory).toEqual([{ seasonId: 'season:2026-27', nationalTeamId: team.id, role }]);
    if (hireExisting) {
      expect(member.id).toBe(role === 'head_coach' ? 'staff:club-coach-1' : 'staff:club-asst-1');
      const replacement = Object.values(state.staff).find(candidate => candidate.clubId === 'club:test-fc' && candidate.role === role)!;
      expect(replacement.clubHistory.filter(entry => entry.seasonId === 'season:2026-27')).toEqual([{ seasonId: 'season:2026-27', clubId: 'club:test-fc', role }]);
      expect(replacement.clubHistory.filter(entry => entry.clubId === 'club:test-fc')).toEqual([{ seasonId: 'season:2026-27', clubId: 'club:test-fc', role }]);
    }
  });

  it('assigns head coach and assistant to every active NT and skips inactive NTs', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('staff-seed-1'), 2025);

    expect(FOREIGN_NATIONAL_COACH_RATIO).toBe(0.25);

    const activeTeams = Object.values(state.nationalTeams!).filter((t) => t.active);
    let domesticCount = 0;
    let foreignCount = 0;

    for (const team of activeTeams) {
      expect(team.headCoachId).toBeTruthy();
      expect(team.assistantCoachId).toBeTruthy();
      const head = state.staff[team.headCoachId!];
      const assistant = state.staff[team.assistantCoachId!];
      expect(head.clubId).toBeNull();
      expect(head.nationalTeamId).toBe(team.id);
      expect(assistant.clubId).toBeNull();
      expect(assistant.nationalTeamId).toBe(team.id);
      if (head.nationalityId === team.countryId) domesticCount += 1;
      else foreignCount += 1;
    }

    // Both domestic and foreign coaches exist across active teams
    expect(domesticCount).toBeGreaterThan(0);
    expect(foreignCount).toBeGreaterThan(0);

    // Inactive team remains unstaffed
    expect(state.nationalTeams!['nt:senior:country:smr'].headCoachId).toBeNull();
  });

  it('assigns exactly 25% foreign coaches across a full world', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('quota-full'), 2025);

    const activeTeams = Object.values(state.nationalTeams!).filter((t) => t.active);
    const slots = activeTeams.length * 2;
    let foreign = 0;
    for (const team of activeTeams) {
      for (const id of [team.headCoachId!, team.assistantCoachId!]) {
        if (state.staff[id].nationalityId !== team.countryId) foreign += 1;
      }
    }
    expect(foreign).toBe(Math.round(FOREIGN_NATIONAL_COACH_RATIO * slots));
  });

  it.each(['country:bra', 'country:kor'] as const)(
    'only gives %s foreign coaches from elite coaching nations',
    (countryId) => {
      for (let seed = 0; seed < 120; seed += 1) {
        const state = makeMinimalState();
        state.nationalTeams = Object.fromEntries(
          Object.entries(state.nationalTeams!).filter(([, t]) => t.countryId === countryId),
        );
        ensureNationalTeamStaff(state, createRng(`elite-source-${countryId}-${seed}`), 2025);
        for (const team of Object.values(state.nationalTeams)) {
          for (const id of [team.headCoachId!, team.assistantCoachId!]) {
            const nationality = state.staff[id].nationalityId;
            if (nationality === team.countryId) continue;
            expect(ELITE_COACHING_NATIONS).toContain(nationality);
          }
        }
      }
    },
  );

  it('sources Vietnam foreign coaches only from East Asia', () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const state = makeMinimalState();
      state.nationalTeams = Object.fromEntries(
        Object.entries(state.nationalTeams!).filter(([, t]) => t.countryId === 'country:vie'),
      );
      ensureNationalTeamStaff(state, createRng(`vietnam-source-${seed}`), 2025);
      for (const team of Object.values(state.nationalTeams)) {
        for (const id of [team.headCoachId!, team.assistantCoachId!]) {
          const nationality = state.staff[id].nationalityId;
          if (nationality === team.countryId) continue;
          expect(['country:kor', 'country:jpn']).toContain(nationality);
        }
      }
    }
  });

  it('keeps appointments deterministic and preserves existing coaches when called again', () => {
    const first = makeMinimalState();
    const second = makeMinimalState();
    ensureNationalTeamStaff(first, createRng('repeatable-staff'), 2025);
    ensureNationalTeamStaff(second, createRng('repeatable-staff'), 2025);
    expect(first.staff).toEqual(second.staff);
    expect(first.nationalTeams).toEqual(second.nationalTeams);

    ensureNationalTeamStaff(first, createRng('different-staff'), 2025);
    expect(first.staff).toEqual(second.staff);
    expect(first.nationalTeams).toEqual(second.nationalTeams);
  });

  it('maintains club-poaching invariant: no staff holds both clubId and nationalTeamId, and club gets replacement', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('staff-poach-seed'), 2025);

    for (const member of Object.values(state.staff)) {
      if (member.nationalTeamId) {
        expect(member.clubId).toBeNull();
      }
    }

    // Club still has a head coach even if its original coach was poached
    const clubHeadCoaches = Object.values(state.staff).filter(
      (s) => s.clubId === 'club:test-fc' && s.role === 'head_coach' && !s.retired,
    );
    expect(clubHeadCoaches.length).toBeGreaterThanOrEqual(1);
  });

  it('replaces retired or expired national team coaches during contract processing', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('staff-seed-2'), 2025);

    const engTeam = state.nationalTeams!['nt:senior:country:eng'];
    const oldCoachId = engTeam.headCoachId!;
    state.staff[oldCoachId].contractUntilSeason = 2025;
    state.staff[oldCoachId].retired = true;

    processNationalStaffContracts(state, createRng('staff-seed-3'), 2026);

    expect(engTeam.headCoachId).toBeTruthy();
    expect(engTeam.headCoachId).not.toBe(oldCoachId);
    expect(state.staff[oldCoachId].nationalTeamId).toBeNull();
    expect(state.staff[engTeam.headCoachId!].nationalTeamId).toBe(engTeam.id);
  });

  it.each([false, true])('removes unstarted national history for both departing roles during summer (retired: %s)', (retired) => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('summer-contracts'), 2025);
    const team = state.nationalTeams!['nt:senior:country:eng'];
    state.nationalTeams = { [team.id]: team };
    state.seasons[0].phase = 'offseason';
    state.seasons[0].offseasonWeek = 8;
    const departing = [state.staff[team.headCoachId!], state.staff[team.assistantCoachId!]];
    for (const member of departing) {
      member.contractUntilSeason = 2026;
      member.retired = retired;
      member.nationalTeamHistory = [
        { seasonId: 'season:2025-26', nationalTeamId: team.id, role: member.role },
        { seasonId: 'season:2026-27', nationalTeamId: team.id, role: member.role },
      ];
    }
    const rng = createRng('summer-contracts-expire');
    vi.spyOn(rng, 'chance').mockReturnValue(false);
    processNationalStaffContracts(state, rng, 2026);
    for (const member of departing) {
      expect(member.nationalTeamId).toBeNull();
      expect(member.nationalTeamHistory).toEqual([{ seasonId: 'season:2025-26', nationalTeamId: team.id, role: member.role }]);
    }
  });

  it('clears orphaned nationalTeamId pointers and removes unstarted next-season clubHistory when poaching in offseason', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('staff-seed-orphan'), 2025);
    const engTeam = state.nationalTeams!['nt:senior:country:eng'];

    // Orphaned coach who still carries stale nationalTeamId even though another coach leads England
    state.staff['staff:stale-nt-coach'] = {
      ...state.staff[engTeam.headCoachId!],
      id: 'staff:stale-nt-coach',
      nationalTeamId: engTeam.id,
    };

    processNationalStaffContracts(state, createRng('staff-seed-orphan-2'), 2026);
    expect(state.staff['staff:stale-nt-coach'].nationalTeamId).toBeNull();

    // Club coach hired during 2025/26 offseason, then poached by a national team before 2026/27 begins
    const offseasonState = makeMinimalState();
    offseasonState.seasons[0].phase = 'offseason';
    offseasonState.seasons[0].offseasonWeek = 7;
    offseasonState.staff['staff:club-coach-1'].clubHistory.push({
      seasonId: 'season:2026-27',
      clubId: 'club:test-fc',
      role: 'head_coach',
    });
    const engOnly = offseasonState.nationalTeams!['nt:senior:country:eng'];
    offseasonState.nationalTeams = { [engOnly.id]: engOnly };
    for (let i = 0; i < 20; i += 1) {
      const attempt = structuredClone(offseasonState);
      ensureNationalTeamStaff(attempt, createRng(`poach-offseason-${i}`), 2025);
      if (attempt.staff['staff:club-coach-1'].nationalTeamId === engOnly.id) {
        expect(attempt.staff['staff:club-coach-1'].clubHistory).not.toContainEqual(
          expect.objectContaining({ seasonId: 'season:2026-27', clubId: 'club:test-fc' }),
        );
        return;
      }
    }
    throw new Error('Expected at least one seed to poach the English club coach');
  });
});
