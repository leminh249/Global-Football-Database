import {
  MAJOR_NT_SQUAD,
  MIN_NT_SQUAD,
  POSITION_GROUP,
  STANDARD_NT_SQUAD,
  U20_MIN_GK,
  U20_NT_SQUAD,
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
import { seedFifaPoints } from './rankings';
import { deriveNationalTeamVenue } from './venues';

type PosGroup = 'GK' | 'DEF' | 'MID' | 'FWD';

export interface U20EligibilityWindow {
  editionYear: number;
  minBirthDate: string;
  maxBirthDate: string;
  squadSize: number;
  minGoalkeepers: number;
}

/**
 * Matches FIFA U-20 World Cup squad regulations (e.g. 2025 edition:
 * born 2005-01-01 to 2009-12-31, 21 players, at least 3 goalkeepers).
 */
export function getU20EligibilityWindow(editionYear: number): U20EligibilityWindow {
  return {
    editionYear,
    minBirthDate: `${editionYear - 20}-01-01`,
    maxBirthDate: `${editionYear - 16}-12-31`,
    squadSize: U20_NT_SQUAD,
    minGoalkeepers: U20_MIN_GK,
  };
}

export function resolveU20EditionYear(onDate: string, u20EditionYear?: number): number {
  return u20EditionYear ?? Number(onDate.slice(0, 4));
}

export interface CallUpScoreContext {
  tier?: NationalTeamTier;
  coachYouth?: number;
  onDate?: string;
}

export function isPlayerEligibleForNationalTeam(
  player: Player,
  tier: NationalTeamTier,
  countryId: CountryId,
  onDate: string,
  u20EditionYear?: number,
): boolean {
  if (player.retired) return false;

  if (tier === 'u20') {
    const window = getU20EligibilityWindow(resolveU20EditionYear(onDate, u20EditionYear));
    if (player.birthDate < window.minBirthDate || player.birthDate > window.maxBirthDate) {
      return false;
    }
    if (player.capTiedCountryId) {
      return player.capTiedCountryId === countryId;
    }
    if (player.nationalityId === countryId) return true;
    return !player.naturalized && player.secondNationalityId === countryId;
  }

  if (player.capTiedCountryId) {
    return player.capTiedCountryId === countryId;
  }
  if (player.naturalized) {
    return player.nationalityId === countryId;
  }
  return player.nationalityId === countryId || player.secondNationalityId === countryId;
}

export function computeCallUpScore(player: Player, context?: CallUpScoreContext): number {
  const ovr = getOverallRating(player);
  const formScore = Math.min(10, Math.max(0, player.form)) * 10;
  const fitnessScore = Math.min(100, Math.max(0, player.fitness));
  const fatiguePenalty = fitnessScore < 55 ? (55 - fitnessScore) * 0.6 : 0;
  let score = ovr * 0.55 + formScore * 0.25 + fitnessScore * 0.2 - fatiguePenalty;

  // Senior national coach preference for calling up U-20 players is gated strictly
  // on current OVR and form (never raw potential).
  if (context?.tier === 'senior' && context.onDate && getAge(player.birthDate, context.onDate) <= 20) {
    const coachYouth = context.coachYouth ?? 50;
    if (coachYouth >= 60 && player.form >= 6.5) {
      const trust = Math.min(1, (coachYouth - 50) / 50);
      const ovrFactor = Math.min(1.15, ovr / 75);
      const formFactor = Math.min(1, (player.form - 6.0) / 3.0);
      score += Math.min(3, trust * ovrFactor * formFactor * 2.8);
    } else if (coachYouth < 45 && player.form < 7.0) {
      const caution = Math.min(1, (45 - coachYouth) / 35);
      score -= Math.min(2, caution * 2);
    }
  }

  return score;
}

export function buildEligiblePlayerBuckets(
  players: Record<PlayerId, Player>,
  tier: NationalTeamTier,
  onDate: string,
  u20EditionYear?: number,
): Map<CountryId, Player[]> {
  const buckets = new Map<CountryId, Player[]>();
  const add = (countryId: CountryId, player: Player) => {
    const list = buckets.get(countryId);
    if (list) list.push(player);
    else buckets.set(countryId, [player]);
  };
  const u20Window = tier === 'u20'
    ? getU20EligibilityWindow(resolveU20EditionYear(onDate, u20EditionYear))
    : null;

  for (const id in players) {
    const player = players[id];
    if (player.retired) continue;

    if (tier === 'u20' && u20Window) {
      if (player.birthDate < u20Window.minBirthDate || player.birthDate > u20Window.maxBirthDate) {
        continue;
      }
      if (player.capTiedCountryId) {
        add(player.capTiedCountryId, player);
        continue;
      }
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
  context?: CallUpScoreContext,
): PlayerId[] {
  const clampedTarget = Math.min(MAJOR_NT_SQUAD, Math.max(MIN_NT_SQUAD, targetSize));

  // 23-man squads: 3 GK / 7 DF / 7 MF / 6 FW. Major finals (26) keep the
  // larger defensive and attacking bench: 3 / 8 / 8 / 7.
  const quotas: Record<PosGroup, number> =
    clampedTarget >= MAJOR_NT_SQUAD
      ? { GK: 3, DEF: 8, MID: 8, FWD: 7 }
      : clampedTarget >= STANDARD_NT_SQUAD
        ? { GK: 3, DEF: 7, MID: 7, FWD: 6 }
        : { GK: 3, DEF: 6, MID: 6, FWD: 6 };

  interface ScoredCandidate {
    player: Player;
    score: number;
  }

  const isBetter = (a: ScoredCandidate, b: ScoredCandidate): boolean => (
    a.score !== b.score ? a.score > b.score : a.player.id.localeCompare(b.player.id) < 0
  );

  const insertTop = (list: ScoredCandidate[], limit: number, item: ScoredCandidate): void => {
    if (list.length >= limit) {
      const worst = list[limit - 1];
      if (item.score < worst.score) return;
      if (item.score === worst.score && item.player.id.localeCompare(worst.player.id) >= 0) return;
    }
    let pos = list.length;
    while (pos > 0 && isBetter(item, list[pos - 1])) pos -= 1;
    list.splice(pos, 0, item);
    if (list.length > limit) list.pop();
  };

  const byGroup: Record<PosGroup, ScoredCandidate[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  const overallTop: ScoredCandidate[] = [];

  for (let i = 0; i < eligible.length; i += 1) {
    const player = eligible[i];
    if (player.retired || player.injury !== null || (excludeIds && excludeIds.has(player.id))) {
      continue;
    }
    const score = computeCallUpScore(player, context);
    const group = POSITION_GROUP[player.position];
    const groupList = byGroup[group];
    const groupLimit = quotas[group];
    const fitsGroup = groupList.length < groupLimit || score >= groupList[groupLimit - 1].score;
    const fitsOverall = overallTop.length < clampedTarget || score >= overallTop[clampedTarget - 1].score;
    if (!fitsGroup && !fitsOverall) continue;
    const item: ScoredCandidate = { player, score };
    if (fitsGroup) insertTop(groupList, groupLimit, item);
    if (fitsOverall) insertTop(overallTop, clampedTarget, item);
  }

  if (overallTop.length === 0) return [];

  const picked = new Set<PlayerId>();
  const result: PlayerId[] = [];

  const takeFrom = (list: ScoredCandidate[], count: number) => {
    let taken = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (taken >= count || result.length >= clampedTarget) break;
      const id = list[i].player.id;
      if (picked.has(id)) continue;
      picked.add(id);
      result.push(id);
      taken += 1;
    }
  };

  takeFrom(byGroup.GK, quotas.GK);
  takeFrom(byGroup.DEF, quotas.DEF);
  takeFrom(byGroup.MID, quotas.MID);
  takeFrom(byGroup.FWD, quotas.FWD);

  // Fill any remaining slots up to clampedTarget from highest-scoring remaining players
  if (result.length < clampedTarget) {
    takeFrom(overallTop, clampedTarget - result.length);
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

  // The starting table is the FIFA ranking snapshot shipped in countries.json
  // (18 November 2026). Only match results diverge per world after creation.
  for (let index = 0; index < countries.length; index += 1) {
    const country = countries[index];
    const rank = country.fifaRank ?? index + 1;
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
  u20EditionYear?: number,
  seniorBlockingTeamIds?: ReadonlySet<NationalTeamId>,
): void {
  if (!state.nationalTeams) return;

  const u20Window = getU20EligibilityWindow(resolveU20EditionYear(onDate, u20EditionYear));
  const seniorBuckets = buildEligiblePlayerBuckets(state.players, 'senior', onDate);
  const u20Buckets = buildEligiblePlayerBuckets(state.players, 'u20', onDate, u20Window.editionYear);

  const allTeams = Object.values(state.nationalTeams);
  const seniorTeams = allTeams
    .filter((t) => t.tier === 'senior')
    .sort((a, b) => a.fifaRank - b.fifaRank || a.countryId.localeCompare(b.countryId));
  const u20Teams = allTeams
    .filter((t) => t.tier === 'u20')
    .sort((a, b) => a.fifaRank - b.fifaRank || a.countryId.localeCompare(b.countryId));

  const claimedSenior = new Set<PlayerId>();
  const claimedSeniorForU20 = new Set<PlayerId>();

  for (const team of seniorTeams) {
    const pool = seniorBuckets.get(team.countryId) ?? [];
    const availableHealthy = pool.filter((p) => !claimedSenior.has(p.id) && p.injury === null);
    const hasKeeper = availableHealthy.some((p) => p.position === 'GK');
    if (availableHealthy.length < MIN_NT_SQUAD || !hasKeeper) {
      team.active = false;
      team.squadPlayerIds = [];
      continue;
    }

    const headCoach = team.headCoachId ? state.staff?.[team.headCoachId] : undefined;
    const target = targetSizeByTeam?.[team.id] ?? STANDARD_NT_SQUAD;
    const squad = selectNationalSquad(availableHealthy, target, claimedSenior, {
      tier: 'senior',
      coachYouth: headCoach?.attributes.youth,
      onDate,
    });
    team.active = squad.length >= MIN_NT_SQUAD;
    team.squadPlayerIds = team.active ? squad : [];
    const blocksU20 = !seniorBlockingTeamIds || seniorBlockingTeamIds.has(team.id);
    for (const id of team.squadPlayerIds) {
      claimedSenior.add(id);
      if (blocksU20) claimedSeniorForU20.add(id);
    }
  }

  const claimedU20 = new Set<PlayerId>(claimedSeniorForU20);

  for (const team of u20Teams) {
    const pool = u20Buckets.get(team.countryId) ?? [];
    const availableHealthy = pool.filter((p) => !claimedU20.has(p.id) && p.injury === null);
    const healthyGkCount = availableHealthy.filter((p) => p.position === 'GK').length;
    if (availableHealthy.length < u20Window.squadSize || healthyGkCount < u20Window.minGoalkeepers) {
      team.active = false;
      team.squadPlayerIds = [];
      continue;
    }

    const target = targetSizeByTeam?.[team.id] ?? u20Window.squadSize;
    const squad = selectNationalSquad(availableHealthy, target, claimedU20, {
      tier: 'u20',
      onDate,
    });
    const squadGkCount = squad.filter((id) => state.players[id]?.position === 'GK').length;
    team.active = squad.length >= u20Window.squadSize && squadGkCount >= u20Window.minGoalkeepers;
    team.squadPlayerIds = team.active ? squad : [];
    for (const id of team.squadPlayerIds) claimedU20.add(id);
  }
}
