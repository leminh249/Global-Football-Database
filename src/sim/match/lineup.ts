import { FORMATION_SLOTS, POSITION_GROUP } from '../../domain/constants';
import { getOverallRating } from '../../domain/ratings';
import type { Club, Formation, Lineup, LineupAbsence, Player, Position, Staff } from '../../domain/types';
import type { Rng } from '../rng';

export interface LineupSelectionInput {
  club: Club;
  players: Player[];
  youthPlayers?: Player[];
  staff: Staff[];
  formation?: Formation;
  rng: Rng;
  isInternational?: boolean;
}

const FORMATIONS = Object.keys(FORMATION_SLOTS) as Formation[];
const BENCH_GROUP_NUMS = [0, 1, 2, 3] as const;

const POS_GROUP_NUM: Record<Position, number> = {
  GK: 0,
  CB: 1,
  LB: 1,
  RB: 1,
  DM: 2,
  CM: 2,
  AM: 2,
  LW: 3,
  RW: 3,
  ST: 3,
};

function pickFormation(staff: Staff[], rng: Rng): Formation {
  const coach = staff.find((member) => member.role === 'head_coach');
  if (coach && rng.chance(0.75)) return coach.preferredFormation;
  return rng.pick(FORMATIONS);
}

function fastPositionRating(
  player: Player,
  playerGroup: number,
  slot: Position,
  slotGroup: number,
  overall: number,
): number {
  if (player.position === slot) return overall;
  const sec = player.secondaryPositions;
  for (let i = 0; i < sec.length; i += 1) {
    if (sec[i] === slot) return Math.round(overall * 0.95);
  }
  if (playerGroup === slotGroup) return Math.round(overall * 0.9);
  if (
    playerGroup !== 0
    && slotGroup !== 0
    && (playerGroup - slotGroup === 1 || slotGroup - playerGroup === 1)
  ) {
    return Math.round(overall * 0.75);
  }
  return Math.round(overall * 0.3);
}

function bestBy<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  if (items.length === 0) return undefined;
  let bestItem = items[0];
  let bestScore = score(bestItem);
  for (let i = 1; i < items.length; i += 1) {
    const item = items[i];
    const s = score(item);
    if (s > bestScore) {
      bestScore = s;
      bestItem = item;
    }
  }
  return bestItem;
}

export function selectLineup(input: LineupSelectionInput): Lineup {
  const formation = input.formation ?? pickFormation(input.staff, input.rng);
  const slots = FORMATION_SLOTS[formation];
  const overallOf = getOverallRating;

  const available: Player[] = [];
  const seniorUnavailable: Player[] = [];

  const isIntl = Boolean(input.isInternational);
  for (const player of input.players) {
    if ((!isIntl && player.clubId !== input.club.id) || player.retired) continue;

    const suspended = isIntl
      ? (player.internationalSuspensionMatches ?? 0) > 0
      : player.suspensionMatches > 0;
    if (player.injury === null && !suspended && player.fitness >= 25) {
      available.push(player);
    } else {
      seniorUnavailable.push(player);
    }
  }

  if (available.length < 11) throw new Error(`Not enough available players for ${input.club.id}`);

  const eligibleYouth = (input.youthPlayers ?? []).filter((yp) => (
    !yp.retired
    && yp.clubId === input.club.id
    && yp.injury === null
    && yp.suspensionMatches === 0
    && yp.fitness >= 50
  ));

  const calledUpYouth: Player[] = [];
  if (seniorUnavailable.length > 0 && eligibleYouth.length > 0) {
    for (const unavailable of seniorUnavailable) {
      if (input.rng.chance(0.65)) {
        const group = POSITION_GROUP[unavailable.position];
        const candidates = eligibleYouth.filter(
          (yp) => POSITION_GROUP[yp.position] === group && !calledUpYouth.some((c) => c.id === yp.id),
        );
        const candidate = bestBy(candidates, (yp) => overallOf(yp));
        if (candidate) {
          calledUpYouth.push(candidate);
        }
      }
    }
    if (available.length + calledUpYouth.length < 18) {
      const remainingYouth = eligibleYouth
        .filter((yp) => !calledUpYouth.some((c) => c.id === yp.id))
        .sort((a, b) => overallOf(b) - overallOf(a));
      for (const y of remainingYouth) {
        if (available.length + calledUpYouth.length >= 18) break;
        calledUpYouth.push(y);
      }
    }
  }

  // A matchday squad must never be short of keepers just because every senior
  // keeper is unavailable: the probabilistic call-up above can miss, and its
  // old fallback only fired when the club had no senior keeper at all, which
  // sent the highest-rated outfielder into goal. Guarantee up to two keepers
  // (starter + bench cover) from the U19s, using the senior availability bar
  // (fitness >= 25) in a keeper crisis. When even that is missing, the match
  // engine falls back to an outfield keeper rather than failing the match.
  if (!isIntl) {
    let keeperCount = 0;
    for (const p of available) if (p.position === 'GK') keeperCount += 1;
    for (const p of calledUpYouth) if (p.position === 'GK') keeperCount += 1;
    if (keeperCount < 2) {
      const youthKeepers = (input.youthPlayers ?? [])
        .filter((yp) => (
          !yp.retired
          && yp.clubId === input.club.id
          && yp.position === 'GK'
          && yp.injury === null
          && yp.suspensionMatches === 0
          && yp.fitness >= 25
          && !calledUpYouth.some((c) => c.id === yp.id)
        ))
        .sort((a, b) => overallOf(b) - overallOf(a));
      for (const keeper of youthKeepers) {
        if (keeperCount >= 2) break;
        calledUpYouth.push(keeper);
        keeperCount += 1;
      }
    }
  }

  const pool = calledUpYouth.length > 0 ? [...available, ...calledUpYouth] : available;
  const poolLen = pool.length;
  const poolOveralls = new Int32Array(poolLen);
  const poolGroups = new Uint8Array(poolLen);
  const poolFormF = new Float64Array(poolLen);
  const poolFitF = new Float64Array(poolLen);
  const poolMoraleF = new Float64Array(poolLen);
  const used = new Uint8Array(poolLen);

  for (let i = 0; i < poolLen; i += 1) {
    const p = pool[i];
    poolOveralls[i] = overallOf(p);
    poolGroups[i] = POS_GROUP_NUM[p.position];
    poolFormF[i] = 0.7 + p.form / 200;
    poolFitF[i] = 0.75 + p.fitness / 400;
    poolMoraleF[i] = 0.9 + p.morale / 1000;
  }

  const starters: Player[] = new Array(slots.length);
  const starterIds: string[] = new Array(slots.length);
  const starterOveralls = new Int32Array(slots.length);
  let remaining = poolLen;

  for (let sIdx = 0; sIdx < slots.length; sIdx += 1) {
    const slot = slots[sIdx];
    const slotGroup = POS_GROUP_NUM[slot];
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < poolLen; i += 1) {
      if (used[i]) continue;
      const rating = fastPositionRating(pool[i], poolGroups[i], slot, slotGroup, poolOveralls[i]);
      const score = rating * poolFormF[i] * poolFitF[i] * poolMoraleF[i];
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    used[bestIdx] = 1;
    remaining -= 1;
    starters[sIdx] = pool[bestIdx];
    starterIds[sIdx] = pool[bestIdx].id;
    starterOveralls[sIdx] = poolOveralls[bestIdx];
  }

  const benchIds: string[] = [];
  for (let g = 0; g < BENCH_GROUP_NUMS.length; g += 1) {
    const group = BENCH_GROUP_NUMS[g];
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < poolLen; i += 1) {
      if (used[i] || poolGroups[i] !== group) continue;
      if (poolOveralls[i] > bestScore) {
        bestScore = poolOveralls[i];
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      used[bestIdx] = 1;
      remaining -= 1;
      benchIds.push(pool[bestIdx].id);
    }
  }
  while (benchIds.length < 7 && remaining > 0) {
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < poolLen; i += 1) {
      if (used[i]) continue;
      if (poolOveralls[i] > bestScore) {
        bestScore = poolOveralls[i];
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    used[bestIdx] = 1;
    remaining -= 1;
    benchIds.push(pool[bestIdx].id);
  }

  let captain = starters[0];
  let bestCaptainScore = starterOveralls[0] + (2022 - Number(captain.birthDate.slice(0, 4))) * 0.1;
  for (let i = 1; i < starters.length; i += 1) {
    const s = starterOveralls[i] + (2022 - Number(starters[i].birthDate.slice(0, 4))) * 0.1;
    if (s > bestCaptainScore) {
      bestCaptainScore = s;
      captain = starters[i];
    }
  }

  const absences: LineupAbsence[] = seniorUnavailable
    .filter((p) => {
      const suspended = isIntl
        ? (p.internationalSuspensionMatches ?? 0) > 0
        : p.suspensionMatches > 0;
      return p.injury !== null || suspended;
    })
    .sort((a, b) => {
      const aInj = a.injury !== null ? 0 : 1;
      const bInj = b.injury !== null ? 0 : 1;
      if (aInj !== bInj) return aInj - bInj;
      return overallOf(b) - overallOf(a) || a.id.localeCompare(b.id);
    })
    .map((p): LineupAbsence => {
      const banCount = isIntl ? (p.internationalSuspensionMatches ?? 0) : p.suspensionMatches;
      const banLabel = isIntl ? `Intl ban (${banCount}m)` : `Suspended (${banCount}m)`;
      if (p.injury !== null) {
        const injDetail = `${p.injury.type} · ${p.injury.weeksOut}w`;
        return {
          playerId: p.id,
          reason: 'injured',
          detail: banCount > 0 ? `${injDetail}, ${banLabel}` : injDetail,
        };
      }
      return {
        playerId: p.id,
        reason: 'suspended',
        detail: banLabel,
      };
    });

  return {
    formation,
    starters: starterIds,
    bench: benchIds,
    captainId: captain.id,
    ...(absences.length > 0 ? { absences } : {}),
  };
}
