import { SANCTIONED_COUNTRIES } from '../../domain/constants';
import type {
  Confederation,
  Fixture,
  GameState,
  NationalTeam,
  NationalTeamId,
  Season,
} from '../../domain/types';
import type { Rng } from '../rng';
import { getInternationalBreakDate } from '../schedule/calendar';
import {
  buildFootballInfraIndex,
  computeFootballDevelopmentScore,
} from './u20Qualifiers';

export function scheduleFriendliesForBreakWeek(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): Fixture[] {
  const compId = 'competition:international-friendlies';
  if (!state.nationalTeams || !state.competitions[compId]) return [];

  const activeSenior = Object.values(state.nationalTeams)
    .filter((t) => t.tier === 'senior' && t.active)
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));

  const created: Fixture[] = [];
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));

  const playoffBusyInWeek = new Set<NationalTeamId>();
  for (const f of season.fixtures) {
    if (f.week === week && f.competitionId === 'competition:wcq-intercontinental-playoff') {
      playoffBusyInWeek.add(f.homeClubId);
      playoffBusyInWeek.add(f.awayClubId);
    }
  }

  for (const matchday of [1, 2] as const) {
    const date = getInternationalBreakDate(season.year, week, matchday);
    const busy = new Set<NationalTeamId>(playoffBusyInWeek);

    for (const f of season.fixtures) {
      if (f.week === week && f.date === date) {
        busy.add(f.homeClubId);
        busy.add(f.awayClubId);
      }
    }

    const idle = activeSenior.filter((t) => !busy.has(t.id));
    if (idle.length < 2) continue;

    // Shuffle with slight rank-proximity clustering while allowing both intra & inter-confederation pairings
    const remaining: NationalTeam[] = rng.shuffle(idle);
    const used = new Set<NationalTeamId>();

    for (let i = 0; i < remaining.length; i += 1) {
      const teamA = remaining[i];
      if (used.has(teamA.id)) continue;

      const confA = state.countries[teamA.countryId]?.confederation;
      const preferIntra = rng.chance(0.55);

      let bestIdx = -1;
      let bestScore = Infinity;

      for (let j = i + 1; j < remaining.length; j += 1) {
        const teamB = remaining[j];
        if (used.has(teamB.id)) continue;
        const confB = state.countries[teamB.countryId]?.confederation;
        const sameConf = confA === confB;
        const confPenalty = (preferIntra ? !sameConf : sameConf) ? 45 : 0;
        const rankDiff = Math.abs(teamA.fifaRank - teamB.fifaRank);
        const score = rankDiff + confPenalty + rng.int(0, 20);
        if (score < bestScore) {
          bestScore = score;
          bestIdx = j;
        }
      }

      if (bestIdx === -1) continue;
      const teamB = remaining[bestIdx];
      used.add(teamA.id);
      used.add(teamB.id);

      const homeFirst = rng.chance(0.5);
      const homeId = homeFirst ? teamA.id : teamB.id;
      const awayId = homeFirst ? teamB.id : teamA.id;
      const id = `fixture:${season.id}:${compId}:w${week}m${matchday}:${homeId}:${awayId}`;
      if (existingFixtureIds.has(id)) continue;
      existingFixtureIds.add(id);

      const fixture: Fixture = {
        id,
        seasonId: season.id,
        competitionId: compId,
        week,
        round: week * 2 + (matchday - 1),
        date,
        homeClubId: homeId,
        awayClubId: awayId,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: null,
        leg: null,
        isInternational: true,
        isNeutralVenue: false,
      };
      season.fixtures.push(fixture);
      created.push(fixture);
    }
  }

  return created;
}

const U20_FRIENDLIES_COMP_ID = 'competition:u20-international-friendlies';
const INTERCONFED_MAX_RANK = 115;
const INTERCONFED_MAX_RANK_GAP = 35;
const INTRA_MAX_RANK_GAP = 45;
const SMALL_CONFED_INTRA_MAX_RANK_GAP = 60;

function pairKeyOf(a: NationalTeamId, b: NationalTeamId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function isSmallConfederation(conf: Confederation | undefined): boolean {
  return conf === 'OFC' || conf === 'CONMEBOL';
}

function collectUpcomingU20TournamentSets(
  state: GameState,
  season: Season,
): {
  wcBound: Set<NationalTeamId>;
  continentalBound: Set<NationalTeamId>;
  upcomingHosts: Set<NationalTeamId>;
} {
  const summerYear = season.year + 1;
  const wcBound = new Set<NationalTeamId>();
  const continentalBound = new Set<NationalTeamId>();
  const upcomingHosts = new Set<NationalTeamId>();

  if (summerYear % 2 === 1) {
    for (const id of season.tournamentHosts?.['competition:fifa-u20-world-cup'] ?? []) {
      wcBound.add(id);
      upcomingHosts.add(id);
    }
    const u20Qualifiers = state.internationalCycle?.u20Qualifiers ?? {};
    for (const [key, list] of Object.entries(u20Qualifiers)) {
      if (!key.endsWith(`:${summerYear}`)) continue;
      for (const id of list) wcBound.add(id);
    }
  } else {
    for (const [compId, hosts] of Object.entries(season.tournamentHosts ?? {})) {
      const comp = state.competitions[compId];
      if (comp?.type === 'international_u20' && comp.format !== 'u20_qualifier' && comp.format !== 'international_friendly') {
        for (const id of hosts) {
          continentalBound.add(id);
          upcomingHosts.add(id);
        }
      }
    }
    const contQuals = state.internationalCycle?.u20ContinentalQualifiers ?? {};
    for (const [key, list] of Object.entries(contQuals)) {
      if (!key.endsWith(`:${summerYear}`)) continue;
      for (const id of list) continentalBound.add(id);
    }
  }

  return { wcBound, continentalBound, upcomingHosts };
}

/**
 * Schedules selective intra- and inter-continental U-20 international friendlies
 * for idle U-20 teams during FIFA Days break weeks.
 *
 * Opponents are chosen selectively rather than randomly:
 * - Never pairs strong vs weak tiers or wide rank mismatches;
 * - Inter-continental friendlies are reserved for competitive/developing or
 *   tournament-bound teams within a tight rank band (<= 35);
 * - World Cup-bound U-20 teams actively seek inter-continental warm-up tests;
 * - Prevents rematches within the same FIFA Days window and penalizes season repeats;
 * - Leaves isolated mismatched leftovers unscheduled instead of forcing poor fixtures.
 */
export function scheduleU20FriendliesForBreakWeek(
  state: GameState,
  season: Season,
  week: number,
  rng: Rng,
): Fixture[] {
  if (!state.nationalTeams || !state.competitions[U20_FRIENDLIES_COMP_ID]) return [];

  const activeU20 = Object.values(state.nationalTeams)
    .filter((t) => t.tier === 'u20' && t.active && !SANCTIONED_COUNTRIES.has(t.countryId))
    .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id));
  if (activeU20.length < 2) return [];

  const infra = buildFootballInfraIndex(state);
  const devScores = new Map<NationalTeamId, number>();
  for (const team of activeU20) {
    devScores.set(team.id, computeFootballDevelopmentScore(state, team.countryId, infra));
  }

  const { wcBound, continentalBound, upcomingHosts } = collectUpcomingU20TournamentSets(state, season);
  const existingFixtureIds = new Set(season.fixtures.map((f) => f.id));
  const seasonPairHistory = new Set<string>();
  const sameWeekPairs = new Set<string>();

  for (const f of season.fixtures) {
    if (!f.isInternational) continue;
    const hNt = state.nationalTeams[f.homeClubId];
    const aNt = state.nationalTeams[f.awayClubId];
    if (hNt?.tier === 'u20' && aNt?.tier === 'u20') {
      const key = pairKeyOf(f.homeClubId, f.awayClubId);
      seasonPairHistory.add(key);
      if (f.week === week) sameWeekPairs.add(key);
    }
  }

  const created: Fixture[] = [];

  for (const matchday of [1, 2] as const) {
    const date = getInternationalBreakDate(season.year, week, matchday);
    const busy = new Set<NationalTeamId>();

    for (const f of season.fixtures) {
      if (f.week === week && f.date === date) {
        busy.add(f.homeClubId);
        busy.add(f.awayClubId);
      }
    }

    const idle = activeU20.filter((t) => !busy.has(t.id));
    if (idle.length < 2) continue;

    // Order by priority (WC-bound & stronger tiers first, with light jitter inside each band)
    // so top and developing squads consistently secure quality opposition.
    const jitter = new Map<NationalTeamId, number>();
    for (const t of idle) jitter.set(t.id, rng.int(0, 12));
    const ordered = [...idle].sort((a, b) => {
      const aPri = wcBound.has(a.id) ? 0 : continentalBound.has(a.id) ? 1 : 2;
      const bPri = wcBound.has(b.id) ? 0 : continentalBound.has(b.id) ? 1 : 2;
      if (aPri !== bPri) return aPri - bPri;
      return (a.fifaRank + (jitter.get(a.id) ?? 0)) - (b.fifaRank + (jitter.get(b.id) ?? 0))
        || a.id.localeCompare(b.id);
    });

    const used = new Set<NationalTeamId>();

    for (let i = 0; i < ordered.length; i += 1) {
      const teamA = ordered[i];
      if (used.has(teamA.id)) continue;

      const confA = state.countries[teamA.countryId]?.confederation;
      const aTournamentBound = wcBound.has(teamA.id) || continentalBound.has(teamA.id);
      const aCanTravel = teamA.fifaRank <= INTERCONFED_MAX_RANK || aTournamentBound;
      const devA = devScores.get(teamA.id) ?? 0;

      const interChance =
        wcBound.has(teamA.id) ? 0.72
          : continentalBound.has(teamA.id) ? 0.35
            : aCanTravel ? 0.28
              : 0;
      const wantInter = aCanTravel && rng.chance(interChance);

      const candidates: Array<{ team: NationalTeam; score: number }> = [];

      for (let j = i + 1; j < ordered.length; j += 1) {
        const teamB = ordered[j];
        if (used.has(teamB.id)) continue;

        const key = pairKeyOf(teamA.id, teamB.id);
        // Never play the same opponent twice in one FIFA Days window.
        if (sameWeekPairs.has(key)) continue;

        // Never force strong vs weak mismatches.
        if (
          (teamA.strengthTier === 'strong' && teamB.strengthTier === 'weak')
          || (teamA.strengthTier === 'weak' && teamB.strengthTier === 'strong')
        ) {
          continue;
        }

        const confB = state.countries[teamB.countryId]?.confederation;
        const sameConf = confA === confB;
        const rankDiff = Math.abs(teamA.fifaRank - teamB.fifaRank);

        if (!sameConf) {
          const bTournamentBound = wcBound.has(teamB.id) || continentalBound.has(teamB.id);
          const bCanTravel = teamB.fifaRank <= INTERCONFED_MAX_RANK || bTournamentBound;
          if (!aCanTravel || !bCanTravel) continue;
          if (rankDiff > INTERCONFED_MAX_RANK_GAP) continue;
        } else {
          const maxGap = isSmallConfederation(confA) ? SMALL_CONFED_INTRA_MAX_RANK_GAP : INTRA_MAX_RANK_GAP;
          if (rankDiff > maxGap) continue;
        }

        const devB = devScores.get(teamB.id) ?? 0;
        const confPenalty = (wantInter ? sameConf : !sameConf) ? 28 : 0;
        const tierPenalty = teamA.strengthTier !== teamB.strengthTier ? 15 : 0;
        const repeatPenalty = seasonPairHistory.has(key) ? 60 : 0;
        const prepBonus =
          (wcBound.has(teamA.id) && wcBound.has(teamB.id))
          || (continentalBound.has(teamA.id) && continentalBound.has(teamB.id))
            ? -18
            : 0;
        const devPenalty = Math.abs(devA - devB) * 0.25;
        const score = rankDiff * 1.2 + confPenalty + tierPenalty + repeatPenalty + devPenalty + prepBonus;
        candidates.push({ team: teamB, score });
      }

      if (candidates.length === 0) continue;

      candidates.sort((a, b) => a.score - b.score || a.team.id.localeCompare(b.team.id));
      const shortlist = candidates.slice(0, Math.min(3, candidates.length));
      const chosen = shortlist.length === 1
        ? shortlist[0].team
        : rng.weighted(
          shortlist.map((entry, idx) => ({
            value: entry.team,
            weight: idx === 0 ? 5 : idx === 1 ? 3 : 2,
          })),
        );

      used.add(teamA.id);
      used.add(chosen.id);
      const pairKey = pairKeyOf(teamA.id, chosen.id);
      sameWeekPairs.add(pairKey);
      seasonPairHistory.add(pairKey);

      const aHostBias = upcomingHosts.has(teamA.id) && !upcomingHosts.has(chosen.id)
        ? 0.65
        : !upcomingHosts.has(teamA.id) && upcomingHosts.has(chosen.id)
          ? 0.35
          : 0.5;
      const homeFirst = rng.chance(aHostBias);
      const homeId = homeFirst ? teamA.id : chosen.id;
      const awayId = homeFirst ? chosen.id : teamA.id;
      const id = `fixture:${season.id}:${U20_FRIENDLIES_COMP_ID}:w${week}m${matchday}:${homeId}:${awayId}`;
      if (existingFixtureIds.has(id)) continue;
      existingFixtureIds.add(id);

      const fixture: Fixture = {
        id,
        seasonId: season.id,
        competitionId: U20_FRIENDLIES_COMP_ID,
        week,
        round: week * 2 + (matchday - 1),
        date,
        homeClubId: homeId,
        awayClubId: awayId,
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: null,
        leg: null,
        isInternational: true,
        isNeutralVenue: false,
      };
      season.fixtures.push(fixture);
      created.push(fixture);
    }
  }

  return created;
}
