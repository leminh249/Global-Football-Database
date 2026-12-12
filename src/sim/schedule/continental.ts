import type {
  Club,
  ClubId,
  Competition,
  CompetitionId,
  CountryId,
  Fixture,
  GameState,
  Season,
  SeasonId,
  Standing,
} from '../../domain/types';
import { SANCTIONED_COUNTRIES } from '../../domain/constants';
import { getMatchWinner } from '../match/knockout';
import type { Rng } from '../rng';
import { getEuropeanDate } from './calendar';
import { buildRankedSlotTable, computeConfederationCoefficientTable } from './coefficients';
import { generateRoundRobin, type Round } from './roundRobin';

export const UEFA_SLOTS_LEGACY: Record<CompetitionId, { ucl: number; uel: number }> = {
  'competition:eng-premier-league': { ucl: 8, uel: 8 },
  'competition:esp-la-liga': { ucl: 8, uel: 8 },
  'competition:ita-serie-a': { ucl: 8, uel: 8 },
  'competition:ger-bundesliga': { ucl: 6, uel: 6 },
  'competition:fra-ligue-1': { ucl: 6, uel: 6 },
};

export const UEFA_SLOTS_EXPANDED: Record<CompetitionId, { ucl: number; uel: number }> = {
  'competition:eng-premier-league': { ucl: 3, uel: 3 },
  'competition:esp-la-liga': { ucl: 3, uel: 3 },
  'competition:ita-serie-a': { ucl: 3, uel: 3 },
  'competition:ger-bundesliga': { ucl: 3, uel: 3 },
  'competition:fra-ligue-1': { ucl: 3, uel: 3 },
  'competition:por-primeira-liga': { ucl: 2, uel: 2 },
  'competition:ned-eredivisie': { ucl: 2, uel: 2 },
  'competition:bel-pro-league': { ucl: 2, uel: 2 },
  'competition:tur-super-lig': { ucl: 1, uel: 1 },
  'competition:sco-premiership': { ucl: 1, uel: 1 },
  'competition:sui-super-league': { ucl: 1, uel: 1 },
  'competition:cro-hnl': { ucl: 1, uel: 1 },
  'competition:den-superliga': { ucl: 1, uel: 1 },
  'competition:aut-bundesliga': { ucl: 1, uel: 1 },
  'competition:nor-eliteserien': { ucl: 1, uel: 1 },
  'competition:swe-allsvenskan': { ucl: 1, uel: 1 },
  'competition:pol-ekstraklasa': { ucl: 1, uel: 1 },
  'competition:ukr-premier-league': { ucl: 1, uel: 1 },
  'competition:hun-nb-i': { ucl: 1, uel: 1 },
  'competition:gre-super-league': { ucl: 1, uel: 1 },
  'competition:srb-superliga': { ucl: 1, uel: 1 },
  'competition:cze-first-league': { ucl: 1, uel: 1 },
  'competition:rou-liga-i': { ucl: 1, uel: 1 },
  'competition:cyp-first-division': { ucl: 0, uel: 0 },
};

export const UEFA_SLOTS = UEFA_SLOTS_EXPANDED;

export const UEFA_COMPETITIONS = {
  ucl: 'competition:uefa-champions-league',
  uel: 'competition:uefa-europa-league',
  uecl: 'competition:uefa-conference-league',
} as const;

export interface ConfederationPyramidConfig {
  confederation: 'UEFA' | 'CONMEBOL' | 'CONCACAF' | 'AFC' | 'CAF' | 'OFC';
  c1: CompetitionId;
  c2: CompetitionId;
  c3: CompetitionId;
  superCup: CompetitionId;
  youthLeague: CompetitionId;
  clubCount: 36 | 24 | 16 | 8;
  youthClubCount: 32 | 16 | 8;
  qualifyingTies: { c1: number; c2: number; c3: number };
  countries: readonly string[];
  slots: Record<CompetitionId, { c1: number; c2: number }>;
}

export const CONFEDERATION_PYRAMIDS: readonly ConfederationPyramidConfig[] = [
  {
    confederation: 'UEFA',
    c1: 'competition:uefa-champions-league',
    c2: 'competition:uefa-europa-league',
    c3: 'competition:uefa-conference-league',
    superCup: 'competition:uefa-super-cup',
    youthLeague: 'competition:uefa-youth-league',
    clubCount: 36,
    youthClubCount: 32,
    qualifyingTies: { c1: 7, c2: 8, c3: 8 },
    countries: [
      'country:eng', 'country:esp', 'country:ita', 'country:ger', 'country:fra',
      'country:por', 'country:ned', 'country:bel', 'country:sco', 'country:tur',
      'country:sui', 'country:cro', 'country:den', 'country:aut', 'country:nor',
      'country:swe', 'country:pol', 'country:ukr',
      'country:hun', 'country:gre', 'country:srb', 'country:cze', 'country:rou', 'country:cyp',
      'country:wal', 'country:aze', 'country:svk', 'country:svn', 'country:irl', 'country:bih',
      'country:isl', 'country:fin',
      // Wave 4
      'country:rus', 'country:alb', 'country:arm', 'country:blr', 'country:bul', 'country:est',
      'country:geo', 'country:isr', 'country:kaz', 'country:kos', 'country:lva',
      'country:ltu', 'country:lux', 'country:mlt', 'country:mda', 'country:mne',
      'country:mkd', 'country:nir', 'country:smr', 'country:fro',
      // Wave 6
      'country:and', 'country:gib', 'country:lie',
    ],
    slots: {
      'competition:eng-premier-league': { c1: 3, c2: 3 },
      'competition:esp-la-liga': { c1: 3, c2: 3 },
      'competition:ita-serie-a': { c1: 3, c2: 3 },
      'competition:ger-bundesliga': { c1: 3, c2: 3 },
      'competition:fra-ligue-1': { c1: 3, c2: 3 },
      'competition:por-primeira-liga': { c1: 2, c2: 2 },
      'competition:ned-eredivisie': { c1: 2, c2: 2 },
      'competition:bel-pro-league': { c1: 2, c2: 2 },
      'competition:tur-super-lig': { c1: 1, c2: 1 },
      'competition:sco-premiership': { c1: 1, c2: 1 },
      'competition:sui-super-league': { c1: 1, c2: 1 },
      'competition:cro-hnl': { c1: 1, c2: 1 },
      'competition:den-superliga': { c1: 1, c2: 1 },
      'competition:aut-bundesliga': { c1: 1, c2: 1 },
      'competition:nor-eliteserien': { c1: 1, c2: 1 },
      'competition:swe-allsvenskan': { c1: 1, c2: 1 },
      'competition:pol-ekstraklasa': { c1: 1, c2: 1 },
      'competition:ukr-premier-league': { c1: 1, c2: 1 },
      'competition:hun-nb-i': { c1: 1, c2: 1 },
      'competition:gre-super-league': { c1: 1, c2: 1 },
      'competition:srb-superliga': { c1: 1, c2: 1 },
      'competition:cze-first-league': { c1: 1, c2: 1 },
      'competition:rou-liga-i': { c1: 1, c2: 1 },
      'competition:cyp-first-division': { c1: 0, c2: 0 },
      'competition:wal-cymru-premier': { c1: 0, c2: 0 },
      'competition:aze-premier-league': { c1: 0, c2: 0 },
      'competition:svk-nike-liga': { c1: 0, c2: 0 },
      'competition:svn-prvaliga': { c1: 0, c2: 0 },
      'competition:irl-premier-division': { c1: 0, c2: 0 },
      'competition:bih-premier-league': { c1: 0, c2: 0 },
      'competition:isl-besta-deild': { c1: 0, c2: 0 },
      'competition:fin-veikkausliiga': { c1: 0, c2: 0 },
      'competition:and-primera-divisio': { c1: 0, c2: 0 },
      'competition:gib-football-league': { c1: 0, c2: 0 },
      'competition:lie-championship': { c1: 0, c2: 0 },
      'competition:rus-premier-league': { c1: 0, c2: 0 },
    },
  },
  {
    confederation: 'CONMEBOL',
    c1: 'competition:conmebol-libertadores',
    c2: 'competition:conmebol-sudamericana',
    c3: 'competition:conmebol-copa-conmebol',
    superCup: 'competition:conmebol-recopa',
    youthLeague: 'competition:conmebol-youth-league',
    clubCount: 24,
    youthClubCount: 32,
    qualifyingTies: { c1: 4, c2: 4, c3: 4 },
    countries: [
      'country:bra', 'country:arg', 'country:col', 'country:chi', 'country:uru',
      'country:ecu', 'country:par', 'country:ven', 'country:per', 'country:bol',
    ],
    slots: {
      'competition:bra-serie-a': { c1: 5, c2: 5 },
      'competition:arg-primera-division': { c1: 5, c2: 5 },
      'competition:col-primera-a': { c1: 3, c2: 3 },
      'competition:chi-primera-division': { c1: 3, c2: 3 },
      'competition:uru-primera-division': { c1: 2, c2: 2 },
      'competition:ecu-ligapro': { c1: 2, c2: 2 },
      'competition:par-primera-division': { c1: 1, c2: 1 },
      'competition:ven-liga-futve': { c1: 1, c2: 1 },
      'competition:per-liga-1': { c1: 1, c2: 1 },
      'competition:bol-division-profesional': { c1: 1, c2: 1 },
    },
  },
  {
    confederation: 'CONCACAF',
    c1: 'competition:concacaf-champions-cup',
    c2: 'competition:concacaf-league',
    c3: 'competition:concacaf-central-american-cup',
    superCup: 'competition:concacaf-super-cup',
    youthLeague: 'competition:concacaf-youth-league',
    clubCount: 16,
    youthClubCount: 32,
    qualifyingTies: { c1: 4, c2: 4, c3: 4 },
    countries: [
      'country:usa', 'country:mex', 'country:crc',
      'country:can', 'country:pan', 'country:hon', 'country:jam', 'country:cuw', 'country:hai',
      'country:gua', 'country:slv', 'country:tri',
      'country:nca', 'country:dom', 'country:sur', 'country:cub',
      // Wave 4
      'country:guy', 'country:pur',
      // Wave 5
      'country:atg', 'country:brb', 'country:blz',
      'country:ber', 'country:grn', 'country:skn',
      // Wave 6
      'country:lca', 'country:vin', 'country:msr', 'country:aru',
      'country:dma', 'country:cay', 'country:tca', 'country:vir',
      'country:bah', 'country:vgb', 'country:aia',
    ],
    slots: {
      'competition:usa-mls': { c1: 4, c2: 4 },
      'competition:mex-liga-mx': { c1: 4, c2: 4 },
      'competition:crc-liga-fpd': { c1: 1, c2: 1 },
      'competition:can-canadian-premier-league': { c1: 2, c2: 2 },
      'competition:pan-lpf': { c1: 1, c2: 1 },
      'competition:hon-liga-nacional': { c1: 1, c2: 1 },
      'competition:jam-premier-league': { c1: 1, c2: 1 },
      'competition:cuw-prome-divishon': { c1: 0, c2: 0 },
      'competition:hai-ligue-haitienne': { c1: 0, c2: 0 },
      'competition:gua-liga-nacional': { c1: 1, c2: 1 },
      'competition:slv-primera-division': { c1: 1, c2: 1 },
      'competition:tri-premier-league': { c1: 0, c2: 0 },
      'competition:nca-liga-primera': { c1: 0, c2: 0 },
      'competition:dom-liga-dominicana': { c1: 0, c2: 0 },
      'competition:sur-major-league': { c1: 0, c2: 0 },
      'competition:cub-national-championship': { c1: 0, c2: 0 },
      'competition:lca-first-division': { c1: 0, c2: 0 },
      'competition:vin-premier-division': { c1: 0, c2: 0 },
      'competition:msr-championship': { c1: 0, c2: 0 },
      'competition:aru-division-di-honor': { c1: 0, c2: 0 },
      'competition:dma-premier-league': { c1: 0, c2: 0 },
      'competition:cay-premier-league': { c1: 0, c2: 0 },
      'competition:tca-provo-premier-league': { c1: 0, c2: 0 },
      'competition:vir-premier-league': { c1: 0, c2: 0 },
      'competition:bah-bfa-senior-league': { c1: 0, c2: 0 },
      'competition:vgb-national-league': { c1: 0, c2: 0 },
      'competition:aia-senior-male-league': { c1: 0, c2: 0 },
    },
  },
  {
    confederation: 'AFC',
    c1: 'competition:afc-champions-league-elite',
    c2: 'competition:afc-champions-league-two',
    c3: 'competition:afc-challenge-league',
    superCup: 'competition:afc-super-cup',
    youthLeague: 'competition:afc-youth-league',
    clubCount: 24,
    youthClubCount: 32,
    qualifyingTies: { c1: 4, c2: 4, c3: 4 },
    countries: [
      'country:jpn', 'country:kor', 'country:ksa', 'country:aus', 'country:vie',
      'country:irn', 'country:uzb', 'country:qat', 'country:irq', 'country:uae', 'country:jor', 'country:oma',
      'country:tha', 'country:chn', 'country:idn', 'country:mas',
      'country:ind', 'country:bhr', 'country:tjk', 'country:syr', 'country:lbn',
      // Wave 4
      'country:ban', 'country:hkg', 'country:phi', 'country:sgp', 'country:tkm',
      // Wave 5
      'country:kuw', 'country:kgz', 'country:ple', 'country:prk',
      'country:mya', 'country:nep', 'country:afg', 'country:mdv',
      // Wave 6
      'country:yem', 'country:tpe', 'country:cam', 'country:sri',
      'country:lao', 'country:mng', 'country:bhu', 'country:mac',
      'country:bru', 'country:pak', 'country:tls', 'country:gum',
    ],
    slots: {
      'competition:jpn-j1-league': { c1: 4, c2: 4 },
      'competition:ksa-pro-league': { c1: 4, c2: 4 },
      'competition:kor-k-league-1': { c1: 3, c2: 3 },
      'competition:aus-a-league': { c1: 2, c2: 2 },
      'competition:vie-v-league-1': { c1: 1, c2: 1 },
      'competition:irn-persian-gulf-pro-league': { c1: 2, c2: 2 },
      'competition:uzb-super-league': { c1: 1, c2: 1 },
      'competition:qat-stars-league': { c1: 1, c2: 1 },
      'competition:irq-stars-league': { c1: 1, c2: 1 },
      'competition:uae-pro-league': { c1: 1, c2: 1 },
      'competition:jor-pro-league': { c1: 1, c2: 1 },
      'competition:oma-professional-league': { c1: 0, c2: 0 },
      'competition:tha-thai-league-1': { c1: 1, c2: 1 },
      'competition:chn-super-league': { c1: 1, c2: 1 },
      'competition:idn-liga-1': { c1: 1, c2: 1 },
      'competition:mas-super-league': { c1: 0, c2: 0 },
      'competition:ind-isl': { c1: 0, c2: 0 },
      'competition:bhr-premier-league': { c1: 0, c2: 0 },
      'competition:tjk-higher-league': { c1: 0, c2: 0 },
      'competition:syr-premier-league': { c1: 0, c2: 0 },
      'competition:lbn-premier-league': { c1: 0, c2: 0 },
      'competition:yem-league': { c1: 0, c2: 0 },
      'competition:tpe-premier-league': { c1: 0, c2: 0 },
      'competition:cam-premier-league': { c1: 0, c2: 0 },
      'competition:sri-super-league': { c1: 0, c2: 0 },
      'competition:lao-league-1': { c1: 0, c2: 0 },
      'competition:mng-premier-league': { c1: 0, c2: 0 },
      'competition:bhu-premier-league': { c1: 0, c2: 0 },
      'competition:mya-m-league': { c1: 0, c2: 0 },
      'competition:mac-liga-de-elite': { c1: 0, c2: 0 },
      'competition:bru-super-league': { c1: 0, c2: 0 },
      'competition:pak-premier-league': { c1: 0, c2: 0 },
      'competition:tls-liga-futebol': { c1: 0, c2: 0 },
      'competition:gum-soccer-league': { c1: 0, c2: 0 },
    },
  },
  {
    confederation: 'CAF',
    c1: 'competition:caf-champions-league',
    c2: 'competition:caf-confederation-cup',
    c3: 'competition:caf-african-football-league',
    superCup: 'competition:caf-super-cup',
    youthLeague: 'competition:caf-youth-league',
    clubCount: 16,
    youthClubCount: 32,
    qualifyingTies: { c1: 4, c2: 2, c3: 2 },
    countries: [
      'country:egy', 'country:mar', 'country:rsa', 'country:alg',
      'country:sen', 'country:civ', 'country:nga', 'country:cod', 'country:cmr', 'country:mli',
      'country:tun', 'country:gha', 'country:ang', 'country:tan',
      'country:ken', 'country:zam', 'country:uga', 'country:bfa', 'country:gui', 'country:cpv',
      // Wave 4
      'country:bot', 'country:eth', 'country:gab', 'country:gam',
      'country:mwi', 'country:nam', 'country:rwa', 'country:zim',
      // Wave 5
      'country:ben', 'country:com', 'country:cgo', 'country:eqg', 'country:lby',
      'country:mad', 'country:mtn', 'country:moz', 'country:nig', 'country:ssd',
      // Wave 6
      'country:sdn', 'country:tog', 'country:gnb', 'country:sle',
      'country:bdi', 'country:cta', 'country:lbr', 'country:les',
      'country:swz', 'country:mri', 'country:cha', 'country:eri',
      'country:stp', 'country:dji', 'country:som', 'country:sey',
    ],
    slots: {
      'competition:egy-premier-league': { c1: 2, c2: 2 },
      'competition:mar-botola-pro': { c1: 2, c2: 2 },
      'competition:rsa-premiership': { c1: 2, c2: 2 },
      'competition:alg-ligue-1': { c1: 2, c2: 2 },
      'competition:sen-ligue-1': { c1: 1, c2: 1 },
      'competition:civ-ligue-1': { c1: 1, c2: 1 },
      'competition:nga-npfl': { c1: 1, c2: 1 },
      'competition:cod-linafoot': { c1: 1, c2: 1 },
      'competition:cmr-elite-one': { c1: 1, c2: 1 },
      'competition:mli-ligue-1': { c1: 1, c2: 1 },
      'competition:tun-ligue-1': { c1: 1, c2: 1 },
      'competition:gha-premier-league': { c1: 1, c2: 1 },
      'competition:ang-girabola': { c1: 0, c2: 0 },
      'competition:tan-premier-league': { c1: 0, c2: 0 },
      'competition:ken-premier-league': { c1: 0, c2: 0 },
      'competition:zam-super-league': { c1: 0, c2: 0 },
      'competition:uga-premier-league': { c1: 0, c2: 0 },
      'competition:bfa-premier-league': { c1: 0, c2: 0 },
      'competition:gui-ligue-1': { c1: 0, c2: 0 },
      'competition:cpv-national-championship': { c1: 0, c2: 0 },
      'competition:sdn-premier-league': { c1: 0, c2: 0 },
      'competition:tog-championnat-national': { c1: 0, c2: 0 },
      'competition:gnb-campeonato-nacional': { c1: 0, c2: 0 },
      'competition:sle-premier-league': { c1: 0, c2: 0 },
      'competition:bdi-primus-league': { c1: 0, c2: 0 },
      'competition:cta-league': { c1: 0, c2: 0 },
      'competition:lbr-first-division': { c1: 0, c2: 0 },
      'competition:les-premier-league': { c1: 0, c2: 0 },
      'competition:swz-premier-league': { c1: 0, c2: 0 },
      'competition:mri-premier-league': { c1: 0, c2: 0 },
      'competition:cha-premier-league': { c1: 0, c2: 0 },
      'competition:eri-premier-league': { c1: 0, c2: 0 },
      'competition:stp-championship': { c1: 0, c2: 0 },
      'competition:dji-premier-league': { c1: 0, c2: 0 },
      'competition:som-premier-league': { c1: 0, c2: 0 },
      'competition:sey-premier-league': { c1: 0, c2: 0 },
    },
  },
  {
    confederation: 'OFC',
    c1: 'competition:ofc-champions-league',
    c2: 'competition:ofc-development-league',
    c3: 'competition:ofc-pacific-cup',
    superCup: 'competition:ofc-super-cup',
    youthLeague: 'competition:ofc-youth-league',
    clubCount: 8,
    youthClubCount: 32,
    qualifyingTies: { c1: 2, c2: 2, c3: 2 },
    countries: [
      'country:nzl', 'country:fij', 'country:sol', 'country:ncl', 'country:tah', 'country:png',
      'country:van', 'country:sam',
      // Wave 6
      'country:cok', 'country:asa', 'country:tga',
    ],
    slots: {
      'competition:nzl-national-league': { c1: 2, c2: 2 },
      'competition:fij-premier-league': { c1: 2, c2: 2 },
      'competition:sol-telekom-s-league': { c1: 1, c2: 1 },
      'competition:ncl-super-ligue': { c1: 1, c2: 1 },
      'competition:tah-ligue-1': { c1: 1, c2: 1 },
      'competition:png-national-soccer-league': { c1: 1, c2: 1 },
      'competition:van-national-super-league': { c1: 0, c2: 0 },
      'competition:sam-national-league': { c1: 0, c2: 0 },
      'competition:cok-round-cup': { c1: 0, c2: 0 },
      'competition:asa-ffas-senior-league': { c1: 0, c2: 0 },
      'competition:tga-major-league': { c1: 0, c2: 0 },
    },
  },
] as const;

export const THIRD_TIER_CONTINENTAL_COMPETITIONS = new Set<CompetitionId>(
  CONFEDERATION_PYRAMIDS.map((p) => p.c3),
);

const LEAGUE_PHASE_WEEKS = [3, 5, 7, 9, 11, 13, 15, 17] as const;

export interface EuropeanSelectionInput {
  clubs: Club[];
  season: Season;
  previousSeason?: Season;
  competitions?: Record<CompetitionId, Competition>;
  slotTableOverride?: Record<CompetitionId, { c1: number; c2: number; c3?: number }>;
  rankedCountries?: string[];
}

function isCustomLeagueClub(club: Club, competitions?: Record<CompetitionId, Competition>): boolean {
  if (club.competitionId.startsWith('competition:custom:')) return true;
  if (competitions && competitions[club.competitionId]?.createdSeasonId) return true;
  return false;
}

function previousRanking(competitionId: CompetitionId, season: Season, previousSeason?: Season): ClubId[] {
  const currentIds = new Set(season.competitionClubs[competitionId] ?? []);
  if (!previousSeason) return [];
  // The stored table already encodes the full head-to-head chain; this stable
  // sort only anchors it on points and goal difference.
  const ranked = [...(previousSeason.standings[competitionId] ?? [])]
    .sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor)
    .map((standing) => standing.clubId)
    .filter((id) => currentIds.has(id));
  return ranked;
}

export const EXISTING_LEAGUE_SLOTS: Record<string, Record<CompetitionId, { c1: number; c2: number }>> = {
  UEFA: {
    'competition:eng-premier-league': { c1: 5, c2: 5 },
    'competition:esp-la-liga': { c1: 5, c2: 5 },
    'competition:ita-serie-a': { c1: 5, c2: 5 },
    'competition:ger-bundesliga': { c1: 4, c2: 4 },
    'competition:fra-ligue-1': { c1: 4, c2: 4 },
    'competition:por-primeira-liga': { c1: 3, c2: 3 },
    'competition:ned-eredivisie': { c1: 3, c2: 3 },
    'competition:bel-pro-league': { c1: 3, c2: 3 },
    'competition:tur-super-lig': { c1: 3, c2: 3 },
    'competition:sco-premiership': { c1: 1, c2: 1 },
  },
  CONMEBOL: {
    'competition:bra-serie-a': { c1: 6, c2: 6 },
    'competition:arg-primera-division': { c1: 6, c2: 6 },
    'competition:col-primera-a': { c1: 4, c2: 4 },
    'competition:chi-primera-division': { c1: 4, c2: 4 },
    'competition:uru-primera-division': { c1: 4, c2: 4 },
  },
  CONCACAF: {
    'competition:usa-mls': { c1: 6, c2: 6 },
    'competition:mex-liga-mx': { c1: 6, c2: 6 },
    'competition:crc-liga-fpd': { c1: 4, c2: 4 },
  },
  AFC: {
    'competition:jpn-j1-league': { c1: 6, c2: 6 },
    'competition:ksa-pro-league': { c1: 6, c2: 6 },
    'competition:kor-k-league-1': { c1: 4, c2: 4 },
    'competition:aus-a-league': { c1: 4, c2: 4 },
    'competition:vie-v-league-1': { c1: 4, c2: 4 },
  },
  CAF: {
    'competition:egy-premier-league': { c1: 5, c2: 5 },
    'competition:mar-botola-pro': { c1: 5, c2: 5 },
    'competition:rsa-premiership': { c1: 3, c2: 3 },
    'competition:alg-ligue-1': { c1: 3, c2: 3 },
  },
  OFC: {
    'competition:nzl-national-league': { c1: 4, c2: 4 },
    'competition:fij-premier-league': { c1: 4, c2: 4 },
  },
};

export function selectConfederationClubs(
  config: ConfederationPyramidConfig,
  input: EuropeanSelectionInput,
): { c1: ClubId[]; c2: ClubId[]; c3: ClubId[]; c3Extras: ClubId[] } {
  const eligibleClubs = input.clubs.filter((club) => !SANCTIONED_COUNTRIES.has(club.countryId));
  const byId = new Map(eligibleClubs.map((club) => [club.id, club]));
  const c1: ClubId[] = [];
  const c2: ClubId[] = [];

  const isLegacyUefa =
    config.confederation === 'UEFA'
    && !(input.season.competitionClubs['competition:por-primeira-liga']?.length);

  const existingSlots = EXISTING_LEAGUE_SLOTS[config.confederation];
  const hasExpandedLeagues = Object.keys(config.slots).some(
    (leagueId) => existingSlots && !(leagueId in existingSlots)
      ? Boolean(input.season.competitionClubs[leagueId]?.length)
      : false,
  );

  let slotTable: Record<CompetitionId, { c1: number; c2: number; c3?: number }>;
  if (input.slotTableOverride && Object.keys(input.slotTableOverride).length > 0) {
    slotTable = input.slotTableOverride;
  } else if (isLegacyUefa) {
    slotTable = Object.fromEntries(
      Object.entries(UEFA_SLOTS_LEGACY).map(([k, v]) => [k, { c1: v.ucl, c2: v.uel }]),
    );
  } else if (!hasExpandedLeagues && existingSlots) {
    slotTable = existingSlots;
  } else {
    slotTable = config.slots;
  }

  const previousSeason = input.previousSeason;
  const relegated = new Set<ClubId>(
    previousSeason
      ? eligibleClubs
        .filter((club) => club.promotionHistory.some((record) => (
          record.seasonId === previousSeason.id && record.type === 'relegated'
        )))
        .map((club) => club.id)
      : [],
  );
  const promoted = new Set<ClubId>(
    previousSeason
      ? eligibleClubs
        .filter((club) => club.promotionHistory.some((record) => (
          record.seasonId === previousSeason.id && record.type === 'promoted'
        )))
        .map((club) => club.id)
      : [],
  );

  const prevTier1RankByClub = new Map<ClubId, number>();

  for (const [competitionId, slots] of Object.entries(slotTable)) {
    const current = (input.season.competitionClubs[competitionId] ?? [])
      .map((id) => byId.get(id))
      .filter((club): club is Club => Boolean(club))
      .filter((club) => club.tier === 1 && !isCustomLeagueClub(club, input.competitions));
    if (current.length === 0) continue;
    const rankedIds = previousRanking(competitionId, input.season, input.previousSeason);
    const byRank = new Map(rankedIds.map((id, index) => [id, index]));
    for (const [id, rank] of byRank.entries()) {
      prevTier1RankByClub.set(id, rank);
    }
    const ranked = [...current].sort((a, b) => {
      const aPromoted = promoted.has(a.id) ? 1 : 0;
      const bPromoted = promoted.has(b.id) ? 1 : 0;
      if (aPromoted !== bPromoted) return aPromoted - bPromoted;
      const aRank = byRank.get(a.id);
      const bRank = byRank.get(b.id);
      if (aRank !== undefined || bRank !== undefined) {
        if (aRank === undefined) return 1;
        if (bRank === undefined) return -1;
        return aRank - bRank;
      }
      return b.reputation - a.reputation || a.name.localeCompare(b.name);
    });
    c1.push(...ranked.slice(0, Math.min(slots.c1, ranked.length)).map((club) => club.id));
    c2.push(...ranked.slice(slots.c1, Math.min(slots.c1 + slots.c2, ranked.length)).map((club) => club.id));
  }

  const expected = config.clubCount;
  const countrySet = new Set(config.countries);

  const compareTier1Candidates = (a: Club, b: Club): number => {
    const aPromoted = promoted.has(a.id) ? 1 : 0;
    const bPromoted = promoted.has(b.id) ? 1 : 0;
    if (aPromoted !== bPromoted) return aPromoted - bPromoted;
    const aRank = prevTier1RankByClub.get(a.id);
    const bRank = prevTier1RankByClub.get(b.id);
    if (aRank !== undefined || bRank !== undefined) {
      if (aRank === undefined) return 1;
      if (bRank === undefined) return -1;
      if (aRank !== bRank) return aRank - bRank;
    }
    return b.reputation - a.reputation || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  };

  if (c1.length < expected) {
    const selectedC1 = new Set(c1);
    const pool = eligibleClubs
      .filter((club) => (
        countrySet.has(club.countryId)
        && club.tier === 1
        && !isCustomLeagueClub(club, input.competitions)
        && !selectedC1.has(club.id)
        && !relegated.has(club.id)
      ))
      .sort(compareTier1Candidates);
    for (const club of pool) {
      if (c1.length >= expected) break;
      c1.push(club.id);
      selectedC1.add(club.id);
    }
  }

  if (c2.length < expected) {
    const selectedC1C2 = new Set([...c1, ...c2]);
    const pool = eligibleClubs
      .filter((club) => (
        countrySet.has(club.countryId)
        && club.tier === 1
        && !isCustomLeagueClub(club, input.competitions)
        && !selectedC1C2.has(club.id)
        && !relegated.has(club.id)
      ))
      .sort(compareTier1Candidates);
    for (const club of pool) {
      if (c2.length >= expected) break;
      c2.push(club.id);
      selectedC1C2.add(club.id);
    }
  }

  if (c1.length !== expected || c2.length !== expected) {
    throw new Error(`${config.confederation} allocation must produce ${expected}+${expected} clubs, got ${c1.length}+${c2.length}`);
  }
  if (new Set([...c1, ...c2]).size !== expected * 2) {
    throw new Error(`A club cannot enter both ${config.confederation} competitions`);
  }

  const selected = new Set<ClubId>([...c1, ...c2]);
  const candidates = eligibleClubs
    .filter((club) => (
      countrySet.has(club.countryId)
      && club.tier === 1
      && !isCustomLeagueClub(club, input.competitions)
      && !selected.has(club.id)
      && !relegated.has(club.id)
    ))
    .sort(compareTier1Candidates);

  const c3: ClubId[] = [];
  const c3Set = new Set<ClubId>();
  if (Object.values(slotTable).every((slots) => slots.c3 !== undefined)) {
    const c3Pool = Object.entries(slotTable).flatMap(([leagueId, slots]) => candidates
      .filter((club) => club.competitionId === leagueId)
      .slice(0, slots.c3)
      .map((club) => club.id));
    if (c3Pool.length !== expected + config.qualifyingTies.c3) {
      throw new Error(`${config.confederation} C3 allocation has insufficient eligible clubs`);
    }
    return { c1, c2, c3: c3Pool.slice(0, expected), c3Extras: c3Pool.slice(expected) };
  }
  const orderedCountries = input.rankedCountries && input.rankedCountries.length > 0
    ? input.rankedCountries
    : config.countries;

  for (const countryId of orderedCountries) {
    if (c3.length >= expected) break;
    const bestForCountry = candidates.find(
      (club) => club.countryId === countryId && !c3Set.has(club.id),
    );
    if (bestForCountry) {
      c3.push(bestForCountry.id);
      c3Set.add(bestForCountry.id);
    }
  }

  for (const club of candidates) {
    if (c3.length >= expected) break;
    if (!c3Set.has(club.id)) {
      c3.push(club.id);
      c3Set.add(club.id);
    }
  }

  if (c3.length !== expected) {
    throw new Error(`${config.confederation} C3 allocation must produce ${expected} clubs, got ${c3.length}`);
  }
  if (new Set([...c1, ...c2, ...c3]).size !== expected * 3) {
    throw new Error(`A club cannot enter more than one ${config.confederation} competition`);
  }

  const c3Extras: ClubId[] = [];
  const q3 = config.qualifyingTies.c3;
  for (const club of candidates) {
    if (c3Extras.length >= q3) break;
    if (!c3Set.has(club.id)) {
      c3Extras.push(club.id);
      c3Set.add(club.id);
    }
  }

  return { c1, c2, c3, c3Extras };
}

export function selectEuropeanClubs(input: EuropeanSelectionInput): { ucl: ClubId[]; uel: ClubId[]; uecl: ClubId[] } {
  const { c1, c2, c3 } = selectConfederationClubs(CONFEDERATION_PYRAMIDS[0], input);
  return { ucl: c1, uel: c2, uecl: c3 };
}

export interface ContinentalLeaguePhaseInput {
  competitionId: CompetitionId;
  clubIds: ClubId[];
  clubs?: Readonly<Record<ClubId, Club>>;
  seasonId: SeasonId;
  seasonYear: number;
  rng: Rng;
}

function drawLeaguePhaseRounds(input: ContinentalLeaguePhaseInput): Round[] {
  const { clubIds, clubs, rng } = input;
  const league = clubIds.map((id) => clubs?.[id]?.competitionId ?? id);
  if (new Set(league).size === league.length) return generateRoundRobin(clubIds, rng).slice(0, 8);
  if (league.some((id) => league.filter((other) => other === id).length > clubIds.length / 2)) {
    throw new Error('Cannot draw a full matchday with more than half the clubs from one league');
  }

  // Contiguous league blocks fit in half the field, so opposite positions
  // always form a pair of clubs from different leagues.
  const shuffled = rng.shuffle(clubIds);
  const leagueOf = (id: ClubId) => clubs?.[id]?.competitionId ?? id;
  const ordered = shuffled.sort((a, b) => leagueOf(a).localeCompare(leagueOf(b)));
  const half = ordered.length / 2;
  const partners = new Map(ordered.slice(0, half).map((id, i) => [id, ordered[i + half]]));
  const leaders = [...partners.keys()];
  const internal = leaders.map((id) => ({ homeClubId: id, awayClubId: partners.get(id)! }));
  const rounds: Round[] = [internal];
  const returnRounds: Round[] = [];
  for (const round of generateRoundRobin(leaders, rng).slice(0, half - 1)) {
    const matches: Round = [];
    const returns: Round = [];
    for (const { homeClubId: a, awayClubId: b } of round) {
      const partnerA = partners.get(a)!;
      const partnerB = partners.get(b)!;
      // Each pair contains two different leagues. At least one of the two
      // ways to match these pairs therefore avoids both domestic clashes.
      const straight = leagueOf(a) !== leagueOf(b) && leagueOf(partnerA) !== leagueOf(partnerB);
      const crossed = leagueOf(a) !== leagueOf(partnerB) && leagueOf(partnerA) !== leagueOf(b);
      const swap = crossed && (!straight || rng.chance(0.5));
      matches.push(
        { homeClubId: a, awayClubId: swap ? partnerB : b },
        { homeClubId: partnerA, awayClubId: swap ? b : partnerB },
      );
      if (clubIds.length === 8) {
        const swapReturn = straight && crossed ? !swap : swap;
        returns.push(
          { homeClubId: a, awayClubId: swapReturn ? partnerB : b },
          { homeClubId: partnerA, awayClubId: swapReturn ? b : partnerB },
        );
      }
    }
    rounds.push(matches);
    if (returns.length) returnRounds.push(returns);
    if (rounds.length === 8) break;
  }
  // Eight entrants have only seven possible opponents per club.
  if (clubIds.length === 8) rounds.push(...returnRounds, internal.map((pair) => ({ ...pair })));
  return rng.shuffle(rounds);
}

function balanceHomeAway(rounds: Round[]): void {
  const pairs = rounds.flat();
  const adjacency = new Map<ClubId, Array<{ to: ClubId; index: number }>>();
  for (const clubId of new Set(pairs.flatMap((pair) => [pair.homeClubId, pair.awayClubId]))) {
    adjacency.set(clubId, []);
  }
  pairs.forEach((pair, index) => {
    adjacency.get(pair.homeClubId)!.push({ to: pair.awayClubId, index });
    adjacency.get(pair.awayClubId)!.push({ to: pair.homeClubId, index });
  });

  // Every club has degree 8, so the graph is Eulerian. Orienting every edge
  // along one Eulerian circuit gives every club exactly 4 home and 4 away games.
  const used = new Set<number>();
  const stack: Array<{ clubId: ClubId; via?: number }> = [];
  const oriented: Array<{ from: ClubId; index: number }> = [];
  for (const clubId of adjacency.keys()) {
    stack.push({ clubId });
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const next = adjacency.get(top.clubId)!.find((edge) => !used.has(edge.index));
      if (next) {
        used.add(next.index);
        stack.push({ clubId: next.to, via: next.index });
      } else {
        const popped = stack.pop()!;
        if (popped.via !== undefined && stack.length > 0) {
          oriented.push({ from: stack[stack.length - 1].clubId, index: popped.via });
        }
      }
    }
  }
  for (const step of oriented) {
    const pair = pairs[step.index];
    if (pair.homeClubId !== step.from) {
      [pair.homeClubId, pair.awayClubId] = [pair.awayClubId, pair.homeClubId];
    }
  }
  for (const clubId of adjacency.keys()) {
    const home = pairs.filter((pair) => pair.homeClubId === clubId).length;
    if (home !== 4) throw new Error(`Unbalanced continental home schedule for ${clubId}: ${home}`);
  }
}

export function generateContinentalLeaguePhase(input: ContinentalLeaguePhaseInput): { fixtures: Fixture[]; standings: Standing[] } {
  if (![36, 24, 16, 8].includes(input.clubIds.length)) {
    throw new Error(`Continental league phase requires 36, 24, 16, or 8 clubs, got ${input.clubIds.length}`);
  }
  const rounds = drawLeaguePhaseRounds(input);
  balanceHomeAway(rounds);
  const weeks = LEAGUE_PHASE_WEEKS;
  // Third-tier continental clubs can also play domestic midweek fixtures, so
  // their matches are scheduled on Monday to keep at least two rest days.
  const isThirdTier = THIRD_TIER_CONTINENTAL_COMPETITIONS.has(input.competitionId);

  const fixtures = rounds.flatMap((pairs, roundIndex) => pairs.map((pair, matchIndex) => ({
    id: `fixture:${input.seasonId}:${input.competitionId}:league:${roundIndex + 1}:${pair.homeClubId}:${pair.awayClubId}`,
    seasonId: input.seasonId,
    competitionId: input.competitionId,
    week: weeks[roundIndex],
    round: roundIndex + 1,
    date: getEuropeanDate(
      input.seasonYear,
      weeks[roundIndex],
      isThirdTier ? 'mon' : matchIndex % 2 === 0 ? 'tue' : 'wed',
    ),
    homeClubId: pair.homeClubId,
    awayClubId: pair.awayClubId,
    status: 'scheduled' as const,
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: 'league_phase' as const,
    leg: null,
  })));

  const standings: Standing[] = input.clubIds.map((clubId) => ({
    competitionId: input.competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  }));

  return { fixtures, standings };
}

export interface ConfederationQualificationSplit {
  c1Direct: ClubId[];
  c1QualifyingPairs: Array<{ betterClubId: ClubId; worseClubId: ClubId }>;
  c2Direct: ClubId[];
  c2QualifyingPairs: Array<{ betterClubId: ClubId; worseClubId: ClubId }>;
  c3Direct: ClubId[];
  c3QualifyingPairs: Array<{ betterClubId: ClubId; worseClubId: ClubId }>;
}

export function splitConfederationQualification(
  config: ConfederationPyramidConfig,
  selected: { c1: ClubId[]; c2: ClubId[]; c3: ClubId[]; c3Extras?: ClubId[] },
  rng?: Rng,
): ConfederationQualificationSplit {
  const n = config.clubCount;
  const q1 = config.qualifyingTies.c1;
  const q2 = config.qualifyingTies.c2;
  const q3 = config.qualifyingTies.c3;

  const c1Direct = selected.c1.slice(0, n - q1);
  const c1Seeded = selected.c1.slice(n - q1);
  const c1UnseededRaw = selected.c2.slice(0, q1);
  const c1Unseeded = rng ? rng.shuffle(c1UnseededRaw) : [...c1UnseededRaw].reverse();
  const c1QualifyingPairs = Array.from({ length: q1 }, (_, i) => ({
    betterClubId: c1Seeded[i],
    worseClubId: c1Unseeded[i],
  }));

  const c2Direct = selected.c2.slice(q1, n - q2);
  const c2Seeded = selected.c2.slice(n - q2);
  const c2UnseededRaw = selected.c3.slice(0, q2);
  const c2Unseeded = rng ? rng.shuffle(c2UnseededRaw) : [...c2UnseededRaw].reverse();
  const c2QualifyingPairs = Array.from({ length: q2 }, (_, i) => ({
    betterClubId: c2Seeded[i],
    worseClubId: c2Unseeded[i],
  }));

  const c3Direct = selected.c3.slice(q2, n - q3);
  const c3Seeded = selected.c3.slice(n - q3);
  const c3UnseededRaw = (selected.c3Extras ?? []).slice(0, q3);
  if (c3UnseededRaw.length !== q3) {
    throw new Error(`${config.confederation} C3 qualification requires ${q3} unseeded clubs, got ${c3UnseededRaw.length}`);
  }
  const c3Unseeded = rng ? rng.shuffle(c3UnseededRaw) : [...c3UnseededRaw].reverse();
  const c3QualifyingPairs = Array.from({ length: q3 }, (_, i) => ({
    betterClubId: c3Seeded[i],
    worseClubId: c3Unseeded[i],
  }));

  return {
    c1Direct,
    c1QualifyingPairs,
    c2Direct,
    c2QualifyingPairs,
    c3Direct,
    c3QualifyingPairs,
  };
}

export interface ContinentalQualificationInput {
  competitionId: CompetitionId;
  pairings: Array<{ betterClubId: ClubId; worseClubId: ClubId }>;
  seasonId: SeasonId;
  seasonYear: number;
}

export function generateContinentalQualificationFixtures(
  input: ContinentalQualificationInput,
): Fixture[] {
  const day1 = getEuropeanDate(input.seasonYear, 1, 'mon');
  const day2 = getEuropeanDate(input.seasonYear, 2, 'mon');

  return input.pairings.flatMap((pairing, index) => {
    const round = index + 1;
    return [
      {
        id: `fixture:${input.seasonId}:${input.competitionId}:preliminary:${round}:1:${pairing.worseClubId}:${pairing.betterClubId}`,
        seasonId: input.seasonId,
        competitionId: input.competitionId,
        week: 1,
        round,
        date: day1,
        homeClubId: pairing.worseClubId,
        awayClubId: pairing.betterClubId,
        status: 'scheduled' as const,
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: 'preliminary' as const,
        leg: 1 as const,
      },
      {
        id: `fixture:${input.seasonId}:${input.competitionId}:preliminary:${round}:2:${pairing.betterClubId}:${pairing.worseClubId}`,
        seasonId: input.seasonId,
        competitionId: input.competitionId,
        week: 2,
        round,
        date: day2,
        homeClubId: pairing.betterClubId,
        awayClubId: pairing.worseClubId,
        status: 'scheduled' as const,
        homeScore: null,
        awayScore: null,
        matchId: null,
        stage: 'preliminary' as const,
        leg: 2 as const,
      },
    ];
  });
}

function createZeroStandings(competitionId: CompetitionId, clubIds: readonly ClubId[]): Standing[] {
  return clubIds.map((clubId) => ({
    competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  }));
}

export const ASEAN_CLUB_CHAMPIONSHIP_ID: CompetitionId = 'competition:asean-club-championship';

/** Shopee Cup berths per ASEAN league (Wikipedia 2024–25/2025–26 allocation). */
const ASEAN_CLUB_SLOTS: Readonly<Record<CompetitionId, number>> = {
  'competition:tha-thai-league-1': 2,
  'competition:vie-v-league-1': 2,
  'competition:mas-super-league': 2,
  'competition:sgp-premier-league': 2,
  'competition:idn-liga-1': 2,
  'competition:phi-pfl': 2,
  'competition:cam-premier-league': 1,
  'competition:bru-super-league': 1,
  'competition:lao-league-1': 1,
  'competition:mya-m-league': 1,
};

const AFF_COUNTRY_IDS: readonly CountryId[] = [
  'country:tha', 'country:vie', 'country:mas', 'country:sgp', 'country:idn',
  'country:phi', 'country:mya', 'country:cam', 'country:lao', 'country:bru', 'country:tls',
];

const ASEAN_CLUB_COMPETITION: Competition = {
  id: ASEAN_CLUB_CHAMPIONSHIP_ID,
  name: 'ASEAN Club Championship',
  shortName: 'Shopee Cup',
  type: 'continental',
  countryId: null,
  tier: null,
  logo: '/assets/competitions/asean-club-championship.svg',
  teamCount: 16,
  format: 'continental_league_phase',
};

function previousAseanChampion(previousSeason?: Season): ClubId | null {
  if (!previousSeason) return null;
  const final = previousSeason.fixtures.find(
    (f) => f.competitionId === ASEAN_CLUB_CHAMPIONSHIP_ID && f.stage === 'final' && f.matchId,
  );
  const match = final?.matchId ? previousSeason.matches[final.matchId] : undefined;
  return match ? getMatchWinner(match) : null;
}

/**
 * Runs the ASEAN Club Championship (Shopee Cup) as a 16-club continental
 * league phase through the shared continental progression. Clubs already
 * selected into the AFC pyramids are excluded, keeping the one-continental-
 * competition-per-club invariant (and therefore the shared calendar) intact.
 * On legacy saves the competition is registered here, so it first appears at
 * the next season initialization without any schema change.
 */
function initializeAseanClubChampionship(
  state: GameState,
  rng: Rng,
  previousSeason?: Season,
): void {
  if (!state.competitions[ASEAN_CLUB_CHAMPIONSHIP_ID]) {
    state.competitions[ASEAN_CLUB_CHAMPIONSHIP_ID] = { ...ASEAN_CLUB_COMPETITION };
  }
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season || season.competitionClubs[ASEAN_CLUB_CHAMPIONSHIP_ID]?.length) return;
  if (season.fixtures.some((f) => f.competitionId === ASEAN_CLUB_CHAMPIONSHIP_ID)) return;

  const afcSelected = new Set<ClubId>([
    ...(season.competitionClubs['competition:afc-champions-league-elite'] ?? []),
    ...(season.competitionClubs['competition:afc-champions-league-two'] ?? []),
    ...(season.competitionClubs['competition:afc-challenge-league'] ?? []),
  ]);
  const eligible = Object.values(state.clubs).filter((club) => (
    club.tier === 1
    && !SANCTIONED_COUNTRIES.has(club.countryId)
    && !isCustomLeagueClub(club, state.competitions)
    && !afcSelected.has(club.id)
  ));
  const byId = new Map(eligible.map((club) => [club.id, club]));

  const rankedForLeague = (leagueId: CompetitionId): Club[] => {
    const rankPos = new Map(previousRanking(leagueId, season, previousSeason).map((id, i) => [id, i]));
    return eligible
      .filter((club) => club.competitionId === leagueId)
      .sort((a, b) => {
        const aRank = rankPos.get(a.id);
        const bRank = rankPos.get(b.id);
        if (aRank !== undefined || bRank !== undefined) {
          if (aRank === undefined) return 1;
          if (bRank === undefined) return -1;
          if (aRank !== bRank) return aRank - bRank;
        }
        return b.reputation - a.reputation || a.name.localeCompare(b.name);
      });
  };

  const selected: ClubId[] = [];
  const seen = new Set<ClubId>();
  const push = (club: Club | undefined) => {
    if (!club || seen.has(club.id)) return;
    seen.add(club.id);
    selected.push(club.id);
  };

  const champion = previousAseanChampion(previousSeason);
  if (champion) push(byId.get(champion));

  for (const [leagueId, slots] of Object.entries(ASEAN_CLUB_SLOTS) as Array<[CompetitionId, number]>) {
    let taken = selected.filter((id) => byId.get(id)?.competitionId === leagueId).length;
    for (const club of rankedForLeague(leagueId)) {
      if (taken >= slots) break;
      if (!seen.has(club.id)) taken += 1;
      push(club);
    }
  }

  if (selected.length < 16) {
    const affSet = new Set<CountryId>(AFF_COUNTRY_IDS);
    const fill = eligible
      .filter((club) => affSet.has(club.countryId))
      .sort((a, b) => b.reputation - a.reputation || a.name.localeCompare(b.name));
    for (const club of fill) {
      if (selected.length >= 16) break;
      push(club);
    }
  }
  if (selected.length !== 16) return;

  try {
    const { fixtures, standings } = generateContinentalLeaguePhase({
      competitionId: ASEAN_CLUB_CHAMPIONSHIP_ID,
      clubIds: selected,
      clubs: state.clubs,
      seasonId: season.id,
      seasonYear: season.year,
      rng,
    });
    season.competitionClubs[ASEAN_CLUB_CHAMPIONSHIP_ID] = selected;
    season.standings[ASEAN_CLUB_CHAMPIONSHIP_ID] = standings;
    season.fixtures.push(...fixtures);
    season.continentalStages[ASEAN_CLUB_CHAMPIONSHIP_ID] = 'league_phase';
  } catch {
    // Undrawable field (e.g. too many clubs from one league): skip this season.
  }
}

export function initializeContinentalCompetitions(
  state: GameState,
  rng: Rng,
  previousSeason?: Season,
): GameState {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  const allClubs = Object.values(state.clubs);

  for (const config of CONFEDERATION_PYRAMIDS) {
    if (!state.competitions[config.c1] || !state.competitions[config.c2] || !state.competitions[config.c3]) {
      continue;
    }
    const countrySet = new Set(config.countries);
    const eligibleCount = allClubs.filter(
      (club) => countrySet.has(club.countryId) && club.tier === 1 && !isCustomLeagueClub(club, state.competitions),
    ).length;
    if (eligibleCount < config.clubCount * 3 + config.qualifyingTies.c3) {
      continue;
    }

    const coefficientRows = computeConfederationCoefficientTable(config, {
      countries: state.countries,
      competitions: state.competitions,
      clubs: state.clubs,
      seasons: state.seasons,
      currentYear: previousSeason?.year ?? season.year,
    });
    const rankedLeagueIds = coefficientRows.map((row) => row.competitionId);
    const rankedCountries = coefficientRows.map((row) => row.countryId);
    const leagueClubCounts = new Map<CompetitionId, number>();
    for (const club of allClubs) {
      if (club.tier !== 1 || isCustomLeagueClub(club, state.competitions)) continue;
      leagueClubCounts.set(club.competitionId, (leagueClubCounts.get(club.competitionId) ?? 0) + 1);
    }
    const { slotTable } = rankedLeagueIds.length > 0
      ? buildRankedSlotTable(config, rankedLeagueIds, leagueClubCounts)
      : { slotTable: undefined };

    let selected: { c1: ClubId[]; c2: ClubId[]; c3: ClubId[]; c3Extras: ClubId[] };
    try {
      selected = selectConfederationClubs(config, {
        clubs: allClubs,
        season,
        previousSeason,
        competitions: state.competitions,
        slotTableOverride: slotTable,
        rankedCountries,
      });
    } catch {
      continue;
    }

    const { c1, c2, c3, c3Extras } = selected;
    const allSelected = [...c1, ...c2, ...c3, ...c3Extras];
    if (
      c1.length !== config.clubCount
      || c2.length !== config.clubCount
      || c3.length !== config.clubCount
      || c3Extras.length !== config.qualifyingTies.c3
      || new Set(allSelected).size !== config.clubCount * 3 + config.qualifyingTies.c3
      || allSelected.some((id) => !state.clubs[id])
    ) {
      continue;
    }

    const split = splitConfederationQualification(config, selected, rng);
    const c1QualClubs = split.c1QualifyingPairs.flatMap((p) => [p.betterClubId, p.worseClubId]);
    const c2QualClubs = split.c2QualifyingPairs.flatMap((p) => [p.betterClubId, p.worseClubId]);
    const c3QualClubs = split.c3QualifyingPairs.flatMap((p) => [p.betterClubId, p.worseClubId]);

    const c1InitialClubs = [...split.c1Direct, ...c1QualClubs];
    const c2InitialClubs = [...split.c2Direct, ...c2QualClubs];
    const c3InitialClubs = [...split.c3Direct, ...c3QualClubs];

    season.competitionClubs[config.c1] = c1InitialClubs;
    season.competitionClubs[config.c2] = c2InitialClubs;
    season.competitionClubs[config.c3] = c3InitialClubs;

    season.standings[config.c1] = createZeroStandings(config.c1, c1InitialClubs);
    season.standings[config.c2] = createZeroStandings(config.c2, c2InitialClubs);
    season.standings[config.c3] = createZeroStandings(config.c3, c3InitialClubs);

    const c1QualFixtures = generateContinentalQualificationFixtures({
      competitionId: config.c1,
      pairings: split.c1QualifyingPairs,
      seasonId: season.id,
      seasonYear: season.year,
    });
    const c2QualFixtures = generateContinentalQualificationFixtures({
      competitionId: config.c2,
      pairings: split.c2QualifyingPairs,
      seasonId: season.id,
      seasonYear: season.year,
    });
    const c3QualFixtures = generateContinentalQualificationFixtures({
      competitionId: config.c3,
      pairings: split.c3QualifyingPairs,
      seasonId: season.id,
      seasonYear: season.year,
    });

    season.fixtures.push(...c1QualFixtures, ...c2QualFixtures, ...c3QualFixtures);
    season.continentalStages[config.c1] = 'preliminary';
    season.continentalStages[config.c2] = 'preliminary';
    season.continentalStages[config.c3] = 'preliminary';
  }
  initializeAseanClubChampionship(state, rng, previousSeason);
  return state;
}
