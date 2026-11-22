import {
  MAJOR_NT_SQUAD,
  MIN_NT_SQUAD,
  POSITION_GROUP,
  STANDARD_NT_SQUAD,
} from '../../domain/constants';
import { getAge } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import { getStrengthTierFromRank, nationalTeamIdFor } from '../../domain/teams';
import type {
  CountryId,
  GameState,
  NationalTeam,
  NationalTeamId,
  NationalTeamTier,
  Player,
  PlayerId,
} from '../../domain/types';
import { createRng } from '../rng';
import { seedFifaPoints } from './rankings';
import { deriveNationalTeamVenue } from './venues';

type PosGroup = 'GK' | 'DEF' | 'MID' | 'FWD';

export function computeCallUpScore(player: Player): number {
  const ovr = getOverallRating(player);
  const formScore = Math.min(10, Math.max(0, player.form)) * 10;
  const fitnessScore = Math.min(100, Math.max(0, player.fitness));
  const fatiguePenalty = fitnessScore < 55 ? (55 - fitnessScore) * 0.6 : 0;
  return ovr * 0.55 + formScore * 0.25 + fitnessScore * 0.2 - fatiguePenalty;
}

export function buildEligiblePlayerBuckets(
  players: Record<PlayerId, Player>,
  tier: NationalTeamTier,
  onDate: string,
): Map<CountryId, Player[]> {
  const buckets = new Map<CountryId, Player[]>();
  const add = (countryId: CountryId, player: Player) => {
    const list = buckets.get(countryId);
    if (list) list.push(player);
    else buckets.set(countryId, [player]);
  };

  for (const id in players) {
    const player = players[id];
    if (player.retired) continue;

    if (tier === 'u20') {
      if (getAge(player.birthDate, onDate) > 20) continue;
      add(player.nationalityId, player);
      if (
        !player.naturalized
        && player.secondNationalityId
        && player.secondNationalityId !== player.nationalityId
      ) {
        add(player.secondNationalityId, player);
      }
      continue;
    }

    if (player.capTiedCountryId) {
      add(player.capTiedCountryId, player);
    } else if (player.naturalized) {
      // Naturalized players represent only their current sporting nationality
      add(player.nationalityId, player);
    } else {
      add(player.nationalityId, player);
      if (player.secondNationalityId && player.secondNationalityId !== player.nationalityId) {
        add(player.secondNationalityId, player);
      }
    }
  }

  return buckets;
}

export function selectNationalSquad(
  eligible: readonly Player[],
  targetSize: number,
  excludeIds?: ReadonlySet<PlayerId>,
): PlayerId[] {
  const clampedTarget = Math.min(MAJOR_NT_SQUAD, Math.max(MIN_NT_SQUAD, targetSize));
  const healthy = eligible.filter(
    (p) => !p.retired && p.injury === null && !(excludeIds && excludeIds.has(p.id)),
  );
  if (healthy.length === 0) return [];

  const scored = healthy
    .map((player) => ({ player, score: computeCallUpScore(player) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.player.id.localeCompare(b.player.id);
    });

  const byGroup: Record<PosGroup, typeof scored> = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const item of scored) {
    byGroup[POSITION_GROUP[item.player.position]].push(item);
  }

  // 23-man squads: 3 GK / 7 DF / 7 MF / 6 FW. Major finals (26) keep the
  // larger defensive and attacking bench: 3 / 8 / 8 / 7.
  const quotas: Record<PosGroup, number> =
    clampedTarget >= MAJOR_NT_SQUAD
      ? { GK: 3, DEF: 8, MID: 8, FWD: 7 }
      : clampedTarget >= STANDARD_NT_SQUAD
        ? { GK: 3, DEF: 7, MID: 7, FWD: 6 }
        : { GK: 3, DEF: 6, MID: 6, FWD: 6 };

  const picked = new Set<PlayerId>();
  const result: PlayerId[] = [];

  const takeFrom = (list: typeof scored, count: number) => {
    let taken = 0;
    for (const item of list) {
      if (taken >= count || result.length >= clampedTarget) break;
      if (picked.has(item.player.id)) continue;
      picked.add(item.player.id);
      result.push(item.player.id);
      taken += 1;
    }
  };

  takeFrom(byGroup.GK, quotas.GK);
  takeFrom(byGroup.DEF, quotas.DEF);
  takeFrom(byGroup.MID, quotas.MID);
  takeFrom(byGroup.FWD, quotas.FWD);

  // Fill any remaining slots up to clampedTarget from highest-scoring remaining players
  if (result.length < clampedTarget) {
    takeFrom(scored, clampedTarget - result.length);
  }

  return result;
}

function createEmptyNationalTeam(
  countryId: CountryId,
  tier: NationalTeamTier,
  initialRank: number,
  points: number,
  venue: { stadium: string; city: string },
): NationalTeam {
  return {
    id: nationalTeamIdFor(countryId, tier),
    countryId,
    tier,
    active: false,
    fifaPoints: points,
    fifaRank: initialRank,
    previousFifaRank: initialRank,
    strengthTier: getStrengthTierFromRank(initialRank),
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
    stadium: venue.stadium,
    city: venue.city,
  };
}

export function bootstrapNationalTeams(state: GameState, onDate: string): void {
  if (!state.nationalTeams) {
    state.nationalTeams = {};
  }

  const countries = Object.values(state.countries).sort((a, b) => {
    const rankA = a.fifaRank ?? 211;
    const rankB = b.fifaRank ?? 211;
    if (rankA !== rankB) return rankA - rankB;
    return a.id.localeCompare(b.id);
  });

  // Each world gets its own starting order, derived from its seed. Country
  // metadata stays untouched: player/staff generation reads country.fifaRank.
  const ranks = state.seed
    ? createRng(`${state.seed}:fifa-seed`).shuffle(countries.map((_, index) => index + 1))
    : countries.map((_, index) => index + 1);

  for (let index = 0; index < countries.length; index += 1) {
    const country = countries[index];
    const rank = ranks[index];
    const points = seedFifaPoints(rank);
    const venue = deriveNationalTeamVenue(state, country.id);
    for (const tier of ['senior', 'u20'] as const) {
      const id = nationalTeamIdFor(country.id, tier);
      if (!state.nationalTeams[id]) {
        state.nationalTeams[id] = createEmptyNationalTeam(country.id, tier, rank, points, venue);
      }
    }
  }

  refreshNationalTeamSquads(state, onDate);
}

export function refreshNationalTeamSquads(
  state: GameState,
  onDate: string,
  targetSizeByTeam?: Record<NationalTeamId, number>,
): void {
  if (!state.nationalTeams) return;

  const seniorBuckets = buildEligiblePlayerBuckets(state.players, 'senior', onDate);
  const u20Buckets = buildEligiblePlayerBuckets(state.players, 'u20', onDate);

  const allTeams = Object.values(state.nationalTeams);
  const seniorTeams = allTeams
    .filter((t) => t.tier === 'senior')
    .sort((a, b) => a.fifaRank - b.fifaRank || a.countryId.localeCompare(b.countryId));
  const u20Teams = allTeams
    .filter((t) => t.tier === 'u20')
    .sort((a, b) => a.fifaRank - b.fifaRank || a.countryId.localeCompare(b.countryId));

  const claimedSenior = new Set<PlayerId>();

  for (const team of seniorTeams) {
    const pool = seniorBuckets.get(team.countryId) ?? [];
    const availableUnclaimed = pool.filter((p) => !claimedSenior.has(p.id));
    const hasKeeper = availableUnclaimed.some((p) => p.position === 'GK');
    if (availableUnclaimed.length < MIN_NT_SQUAD || !hasKeeper) {
      team.active = false;
      team.squadPlayerIds = [];
      continue;
    }

    const target = targetSizeByTeam?.[team.id] ?? STANDARD_NT_SQUAD;
    let squad = selectNationalSquad(availableUnclaimed, target, claimedSenior);
    // Fallback if injuries temporarily pushed healthy count below MIN_NT_SQUAD while total pool >= 21
    if (squad.length < MIN_NT_SQUAD) {
      const picked = new Set(squad);
      for (const p of availableUnclaimed) {
        if (squad.length >= MIN_NT_SQUAD) break;
        if (!picked.has(p.id)) {
          picked.add(p.id);
          squad.push(p.id);
        }
      }
    }
    team.active = squad.length >= MIN_NT_SQUAD;
    team.squadPlayerIds = team.active ? squad : [];
    for (const id of team.squadPlayerIds) claimedSenior.add(id);
  }

  const claimedU20 = new Set<PlayerId>(claimedSenior);

  for (const team of u20Teams) {
    const pool = u20Buckets.get(team.countryId) ?? [];
    const availableUnclaimed = pool.filter((p) => !claimedU20.has(p.id));
    const hasKeeper = availableUnclaimed.some((p) => p.position === 'GK');
    if (availableUnclaimed.length < MIN_NT_SQUAD || !hasKeeper) {
      team.active = false;
      team.squadPlayerIds = [];
      continue;
    }

    const target = targetSizeByTeam?.[team.id] ?? STANDARD_NT_SQUAD;
    let squad = selectNationalSquad(availableUnclaimed, target, claimedU20);
    if (squad.length < MIN_NT_SQUAD) {
      const picked = new Set(squad);
      for (const p of availableUnclaimed) {
        if (squad.length >= MIN_NT_SQUAD) break;
        if (!picked.has(p.id)) {
          picked.add(p.id);
          squad.push(p.id);
        }
      }
    }
    team.active = squad.length >= MIN_NT_SQUAD;
    team.squadPlayerIds = team.active ? squad : [];
    for (const id of team.squadPlayerIds) claimedU20.add(id);
  }
}
