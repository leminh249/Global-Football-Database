import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import type { Club, GameState, NationalTeam, Season, Staff } from '../../domain/types';
import { createRng } from '../rng';
import {
  ensureNationalTeamStaff,
  foreignNationalCoachChance,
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
  it('assigns head coach and assistant to every active NT and skips inactive NTs', () => {
    const state = makeMinimalState();
    ensureNationalTeamStaff(state, createRng('staff-seed-1'), 2025);

    expect(foreignNationalCoachChance(10)).toBe(0.25);
    expect(foreignNationalCoachChance(11)).toBe(0.25);
    expect(foreignNationalCoachChance(50)).toBe(0.25);
    expect(foreignNationalCoachChance(120)).toBe(0.25);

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

  it.each(['senior', 'u20'] as const)('strongly favors domestic and regional coaches for Brazil and Argentina %s across seeds', (tier) => {
    const counts = { domestic: 0, regional: 0, european: 0, other: 0 };
    const draws = 2000;
    for (let seed = 0; seed < draws; seed += 1) {
      const state = makeMinimalState();
      state.nationalTeams = Object.fromEntries(Object.entries(state.nationalTeams!).filter(
        ([, team]) => ['country:bra', 'country:arg'].includes(team.countryId),
      ));
      for (const team of Object.values(state.nationalTeams)) team.tier = tier;
      ensureNationalTeamStaff(state, createRng(`elite-coach-${seed}`), 2025);
      for (const team of Object.values(state.nationalTeams)) {
        for (const id of [team.headCoachId!, team.assistantCoachId!]) {
          const nationality = state.staff[id].nationalityId;
          const confederation = state.countries[nationality].confederation;
          if (nationality === team.countryId) counts.domestic += 1;
          else if (confederation === 'CONMEBOL') counts.regional += 1;
          else if (confederation === 'UEFA') counts.european += 1;
          else counts.other += 1;
        }
      }
    }

    const total = draws * 4;
    expect(counts.domestic / total).toBeGreaterThan(0.68);
    expect(counts.domestic / total).toBeLessThan(0.82);
    expect(counts.regional).toBeGreaterThan(counts.european * 3);
    expect(counts.european).toBeGreaterThan(0);
    expect(counts.european / total).toBeLessThan(0.08);
    expect(counts.other).toBe(0);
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
    expect(state.staff[engTeam.headCoachId!].nationalTeamId).toBe(engTeam.id);
  });
});
