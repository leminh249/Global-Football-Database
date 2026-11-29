import { POSITION_GROUP } from '../../domain/constants';
import { seasonIdFor } from '../../domain/format';
import { getOverallRating } from '../../domain/ratings';
import type { Club, Player, PlayerClubHistory, PlayerTransferHistory, Position } from '../../domain/types';
import type { Rng } from '../rng';

const MIN_HISTORY_AGE = 20;
const MAX_HISTORY_YEARS = 8;
const DEBUT_AGE = 18;

interface ClubLookupIndex {
  byId: Map<string, Club>;
  byCountry: Map<string, Club[]>;
}

const clubIndexCache = new WeakMap<readonly Club[], ClubLookupIndex>();

function getClubIndex(clubs: readonly Club[]): ClubLookupIndex {
  let cached = clubIndexCache.get(clubs);
  if (cached) return cached;

  const byId = new Map<string, Club>();
  const byCountry = new Map<string, Club[]>();
  for (const club of clubs) {
    byId.set(club.id, club);
    const list = byCountry.get(club.countryId);
    if (list) list.push(club);
    else byCountry.set(club.countryId, [club]);
  }
  cached = { byId, byCountry };
  clubIndexCache.set(clubs, cached);
  return cached;
}

export function seedPreCareerHistory(
  player: Player,
  clubs: Club[],
  rng: Rng,
  currentSeasonYear: number,
): Player {
  if (clubs.length === 0) {
    return { ...player, clubHistory: [], transferHistory: [] };
  }

  const birthYear = Number(player.birthDate.slice(0, 4));
  const age = currentSeasonYear - birthYear;
  if (!Number.isFinite(age) || age < MIN_HISTORY_AGE) {
    return { ...player, clubHistory: [], transferHistory: [] };
  }
  // Late professional debuts exist, but become much rarer with age.
  if (rng.chance(age < 25 ? 0.03 : age < 30 ? 0.01 : 0.002)) {
    return { ...player, clubHistory: [], transferHistory: [] };
  }

  const pastYears = Math.min(MAX_HISTORY_YEARS, age - DEBUT_AGE);
  if (pastYears <= 0) {
    return { ...player, clubHistory: [], transferHistory: [] };
  }

  const index = getClubIndex(clubs);
  const domesticClubs = index.byCountry.get(player.nationalityId) ?? [];
  const pool = domesticClubs.length > 0 ? domesticClubs : clubs;
  const rating = getOverallRating(player);

  // Divide past years into 1-3 distinct stints of 2-4 seasons each
  const stints: Array<{ club: Club; seasons: number; gapBefore: number }> = [];
  const gapBeforeCurrent = pastYears > 1 && rng.chance(0.05)
    ? rng.int(1, Math.min(3, pastYears - 1))
    : 0;
  let remainingYears = pastYears - gapBeforeCurrent;

  while (remainingYears > 0) {
    const gapBefore = stints.length > 0 && remainingYears > 1 && rng.chance(0.05)
      ? rng.int(1, Math.min(3, remainingYears - 1))
      : 0;
    remainingYears -= gapBefore;
    const stintLength = Math.min(remainingYears, rng.int(2, 4));
    remainingYears -= stintLength;

    let selectedClub: Club;
    if (remainingYears === 0 && player.clubId && rng.chance(0.5)) {
      // Final past stint at current club
      const current = index.byId.get(player.clubId);
      selectedClub = current ?? rng.pick(pool);
    } else {
      // Pick club suitable for player tier/nationality
      const candidates = pool.filter((c) => Math.abs(c.reputation - (rating - 5)) <= 25);
      selectedClub = candidates.length > 0 ? rng.pick(candidates) : rng.pick(pool);
    }

    // Avoid adjacent identical clubs if possible
    if (stints.length > 0 && stints[stints.length - 1].club.id === selectedClub.id && pool.length > 1) {
      const alt = pool.filter((c) => c.id !== selectedClub.id);
      if (alt.length > 0) selectedClub = rng.pick(alt);
    }

    stints.push({ club: selectedClub, seasons: stintLength, gapBefore });
  }

  const history: PlayerClubHistory[] = [];
  const transferHistory: PlayerTransferHistory[] = [];
  let seasonYear = currentSeasonYear - pastYears;
  let previousClubId: string | null = null;

  for (let sIdx = 0; sIdx < stints.length; sIdx += 1) {
    const stint = stints[sIdx];
    const stintClub = stint.club;
    seasonYear += stint.gapBefore;
    if (stint.gapBefore > 0) previousClubId = null;

    // Record transfer into this stint
    const transferSeasonId = seasonIdFor(seasonYear);
    const estimatedFee = previousClubId === null
      ? 0 // Initial contract or return after a career break.
      : Math.round(Math.max(50_000, player.value * (0.4 + rng.next() * 0.7)) / 10_000) * 10_000;

    transferHistory.push({
      transferId: `pre-transfer:${player.id}:${previousClubId ?? 'free'}:${stintClub.id}:${transferSeasonId}`,
      seasonId: transferSeasonId,
      fromClubId: previousClubId,
      toClubId: stintClub.id,
      fee: estimatedFee,
    });
    previousClubId = stintClub.id;

    for (let yr = 0; yr < stint.seasons; yr += 1) {
      const currSeasonId = seasonIdFor(seasonYear);
      const appearances = rng.int(10, 34);
      const { goals, assists } = statLine(player.position, appearances, rng);
      const avgRating = appearances === 0
        ? 0
        : Math.min(
          8.8,
          Math.max(
            6.1,
            6.6
              + (rating - 65) * 0.015
              + (goals * 0.35 + assists * 0.25) / appearances,
          ),
        );
      const ratingSum = Math.round(appearances * avgRating * 10) / 10;

      history.push({
        seasonId: currSeasonId,
        clubId: stintClub.id,
        appearances,
        goals,
        assists,
        ratingSum,
      });

      seasonYear += 1;
    }
  }

  // A return after years away is a free-agent signing, even at the same club.
  if (gapBeforeCurrent > 0) previousClubId = null;
  if (player.clubId && (gapBeforeCurrent > 0 || (previousClubId && previousClubId !== player.clubId))) {
    const joinSeasonId = seasonIdFor(currentSeasonYear);
    transferHistory.push({
      transferId: `pre-transfer:${player.id}:${previousClubId ?? 'free'}:${player.clubId}:${joinSeasonId}`,
      seasonId: joinSeasonId,
      fromClubId: previousClubId,
      toClubId: player.clubId,
      fee: previousClubId === null ? 0 : Math.round(Math.max(100_000, player.value * (0.8 + rng.next() * 0.5)) / 10_000) * 10_000,
    });
  }

  let residencyCountryId: Player['residencyCountryId'];
  let residencySeasons: Player['residencySeasons'];
  if (!player.naturalized && !player.capTiedCountryId && player.clubId) {
    const currentClub = index.byId.get(player.clubId);
    if (
      currentClub
      && currentClub.countryId !== player.nationalityId
      && currentClub.countryId !== player.secondNationalityId
    ) {
      let consecutive = 0;
      let expectedYear = currentSeasonYear - 1;
      for (let i = history.length - 1; i >= 0; i -= 1) {
        if (history[i].seasonId !== seasonIdFor(expectedYear)) break;
        const entryClub = index.byId.get(history[i].clubId);
        if (entryClub?.countryId === currentClub.countryId) {
          consecutive += 1;
          expectedYear -= 1;
        } else {
          break;
        }
      }
      if (consecutive > 0) {
        residencyCountryId = currentClub.countryId;
        residencySeasons = Math.min(4, consecutive);
      }
    }
  }

  return {
    ...player,
    clubHistory: history,
    transferHistory,
    ...(residencyCountryId ? { residencyCountryId, residencySeasons } : {}),
  };
}

function statLine(
  position: Position,
  appearances: number,
  rng: Rng,
): { goals: number; assists: number } {
  const group = POSITION_GROUP[position];
  if (group === 'GK') {
    return { goals: 0, assists: appearances > 0 && rng.chance(0.05) ? 1 : 0 };
  }

  const goalCeiling = group === 'DEF' ? 4 : group === 'MID' ? 12 : 24;
  const assistCeiling = group === 'DEF' ? 6 : group === 'MID' ? 14 : 14;
  return {
    goals: rng.int(0, Math.min(goalCeiling, appearances)),
    assists: rng.int(0, Math.min(assistCeiling, appearances)),
  };
}
