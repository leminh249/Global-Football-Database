import type {
  CompetitionId,
  Confederation,
  CountryId,
  GameState,
  NationalTeam,
  NationalTeamId,
} from '../../domain/types';
import type { Rng } from '../rng';
import {
  HOST_CAPABLE_COUNTRY_IDS,
  pickHostCount,
  WORLD_CUP_SLOTS,
} from './competitions';
import { getCountryStadiumPool, type StadiumVenue, type TournamentVenuePoolOptions } from './venues';

export interface CapacityTierRule {
  minCapacity: number;
  minCount: number;
}

export interface HostingRequirementSpec {
  venuePoolMin: number;
  venuePoolMax: number;
  capacityTiers: readonly CapacityTierRule[];
  marqueeMinCapacity: number;
  semiFinalMinCapacity: number;
  minStadiumsPerCoHost: number;
  coHostPrimaryMinCapacity?: number;
  coHostSecondaryMinCapacity?: number;
  baseMatchMinCapacity: number;
  minDevScoreSolo: number;
  minDevScoreCoHost: number;
  allowedHostCounts: readonly number[];
  allowCrossConfederation: boolean;
}

export interface FootballInfraIndex {
  hasClubs: boolean;
  clubsByCountry: Map<CountryId, Array<{ reputation: number; capacity: number; stadium: string; city: string }>>;
  leaguesByCountry: Map<CountryId, number>;
}

export function buildFootballInfraIndex(state: GameState): FootballInfraIndex {
  const clubsByCountry = new Map<CountryId, Array<{ reputation: number; capacity: number; stadium: string; city: string }>>();
  let clubTotal = 0;
  for (const club of Object.values(state.clubs ?? {})) {
    clubTotal += 1;
    const list = clubsByCountry.get(club.countryId);
    const entry = {
      reputation: club.reputation ?? 0,
      capacity: club.capacity ?? 0,
      stadium: club.stadium ?? '',
      city: club.city ?? '',
    };
    if (list) list.push(entry);
    else clubsByCountry.set(club.countryId, [entry]);
  }
  const leaguesByCountry = new Map<CountryId, number>();
  for (const comp of Object.values(state.competitions ?? {})) {
    if (comp.type === 'league' && comp.countryId) {
      leaguesByCountry.set(comp.countryId, (leaguesByCountry.get(comp.countryId) ?? 0) + 1);
    }
  }
  return { hasClubs: clubTotal > 0, clubsByCountry, leaguesByCountry };
}

/**
 * Evaluates how developed or actively developing a country's football ecosystem is
 * using live national-team rankings & momentum, country strength, proven hosting
 * pedigree, domestic league pyramid depth, club reputation, and distinct stadium capacity.
 */
export function computeFootballDevelopmentScore(
  state: GameState,
  countryId: CountryId,
  infra?: FootballInfraIndex,
): number {
  const country = state.countries[countryId];
  if (!country) return 0;

  const seniorNt = state.nationalTeams?.[`nt:senior:${countryId}`];
  const u20Nt = state.nationalTeams?.[`nt:u20:${countryId}`];
  const seniorRank = seniorNt?.fifaRank ?? country.fifaRank ?? 211;
  const u20Rank = u20Nt?.fifaRank ?? seniorRank;
  const effectiveRank = Math.round(seniorRank * 0.6 + u20Rank * 0.4);
  const rankPts = Math.max(0, Math.round(((170 - effectiveRank) / 170) * 40));

  const seniorGain =
    seniorNt && Number.isFinite(seniorNt.previousFifaRank)
      ? Math.max(0, seniorNt.previousFifaRank - seniorNt.fifaRank)
      : 0;
  const u20Gain =
    u20Nt && Number.isFinite(u20Nt.previousFifaRank)
      ? Math.max(0, u20Nt.previousFifaRank - u20Nt.fifaRank)
      : 0;
  const climbPts = Math.min(4, Math.floor((seniorGain + u20Gain) / 3));
  const recentWins =
    (seniorNt?.form?.filter((r) => r === 'W').length ?? 0)
    + (u20Nt?.form?.filter((r) => r === 'W').length ?? 0);
  const formPts = Math.min(4, Math.floor(recentWins / 2));

  const strengthPts = (country.strength - 1) * 7;
  const hostPts = HOST_CAPABLE_COUNTRY_IDS.has(countryId) ? 10 : 0;

  const index = infra ?? buildFootballInfraIndex(state);
  const countryClubs = index.clubsByCountry.get(countryId) ?? [];
  let clubPts = 0;
  if (countryClubs.length > 0) {
    const topClubs = [...countryClubs]
      .sort((a, b) => b.reputation - a.reputation)
      .slice(0, 8);
    const avgRep = topClubs.reduce((sum, c) => sum + c.reputation, 0) / topClubs.length;
    const repPts = Math.max(0, Math.min(25, Math.round((avgRep - 35) * 0.65)));

    const leagueCount = index.leaguesByCountry.get(countryId) ?? 0;
    const pyramidPts = leagueCount >= 2 ? 6 : countryClubs.length >= 14 ? 3 : 0;

    const mergedPool = getCountryStadiumPool(state, countryId, countryClubs, index.hasClubs);
    const distinct15k = mergedPool.filter((v) => v.capacity >= 15_000).length;
    const maxCap = mergedPool[0]?.capacity ?? 0;
    const venuePts =
      distinct15k >= 4 ? 8
        : distinct15k >= 2 ? 5
          : (distinct15k >= 1 || maxCap >= 10_000) ? 2
            : 0;
    clubPts = repPts + pyramidPts + venuePts;
  }

  return rankPts + climbPts + formPts + strengthPts + hostPts + clubPts;
}

const DEFAULT_REQUIREMENT: HostingRequirementSpec = {
  venuePoolMin: 2,
  venuePoolMax: 6,
  capacityTiers: [
    { minCapacity: 15_000, minCount: 1 },
    { minCapacity: 8_000, minCount: 2 },
  ],
  marqueeMinCapacity: 15_000,
  semiFinalMinCapacity: 10_000,
  minStadiumsPerCoHost: 1,
  baseMatchMinCapacity: 8_000,
  minDevScoreSolo: 14,
  minDevScoreCoHost: 10,
  allowedHostCounts: [1, 2],
  allowCrossConfederation: false,
};

const U20_CONTINENTAL_SPEC: HostingRequirementSpec = {
  venuePoolMin: 3,
  venuePoolMax: 6,
  capacityTiers: [
    { minCapacity: 15_000, minCount: 1 },
    { minCapacity: 8_000, minCount: 3 },
  ],
  marqueeMinCapacity: 15_000,
  semiFinalMinCapacity: 10_000,
  minStadiumsPerCoHost: 1,
  baseMatchMinCapacity: 8_000,
  minDevScoreSolo: 24,
  minDevScoreCoHost: 16,
  allowedHostCounts: [1, 2, 3],
  allowCrossConfederation: false,
};

export const HOSTING_REQUIREMENTS: Readonly<Record<string, HostingRequirementSpec>> = {
  'competition:fifa-world-cup': {
    venuePoolMin: 8,
    venuePoolMax: 12,
    capacityTiers: [
      { minCapacity: 75_000, minCount: 1 },
      { minCapacity: 60_000, minCount: 2 },
      { minCapacity: 40_000, minCount: 8 },
    ],
    marqueeMinCapacity: 75_000,
    semiFinalMinCapacity: 60_000,
    minStadiumsPerCoHost: 2,
    coHostPrimaryMinCapacity: 40_000,
    coHostSecondaryMinCapacity: 30_000,
    baseMatchMinCapacity: 40_000,
    minDevScoreSolo: 36,
    minDevScoreCoHost: 24,
    allowedHostCounts: [1, 2, 3, 4],
    allowCrossConfederation: true,
  },
  'competition:fifa-u20-world-cup': {
    venuePoolMin: 6,
    venuePoolMax: 10,
    capacityTiers: [
      { minCapacity: 45_000, minCount: 1 },
      { minCapacity: 15_000, minCount: 6 },
    ],
    marqueeMinCapacity: 45_000,
    semiFinalMinCapacity: 30_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 15_000,
    minDevScoreSolo: 28,
    minDevScoreCoHost: 20,
    allowedHostCounts: [1, 2, 3, 4],
    allowCrossConfederation: true,
  },
  'competition:uefa-euro': {
    venuePoolMin: 8,
    venuePoolMax: 10,
    capacityTiers: [
      { minCapacity: 60_000, minCount: 1 },
      { minCapacity: 50_000, minCount: 2 },
      { minCapacity: 40_000, minCount: 6 },
      { minCapacity: 30_000, minCount: 8 },
    ],
    marqueeMinCapacity: 60_000,
    semiFinalMinCapacity: 50_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 30_000,
    minDevScoreSolo: 30,
    minDevScoreCoHost: 22,
    allowedHostCounts: [1, 2, 3, 4],
    allowCrossConfederation: false,
  },
  'competition:afc-asian-cup': {
    venuePoolMin: 8,
    venuePoolMax: 10,
    capacityTiers: [
      { minCapacity: 40_000, minCount: 1 },
      { minCapacity: 25_000, minCount: 4 },
      { minCapacity: 20_000, minCount: 8 },
    ],
    marqueeMinCapacity: 40_000,
    semiFinalMinCapacity: 30_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 20_000,
    minDevScoreSolo: 26,
    minDevScoreCoHost: 18,
    allowedHostCounts: [1, 2, 3, 4],
    allowCrossConfederation: false,
  },
  'competition:caf-afcon': {
    venuePoolMin: 6,
    venuePoolMax: 8,
    capacityTiers: [
      { minCapacity: 40_000, minCount: 2 },
      { minCapacity: 20_000, minCount: 4 },
      { minCapacity: 15_000, minCount: 6 },
    ],
    marqueeMinCapacity: 40_000,
    semiFinalMinCapacity: 30_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 15_000,
    minDevScoreSolo: 22,
    minDevScoreCoHost: 14,
    allowedHostCounts: [1, 2, 3],
    allowCrossConfederation: false,
  },
  'competition:conmebol-copa-america': {
    venuePoolMin: 6,
    venuePoolMax: 10,
    capacityTiers: [
      { minCapacity: 50_000, minCount: 1 },
      { minCapacity: 30_000, minCount: 4 },
      { minCapacity: 20_000, minCount: 6 },
    ],
    marqueeMinCapacity: 50_000,
    semiFinalMinCapacity: 40_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 20_000,
    minDevScoreSolo: 28,
    minDevScoreCoHost: 20,
    allowedHostCounts: [1, 2, 3],
    allowCrossConfederation: false,
  },
  'competition:concacaf-gold-cup': {
    venuePoolMin: 8,
    venuePoolMax: 12,
    capacityTiers: [
      { minCapacity: 50_000, minCount: 1 },
      { minCapacity: 25_000, minCount: 4 },
      { minCapacity: 18_000, minCount: 8 },
    ],
    marqueeMinCapacity: 50_000,
    semiFinalMinCapacity: 35_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 18_000,
    minDevScoreSolo: 28,
    minDevScoreCoHost: 18,
    allowedHostCounts: [1, 2, 3],
    allowCrossConfederation: false,
  },
  'competition:ofc-nations-cup': {
    venuePoolMin: 2,
    venuePoolMax: 4,
    capacityTiers: [
      { minCapacity: 15_000, minCount: 1 },
      { minCapacity: 5_000, minCount: 2 },
    ],
    marqueeMinCapacity: 15_000,
    semiFinalMinCapacity: 10_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 5_000,
    minDevScoreSolo: 8,
    minDevScoreCoHost: 6,
    allowedHostCounts: [1, 2, 3, 4],
    allowCrossConfederation: false,
  },
  'competition:uefa-u19-championship': U20_CONTINENTAL_SPEC,
  'competition:afc-u20-asian-cup': U20_CONTINENTAL_SPEC,
  'competition:conmebol-u20-championship': U20_CONTINENTAL_SPEC,
  'competition:caf-u20-afcon': U20_CONTINENTAL_SPEC,
  'competition:concacaf-u20-championship': U20_CONTINENTAL_SPEC,
  'competition:ofc-u19-championship': {
    venuePoolMin: 1,
    venuePoolMax: 3,
    capacityTiers: [{ minCapacity: 5_000, minCount: 1 }],
    marqueeMinCapacity: 5_000,
    semiFinalMinCapacity: 5_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 5_000,
    minDevScoreSolo: 6,
    minDevScoreCoHost: 4,
    allowedHostCounts: [1, 2],
    allowCrossConfederation: false,
  },
  'competition:fifa-arab-cup': {
    venuePoolMin: 4,
    venuePoolMax: 8,
    capacityTiers: [
      { minCapacity: 40_000, minCount: 1 },
      { minCapacity: 15_000, minCount: 4 },
    ],
    marqueeMinCapacity: 40_000,
    semiFinalMinCapacity: 25_000,
    minStadiumsPerCoHost: 2,
    baseMatchMinCapacity: 15_000,
    minDevScoreSolo: 32,
    minDevScoreCoHost: 32,
    allowedHostCounts: [1],
    allowCrossConfederation: false,
  },
  'competition:aff-championship': {
    venuePoolMin: 2,
    venuePoolMax: 6,
    capacityTiers: [
      { minCapacity: 20_000, minCount: 1 },
      { minCapacity: 10_000, minCount: 2 },
    ],
    marqueeMinCapacity: 20_000,
    semiFinalMinCapacity: 15_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 10_000,
    minDevScoreSolo: 14,
    minDevScoreCoHost: 10,
    allowedHostCounts: [1, 2],
    allowCrossConfederation: false,
  },
  'competition:waff-championship': {
    venuePoolMin: 2,
    venuePoolMax: 6,
    capacityTiers: [
      { minCapacity: 20_000, minCount: 1 },
      { minCapacity: 10_000, minCount: 2 },
    ],
    marqueeMinCapacity: 20_000,
    semiFinalMinCapacity: 15_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 10_000,
    minDevScoreSolo: 14,
    minDevScoreCoHost: 10,
    allowedHostCounts: [1, 2],
    allowCrossConfederation: false,
  },
  'competition:eaff-e1-championship': {
    venuePoolMin: 1,
    venuePoolMax: 3,
    capacityTiers: [
      { minCapacity: 20_000, minCount: 1 },
      { minCapacity: 10_000, minCount: 2 },
    ],
    marqueeMinCapacity: 20_000,
    semiFinalMinCapacity: 15_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 10_000,
    minDevScoreSolo: 16,
    minDevScoreCoHost: 16,
    allowedHostCounts: [1],
    allowCrossConfederation: false,
  },
  'competition:saff-championship': {
    venuePoolMin: 2,
    venuePoolMax: 4,
    capacityTiers: [
      { minCapacity: 12_000, minCount: 1 },
      { minCapacity: 8_000, minCount: 2 },
    ],
    marqueeMinCapacity: 12_000,
    semiFinalMinCapacity: 8_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 8_000,
    minDevScoreSolo: 10,
    minDevScoreCoHost: 8,
    allowedHostCounts: [1, 2],
    allowCrossConfederation: false,
  },
  'competition:cafa-nations-cup': {
    venuePoolMin: 2,
    venuePoolMax: 4,
    capacityTiers: [
      { minCapacity: 12_000, minCount: 1 },
      { minCapacity: 8_000, minCount: 2 },
    ],
    marqueeMinCapacity: 12_000,
    semiFinalMinCapacity: 8_000,
    minStadiumsPerCoHost: 1,
    baseMatchMinCapacity: 8_000,
    minDevScoreSolo: 10,
    minDevScoreCoHost: 8,
    allowedHostCounts: [1, 2],
    allowCrossConfederation: false,
  },
};

export function getHostingRequirementSpec(competitionId: CompetitionId): HostingRequirementSpec {
  return HOSTING_REQUIREMENTS[competitionId] ?? DEFAULT_REQUIREMENT;
}

export function getVenuePoolOptionsForCompetition(
  competitionId: CompetitionId,
): TournamentVenuePoolOptions {
  const spec = getHostingRequirementSpec(competitionId);
  return {
    venuePoolMin: spec.venuePoolMin,
    venuePoolMax: spec.venuePoolMax,
    baseMatchMinCapacity: spec.baseMatchMinCapacity,
    minStadiumsPerCoHost: Math.min(2, spec.minStadiumsPerCoHost),
  };
}

/**
 * Overlapping geographic subregions so neighboring countries can form realistic co-host bids.
 * Countries on borders appear in adjacent subregions (e.g. Germany in Western & Central Europe).
 */
export const GEOGRAPHIC_SUBREGIONS: readonly (readonly CountryId[])[] = [
  // UEFA
  ['country:eng', 'country:sco', 'country:wal', 'country:nir', 'country:irl'],
  ['country:esp', 'country:por', 'country:and', 'country:gib'],
  ['country:fra', 'country:bel', 'country:ned', 'country:lux', 'country:ger', 'country:sui', 'country:lie'],
  ['country:ger', 'country:aut', 'country:sui', 'country:lie', 'country:cze', 'country:svk', 'country:pol', 'country:hun'],
  ['country:ita', 'country:smr', 'country:esp', 'country:fra', 'country:por', 'country:gre', 'country:tur', 'country:cro', 'country:srb', 'country:svn', 'country:mlt', 'country:cyp', 'country:isr'],
  ['country:swe', 'country:nor', 'country:den', 'country:fin', 'country:isl', 'country:fro'],
  ['country:cro', 'country:srb', 'country:bih', 'country:mne', 'country:mkd', 'country:alb', 'country:kos', 'country:rou', 'country:bul', 'country:gre', 'country:tur', 'country:hun', 'country:ukr', 'country:pol', 'country:mda'],
  ['country:pol', 'country:ukr', 'country:ltu', 'country:lva', 'country:est', 'country:blr', 'country:svk', 'country:cze'],
  ['country:rus', 'country:tur', 'country:aze', 'country:geo', 'country:arm', 'country:kaz'],

  // AFC
  ['country:jpn', 'country:kor', 'country:chn', 'country:hkg', 'country:tpe', 'country:prk', 'country:mng', 'country:mac', 'country:gum'],
  ['country:idn', 'country:mas', 'country:tha', 'country:vie', 'country:sgp', 'country:phi', 'country:mya', 'country:cam', 'country:lao', 'country:bru', 'country:tls', 'country:aus'],
  ['country:ksa', 'country:qat', 'country:uae', 'country:kuw', 'country:bhr', 'country:oma', 'country:yem'],
  ['country:ksa', 'country:jor', 'country:irq', 'country:syr', 'country:lbn', 'country:ple', 'country:uae', 'country:qat', 'country:irn'],
  ['country:uzb', 'country:irn', 'country:tjk', 'country:kgz', 'country:tkm', 'country:afg'],
  ['country:ind', 'country:ban', 'country:pak', 'country:sri', 'country:nep', 'country:mdv', 'country:bhu'],

  // CONMEBOL
  ['country:arg', 'country:uru', 'country:chi', 'country:par'],
  ['country:bra', 'country:arg', 'country:uru', 'country:par'],
  ['country:col', 'country:ecu', 'country:per', 'country:ven', 'country:bol'],
  ['country:chi', 'country:per', 'country:bol', 'country:arg'],

  // CONCACAF
  ['country:usa', 'country:can', 'country:mex', 'country:ber'],
  ['country:mex', 'country:crc', 'country:pan', 'country:hon', 'country:slv', 'country:gua', 'country:nca', 'country:blz'],
  [
    'country:jam', 'country:tri', 'country:cub', 'country:dom', 'country:hai', 'country:cuw',
    'country:sur', 'country:guy', 'country:pur', 'country:brb', 'country:aia', 'country:atg',
    'country:aru', 'country:bah', 'country:ber', 'country:vgb', 'country:cay', 'country:dma',
    'country:grn', 'country:msr', 'country:skn', 'country:lca', 'country:vin', 'country:tca',
    'country:vir',
  ],

  // CAF
  ['country:mar', 'country:alg', 'country:tun', 'country:egy', 'country:lby', 'country:mtn'],
  ['country:nga', 'country:gha', 'country:civ', 'country:sen', 'country:mli', 'country:bfa', 'country:cmr', 'country:ben', 'country:tog', 'country:gui', 'country:gam', 'country:sle', 'country:lbr', 'country:nig', 'country:cpv', 'country:gnb'],
  ['country:cmr', 'country:cod', 'country:gab', 'country:cgo', 'country:ang', 'country:eqg', 'country:cha', 'country:cta', 'country:stp'],
  ['country:ken', 'country:tan', 'country:uga', 'country:eth', 'country:rwa', 'country:bdi', 'country:sdn', 'country:ssd', 'country:som', 'country:dji', 'country:eri', 'country:sey'],
  ['country:rsa', 'country:zam', 'country:zim', 'country:ang', 'country:nam', 'country:bot', 'country:mwi', 'country:moz', 'country:les', 'country:swz', 'country:mad', 'country:mri', 'country:com', 'country:sey'],

  // OFC
  ['country:nzl', 'country:fij', 'country:png', 'country:ncl', 'country:tah', 'country:sol', 'country:van', 'country:sam', 'country:tga', 'country:cok', 'country:asa'],
];

/** Bordering cross-confederation alliances allowed for FIFA World Cup and FIFA U-20 World Cup. */
export const CROSS_CONFEDERATION_CORRIDORS: readonly (readonly CountryId[])[] = [
  // Iberia - Maghreb (WC 2030 style)
  ['country:esp', 'country:por', 'country:mar', 'country:fra', 'country:alg', 'country:tun'],
  // Eastern Med - Red Sea (Egypt - Saudi Arabia - Greece / Turkey / Jordan)
  ['country:egy', 'country:ksa', 'country:gre', 'country:tur', 'country:jor'],
  // Trans-Tasman (Australia - New Zealand)
  ['country:aus', 'country:nzl'],
  // Americas Bridge
  ['country:usa', 'country:mex', 'country:col', 'country:crc', 'country:pan'],
  // Caucasus - Central Asia (U-20 WC 2027 style)
  ['country:aze', 'country:uzb', 'country:geo', 'country:arm', 'country:kaz', 'country:tur'],
];

const SUBREGION_SETS = GEOGRAPHIC_SUBREGIONS.map((group) => new Set(group));
const CORRIDOR_SETS = CROSS_CONFEDERATION_CORRIDORS.map((group) => new Set(group));

export function areGeographicallyCompatible(
  countryIds: readonly CountryId[],
  allowCrossConfederation: boolean,
): boolean {
  if (countryIds.length <= 1) return true;
  if (SUBREGION_SETS.some((set) => countryIds.every((id) => set.has(id)))) {
    return true;
  }
  if (
    allowCrossConfederation
    && CORRIDOR_SETS.some((set) => countryIds.every((id) => set.has(id)))
  ) {
    return true;
  }
  return false;
}

/**
 * Verifies a World Cup host combination can fit inside WORLD_CUP_SLOTS without
 * pushing any confederation below 0 direct slots (e.g. rejects two OFC co-hosts
 * since OFC has 0 direct slots, while allowing AUS+NZL since NZL takes the base host berth).
 */
export function canFitWorldCupDirectSlots(
  countryIds: readonly CountryId[],
  state: GameState,
): boolean {
  if (countryIds.length <= 1) return true;
  const counts = new Map<Confederation, number>();
  for (const cid of countryIds) {
    const conf = state.countries[cid]?.confederation;
    if (!conf) return false;
    counts.set(conf, (counts.get(conf) ?? 0) + 1);
  }

  let zeroDirectConfs = 0;
  let baseBerthConf: Confederation | null = null;
  for (const [conf, count] of counts.entries()) {
    if (WORLD_CUP_SLOTS[conf].direct === 0) {
      zeroDirectConfs += 1;
      if (count > 1) return false;
      baseBerthConf = conf;
    }
  }
  if (zeroDirectConfs > 1) return false;

  if (!baseBerthConf) {
    const firstConf = state.countries[countryIds[0]]?.confederation;
    baseBerthConf = firstConf ?? [...counts.keys()][0] ?? null;
  }

  for (const [conf, count] of counts.entries()) {
    const deducted = conf === baseBerthConf ? Math.max(0, count - 1) : count;
    if (deducted > WORLD_CUP_SLOTS[conf].direct) return false;
  }
  return true;
}

function meetsCoHostStadiumFloor(
  stadiums: readonly StadiumVenue[],
  spec: HostingRequirementSpec,
): boolean {
  if (spec.coHostPrimaryMinCapacity !== undefined && spec.coHostSecondaryMinCapacity !== undefined) {
    const primaryCount = stadiums.filter((v) => v.capacity >= spec.coHostPrimaryMinCapacity!).length;
    const secondaryCount = stadiums.filter((v) => v.capacity >= spec.coHostSecondaryMinCapacity!).length;
    return primaryCount >= 1 && secondaryCount >= spec.minStadiumsPerCoHost;
  }
  const count = stadiums.filter((v) => v.capacity >= spec.baseMatchMinCapacity).length;
  return count >= spec.minStadiumsPerCoHost;
}

export function evaluateBidEligibility(
  state: GameState,
  countryIds: readonly CountryId[],
  spec: HostingRequirementSpec,
  options?: {
    competitionId?: CompetitionId;
    infra?: FootballInfraIndex;
    stadiumsByCountry?: Map<CountryId, StadiumVenue[]>;
    devScoreByCountry?: Map<CountryId, number>;
  },
): { eligible: boolean; avgDevScore: number; totalQualifiedStadiums: number } {
  if (countryIds.length === 0) {
    return { eligible: false, avgDevScore: 0, totalQualifiedStadiums: 0 };
  }

  const infra = options?.infra ?? buildFootballInfraIndex(state);
  const getPool = (cid: CountryId): StadiumVenue[] => {
    const cached = options?.stadiumsByCountry?.get(cid);
    if (cached) return cached;
    const pool = getCountryStadiumPool(state, cid, infra.clubsByCountry.get(cid) ?? [], infra.hasClubs);
    options?.stadiumsByCountry?.set(cid, pool);
    return pool;
  };
  const getScore = (cid: CountryId): number => {
    const cached = options?.devScoreByCountry?.get(cid);
    if (cached !== undefined) return cached;
    const s = computeFootballDevelopmentScore(state, cid, infra);
    options?.devScoreByCountry?.set(cid, s);
    return s;
  };

  if (countryIds.length > 1) {
    if (!areGeographicallyCompatible(countryIds, spec.allowCrossConfederation)) {
      return { eligible: false, avgDevScore: 0, totalQualifiedStadiums: 0 };
    }
    if (
      options?.competitionId === 'competition:fifa-world-cup'
      && !canFitWorldCupDirectSlots(countryIds, state)
    ) {
      return { eligible: false, avgDevScore: 0, totalQualifiedStadiums: 0 };
    }
  }

  const minDev = countryIds.length === 1 ? spec.minDevScoreSolo : spec.minDevScoreCoHost;
  let scoreSum = 0;
  const combinedCapacities: number[] = [];

  for (const cid of countryIds) {
    const score = getScore(cid);
    if (score < minDev) {
      return { eligible: false, avgDevScore: 0, totalQualifiedStadiums: 0 };
    }
    scoreSum += score;
    const pool = getPool(cid);
    if (countryIds.length > 1 && !meetsCoHostStadiumFloor(pool, spec)) {
      return { eligible: false, avgDevScore: 0, totalQualifiedStadiums: 0 };
    }
    for (const v of pool) combinedCapacities.push(v.capacity);
  }

  for (const tier of spec.capacityTiers) {
    const meeting = combinedCapacities.filter((cap) => cap >= tier.minCapacity).length;
    if (meeting < tier.minCount) {
      return { eligible: false, avgDevScore: 0, totalQualifiedStadiums: 0 };
    }
  }

  const totalQualifiedStadiums = combinedCapacities.filter(
    (cap) => cap >= spec.baseMatchMinCapacity,
  ).length;
  return {
    eligible: true,
    avgDevScore: scoreSum / countryIds.length,
    totalQualifiedStadiums,
  };
}

export function getPrimaryHostConfederation(
  state: GameState,
  hosts: readonly NationalTeamId[],
): Confederation | undefined {
  const firstId = hosts[0];
  if (!firstId) return undefined;
  const nt = state.nationalTeams?.[firstId];
  return nt ? state.countries[nt.countryId]?.confederation : undefined;
}

function choosePreferredHostCount(
  allowed: readonly number[],
  rng: Rng,
  maxHosts?: number,
): number[] {
  const valid = allowed.filter((k) => k >= 1 && (maxHosts === undefined || k <= maxHosts));
  if (valid.length === 0) return [1];
  const rolled = pickHostCount(rng);
  const clamped = valid.reduce((best, k) =>
    Math.abs(k - rolled) < Math.abs(best - rolled) ? k : best,
  valid[0]);
  return [
    clamped,
    ...valid
      .filter((k) => k !== clamped)
      .sort((a, b) => Math.abs(a - clamped) - Math.abs(b - clamped) || a - b),
  ];
}

function enumerateCombinations<T>(items: readonly T[], k: number): T[][] {
  const result: T[][] = [];
  if (k <= 0 || k > items.length) return result;
  const current: T[] = [];
  const walk = (start: number) => {
    if (current.length === k) {
      result.push([...current]);
      return;
    }
    const need = k - current.length;
    for (let i = start; i <= items.length - need; i += 1) {
      current.push(items[i]);
      walk(i + 1);
      current.pop();
    }
  };
  walk(0);
  return result;
}

function pickWeightedEntries<T>(
  entries: readonly { value: T; weight: number }[],
  rng: Rng,
): T {
  return rng.weighted(
    entries.map((entry) => ({
      value: entry.value,
      weight: Number.isFinite(entry.weight) ? Math.max(1, Math.round(entry.weight)) : 1,
    })),
  );
}

function orderSelectedHosts(
  state: GameState,
  teams: readonly NationalTeam[],
  devScoreByCountry: Map<CountryId, number>,
  targetConfederation?: Confederation,
): NationalTeamId[] {
  const sorted = [...teams].sort((a, b) => {
    if (targetConfederation) {
      const aMatch = state.countries[a.countryId]?.confederation === targetConfederation ? 1 : 0;
      const bMatch = state.countries[b.countryId]?.confederation === targetConfederation ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
    }
    const scoreDiff =
      (devScoreByCountry.get(b.countryId) ?? 0) - (devScoreByCountry.get(a.countryId) ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return a.fifaRank - b.fifaRank || a.id.localeCompare(b.id);
  });
  return sorted.map((t) => t.id);
}

export function selectQualifiedTournamentHosts(
  state: GameState,
  competitionId: CompetitionId,
  candidates: readonly NationalTeam[],
  rng: Rng,
  options?: {
    previousHostIds?: readonly NationalTeamId[];
    targetConfederation?: Confederation;
    excludeConfederations?: readonly Confederation[];
    maxHosts?: number;
  },
): NationalTeamId[] {
  if (candidates.length === 0) return [];

  const spec = getHostingRequirementSpec(competitionId);
  const excludeConfs = new Set(options?.excludeConfederations ?? []);
  const filteredByConf = candidates.filter((team) => {
    const conf = state.countries[team.countryId]?.confederation;
    return !conf || !excludeConfs.has(conf);
  });
  if (filteredByConf.length === 0) return [];

  const prevSet = new Set(options?.previousHostIds ?? []);
  const infra = buildFootballInfraIndex(state);
  const devScoreByCountry = new Map<CountryId, number>();
  const stadiumsByCountry = new Map<CountryId, StadiumVenue[]>();

  const getScore = (cid: CountryId): number => {
    const cached = devScoreByCountry.get(cid);
    if (cached !== undefined) return cached;
    const score = computeFootballDevelopmentScore(state, cid, infra);
    devScoreByCountry.set(cid, score);
    return score;
  };
  const getPool = (cid: CountryId): StadiumVenue[] => {
    const cached = stadiumsByCountry.get(cid);
    if (cached) return cached;
    const pool = getCountryStadiumPool(state, cid, infra.clubsByCountry.get(cid) ?? [], infra.hasClubs);
    stadiumsByCountry.set(cid, pool);
    return pool;
  };

  // Club-less synthetic world fallback (e.g. unit tests with clubs: {}): skip real stadium tiers
  // while still filtering by live development score and avoiding undeveloped minnows.
  if (!infra.hasClubs) {
    let pool = filteredByConf;
    if (options?.targetConfederation) {
      pool = pool.filter(
        (t) => state.countries[t.countryId]?.confederation === options.targetConfederation,
      );
      if (competitionId === 'competition:fifa-world-cup') {
        pool = pool.filter((t) => HOST_CAPABLE_COUNTRY_IDS.has(t.countryId));
      }
      if (pool.length === 0) return [];
    }
    const nonPrev = pool.filter((t) => !prevSet.has(t.id));
    if (nonPrev.length > 0) pool = nonPrev;

    const clublessMinScore =
      competitionId === 'competition:fifa-u20-world-cup'
        ? 18
        : Math.max(1, Math.round(spec.minDevScoreCoHost * 0.7));
    let eligible = pool.filter((t) => getScore(t.countryId) >= clublessMinScore);
    if (eligible.length === 0) {
      if (options?.targetConfederation && competitionId === 'competition:fifa-u20-world-cup') {
        return [];
      }
      const sortedAll = [...pool].sort(
        (a, b) =>
          getScore(b.countryId) - getScore(a.countryId)
          || a.fifaRank - b.fifaRank
          || a.id.localeCompare(b.id),
      );
      eligible = sortedAll.slice(0, Math.max(1, Math.ceil(sortedAll.length / 2)));
    } else if (
      competitionId === 'competition:ofc-nations-cup'
      && eligible.length < Math.min(4, pool.length)
    ) {
      const sortedAll = [...pool].sort(
        (a, b) =>
          getScore(b.countryId) - getScore(a.countryId)
          || a.fifaRank - b.fifaRank
          || a.id.localeCompare(b.id),
      );
      eligible = sortedAll.slice(0, Math.min(4, Math.max(eligible.length, Math.ceil(sortedAll.length / 2))));
    }

    if (competitionId === 'competition:fifa-world-cup') {
      eligible = [...eligible]
        .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id))
        .slice(0, Math.min(6, eligible.length));
    }

    const maxAllowed = Math.min(options?.maxHosts ?? 4, eligible.length);
    const kOrder = choosePreferredHostCount(spec.allowedHostCounts, rng, maxAllowed);
    const count = Math.min(kOrder[0], eligible.length);
    const remaining = [...eligible];
    const picked: NationalTeam[] = [];
    for (let i = 0; i < count && remaining.length > 0; i += 1) {
      const chosen = pickWeightedEntries(
        remaining.map((team) => ({ value: team, weight: Math.max(1, getScore(team.countryId)) })),
        rng,
      );
      picked.push(chosen);
      const idx = remaining.indexOf(chosen);
      if (idx >= 0) remaining.splice(idx, 1);
    }
    return orderSelectedHosts(state, picked, devScoreByCountry, options?.targetConfederation);
  }

  const countOrder = choosePreferredHostCount(spec.allowedHostCounts, rng, options?.maxHosts);

  const searchWithPool = (activeCandidates: readonly NationalTeam[]): NationalTeamId[] => {
    const teamByCountry = new Map<CountryId, NationalTeam>();
    for (const t of activeCandidates) teamByCountry.set(t.countryId, t);

    const targetTeams = options?.targetConfederation
      ? activeCandidates.filter(
          (t) => state.countries[t.countryId]?.confederation === options.targetConfederation,
        )
      : activeCandidates;

    if (targetTeams.length === 0) return [];

    const activeClusters: readonly (readonly CountryId[])[] = spec.allowCrossConfederation
      ? [...GEOGRAPHIC_SUBREGIONS, ...CROSS_CONFEDERATION_CORRIDORS]
      : GEOGRAPHIC_SUBREGIONS;

    for (const k of countOrder) {
      if (k === 1) {
        const validSolos: Array<{ value: NationalTeam[]; weight: number }> = [];
        for (const team of targetTeams) {
          const check = evaluateBidEligibility(state, [team.countryId], spec, {
            competitionId,
            infra,
            stadiumsByCountry,
            devScoreByCountry,
          });
          if (check.eligible) {
            validSolos.push({ value: [team], weight: Math.max(1, check.avgDevScore) });
          }
        }
        if (validSolos.length > 0) {
          const chosen = pickWeightedEntries(validSolos, rng);
          return orderSelectedHosts(state, chosen, devScoreByCountry, options?.targetConfederation);
        }
        continue;
      }

      // k in {2, 3, 4}: enumerate valid geographic clusters.
      const seenCombos = new Set<string>();
      const validBids: Array<{ value: NationalTeam[]; weight: number }> = [];

      for (const cluster of activeClusters) {
        const eligibleInCluster = cluster
          .map((cid) => teamByCountry.get(cid))
          .filter((t): t is NationalTeam => {
            if (!t) return false;
            if (getScore(t.countryId) < spec.minDevScoreCoHost) return false;
            return meetsCoHostStadiumFloor(getPool(t.countryId), spec);
          })
          .sort(
            (a, b) =>
              getScore(b.countryId) - getScore(a.countryId)
              || a.fifaRank - b.fifaRank
              || a.id.localeCompare(b.id),
          )
          .slice(0, 10);

        if (eligibleInCluster.length < k) continue;
        if (
          options?.targetConfederation
          && !eligibleInCluster.some(
            (t) => state.countries[t.countryId]?.confederation === options.targetConfederation,
          )
        ) {
          continue;
        }

        for (const combo of enumerateCombinations(eligibleInCluster, k)) {
          if (
            options?.targetConfederation
            && !combo.some(
              (t) => state.countries[t.countryId]?.confederation === options.targetConfederation,
            )
          ) {
            continue;
          }
          const comboKey = combo
            .map((t) => t.countryId)
            .sort()
            .join('|');
          if (seenCombos.has(comboKey)) continue;
          seenCombos.add(comboKey);

          const orderedIds = orderSelectedHosts(
            state,
            combo,
            devScoreByCountry,
            options?.targetConfederation,
          );
          const orderedCountryIds = orderedIds.map((id) => state.nationalTeams![id].countryId);
          const check = evaluateBidEligibility(state, orderedCountryIds, spec, {
            competitionId,
            infra,
            stadiumsByCountry,
            devScoreByCountry,
          });
          if (!check.eligible) continue;

          const confs = new Set(orderedCountryIds.map((cid) => state.countries[cid]?.confederation));
          const cohesionBonus = confs.size === 1 ? 1.15 : 1.0;
          validBids.push({
            value: orderedIds.map((id) => state.nationalTeams![id]),
            weight: Math.max(1, check.avgDevScore * cohesionBonus),
          });
        }
      }

      if (validBids.length > 0) {
        const chosen = pickWeightedEntries(validBids, rng);
        return orderSelectedHosts(state, chosen, devScoreByCountry, options?.targetConfederation);
      }
    }

    return [];
  };

  // First try excluding previous hosts so no country hosts back-to-back editions.
  if (prevSet.size > 0) {
    const nonPrevCandidates = filteredByConf.filter((t) => !prevSet.has(t.id));
    const nonPrevResult = searchWithPool(nonPrevCandidates);
    if (nonPrevResult.length > 0) return nonPrevResult;
  }

  // For World Cup/U-20 confederation rotation with previous hosts blocking the only option
  // (e.g. AUS hosted AFC previously, so AUS+NZL is blocked on OFC turn), do NOT repeat a
  // previous host when a targetConfederation was explicitly requested — let caller rotate!
  if (options?.targetConfederation && prevSet.size > 0) {
    return [];
  }

  const strictResult = searchWithPool(filteredByConf);
  if (strictResult.length > 0) return strictResult;

  // When rotating across confederations, return [] so caller advances to the next confederation.
  if (options?.targetConfederation) return [];

  // Final synthetic/custom-world graceful fallback for single-scope tournaments.
  const nonPrevFallback = filteredByConf.filter((t) => !prevSet.has(t.id) || filteredByConf.length <= 1);
  let fallbackPool = nonPrevFallback.filter((t) => getScore(t.countryId) >= spec.minDevScoreSolo);
  if (fallbackPool.length < 2) {
    const relaxed = nonPrevFallback.filter(
      (t) => getScore(t.countryId) >= Math.max(5, Math.round(spec.minDevScoreCoHost * 0.5)),
    );
    if (relaxed.length > fallbackPool.length) fallbackPool = relaxed;
  }
  if (fallbackPool.length === 0) {
    const ranked = [...nonPrevFallback].sort(
      (a, b) =>
        getScore(b.countryId) - getScore(a.countryId)
        || a.fifaRank - b.fifaRank
        || a.id.localeCompare(b.id),
    );
    fallbackPool = ranked.slice(0, Math.max(1, Math.ceil(ranked.length / 2)));
  }
  const count = Math.min(countOrder[0], fallbackPool.length);
  const remainingFallback = [...fallbackPool];
  const pickedFallback: NationalTeamId[] = [];
  for (let i = 0; i < count && remainingFallback.length > 0; i += 1) {
    const chosen = pickWeightedEntries(
      remainingFallback.map((t) => ({ value: t, weight: Math.max(1, getScore(t.countryId)) })),
      rng,
    );
    pickedFallback.push(chosen.id);
    const idx = remainingFallback.indexOf(chosen);
    if (idx >= 0) remainingFallback.splice(idx, 1);
  }
  return pickedFallback;
}
