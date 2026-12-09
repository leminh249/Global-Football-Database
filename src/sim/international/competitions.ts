import type {
  Competition,
  CompetitionId,
  Confederation,
  CountryId,
  NationalTeam,
  NationalTeamId,
} from '../../domain/types';
import type { Rng } from '../rng';

export type RegionalZone = 'aff' | 'waff' | 'saff' | 'eaff' | 'cafa' | 'arab';

export const REGIONAL_MEMBERSHIP: Record<RegionalZone, readonly CountryId[]> = {
  aff: [
    'country:vie', 'country:tha', 'country:idn', 'country:mas', 'country:sgp',
    'country:phi', 'country:mya', 'country:cam', 'country:lao', 'country:bru',
    'country:tls', 'country:aus',
  ],
  waff: [
    'country:ksa', 'country:qat', 'country:uae', 'country:irq', 'country:jor',
    'country:oma', 'country:bhr', 'country:kuw', 'country:syr', 'country:lbn',
    'country:ple', 'country:yem',
  ],
  saff: [
    'country:ind', 'country:ban', 'country:nep', 'country:mdv', 'country:pak',
    'country:sri', 'country:bhu',
  ],
  eaff: [
    'country:jpn', 'country:kor', 'country:chn', 'country:prk', 'country:hkg',
    'country:tpe', 'country:mng', 'country:mac', 'country:gum',
  ],
  cafa: [
    'country:irn', 'country:uzb', 'country:tjk', 'country:kgz', 'country:tkm',
    'country:afg',
  ],
  arab: [
    // AFC (12)
    'country:bhr', 'country:irq', 'country:jor', 'country:kuw', 'country:lbn',
    'country:oma', 'country:ple', 'country:qat', 'country:ksa', 'country:syr',
    'country:uae', 'country:yem',
    // CAF (11)
    'country:alg', 'country:com', 'country:dji', 'country:egy', 'country:lby',
    'country:mtn', 'country:mar', 'country:som', 'country:ssd', 'country:sdn',
    'country:tun',
  ],
};

export const WCQ_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId> = {
  UEFA: 'competition:wcq-uefa',
  CONMEBOL: 'competition:wcq-conmebol',
  CONCACAF: 'competition:wcq-concacaf',
  CAF: 'competition:wcq-caf',
  AFC: 'competition:wcq-afc',
  OFC: 'competition:wcq-ofc',
};

export const NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId> = {
  UEFA: 'competition:uefa-nations-league',
  CONMEBOL: 'competition:conmebol-nations-league',
  CONCACAF: 'competition:concacaf-nations-league',
  CAF: 'competition:caf-nations-league',
  AFC: 'competition:afc-nations-league',
  OFC: 'competition:ofc-nations-league',
};

export const CONTINENTAL_CUP_QUOTA: Record<Confederation, { targetTeams: number; label: string }> = {
  UEFA: { targetTeams: 24, label: 'Euro' },
  AFC: { targetTeams: 24, label: 'Asian Cup' },
  CAF: { targetTeams: 24, label: 'AFCON' },
  CONCACAF: { targetTeams: 16, label: 'Gold Cup' },
  CONMEBOL: { targetTeams: 10, label: 'Copa América' },
  OFC: { targetTeams: 8, label: 'OFC Cup' },
};

export const WORLD_CUP_SLOTS: Record<Confederation, { direct: number; playoff: number }> = {
  UEFA: { direct: 13, playoff: 0 },
  CAF: { direct: 5, playoff: 0 },
  AFC: { direct: 4, playoff: 1 },
  CONMEBOL: { direct: 4, playoff: 1 },
  CONCACAF: { direct: 3, playoff: 1 },
  OFC: { direct: 0, playoff: 1 },
};

export const U20Q_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId> = {
  UEFA: 'competition:u20q-uefa',
  CONMEBOL: 'competition:u20q-conmebol',
  CONCACAF: 'competition:u20q-concacaf',
  CAF: 'competition:u20q-caf',
  AFC: 'competition:u20q-afc',
  OFC: 'competition:u20q-ofc',
};

export const U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION: Record<Confederation, CompetitionId> = {
  UEFA: 'competition:uefa-u19-championship',
  CONMEBOL: 'competition:conmebol-u20-championship',
  CONCACAF: 'competition:concacaf-u20-championship',
  CAF: 'competition:caf-u20-afcon',
  AFC: 'competition:afc-u20-asian-cup',
  OFC: 'competition:ofc-u19-championship',
};

/**
 * Confederation berths for the 48-team FIFA U-20 World Cup (no intercontinental play-offs),
 * matching the 2026 FIFA U-17 World Cup 48-team allocation (hosts counted inside their confederation).
 */
export const U20_WORLD_CUP_SLOTS: Record<Confederation, number> = {
  UEFA: 11,
  CAF: 10,
  AFC: 9,
  CONCACAF: 8,
  CONMEBOL: 7,
  OFC: 3,
};

export const INTERNATIONAL_COMPETITIONS: readonly Competition[] = [
  {
    id: 'competition:fifa-world-cup',
    name: 'FIFA World Cup',
    shortName: 'World Cup',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 32,
    format: 'world_cup_32',
  },
  {
    id: 'competition:fifa-u20-world-cup',
    name: 'FIFA U-20 World Cup',
    shortName: 'U-20 WC',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-u20-world-cup.png',
    teamCount: 48,
    format: 'world_cup_48',
  },
  {
    id: 'competition:uefa-u19-championship',
    name: 'UEFA European Under-19 Championship',
    shortName: 'UEFA U-19',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/uefa-euro.svg',
    teamCount: 16,
    format: 'group_knockout',
  },
  {
    id: 'competition:afc-u20-asian-cup',
    name: 'AFC U-20 Asian Cup',
    shortName: 'AFC U-20',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/afc-asian-cup.svg',
    teamCount: 16,
    format: 'group_knockout',
  },
  {
    id: 'competition:conmebol-u20-championship',
    name: 'South American U-20 Championship',
    shortName: 'CONMEBOL U-20',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/conmebol-copa-america.svg',
    teamCount: 8,
    format: 'group_knockout',
  },
  {
    id: 'competition:caf-u20-afcon',
    name: 'U-20 Africa Cup of Nations',
    shortName: 'CAF U-20',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/caf-afcon.svg',
    teamCount: 16,
    format: 'group_knockout',
  },
  {
    id: 'competition:concacaf-u20-championship',
    name: 'CONCACAF U-20 Championship',
    shortName: 'CONCACAF U-20',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/concacaf-gold-cup.svg',
    teamCount: 12,
    format: 'group_knockout',
  },
  {
    id: 'competition:ofc-u19-championship',
    name: "OFC U-19 Men's Championship",
    shortName: 'OFC U-19',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/ofc-nations-cup.jpg',
    teamCount: 8,
    format: 'group_knockout',
  },
  {
    id: 'competition:u20q-uefa',
    name: 'UEFA U-19 Championship Qualifiers',
    shortName: 'UEFA U-19 Q',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/uefa-euro.svg',
    teamCount: 54,
    format: 'u20_qualifier',
  },
  {
    id: 'competition:u20q-afc',
    name: 'AFC U-20 Asian Cup Qualifiers',
    shortName: 'AFC U-20 Q',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/afc-asian-cup.svg',
    teamCount: 46,
    format: 'u20_qualifier',
  },
  {
    id: 'competition:u20q-caf',
    name: 'CAF U-20 AFCON Qualifiers',
    shortName: 'CAF U-20 Q',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/caf-afcon.svg',
    teamCount: 54,
    format: 'u20_qualifier',
  },
  {
    id: 'competition:u20q-concacaf',
    name: 'CONCACAF U-20 Championship Qualifiers',
    shortName: 'CONCACAF U-20 Q',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/concacaf-gold-cup.svg',
    teamCount: 35,
    format: 'u20_qualifier',
  },
  {
    id: 'competition:u20q-conmebol',
    name: 'CONMEBOL U-20 Championship Qualifiers',
    shortName: 'CONMEBOL U-20 Q',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/conmebol-copa-america.svg',
    teamCount: 10,
    format: 'u20_qualifier',
  },
  {
    id: 'competition:u20q-ofc',
    name: 'OFC U-19 Championship Qualifiers',
    shortName: 'OFC U-19 Q',
    type: 'international_u20',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/ofc-nations-cup.jpg',
    teamCount: 4,
    format: 'u20_qualifier',
  },
  {
    id: 'competition:uefa-euro',
    name: 'UEFA European Championship',
    shortName: 'UEFA Euro',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/uefa-euro.svg',
    teamCount: 24,
    format: 'group_knockout',
  },
  {
    id: 'competition:afc-asian-cup',
    name: 'AFC Asian Cup',
    shortName: 'Asian Cup',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/afc-asian-cup.svg',
    teamCount: 24,
    format: 'group_knockout',
  },
  {
    id: 'competition:conmebol-copa-america',
    name: 'CONMEBOL Copa América',
    shortName: 'Copa América',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/conmebol-copa-america.svg',
    teamCount: 10,
    format: 'group_knockout',
  },
  {
    id: 'competition:caf-afcon',
    name: 'Africa Cup of Nations',
    shortName: 'AFCON',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/caf-afcon.svg',
    teamCount: 24,
    format: 'group_knockout',
  },
  {
    id: 'competition:concacaf-gold-cup',
    name: 'CONCACAF Gold Cup',
    shortName: 'Gold Cup',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/concacaf-gold-cup.svg',
    teamCount: 16,
    format: 'group_knockout',
  },
  {
    id: 'competition:ofc-nations-cup',
    name: 'OFC Nations Cup',
    shortName: 'OFC Cup',
    type: 'international_tournament',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/ofc-nations-cup.jpg',
    teamCount: 8,
    format: 'group_knockout',
  },
  {
    id: 'competition:uefa-nations-league',
    name: 'UEFA Nations League',
    shortName: 'UEFA NL',
    type: 'international_nations_league',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/uefa-euro.svg',
    teamCount: 55,
    format: 'nations_league',
  },
  {
    id: 'competition:afc-nations-league',
    name: 'AFC Nations League',
    shortName: 'AFC NL',
    type: 'international_nations_league',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/afc-asian-cup.svg',
    teamCount: 46,
    format: 'nations_league',
  },
  {
    id: 'competition:caf-nations-league',
    name: 'CAF Nations League',
    shortName: 'CAF NL',
    type: 'international_nations_league',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/caf-afcon.svg',
    teamCount: 54,
    format: 'nations_league',
  },
  {
    id: 'competition:concacaf-nations-league',
    name: 'CONCACAF Nations League',
    shortName: 'CONCACAF NL',
    type: 'international_nations_league',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/concacaf-gold-cup.svg',
    teamCount: 35,
    format: 'nations_league',
  },
  {
    id: 'competition:conmebol-nations-league',
    name: 'CONMEBOL Nations League',
    shortName: 'CONMEBOL NL',
    type: 'international_nations_league',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/conmebol-copa-america.svg',
    teamCount: 10,
    format: 'nations_league',
  },
  {
    id: 'competition:ofc-nations-league',
    name: 'OFC Nations League',
    shortName: 'OFC NL',
    type: 'international_nations_league',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/ofc-nations-cup.jpg',
    teamCount: 11,
    format: 'nations_league',
  },
  {
    id: 'competition:aff-championship',
    name: 'AFF Championship',
    shortName: 'AFF Cup',
    type: 'international_regional',
    countryId: null,
    tier: 2,
    logo: '/assets/competitions/aff-championship.svg',
    teamCount: 10,
    format: 'group_knockout',
  },
  {
    id: 'competition:waff-championship',
    name: 'WAFF Championship',
    shortName: 'WAFF Cup',
    type: 'international_regional',
    countryId: null,
    tier: 2,
    logo: '/assets/competitions/waff-championship.png',
    teamCount: 12,
    format: 'group_knockout',
  },
  {
    id: 'competition:saff-championship',
    name: 'SAFF Championship',
    shortName: 'SAFF Cup',
    type: 'international_regional',
    countryId: null,
    tier: 2,
    logo: '/assets/competitions/saff-championship.jpg',
    teamCount: 8,
    format: 'group_knockout',
  },
  {
    id: 'competition:eaff-e1-championship',
    name: 'EAFF E-1 Championship',
    shortName: 'EAFF E-1',
    type: 'international_regional',
    countryId: null,
    tier: 2,
    logo: '/assets/competitions/eaff-e1-championship.png',
    teamCount: 4,
    format: 'round_robin',
  },
  {
    id: 'competition:cafa-nations-cup',
    name: 'CAFA Nations Cup',
    shortName: 'CAFA Cup',
    type: 'international_regional',
    countryId: null,
    tier: 2,
    logo: '/assets/competitions/cafa-nations-cup.jpg',
    teamCount: 6,
    format: 'group_knockout',
  },
  {
    id: 'competition:fifa-arab-cup',
    name: 'FIFA Arab Cup',
    shortName: 'Arab Cup',
    type: 'international_regional',
    countryId: null,
    tier: 2,
    logo: '/assets/competitions/fifa-arab-cup.svg',
    teamCount: 16,
    format: 'group_knockout',
  },
  {
    id: 'competition:wcq-uefa',
    name: 'World Cup Qualifiers (UEFA)',
    shortName: 'WCQ UEFA',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 55,
    format: 'wc_qualifier',
  },
  {
    id: 'competition:wcq-conmebol',
    name: 'World Cup Qualifiers (CONMEBOL)',
    shortName: 'WCQ CONMEBOL',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 10,
    format: 'wc_qualifier',
  },
  {
    id: 'competition:wcq-concacaf',
    name: 'World Cup Qualifiers (CONCACAF)',
    shortName: 'WCQ CONCACAF',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 35,
    format: 'wc_qualifier',
  },
  {
    id: 'competition:wcq-caf',
    name: 'World Cup Qualifiers (CAF)',
    shortName: 'WCQ CAF',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 54,
    format: 'wc_qualifier',
  },
  {
    id: 'competition:wcq-afc',
    name: 'World Cup Qualifiers (AFC)',
    shortName: 'WCQ AFC',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 46,
    format: 'wc_qualifier',
  },
  {
    id: 'competition:wcq-ofc',
    name: 'World Cup Qualifiers (OFC)',
    shortName: 'WCQ OFC',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 11,
    format: 'wc_qualifier',
  },
  {
    id: 'competition:wcq-intercontinental-playoff',
    name: 'World Cup Intercontinental Play-offs',
    shortName: 'WC Play-offs',
    type: 'international_qualifier',
    countryId: null,
    tier: 1,
    logo: '/assets/competitions/fifa-world-cup.png',
    teamCount: 4,
    format: 'single_elimination',
  },
  {
    id: 'competition:international-friendlies',
    name: 'International Friendlies',
    shortName: 'Friendlies',
    type: 'international_friendly',
    countryId: null,
    tier: null,
    logo: '/assets/competitions/fifa-international.svg',
    teamCount: 211,
    format: 'international_friendly',
  },
  {
    id: 'competition:u20-international-friendlies',
    name: 'U-20 International Friendlies',
    shortName: 'U-20 Friendlies',
    type: 'international_u20',
    countryId: null,
    tier: null,
    logo: '/assets/competitions/fifa-international.svg',
    teamCount: 211,
    format: 'international_friendly',
  },
];

/**
 * Nations with proven World Cup / U-20 World Cup hosting pedigree (FIFA host
 * lists plus awarded future editions).
 * Source: https://en.wikipedia.org/wiki/List_of_FIFA_World_Cup_hosts
 *         https://en.wikipedia.org/wiki/FIFA_U-20_World_Cup
 */
export const HOST_CAPABLE_COUNTRY_IDS: ReadonlySet<CountryId> = new Set<CountryId>([
  // UEFA
  'country:ita', 'country:fra', 'country:ger', 'country:esp', 'country:por',
  'country:eng', 'country:ned', 'country:sui', 'country:swe', 'country:tur',
  'country:pol', 'country:rus', 'country:aze', 'country:arm', 'country:geo',
  // CONMEBOL
  'country:bra', 'country:arg', 'country:uru', 'country:chi', 'country:par', 'country:col',
  // CONCACAF
  'country:mex', 'country:usa', 'country:can',
  // CAF
  'country:mar', 'country:rsa', 'country:egy', 'country:tun', 'country:nga', 'country:gha',
  // AFC
  'country:jpn', 'country:kor', 'country:ksa', 'country:uae', 'country:qat',
  'country:aus', 'country:uzb', 'country:mas',
  // OFC
  'country:nzl',
]);

/** Most tournaments have one host; co-hosting stays rare (1-4 hosts). */
export function pickHostCount(rng: Rng): number {
  const roll = rng.next();
  if (roll < 0.55) return 1;
  if (roll < 0.85) return 2;
  if (roll < 0.96) return 3;
  return 4;
}

/** Picks 1-4 co-hosts from an already filtered, rank-sorted pool. */
export function pickHostIds(pool: readonly NationalTeam[], rng: Rng): NationalTeamId[] {
  const top = pool.slice(0, Math.min(6, pool.length));
  const count = Math.min(pickHostCount(rng), top.length);
  return rng.shuffle(top).slice(0, count).map((team) => team.id);
}

export interface TournamentSpec {
  competitionId: CompetitionId;
  kind: 'world_cup' | 'continental' | 'regional' | 'u20_world_cup' | 'u20_continental';
  confederation?: Confederation;
  regionalZone?: RegionalZone;
  targetTeams: number;
  groupSize: number;
  twoLeggedKnockout?: boolean;
  roundRobinOnly?: boolean;
  hasThirdPlace?: boolean;
  hasPreliminaryPlayoff?: boolean;
  startWeek?: number;
  allowGuestsFrom?: Confederation;
}

export type SummerTournamentSpec = TournamentSpec;

export function getMidseasonTournamentsForYear(seasonYear: number): TournamentSpec[] {
  // Mid-season regional cups run on odd seasons (when Nations League is inactive).
  if (seasonYear % 2 !== 1) return [];

  const specs: TournamentSpec[] = [];
  const isArabCupYear = ((seasonYear % 4) + 4) % 4 === 1;

  if (isArabCupYear) {
    specs.push({
      competitionId: 'competition:fifa-arab-cup',
      kind: 'regional',
      regionalZone: 'arab',
      targetTeams: 16,
      groupSize: 4,
      hasThirdPlace: true,
      hasPreliminaryPlayoff: true,
      startWeek: 17,
    });
  } else {
    specs.push({
      competitionId: 'competition:waff-championship',
      kind: 'regional',
      regionalZone: 'waff',
      targetTeams: 12,
      groupSize: 4,
      startWeek: 18,
    });
  }

  specs.push(
    {
      competitionId: 'competition:aff-championship',
      kind: 'regional',
      regionalZone: 'aff',
      targetTeams: 10,
      groupSize: 5,
      twoLeggedKnockout: true,
      startWeek: 18,
    },
    {
      competitionId: 'competition:saff-championship',
      kind: 'regional',
      regionalZone: 'saff',
      targetTeams: 8,
      groupSize: 4,
      startWeek: 18,
    },
    {
      competitionId: 'competition:eaff-e1-championship',
      kind: 'regional',
      regionalZone: 'eaff',
      targetTeams: 4,
      groupSize: 4,
      roundRobinOnly: true,
      startWeek: 18,
    },
    {
      competitionId: 'competition:cafa-nations-cup',
      kind: 'regional',
      regionalZone: 'cafa',
      targetTeams: 6,
      groupSize: 3,
      hasThirdPlace: true,
      startWeek: 18,
    },
  );

  return specs;
}

export function getSummerTournamentsForYear(summerYear: number): TournamentSpec[] {
  const specs: SummerTournamentSpec[] = [];

  if (summerYear % 4 === 2) {
    specs.push({
      competitionId: 'competition:fifa-world-cup',
      kind: 'world_cup',
      targetTeams: 32,
      groupSize: 4,
      hasThirdPlace: true,
    });
  }

  if (summerYear % 4 === 0) {
    specs.push(
      {
        competitionId: 'competition:uefa-euro',
        kind: 'continental',
        confederation: 'UEFA',
        targetTeams: 24,
        groupSize: 4,
      },
      {
        competitionId: 'competition:conmebol-copa-america',
        kind: 'continental',
        confederation: 'CONMEBOL',
        targetTeams: 10,
        groupSize: 5,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:ofc-nations-cup',
        kind: 'continental',
        confederation: 'OFC',
        targetTeams: 8,
        groupSize: 4,
        hasThirdPlace: true,
      },
    );
  }

  if (summerYear % 4 === 3) {
    specs.push({
      competitionId: 'competition:afc-asian-cup',
      kind: 'continental',
      confederation: 'AFC',
      targetTeams: 24,
      groupSize: 4,
    });
  }

  if (summerYear % 2 === 1) {
    specs.push(
      {
        competitionId: 'competition:caf-afcon',
        kind: 'continental',
        confederation: 'CAF',
        targetTeams: 24,
        groupSize: 4,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:concacaf-gold-cup',
        kind: 'continental',
        confederation: 'CONCACAF',
        targetTeams: 16,
        groupSize: 4,
      },
      {
        competitionId: 'competition:fifa-u20-world-cup',
        kind: 'u20_world_cup',
        targetTeams: 48,
        groupSize: 4,
        hasThirdPlace: true,
      },
    );
  }

  // Continental youth U-19/U-20 championships (which serve as qualifiers for the next
  // odd-year FIFA U-20 World Cup) run on even summer years. Regional senior cups run mid-season.
  if (summerYear % 2 === 0) {
    specs.push(
      {
        competitionId: 'competition:uefa-u19-championship',
        kind: 'u20_continental',
        confederation: 'UEFA',
        targetTeams: 16,
        groupSize: 4,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:afc-u20-asian-cup',
        kind: 'u20_continental',
        confederation: 'AFC',
        targetTeams: 16,
        groupSize: 4,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:conmebol-u20-championship',
        kind: 'u20_continental',
        confederation: 'CONMEBOL',
        targetTeams: 8,
        groupSize: 4,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:caf-u20-afcon',
        kind: 'u20_continental',
        confederation: 'CAF',
        targetTeams: 16,
        groupSize: 4,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:concacaf-u20-championship',
        kind: 'u20_continental',
        confederation: 'CONCACAF',
        targetTeams: 12,
        groupSize: 4,
        hasThirdPlace: true,
      },
      {
        competitionId: 'competition:ofc-u19-championship',
        kind: 'u20_continental',
        confederation: 'OFC',
        targetTeams: 8,
        groupSize: 4,
        hasThirdPlace: true,
      },
    );
  }

  return specs;
}

export const DRAWN_TOURNAMENT_IDS: ReadonlySet<CompetitionId> = new Set([
  ...INTERNATIONAL_COMPETITIONS
    .filter((c) => c.type === 'international_tournament')
    .map((c) => c.id),
  'competition:fifa-u20-world-cup',
  'competition:fifa-arab-cup',
]);

export function isDrawnTournament(competitionId: CompetitionId): boolean {
  return DRAWN_TOURNAMENT_IDS.has(competitionId);
}

export function isInternationalCompetition(competition: Pick<Competition, 'type'> | undefined): boolean {
  if (!competition) return false;
  return (
    competition.type === 'international_tournament' ||
    competition.type === 'international_nations_league' ||
    competition.type === 'international_qualifier' ||
    competition.type === 'international_regional' ||
    competition.type === 'international_friendly' ||
    competition.type === 'international_u20'
  );
}
