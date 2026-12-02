import type {
  Club,
  ClubId,
  CompetitionId,
  CountryId,
  Fixture,
  GameState,
  Season,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import { weightedPick, type Rng } from '../rng';
import { getWeekDate } from './calendar';
import { CONFEDERATION_PYRAMIDS } from './continental';
import { getChampion, getCompetitionTable } from '../../features/queries';

export const DOMESTIC_SUPER_CUPS: readonly CompetitionId[] = [
  'competition:eng-community-shield',
  'competition:esp-supercopa',
  'competition:ger-supercup',
  'competition:ita-supercoppa',
  'competition:fra-trophee-des-champions',
  'competition:por-supertaca',
  'competition:ned-johan-cruyff-shield',
  'competition:bel-super-cup',
  'competition:sco-super-cup',
  'competition:tur-super-kupa',
  'competition:bra-supercopa',
  'competition:arg-supercopa',
  'competition:col-superliga',
  'competition:chi-supercopa',
  'competition:uru-supercopa',
  'competition:usa-super-cup',
  'competition:mex-campeon-de-campeones',
  'competition:crc-supercopa',
  'competition:jpn-super-cup',
  'competition:kor-super-cup',
  'competition:ksa-super-cup',
  'competition:aus-super-cup',
  'competition:vie-super-cup',
  'competition:egy-super-cup',
  'competition:mar-super-cup',
  'competition:rsa-super-cup',
  'competition:alg-super-cup',
  'competition:nzl-charity-cup',
  'competition:fij-super-cup',
  // UEFA expansion (8)
  'competition:sui-super-cup',
  'competition:cro-super-cup',
  'competition:den-super-cup',
  'competition:aut-super-cup',
  'competition:nor-super-cup',
  'competition:swe-super-cup',
  'competition:pol-super-cup',
  'competition:ukr-super-cup',
  // CONMEBOL expansion (5)
  'competition:ecu-super-cup',
  'competition:par-super-cup',
  'competition:ven-super-cup',
  'competition:per-super-cup',
  'competition:bol-super-cup',
  // CONCACAF expansion (6)
  'competition:can-super-cup',
  'competition:pan-super-cup',
  'competition:hon-super-cup',
  'competition:jam-super-cup',
  'competition:cuw-super-cup',
  'competition:hai-super-cup',
  // AFC expansion (7)
  'competition:irn-super-cup',
  'competition:uzb-super-cup',
  'competition:qat-super-cup',
  'competition:irq-super-cup',
  'competition:uae-super-cup',
  'competition:jor-super-cup',
  'competition:oma-super-cup',
  // CAF expansion (6)
  'competition:sen-super-cup',
  'competition:civ-super-cup',
  'competition:nga-super-cup',
  'competition:cod-super-cup',
  'competition:cmr-super-cup',
  'competition:mli-super-cup',
  // OFC expansion (2)
  'competition:sol-super-cup',
  'competition:ncl-super-cup',
  // Wave 2 UEFA expansion (6)
  'competition:hun-super-cup',
  'competition:gre-super-cup',
  'competition:srb-super-cup',
  'competition:cze-super-cup',
  'competition:rou-super-cup',
  'competition:cyp-super-cup',
  // Wave 2 CONCACAF expansion (3)
  'competition:gua-super-cup',
  'competition:slv-super-cup',
  'competition:tri-super-cup',
  // Wave 2 AFC expansion (4)
  'competition:tha-super-cup',
  'competition:chn-super-cup',
  'competition:idn-super-cup',
  'competition:mas-super-cup',
  // Wave 2 CAF expansion (4)
  'competition:tun-super-cup',
  'competition:gha-super-cup',
  'competition:ang-super-cup',
  'competition:tan-super-cup',
  // Wave 2 OFC expansion (2)
  'competition:tah-super-cup',
  'competition:png-super-cup',
  // Wave 3 expansion (25)
  'competition:wal-super-cup',
  'competition:aze-super-cup',
  'competition:svk-super-cup',
  'competition:svn-super-cup',
  'competition:irl-presidents-cup',
  'competition:bih-super-cup',
  'competition:isl-super-cup',
  'competition:fin-super-cup',
  'competition:ken-super-cup',
  'competition:zam-charity-shield',
  'competition:uga-super-cup',
  'competition:bfa-super-cup',
  'competition:gui-super-cup',
  'competition:cpv-super-cup',
  'competition:ind-super-cup',
  'competition:bhr-super-cup',
  'competition:tjk-super-cup',
  'competition:syr-super-cup',
  'competition:lbn-super-cup',
  'competition:nca-super-cup',
  'competition:dom-super-cup',
  'competition:sur-super-cup',
  'competition:cub-super-cup',
  'competition:van-super-cup',
  'competition:sam-super-cup',
] as const;

export const UEFA_SUPER_CUP: CompetitionId = 'competition:uefa-super-cup';

export const CONTINENTAL_SUPER_CUPS: readonly CompetitionId[] = CONFEDERATION_PYRAMIDS.map(
  (p) => p.superCup,
);

export const ALL_SUPER_CUPS: readonly CompetitionId[] = [
  ...DOMESTIC_SUPER_CUPS,
  ...CONTINENTAL_SUPER_CUPS,
] as const;

export const SUPER_CUP_LEAGUES: Record<CompetitionId, CompetitionId> = {
  'competition:eng-community-shield': 'competition:eng-premier-league',
  'competition:esp-supercopa': 'competition:esp-la-liga',
  'competition:ger-supercup': 'competition:ger-bundesliga',
  'competition:ita-supercoppa': 'competition:ita-serie-a',
  'competition:fra-trophee-des-champions': 'competition:fra-ligue-1',
  'competition:por-supertaca': 'competition:por-primeira-liga',
  'competition:ned-johan-cruyff-shield': 'competition:ned-eredivisie',
  'competition:bel-super-cup': 'competition:bel-pro-league',
  'competition:sco-super-cup': 'competition:sco-premiership',
  'competition:tur-super-kupa': 'competition:tur-super-lig',
  'competition:bra-supercopa': 'competition:bra-serie-a',
  'competition:arg-supercopa': 'competition:arg-primera-division',
  'competition:col-superliga': 'competition:col-primera-a',
  'competition:chi-supercopa': 'competition:chi-primera-division',
  'competition:uru-supercopa': 'competition:uru-primera-division',
  'competition:usa-super-cup': 'competition:usa-mls',
  'competition:mex-campeon-de-campeones': 'competition:mex-liga-mx',
  'competition:crc-supercopa': 'competition:crc-liga-fpd',
  'competition:jpn-super-cup': 'competition:jpn-j1-league',
  'competition:kor-super-cup': 'competition:kor-k-league-1',
  'competition:ksa-super-cup': 'competition:ksa-pro-league',
  'competition:aus-super-cup': 'competition:aus-a-league',
  'competition:vie-super-cup': 'competition:vie-v-league-1',
  'competition:egy-super-cup': 'competition:egy-premier-league',
  'competition:mar-super-cup': 'competition:mar-botola-pro',
  'competition:rsa-super-cup': 'competition:rsa-premiership',
  'competition:alg-super-cup': 'competition:alg-ligue-1',
  'competition:nzl-charity-cup': 'competition:nzl-national-league',
  'competition:fij-super-cup': 'competition:fij-premier-league',
  // UEFA expansion (8)
  'competition:sui-super-cup': 'competition:sui-super-league',
  'competition:cro-super-cup': 'competition:cro-hnl',
  'competition:den-super-cup': 'competition:den-superliga',
  'competition:aut-super-cup': 'competition:aut-bundesliga',
  'competition:nor-super-cup': 'competition:nor-eliteserien',
  'competition:swe-super-cup': 'competition:swe-allsvenskan',
  'competition:pol-super-cup': 'competition:pol-ekstraklasa',
  'competition:ukr-super-cup': 'competition:ukr-premier-league',
  // CONMEBOL expansion (5)
  'competition:ecu-super-cup': 'competition:ecu-ligapro',
  'competition:par-super-cup': 'competition:par-primera-division',
  'competition:ven-super-cup': 'competition:ven-liga-futve',
  'competition:per-super-cup': 'competition:per-liga-1',
  'competition:bol-super-cup': 'competition:bol-division-profesional',
  // CONCACAF expansion (6)
  'competition:can-super-cup': 'competition:can-canadian-premier-league',
  'competition:pan-super-cup': 'competition:pan-lpf',
  'competition:hon-super-cup': 'competition:hon-liga-nacional',
  'competition:jam-super-cup': 'competition:jam-premier-league',
  'competition:cuw-super-cup': 'competition:cuw-prome-divishon',
  'competition:hai-super-cup': 'competition:hai-ligue-haitienne',
  // AFC expansion (7)
  'competition:irn-super-cup': 'competition:irn-persian-gulf-pro-league',
  'competition:uzb-super-cup': 'competition:uzb-super-league',
  'competition:qat-super-cup': 'competition:qat-stars-league',
  'competition:irq-super-cup': 'competition:irq-stars-league',
  'competition:uae-super-cup': 'competition:uae-pro-league',
  'competition:jor-super-cup': 'competition:jor-pro-league',
  'competition:oma-super-cup': 'competition:oma-professional-league',
  // CAF expansion (6)
  'competition:sen-super-cup': 'competition:sen-ligue-1',
  'competition:civ-super-cup': 'competition:civ-ligue-1',
  'competition:nga-super-cup': 'competition:nga-npfl',
  'competition:cod-super-cup': 'competition:cod-linafoot',
  'competition:cmr-super-cup': 'competition:cmr-elite-one',
  'competition:mli-super-cup': 'competition:mli-ligue-1',
  // OFC expansion (2)
  'competition:sol-super-cup': 'competition:sol-telekom-s-league',
  'competition:ncl-super-cup': 'competition:ncl-super-ligue',
  // Wave 2 UEFA expansion (6)
  'competition:hun-super-cup': 'competition:hun-nb-i',
  'competition:gre-super-cup': 'competition:gre-super-league',
  'competition:srb-super-cup': 'competition:srb-superliga',
  'competition:cze-super-cup': 'competition:cze-first-league',
  'competition:rou-super-cup': 'competition:rou-liga-i',
  'competition:cyp-super-cup': 'competition:cyp-first-division',
  // Wave 2 CONCACAF expansion (3)
  'competition:gua-super-cup': 'competition:gua-liga-nacional',
  'competition:slv-super-cup': 'competition:slv-primera-division',
  'competition:tri-super-cup': 'competition:tri-premier-league',
  // Wave 2 AFC expansion (4)
  'competition:tha-super-cup': 'competition:tha-thai-league-1',
  'competition:chn-super-cup': 'competition:chn-super-league',
  'competition:idn-super-cup': 'competition:idn-liga-1',
  'competition:mas-super-cup': 'competition:mas-super-league',
  // Wave 2 CAF expansion (4)
  'competition:tun-super-cup': 'competition:tun-ligue-1',
  'competition:gha-super-cup': 'competition:gha-premier-league',
  'competition:ang-super-cup': 'competition:ang-girabola',
  'competition:tan-super-cup': 'competition:tan-premier-league',
  // Wave 2 OFC expansion (2)
  'competition:tah-super-cup': 'competition:tah-ligue-1',
  'competition:png-super-cup': 'competition:png-national-soccer-league',
  // Wave 3 expansion (25)
  'competition:wal-super-cup': 'competition:wal-cymru-premier',
  'competition:aze-super-cup': 'competition:aze-premier-league',
  'competition:svk-super-cup': 'competition:svk-nike-liga',
  'competition:svn-super-cup': 'competition:svn-prvaliga',
  'competition:irl-presidents-cup': 'competition:irl-premier-division',
  'competition:bih-super-cup': 'competition:bih-premier-league',
  'competition:isl-super-cup': 'competition:isl-besta-deild',
  'competition:fin-super-cup': 'competition:fin-veikkausliiga',
  'competition:ken-super-cup': 'competition:ken-premier-league',
  'competition:zam-charity-shield': 'competition:zam-super-league',
  'competition:uga-super-cup': 'competition:uga-premier-league',
  'competition:bfa-super-cup': 'competition:bfa-premier-league',
  'competition:gui-super-cup': 'competition:gui-ligue-1',
  'competition:cpv-super-cup': 'competition:cpv-national-championship',
  'competition:ind-super-cup': 'competition:ind-isl',
  'competition:bhr-super-cup': 'competition:bhr-premier-league',
  'competition:tjk-super-cup': 'competition:tjk-higher-league',
  'competition:syr-super-cup': 'competition:syr-premier-league',
  'competition:lbn-super-cup': 'competition:lbn-premier-league',
  'competition:nca-super-cup': 'competition:nca-liga-primera',
  'competition:dom-super-cup': 'competition:dom-liga-dominicana',
  'competition:sur-super-cup': 'competition:sur-major-league',
  'competition:cub-super-cup': 'competition:cub-national-championship',
  'competition:van-super-cup': 'competition:van-national-super-league',
  'competition:sam-super-cup': 'competition:sam-national-league',
};

export const SUPER_CUP_CUPS: Record<CompetitionId, CompetitionId> = {
  'competition:eng-community-shield': 'competition:eng-fa-cup',
  'competition:esp-supercopa': 'competition:esp-copa-del-rey',
  'competition:ger-supercup': 'competition:ger-dfb-pokal',
  'competition:ita-supercoppa': 'competition:ita-coppa-italia',
  'competition:fra-trophee-des-champions': 'competition:fra-coupe-de-france',
  'competition:por-supertaca': 'competition:por-taca-de-portugal',
  'competition:ned-johan-cruyff-shield': 'competition:ned-knvb-beker',
  'competition:bel-super-cup': 'competition:bel-croky-cup',
  'competition:sco-super-cup': 'competition:sco-scottish-cup',
  'competition:tur-super-kupa': 'competition:tur-turkiye-kupasi',
  'competition:bra-supercopa': 'competition:bra-copa-do-brasil',
  'competition:arg-supercopa': 'competition:arg-copa-argentina',
  'competition:col-superliga': 'competition:col-copa-colombia',
  'competition:chi-supercopa': 'competition:chi-copa-chile',
  'competition:uru-supercopa': 'competition:uru-copa-auf',
  'competition:usa-super-cup': 'competition:usa-open-cup',
  'competition:mex-campeon-de-campeones': 'competition:mex-copa-mx',
  'competition:crc-supercopa': 'competition:crc-torneo-de-copa',
  'competition:jpn-super-cup': 'competition:jpn-emperors-cup',
  'competition:kor-super-cup': 'competition:kor-korea-cup',
  'competition:ksa-super-cup': 'competition:ksa-kings-cup',
  'competition:aus-super-cup': 'competition:aus-australia-cup',
  'competition:vie-super-cup': 'competition:vie-national-cup',
  'competition:egy-super-cup': 'competition:egy-egypt-cup',
  'competition:mar-super-cup': 'competition:mar-throne-cup',
  'competition:rsa-super-cup': 'competition:rsa-nedbank-cup',
  'competition:alg-super-cup': 'competition:alg-algerian-cup',
  'competition:nzl-charity-cup': 'competition:nzl-chatham-cup',
  'competition:fij-super-cup': 'competition:fij-fiji-fact',
  // UEFA expansion (8)
  'competition:sui-super-cup': 'competition:sui-swiss-cup',
  'competition:cro-super-cup': 'competition:cro-croatian-cup',
  'competition:den-super-cup': 'competition:den-danish-cup',
  'competition:aut-super-cup': 'competition:aut-austrian-cup',
  'competition:nor-super-cup': 'competition:nor-norwegian-cup',
  'competition:swe-super-cup': 'competition:swe-svenska-cupen',
  'competition:pol-super-cup': 'competition:pol-polish-cup',
  'competition:ukr-super-cup': 'competition:ukr-ukrainian-cup',
  // CONMEBOL expansion (5)
  'competition:ecu-super-cup': 'competition:ecu-copa-ecuador',
  'competition:par-super-cup': 'competition:par-copa-paraguay',
  'competition:ven-super-cup': 'competition:ven-copa-venezuela',
  'competition:per-super-cup': 'competition:per-copa-bicentenario',
  'competition:bol-super-cup': 'competition:bol-copa-bolivia',
  // CONCACAF expansion (6)
  'competition:can-super-cup': 'competition:can-canadian-championship',
  'competition:pan-super-cup': 'competition:pan-copa-panama',
  'competition:hon-super-cup': 'competition:hon-copa-presidente',
  'competition:jam-super-cup': 'competition:jam-champions-cup',
  'competition:cuw-super-cup': 'competition:cuw-kopa-antiano',
  'competition:hai-super-cup': 'competition:hai-coupe-dhaiti',
  // AFC expansion (7)
  'competition:irn-super-cup': 'competition:irn-hazfi-cup',
  'competition:uzb-super-cup': 'competition:uzb-uzbekistan-cup',
  'competition:qat-super-cup': 'competition:qat-emir-of-qatar-cup',
  'competition:irq-super-cup': 'competition:irq-iraq-fa-cup',
  'competition:uae-super-cup': 'competition:uae-presidents-cup',
  'competition:jor-super-cup': 'competition:jor-jordan-fa-cup',
  'competition:oma-super-cup': 'competition:oma-sultan-qaboos-cup',
  // CAF expansion (6)
  'competition:sen-super-cup': 'competition:sen-senegal-fa-cup',
  'competition:civ-super-cup': 'competition:civ-coupe-de-cote-divoire',
  'competition:nga-super-cup': 'competition:nga-federation-cup',
  'competition:cod-super-cup': 'competition:cod-coupe-du-congo',
  'competition:cmr-super-cup': 'competition:cmr-cameroon-cup',
  'competition:mli-super-cup': 'competition:mli-malian-cup',
  // OFC expansion (2)
  'competition:sol-super-cup': 'competition:sol-solomon-cup',
  'competition:ncl-super-cup': 'competition:ncl-coupe-de-caledonie',
  // Wave 2 UEFA expansion (6)
  'competition:hun-super-cup': 'competition:hun-magyar-kupa',
  'competition:gre-super-cup': 'competition:gre-greek-cup',
  'competition:srb-super-cup': 'competition:srb-serbian-cup',
  'competition:cze-super-cup': 'competition:cze-czech-cup',
  'competition:rou-super-cup': 'competition:rou-cupa-romaniei',
  'competition:cyp-super-cup': 'competition:cyp-cypriot-cup',
  // Wave 2 CONCACAF expansion (3)
  'competition:gua-super-cup': 'competition:gua-copa-guatemala',
  'competition:slv-super-cup': 'competition:slv-copa-presidente',
  'competition:tri-super-cup': 'competition:tri-fa-trophy',
  // Wave 2 AFC expansion (4)
  'competition:tha-super-cup': 'competition:tha-fa-cup',
  'competition:chn-super-cup': 'competition:chn-fa-cup',
  'competition:idn-super-cup': 'competition:idn-piala-indonesia',
  'competition:mas-super-cup': 'competition:mas-fa-cup',
  // Wave 2 CAF expansion (4)
  'competition:tun-super-cup': 'competition:tun-tunisian-cup',
  'competition:gha-super-cup': 'competition:gha-fa-cup',
  'competition:ang-super-cup': 'competition:ang-taca-de-angola',
  'competition:tan-super-cup': 'competition:tan-fa-cup',
  // Wave 2 OFC expansion (2)
  'competition:tah-super-cup': 'competition:tah-tahiti-cup',
  'competition:png-super-cup': 'competition:png-fa-cup',
  // Wave 3 expansion (25)
  'competition:wal-super-cup': 'competition:wal-welsh-cup',
  'competition:aze-super-cup': 'competition:aze-azerbaijan-cup',
  'competition:svk-super-cup': 'competition:svk-slovak-cup',
  'competition:svn-super-cup': 'competition:svn-slovenian-cup',
  'competition:irl-presidents-cup': 'competition:irl-fai-cup',
  'competition:bih-super-cup': 'competition:bih-bosnian-cup',
  'competition:isl-super-cup': 'competition:isl-icelandic-cup',
  'competition:fin-super-cup': 'competition:fin-finnish-cup',
  'competition:ken-super-cup': 'competition:ken-fkf-cup',
  'competition:zam-charity-shield': 'competition:zam-zambia-cup',
  'competition:uga-super-cup': 'competition:uga-uganda-cup',
  'competition:bfa-super-cup': 'competition:bfa-coupe-du-faso',
  'competition:gui-super-cup': 'competition:gui-coupe-nationale',
  'competition:cpv-super-cup': 'competition:cpv-taca',
  'competition:ind-super-cup': 'competition:ind-durand-cup',
  'competition:bhr-super-cup': 'competition:bhr-kings-cup',
  'competition:tjk-super-cup': 'competition:tjk-cup',
  'competition:syr-super-cup': 'competition:syr-cup',
  'competition:lbn-super-cup': 'competition:lbn-fa-cup',
  'competition:nca-super-cup': 'competition:nca-copa',
  'competition:dom-super-cup': 'competition:dom-copa',
  'competition:sur-super-cup': 'competition:sur-cup',
  'competition:cub-super-cup': 'competition:cub-copa',
  'competition:van-super-cup': 'competition:van-fa-cup',
  'competition:sam-super-cup': 'competition:sam-cup',
};

export const SEASON_1_SUPER_CUP_PAIRS: Record<CompetitionId, { home: ClubId; away: ClubId }> = {
  'competition:eng-community-shield': {
    home: 'club:eng-manchester-city',
    away: 'club:eng-manchester-united',
  },
  'competition:esp-supercopa': {
    home: 'club:esp-real-madrid',
    away: 'club:esp-athletic-club',
  },
  'competition:ger-supercup': {
    home: 'club:ger-bayer-leverkusen',
    away: 'club:ger-vfb-stuttgart',
  },
  'competition:ita-supercoppa': {
    home: 'club:ita-inter',
    away: 'club:ita-juventus',
  },
  'competition:fra-trophee-des-champions': {
    home: 'club:fra-paris-saint-germain',
    away: 'club:fra-monaco',
  },
  'competition:uefa-super-cup': {
    home: 'club:esp-real-madrid',
    away: 'club:ita-atalanta',
  },
};

function validClubId(state: GameState, clubId: ClubId | null | undefined): ClubId | null {
  return clubId && state.clubs[clubId] ? clubId : null;
}

function pickWeightedContenderPair(
  contenders: Club[],
  rng?: Rng,
): { homeClubId: ClubId; awayClubId: ClubId } | null {
  if (contenders.length < 2) return null;
  if (!rng) {
    return { homeClubId: contenders[0].id, awayClubId: contenders[1].id };
  }
  const minRep = contenders[contenders.length - 1].reputation;
  const weightOf = (club: Club) => {
    const delta = Math.max(1, club.reputation - minRep + 10);
    return delta * delta;
  };
  const first = weightedPick(rng, contenders, weightOf);
  const remaining = contenders.filter((club) => club.id !== first.id);
  const second = weightedPick(rng, remaining, weightOf);
  return { homeClubId: first.id, awayClubId: second.id };
}

interface SuperCupLookup {
  tier1ByCountry: Map<CountryId, Club[]>;
  prevFixturesByComp: Map<CompetitionId, Fixture[]> | null;
}

function buildSuperCupLookup(state: GameState, previousSeason?: Season): SuperCupLookup {
  const tier1ByCountry = new Map<CountryId, Club[]>();
  for (const id in state.clubs) {
    const club = state.clubs[id];
    if (club.tier !== 1) continue;
    let list = tier1ByCountry.get(club.countryId);
    if (!list) {
      list = [];
      tier1ByCountry.set(club.countryId, list);
    }
    list.push(club);
  }
  for (const list of tier1ByCountry.values()) {
    list.sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
  }

  let prevFixturesByComp: Map<CompetitionId, Fixture[]> | null = null;
  if (previousSeason) {
    prevFixturesByComp = new Map<CompetitionId, Fixture[]>();
    const fixtures = previousSeason.fixtures;
    for (let i = 0; i < fixtures.length; i += 1) {
      const fixture = fixtures[i];
      let list = prevFixturesByComp.get(fixture.competitionId);
      if (!list) {
        list = [];
        prevFixturesByComp.set(fixture.competitionId, list);
      }
      list.push(fixture);
    }
  }
  return { tier1ByCountry, prevFixturesByComp };
}

function getChampionFast(
  state: GameState,
  previousSeason: Season,
  competitionId: CompetitionId,
  lookup?: SuperCupLookup,
): ClubId | null {
  if (!lookup?.prevFixturesByComp) {
    return getChampion(state, previousSeason.id, competitionId);
  }
  const competition = state.competitions[competitionId];
  if (!competition) return null;
  const fixtures = lookup.prevFixturesByComp.get(competitionId) ?? [];
  if (competition.type !== 'league') {
    if (previousSeason.continentalStages[competitionId] !== 'complete') return null;
    const final = fixtures.find((fixture) => fixture.stage === 'final' && fixture.matchId !== null);
    if (!final?.matchId) return null;
    const match = previousSeason.matches[final.matchId];
    return match ? getMatchWinner(match) : null;
  }
  if (fixtures.length === 0 || fixtures.some((fixture) => fixture.status !== 'completed')) {
    return null;
  }
  return getCompetitionTable(previousSeason, competitionId)[0]?.clubId ?? null;
}

function defaultSuperCupPair(
  state: GameState,
  competitionId: CompetitionId,
  rng?: Rng,
  lookup?: SuperCupLookup,
): { homeClubId: ClubId; awayClubId: ClubId } | null {
  const conf = CONFEDERATION_PYRAMIDS.find((p) => p.superCup === competitionId);
  if (conf) {
    let ranked: Club[];
    if (lookup) {
      ranked = [];
      for (let i = 0; i < conf.countries.length; i += 1) {
        const list = lookup.tier1ByCountry.get(conf.countries[i]);
        if (list) {
          for (let j = 0; j < list.length; j += 1) ranked.push(list[j]);
        }
      }
      ranked.sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
    } else {
      const countrySet = new Set(conf.countries);
      ranked = Object.values(state.clubs)
        .filter((c) => countrySet.has(c.countryId) && c.tier === 1)
        .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
    }
    return pickWeightedContenderPair(ranked.slice(0, 8), rng);
  }
  const comp = state.competitions[competitionId];
  if (comp?.countryId) {
    const ranked = lookup
      ? (lookup.tier1ByCountry.get(comp.countryId) ?? [])
      : Object.values(state.clubs)
        .filter((c) => c.countryId === comp.countryId && c.tier === 1)
        .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
    return pickWeightedContenderPair(ranked.slice(0, 6), rng);
  }
  return null;
}

export function selectSuperCupParticipants(
  state: GameState,
  previousSeason: Season,
  competitionId: CompetitionId,
  rng?: Rng,
  lookup?: SuperCupLookup,
): { homeClubId: ClubId; awayClubId: ClubId } | null {
  const fallback = defaultSuperCupPair(state, competitionId, rng, lookup);

  const conf = CONFEDERATION_PYRAMIDS.find((p) => p.superCup === competitionId);
  if (conf) {
    const c1Champion = validClubId(state, getChampionFast(state, previousSeason, conf.c1, lookup));
    const c2Champion = validClubId(state, getChampionFast(state, previousSeason, conf.c2, lookup));

    const homeClubId = c1Champion ?? fallback?.homeClubId ?? null;
    const awayClubId =
      (c2Champion && c2Champion !== homeClubId ? c2Champion : null)
      ?? (fallback?.awayClubId && fallback.awayClubId !== homeClubId ? fallback.awayClubId : null)
      ?? (fallback?.homeClubId && fallback.homeClubId !== homeClubId ? fallback.homeClubId : null);

    if (!homeClubId || !awayClubId || homeClubId === awayClubId) return null;
    if (!state.clubs[homeClubId] || !state.clubs[awayClubId]) return null;
    return { homeClubId, awayClubId };
  }

  const leagueId = SUPER_CUP_LEAGUES[competitionId];
  const cupId = SUPER_CUP_CUPS[competitionId];

  const leagueChampion = validClubId(state, leagueId ? getChampionFast(state, previousSeason, leagueId, lookup) : null);
  const cupChampion = validClubId(state, cupId ? getChampionFast(state, previousSeason, cupId, lookup) : null);

  const table = leagueId
    ? getCompetitionTable(previousSeason, leagueId).filter((row) => Boolean(state.clubs[row.clubId]))
    : [];
  const leagueRunnerUp = table[1]?.clubId ?? table[0]?.clubId ?? null;

  const home: ClubId | null = leagueChampion ?? table[0]?.clubId ?? fallback?.homeClubId ?? null;
  let away: ClubId | null = cupChampion ?? leagueRunnerUp ?? fallback?.awayClubId ?? null;

  if (home && home === away) {
    away =
      (leagueRunnerUp && leagueRunnerUp !== home ? leagueRunnerUp : null)
      ?? table.find((row) => row.clubId !== home)?.clubId
      ?? (fallback?.awayClubId && fallback.awayClubId !== home ? fallback.awayClubId : null)
      ?? (fallback?.homeClubId && fallback.homeClubId !== home ? fallback.homeClubId : null);
  }

  if (!home || !away || home === away) return null;
  if (!state.clubs[home] || !state.clubs[away]) return null;
  return { homeClubId: home, awayClubId: away };
}

export function makeSuperCupFixture(
  season: Season,
  competitionId: CompetitionId,
  homeClubId: ClubId,
  awayClubId: ClubId,
): Fixture {
  return {
    id: `fixture:${season.id}:${competitionId}:final:${homeClubId}:${awayClubId}`,
    seasonId: season.id,
    competitionId,
    week: 1,
    round: 1,
    date: getWeekDate(season.year, 1, 'midweek'),
    homeClubId,
    awayClubId,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage: 'final',
    leg: null,
  };
}

export function initializeSuperCups(
  state: GameState,
  rng: Rng,
  previousSeason?: Season,
): GameState {
  const season = state.seasons.find((s) => s.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');

  const lookup = buildSuperCupLookup(state, previousSeason);

  for (const cupId of ALL_SUPER_CUPS) {
    if (!state.competitions[cupId]) continue;

    let participants: { homeClubId: ClubId; awayClubId: ClubId } | null;

    if (!previousSeason) {
      participants = defaultSuperCupPair(state, cupId, rng, lookup);
    } else {
      participants = selectSuperCupParticipants(state, previousSeason, cupId, rng, lookup);
    }
    if (
      !participants
      || !state.clubs[participants.homeClubId]
      || !state.clubs[participants.awayClubId]
      || participants.homeClubId === participants.awayClubId
    ) {
      continue;
    }

    season.competitionClubs[cupId] = [participants.homeClubId, participants.awayClubId];
    season.continentalStages[cupId] = 'final';

    const fixture = makeSuperCupFixture(
      season,
      cupId,
      participants.homeClubId,
      participants.awayClubId,
    );
    season.fixtures.push(fixture);
  }

  return state;
}

export function advanceSuperCups(state: GameState): void {
  const season = state.seasons.find((s) => s.id === state.currentSeasonId);
  if (!season) return;

  if (season.currentWeek === 1) {
    const fixturesByCompetition = new Map<CompetitionId, Fixture>();
    for (const fixture of season.fixtures) {
      if (fixture.week !== 1 || fixture.stage !== 'final') continue;
      if (!fixturesByCompetition.has(fixture.competitionId)) {
        fixturesByCompetition.set(fixture.competitionId, fixture);
      }
    }

    for (const cupId of ALL_SUPER_CUPS) {
      const fixture = fixturesByCompetition.get(cupId);
      if (fixture?.status === 'completed') {
        season.continentalStages[cupId] = 'complete';
      }
    }
  }
}
