import { describe, expect, it } from 'vitest';
import { loadCountries } from '../../data/seedData';
import type { GameState, NationalTeam, Season } from '../../domain/types';
import { makeGameState, makeSeason } from '../../test/fixtures';
import { createRng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';
import { INTERNATIONAL_COMPETITIONS } from './competitions';
import { scheduleU20FriendliesForBreakWeek } from './friendlies';
import { seedFifaPoints } from './rankings';

function makeU20FriendliesState(seasonYear = 2026): GameState {
  const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
  const nationalTeams: Record<string, NationalTeam> = {};
  const sorted = Object.values(countries).sort((a, b) => (a.fifaRank ?? 211) - (b.fifaRank ?? 211));

  for (let i = 0; i < sorted.length; i += 1) {
    const c = sorted[i];
    const rank = c.fifaRank ?? i + 1;
    const strengthTier = rank <= 35 ? 'strong' : rank <= 115 ? 'average' : 'weak';
    for (const tier of ['senior', 'u20'] as const) {
      const id = `nt:${tier}:${c.id}`;
      nationalTeams[id] = {
        id,
        countryId: c.id,
        tier,
        active: c.id !== 'country:rus',
        fifaPoints: seedFifaPoints(rank),
        fifaRank: rank,
        previousFifaRank: rank,
        strengthTier,
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      };
    }
  }

  const season: Season = makeSeason({
    id: `${seasonYear}-${String(seasonYear + 1).slice(-2)}`,
    year: seasonYear,
    currentWeek: 4,
    fixtures: [],
    standings: {},
  });

  return makeGameState({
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
      u20Qualifiers: {},
      u20ContinentalQualifiers: {},
    },
  });
}

describe('sim/international/friendlies (U-20 selective matchmaking)', () => {
  it('schedules both intra- and inter-continental U-20 friendlies without double-booking or same-week rematches', () => {
    const state = makeU20FriendliesState(2026);
    const season = state.seasons[0];

    // Pre-book Spain U-20 and France U-20 on matchday 1 (e.g. qualifier/existing match)
    const md1 = getInternationalBreakDate(2026, 4, 1);
    season.fixtures.push({
      id: 'fixture:busy-md1',
      seasonId: season.id,
      competitionId: 'competition:u20q-uefa',
      week: 4,
      round: 1,
      date: md1,
      homeClubId: 'nt:u20:country:esp',
      awayClubId: 'nt:u20:country:fra',
      status: 'scheduled',
      homeScore: null,
      awayScore: null,
      matchId: null,
      stage: 'group_stage',
      leg: null,
      isInternational: true,
    });

    const created = scheduleU20FriendliesForBreakWeek(state, season, 4, createRng('u20-friendly-w4'));
    expect(created.length).toBeGreaterThan(40);

    let intra = 0;
    let inter = 0;
    const seenByDate = new Map<string, Set<string>>();
    const weekPairs = new Set<string>();

    for (const f of created) {
      expect(f.competitionId).toBe('competition:u20-international-friendlies');
      expect(f.isInternational).toBe(true);
      const homeNt = state.nationalTeams![f.homeClubId];
      const awayNt = state.nationalTeams![f.awayClubId];
      expect(homeNt.tier).toBe('u20');
      expect(awayNt.tier).toBe('u20');
      expect(homeNt.countryId).not.toBe('country:rus');
      expect(awayNt.countryId).not.toBe('country:rus');

      // Busy teams on MD1 must not be double-booked on MD1
      if (f.date === md1) {
        expect(f.homeClubId).not.toBe('nt:u20:country:esp');
        expect(f.awayClubId).not.toBe('nt:u20:country:esp');
        expect(f.homeClubId).not.toBe('nt:u20:country:fra');
        expect(f.awayClubId).not.toBe('nt:u20:country:fra');
      }

      const byDate = seenByDate.get(f.date) ?? new Set<string>();
      expect(byDate.has(f.homeClubId)).toBe(false);
      expect(byDate.has(f.awayClubId)).toBe(false);
      byDate.add(f.homeClubId);
      byDate.add(f.awayClubId);
      seenByDate.set(f.date, byDate);

      // No rematch within the same FIFA Days break week
      const pairKey = [f.homeClubId, f.awayClubId].sort().join('|');
      expect(weekPairs.has(pairKey)).toBe(false);
      weekPairs.add(pairKey);

      const hConf = state.countries[homeNt.countryId].confederation;
      const aConf = state.countries[awayNt.countryId].confederation;
      if (hConf === aConf) intra += 1;
      else inter += 1;
    }

    expect(intra).toBeGreaterThan(0);
    expect(inter).toBeGreaterThan(0);
  });

  it('enforces selective competitive matchmaking: never pairs strong vs weak or flies low-ranked teams inter-continentally', () => {
    const state = makeU20FriendliesState(2026);
    const season = state.seasons[0];

    const created = scheduleU20FriendliesForBreakWeek(state, season, 9, createRng('u20-selective-w9'));
    expect(created.length).toBeGreaterThan(40);

    for (const f of created) {
      const homeNt = state.nationalTeams![f.homeClubId];
      const awayNt = state.nationalTeams![f.awayClubId];
      const hConf = state.countries[homeNt.countryId].confederation;
      const aConf = state.countries[awayNt.countryId].confederation;
      const rankDiff = Math.abs(homeNt.fifaRank - awayNt.fifaRank);

      // Never strong vs weak mismatch
      const tiers = new Set([homeNt.strengthTier, awayNt.strengthTier]);
      expect(tiers.has('strong') && tiers.has('weak')).toBe(false);

      if (hConf !== aConf) {
        // Inter-continental friendlies are selective: both competitive/developing & tightly matched
        expect(homeNt.fifaRank).toBeLessThanOrEqual(115);
        expect(awayNt.fifaRank).toBeLessThanOrEqual(115);
        expect(rankDiff).toBeLessThanOrEqual(35);
      } else {
        const maxIntraGap = hConf === 'OFC' || hConf === 'CONMEBOL' ? 60 : 45;
        expect(rankDiff).toBeLessThanOrEqual(maxIntraGap);
      }
    }
  });

  it('leaves isolated mismatched teams unscheduled instead of forcing garbage friendlies', () => {
    const state = makeU20FriendliesState(2026);
    const season = state.seasons[0];

    // Keep ONLY Brazil U-20 (rank ~4, strong) and San Marino U-20 (rank 211, weak) active
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'u20') {
        nt.active = nt.id === 'nt:u20:country:bra' || nt.id === 'nt:u20:country:smr';
      }
    }

    const created = scheduleU20FriendliesForBreakWeek(state, season, 4, createRng('u20-no-garbage'));
    expect(created).toHaveLength(0);
  });

  it('actively pairs U-20 World Cup bound teams into inter-continental warm-up friendlies', () => {
    const state = makeU20FriendliesState(2026); // odd summer 2027 U-20 WC prep season
    const season = state.seasons[0];
    state.internationalCycle!.u20Qualifiers = {
      'UEFA:2027': ['nt:u20:country:esp', 'nt:u20:country:fra', 'nt:u20:country:eng', 'nt:u20:country:ger'],
      'CONMEBOL:2027': ['nt:u20:country:bra', 'nt:u20:country:arg', 'nt:u20:country:uru', 'nt:u20:country:col'],
      'AFC:2027': ['nt:u20:country:jpn', 'nt:u20:country:kor', 'nt:u20:country:aus', 'nt:u20:country:irn'],
      'CAF:2027': ['nt:u20:country:mar', 'nt:u20:country:sen', 'nt:u20:country:nga', 'nt:u20:country:egy'],
    };
    const wcSet = new Set(Object.values(state.internationalCycle!.u20Qualifiers).flat());
    for (const nt of Object.values(state.nationalTeams!)) {
      if (nt.tier === 'u20') nt.active = wcSet.has(nt.id);
    }

    const created = scheduleU20FriendliesForBreakWeek(state, season, 25, createRng('u20-wc-prep'));
    expect(created.length).toBeGreaterThanOrEqual(12);
    const interCount = created.filter((f) => {
      const hConf = state.countries[state.nationalTeams![f.homeClubId].countryId].confederation;
      const aConf = state.countries[state.nationalTeams![f.awayClubId].countryId].confederation;
      return hConf !== aConf;
    }).length;
    expect(interCount).toBeGreaterThan(created.length / 2);
  });
});
