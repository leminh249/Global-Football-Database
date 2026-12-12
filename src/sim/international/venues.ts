import { getMajorStadiumsByCountry } from '../../data/seedData';
import type { CountryId, FixtureStage, GameState, NationalTeamId } from '../../domain/types';
import type { Rng } from '../rng';

export interface VenueInfo {
  stadium: string;
  city: string;
}

export interface StadiumVenue extends VenueInfo {
  capacity: number;
  countryId: CountryId;
}

export interface TournamentVenuePoolOptions {
  venuePoolMin: number;
  venuePoolMax: number;
  baseMatchMinCapacity: number;
  minStadiumsPerCoHost?: number;
}

export interface FixtureVenueOptions {
  stage?: FixtureStage;
  isOpeningMatch?: boolean;
  fixtureIndex?: number;
  poolOptions?: TournamentVenuePoolOptions;
  marqueeMinCapacity?: number;
  semiFinalMinCapacity?: number;
}

export type HostStadiumVenue = StadiumVenue & { hostId: NationalTeamId };

export function normalizeStadiumKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Merges live club stadiums with curated national/major stadiums for a country,
 * deduplicating by normalized name and aliases while always preserving the higher
 * capacity (so World Editor expansions take effect immediately).
 * Skips supplemental seed stadiums when `state.clubs` is completely empty so
 * club-less synthetic unit-test worlds stay unskewed.
 */
export function getCountryStadiumPool(
  state: GameState,
  countryId: CountryId,
  countryClubsOverride?: readonly { stadium: string; city: string; capacity: number }[],
  hasAnyClubsOverride?: boolean,
): StadiumVenue[] {
  const hasAnyClubs = hasAnyClubsOverride ?? Object.keys(state.clubs ?? {}).length > 0;
  const clubsForCountry = countryClubsOverride
    ?? (hasAnyClubs
      ? Object.values(state.clubs ?? {}).filter((c) => c.countryId === countryId)
      : []);

  const byKey = new Map<string, StadiumVenue>();
  const aliasToKey = new Map<string, string>();

  if (hasAnyClubs) {
    for (const seed of getMajorStadiumsByCountry(countryId)) {
      const key = normalizeStadiumKey(seed.stadium);
      if (!key) continue;
      aliasToKey.set(key, key);
      for (const alias of seed.aliases ?? []) {
        const aliasKey = normalizeStadiumKey(alias);
        if (aliasKey) aliasToKey.set(aliasKey, key);
      }
      const existing = byKey.get(key);
      if (!existing || seed.capacity > existing.capacity) {
        byKey.set(key, {
          countryId,
          stadium: seed.stadium,
          city: seed.city,
          capacity: seed.capacity,
        });
      }
    }
  }

  for (const club of clubsForCountry) {
    const rawName = club.stadium?.trim() ?? '';
    if (!rawName) continue;
    const rawKey = normalizeStadiumKey(rawName);
    const key = aliasToKey.get(rawKey) ?? rawKey;
    const capacity = club.capacity ?? 0;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        countryId,
        stadium: rawName,
        city: club.city,
        capacity,
      });
    } else if (capacity > existing.capacity) {
      byKey.set(key, {
        countryId,
        stadium: rawName,
        city: club.city || existing.city,
        capacity,
      });
    }
  }

  return [...byKey.values()].sort(
    (a, b) => b.capacity - a.capacity || a.stadium.localeCompare(b.stadium),
  );
}

export function deriveNationalTeamVenue(
  state: GameState,
  countryId: CountryId,
): VenueInfo {
  const pool = getCountryStadiumPool(state, countryId);
  if (pool.length > 0) {
    return { stadium: pool[0].stadium, city: pool[0].city };
  }

  const name = state.countries[countryId]?.name ?? countryId;
  return { stadium: `${name} National Stadium`, city: name };
}

export function deriveCountryVenues(
  state: GameState,
  countryId: CountryId,
  limit = 10,
): VenueInfo[] {
  const pool = getCountryStadiumPool(state, countryId);
  if (pool.length > 0) {
    return pool.slice(0, limit).map(({ stadium, city }) => ({ stadium, city }));
  }
  return [deriveNationalTeamVenue(state, countryId)];
}

export function pickVenueHost(
  hosts: readonly NationalTeamId[],
  home: NationalTeamId,
  away: NationalTeamId,
  rng: Rng,
): NationalTeamId | null {
  if (hosts.length === 0) return null;
  if (hosts.includes(home)) return home;
  if (hosts.includes(away)) return away;
  return rng.pick(hosts);
}

/**
 * Selects a balanced multi-stadium tournament pool across 1-4 host nations,
 * guaranteeing each co-host representation while retaining the highest-capacity
 * marquee venues up to `venuePoolMax`.
 */
export function selectTournamentVenuePool(
  state: GameState,
  hosts: readonly NationalTeamId[],
  options: TournamentVenuePoolOptions = {
    venuePoolMin: 4,
    venuePoolMax: 12,
    baseMatchMinCapacity: 0,
    minStadiumsPerCoHost: 1,
  },
): HostStadiumVenue[] {
  if (hosts.length === 0) return [];
  const maxVenues = Math.max(1, options.venuePoolMax);
  const minPerHost = Math.max(1, options.minStadiumsPerCoHost ?? 1);

  const perHostQualified = new Map<NationalTeamId, HostStadiumVenue[]>();
  const perHostFallback = new Map<NationalTeamId, HostStadiumVenue[]>();

  for (const hostId of hosts) {
    const countryId = state.nationalTeams?.[hostId]?.countryId ?? state.clubs?.[hostId]?.countryId;
    if (!countryId) {
      const synth: HostStadiumVenue = {
        hostId,
        countryId: hostId,
        stadium: `${hostId} National Stadium`,
        city: hostId,
        capacity: 0,
      };
      perHostQualified.set(hostId, [synth]);
      perHostFallback.set(hostId, []);
      continue;
    }

    const fullPool = getCountryStadiumPool(state, countryId);
    if (fullPool.length === 0) {
      const fallbackVenue = deriveNationalTeamVenue(state, countryId);
      const synth: HostStadiumVenue = {
        hostId,
        countryId,
        stadium: fallbackVenue.stadium,
        city: fallbackVenue.city,
        capacity: 0,
      };
      perHostQualified.set(hostId, [synth]);
      perHostFallback.set(hostId, []);
      continue;
    }

    const qualified = fullPool
      .filter((v) => v.capacity >= options.baseMatchMinCapacity)
      .map((v) => ({ ...v, hostId }));
    const below = fullPool
      .filter((v) => v.capacity < options.baseMatchMinCapacity)
      .map((v) => ({ ...v, hostId }));

    perHostQualified.set(hostId, qualified);
    perHostFallback.set(hostId, below);
  }

  const chosen: HostStadiumVenue[] = [];
  const chosenKeys = new Set<string>();
  const tryAdd = (venue: HostStadiumVenue): boolean => {
    if (chosen.length >= maxVenues) return false;
    const key = `${venue.countryId}:${normalizeStadiumKey(venue.stadium)}`;
    if (chosenKeys.has(key)) return false;
    chosenKeys.add(key);
    chosen.push(venue);
    return true;
  };

  // Phase 1: guarantee each co-host contributes its top venues (at least minPerHost when available).
  const guaranteedPerHost = Math.min(minPerHost, Math.max(1, Math.floor(maxVenues / hosts.length)));
  for (let slot = 0; slot < guaranteedPerHost; slot += 1) {
    for (const hostId of hosts) {
      const q = perHostQualified.get(hostId) ?? [];
      const b = perHostFallback.get(hostId) ?? [];
      const combined = [...q, ...b];
      if (slot < combined.length) {
        tryAdd(combined[slot]);
      }
    }
  }

  // Phase 2: fill remaining slots up to venuePoolMax from all qualified stadiums by highest capacity.
  const remainingQualified = hosts
    .flatMap((hostId) => perHostQualified.get(hostId) ?? [])
    .sort((a, b) => b.capacity - a.capacity || a.stadium.localeCompare(b.stadium));
  for (const venue of remainingQualified) {
    if (chosen.length >= maxVenues) break;
    tryAdd(venue);
  }

  // Phase 3: if still under venuePoolMin (e.g. small/custom worlds), add remaining below-threshold venues.
  if (chosen.length < options.venuePoolMin) {
    const remainingBelow = hosts
      .flatMap((hostId) => perHostFallback.get(hostId) ?? [])
      .sort((a, b) => b.capacity - a.capacity || a.stadium.localeCompare(b.stadium));
    for (const venue of remainingBelow) {
      if (chosen.length >= options.venuePoolMin) break;
      tryAdd(venue);
    }
  }

  return chosen.sort((a, b) => b.capacity - a.capacity || a.stadium.localeCompare(b.stadium));
}

export function pickFixtureVenue(
  state: GameState,
  hosts: readonly NationalTeamId[],
  home: NationalTeamId,
  away: NationalTeamId,
  rng: Rng,
  options?: FixtureVenueOptions,
): { venueHostId: NationalTeamId; venueStadium: string; venueCity: string } | null {
  if (hosts.length === 0) return null;

  if (!options) {
    const venueHostId = pickVenueHost(hosts, home, away, rng);
    if (!venueHostId) return null;

    const countryId = state.nationalTeams?.[venueHostId]?.countryId ?? state.clubs?.[venueHostId]?.countryId;
    if (!countryId) {
      return {
        venueHostId,
        venueStadium: `${venueHostId} National Stadium`,
        venueCity: venueHostId,
      };
    }

    const venues = deriveCountryVenues(state, countryId);
    const picked = rng.pick(venues);
    return {
      venueHostId,
      venueStadium: picked.stadium,
      venueCity: picked.city,
    };
  }

  const pool = selectTournamentVenuePool(state, hosts, options.poolOptions);
  if (pool.length === 0) return null;

  const playingHost = hosts.includes(home) ? home : hosts.includes(away) ? away : null;
  const toResult = (v: HostStadiumVenue) => ({
    venueHostId: v.hostId,
    venueStadium: v.stadium,
    venueCity: v.city,
  });

  if (options.stage === 'final' || options.isOpeningMatch) {
    const minCap = options.marqueeMinCapacity ?? 0;
    const marquee = pool.filter((v) => v.capacity >= minCap);
    const candidates = marquee.length > 0 ? marquee : pool.slice(0, Math.min(2, pool.length));
    if (options.isOpeningMatch) {
      // The opener always belongs to the first host's main stadium (its
      // largest pool venue), even when that stadium is below the marquee
      // threshold — e.g. New Zealand co-hosting with Australia opens at Eden
      // Park, not the MCG. Only fall back when the first host has no venue.
      const firstHostVenues = pool.filter((v) => v.hostId === hosts[0]);
      if (firstHostVenues.length > 0) return toResult(firstHostVenues[0]);
      if (playingHost) {
        const hostMarquee = candidates.filter((v) => v.hostId === playingHost);
        if (hostMarquee.length > 0) return toResult(hostMarquee[0]);
      }
    }
    return toResult(candidates[0]);
  }

  if (options.stage === 'semi_final' || options.stage === 'third_place') {
    const minCap = options.semiFinalMinCapacity ?? 0;
    const semiPool = pool.filter((v) => v.capacity >= minCap);
    const candidates = semiPool.length > 0 ? semiPool : pool.slice(0, Math.min(4, pool.length));
    if (playingHost) {
      const hostSemi = candidates.filter((v) => v.hostId === playingHost);
      if (hostSemi.length > 0) return toResult(hostSemi[0]);
    }
    if (options.fixtureIndex !== undefined) {
      return toResult(candidates[options.fixtureIndex % candidates.length]);
    }
    return toResult(rng.pick(candidates));
  }

  if (playingHost) {
    const hostPool = pool.filter((v) => v.hostId === playingHost);
    if (hostPool.length > 0) {
      const picked =
        options.fixtureIndex !== undefined
          ? hostPool[Math.floor(options.fixtureIndex / 2) % hostPool.length]
          : rng.pick(hostPool);
      return toResult(picked);
    }
  }

  const picked =
    options.fixtureIndex !== undefined
      ? pool[options.fixtureIndex % pool.length]
      : rng.pick(pool);
  return toResult(picked);
}
