import { currentSeason } from '../../domain/selectors';
import type {
  Club,
  ClubId,
  CompetitionId,
  CountryId,
  Fixture,
  FixtureStage,
  GameState,
  Season,
} from '../../domain/types';
import { getMatchWinner } from '../match/knockout';
import { createRng, type Rng } from '../rng';
import { getWeekDate } from './calendar';

export const DOMESTIC_CUPS: readonly CompetitionId[] = [
  'competition:eng-fa-cup',
  'competition:esp-copa-del-rey',
  'competition:ita-coppa-italia',
  'competition:ger-dfb-pokal',
  'competition:fra-coupe-de-france',
  'competition:por-taca-de-portugal',
  'competition:ned-knvb-beker',
  'competition:bel-croky-cup',
  'competition:sco-scottish-cup',
  'competition:tur-turkiye-kupasi',
  'competition:bra-copa-do-brasil',
  'competition:arg-copa-argentina',
  'competition:col-copa-colombia',
  'competition:chi-copa-chile',
  'competition:uru-copa-auf',
  'competition:usa-open-cup',
  'competition:mex-copa-mx',
  'competition:crc-torneo-de-copa',
  'competition:jpn-emperors-cup',
  'competition:kor-korea-cup',
  'competition:ksa-kings-cup',
  'competition:aus-australia-cup',
  'competition:vie-national-cup',
  'competition:egy-egypt-cup',
  'competition:mar-throne-cup',
  'competition:rsa-nedbank-cup',
  'competition:alg-algerian-cup',
  'competition:nzl-chatham-cup',
  'competition:fij-fiji-fact',
  // UEFA expansion (8)
  'competition:sui-swiss-cup',
  'competition:cro-croatian-cup',
  'competition:den-danish-cup',
  'competition:aut-austrian-cup',
  'competition:nor-norwegian-cup',
  'competition:swe-svenska-cupen',
  'competition:pol-polish-cup',
  'competition:ukr-ukrainian-cup',
  // CONMEBOL expansion (5)
  'competition:ecu-copa-ecuador',
  'competition:par-copa-paraguay',
  'competition:ven-copa-venezuela',
  'competition:per-copa-bicentenario',
  'competition:bol-copa-bolivia',
  // CONCACAF expansion (6)
  'competition:can-canadian-championship',
  'competition:pan-copa-panama',
  'competition:hon-copa-presidente',
  'competition:jam-champions-cup',
  'competition:cuw-kopa-antiano',
  'competition:hai-coupe-dhaiti',
  // AFC expansion (7)
  'competition:irn-hazfi-cup',
  'competition:uzb-uzbekistan-cup',
  'competition:qat-emir-of-qatar-cup',
  'competition:irq-iraq-fa-cup',
  'competition:uae-presidents-cup',
  'competition:jor-jordan-fa-cup',
  'competition:oma-sultan-qaboos-cup',
  // CAF expansion (6)
  'competition:sen-senegal-fa-cup',
  'competition:civ-coupe-de-cote-divoire',
  'competition:nga-federation-cup',
  'competition:cod-coupe-du-congo',
  'competition:cmr-cameroon-cup',
  'competition:mli-malian-cup',
  // OFC expansion (2)
  'competition:sol-solomon-cup',
  'competition:ncl-coupe-de-caledonie',
  // Wave 2 UEFA expansion (6)
  'competition:hun-magyar-kupa',
  'competition:gre-greek-cup',
  'competition:srb-serbian-cup',
  'competition:cze-czech-cup',
  'competition:rou-cupa-romaniei',
  'competition:cyp-cypriot-cup',
  // Wave 2 CONCACAF expansion (3)
  'competition:gua-copa-guatemala',
  'competition:slv-copa-presidente',
  'competition:tri-fa-trophy',
  // Wave 2 AFC expansion (4)
  'competition:tha-fa-cup',
  'competition:chn-fa-cup',
  'competition:idn-piala-indonesia',
  'competition:mas-fa-cup',
  // Wave 2 CAF expansion (4)
  'competition:tun-tunisian-cup',
  'competition:gha-fa-cup',
  'competition:ang-taca-de-angola',
  'competition:tan-fa-cup',
  // Wave 2 OFC expansion (2)
  'competition:tah-tahiti-cup',
  'competition:png-fa-cup',
  // Wave 3 expansion (25)
  'competition:wal-welsh-cup',
  'competition:aze-azerbaijan-cup',
  'competition:svk-slovak-cup',
  'competition:svn-slovenian-cup',
  'competition:irl-fai-cup',
  'competition:bih-bosnian-cup',
  'competition:isl-icelandic-cup',
  'competition:fin-finnish-cup',
  'competition:ken-fkf-cup',
  'competition:zam-zambia-cup',
  'competition:uga-uganda-cup',
  'competition:bfa-coupe-du-faso',
  'competition:gui-coupe-nationale',
  'competition:cpv-taca',
  'competition:ind-durand-cup',
  'competition:bhr-kings-cup',
  'competition:tjk-cup',
  'competition:syr-cup',
  'competition:lbn-fa-cup',
  'competition:nca-copa',
  'competition:dom-copa',
  'competition:sur-cup',
  'competition:cub-copa',
  'competition:van-fa-cup',
  'competition:sam-cup',
  // Wave 4 expansion (35)
  'competition:alb-albanian-cup',
  'competition:arm-armenian-cup',
  'competition:blr-belarusian-cup',
  'competition:bul-bulgarian-cup',
  'competition:est-estonian-cup',
  'competition:geo-georgian-cup',
  'competition:isr-state-cup',
  'competition:kaz-kazakhstan-cup',
  'competition:kos-cup',
  'competition:lva-cup',
  'competition:ltu-lithuanian-cup',
  'competition:lux-luxembourg-cup',
  'competition:mlt-fa-trophy',
  'competition:mda-moldovan-cup',
  'competition:mne-montenegrin-cup',
  'competition:mkd-macedonian-cup',
  'competition:nir-irish-cup',
  'competition:rus-russian-cup',
  'competition:smr-coppa-titano',
  'competition:fro-faroe-islands-cup',
  'competition:bot-fa-cup',
  'competition:eth-cup',
  'competition:gab-coupe-interclubs',
  'competition:gam-cup',
  'competition:mwi-fisd-challenge-cup',
  'competition:nam-fa-cup',
  'competition:rwa-cup',
  'competition:zim-cup',
  'competition:ban-federation-cup',
  'competition:hkg-fa-cup',
  'competition:phi-copa-paulino-alcantara',
  'competition:sgp-cup',
  'competition:tkm-cup',
  'competition:guy-mayors-cup',
  'competition:pur-copa',
  // Wave 5 expansion (24)
  'competition:kuw-emir-cup',
  'competition:kgz-cup',
  'competition:ple-palestine-cup',
  'competition:prk-hwaebul-cup',
  'competition:mya-national-league-cup',
  'competition:nep-anfa-cup',
  'competition:afg-cup',
  'competition:mdv-fa-cup',
  'competition:ben-cup',
  'competition:com-cup',
  'competition:cgo-cup',
  'competition:eqg-cup',
  'competition:lby-cup',
  'competition:mad-cup',
  'competition:mtn-cup',
  'competition:moz-cup',
  'competition:nig-cup',
  'competition:ssd-cup',
  'competition:atg-fa-cup',
  'competition:brb-fa-cup',
  'competition:blz-cup',
  'competition:ber-fa-cup',
  'competition:grn-super-knockout-cup',
  'competition:skn-national-cup',
] as const;

export const CUP_STAGE_WEEKS = {
  preliminary: 2,
  round_of_32: 6,
  round_of_16: 10,
  quarter_final: 24,
  semi_final: 28,
  final: 32,
} as const;

type BracketSize = 32 | 16 | 8;

function targetBracketFor(clubCount: number): BracketSize {
  if (clubCount >= 32) return 32;
  if (clubCount >= 16) return 16;
  return 8;
}

function firstBracketStageFor(targetBracket: BracketSize): 'round_of_32' | 'round_of_16' | 'quarter_final' {
  if (targetBracket === 32) return 'round_of_32';
  if (targetBracket === 16) return 'round_of_16';
  return 'quarter_final';
}

function makeCupFixture(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  round: number,
  week: number,
  homeClubId: ClubId,
  awayClubId: ClubId,
): Fixture {
  return {
    id: `fixture:${season.id}:${competitionId}:${stage}:${round}:${homeClubId}:${awayClubId}`,
    seasonId: season.id,
    competitionId,
    week,
    round,
    date: getWeekDate(season.year, week, 'midweek'),
    homeClubId,
    awayClubId,
    status: 'scheduled',
    homeScore: null,
    awayScore: null,
    matchId: null,
    stage,
    leg: null,
  };
}

function addSingleLegRound(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  week: number,
  clubIds: ClubId[],
  rng: Rng,
): Fixture[] {
  const shuffled = rng.shuffle(clubIds);
  const fixtures: Fixture[] = [];
  for (let index = 0; index < shuffled.length; index += 2) {
    const round = index / 2 + 1;
    fixtures.push(
      makeCupFixture(
        season,
        competitionId,
        stage,
        round,
        week,
        shuffled[index],
        shuffled[index + 1],
      ),
    );
  }
  season.fixtures.push(...fixtures);
  season.continentalStages[competitionId] = stage;
  return fixtures;
}

function stageWinners(
  season: Season,
  competitionId: CompetitionId,
  stage: FixtureStage,
  fixturesByCompetition?: Map<CompetitionId, Fixture[]>,
): ClubId[] {
  const source = fixturesByCompetition
    ? (fixturesByCompetition.get(competitionId) ?? [])
    : season.fixtures.filter((fixture) => fixture.competitionId === competitionId && fixture.stage === stage);
  const fixtures = [...source].sort((a, b) => a.round - b.round || a.id.localeCompare(b.id));

  return fixtures.map((fixture) => {
    const match = fixture.matchId ? season.matches[fixture.matchId] ?? null : null;
    const winner = match ? getMatchWinner(match) : null;
    if (!winner) {
      throw new Error(`Missing ${stage} winner for round ${fixture.round} in ${competitionId}`);
    }
    return winner;
  });
}

export function initializeDomesticCups(state: GameState, rng: Rng): GameState {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');

  const cupIds = new Set<CompetitionId>(DOMESTIC_CUPS);
  for (const comp of Object.values(state.competitions)) {
    if ((comp.type === 'cup' || comp.type === 'domestic_cup') && comp.countryId) {
      cupIds.add(comp.id);
    }
  }

  const clubsByCountry = new Map<CountryId, Club[]>();
  for (const club of Object.values(state.clubs)) {
    const list = clubsByCountry.get(club.countryId);
    if (list) list.push(club);
    else clubsByCountry.set(club.countryId, [club]);
  }

  for (const cupId of cupIds) {
    const cup = state.competitions[cupId];
    if (!cup || !cup.countryId) continue;

    const countryClubs = clubsByCountry.get(cup.countryId);
    if (!countryClubs || countryClubs.length < 8) continue;

    const clubs = [...countryClubs].sort(
      (a, b) => a.tier - b.tier || b.reputation - a.reputation || a.id.localeCompare(b.id),
    );

    const clubIds = clubs.map((club) => club.id);
    cup.teamCount = clubIds.length;
    season.competitionClubs[cupId] = clubIds;

    const targetBracket = targetBracketFor(clubIds.length);
    const firstBracketStage = firstBracketStageFor(targetBracket);

    if (clubIds.length === targetBracket) {
      addSingleLegRound(
        season,
        cupId,
        firstBracketStage,
        CUP_STAGE_WEEKS[firstBracketStage],
        clubIds,
        rng,
      );
    } else {
      const prelimMatches = clubIds.length - targetBracket;
      const prelimClubCount = prelimMatches * 2;
      const prelimClubs = clubIds.slice(clubIds.length - prelimClubCount);

      addSingleLegRound(
        season,
        cupId,
        'preliminary',
        CUP_STAGE_WEEKS.preliminary,
        prelimClubs,
        rng,
      );
    }
  }

  return state;
}

const CUP_WEEK_TO_STAGE: Record<number, FixtureStage> = {
  [CUP_STAGE_WEEKS.preliminary]: 'preliminary',
  [CUP_STAGE_WEEKS.round_of_32]: 'round_of_32',
  [CUP_STAGE_WEEKS.round_of_16]: 'round_of_16',
  [CUP_STAGE_WEEKS.quarter_final]: 'quarter_final',
  [CUP_STAGE_WEEKS.semi_final]: 'semi_final',
  [CUP_STAGE_WEEKS.final]: 'final',
};

export function advanceDomesticCups(
  state: GameState,
  rng: Rng = createRng(`${state.seed}:cup`),
): void {
  const season = currentSeason(state);
  const activeStage = CUP_WEEK_TO_STAGE[season.currentWeek];
  if (!activeStage) return;

  const cupIds = new Set<CompetitionId>(DOMESTIC_CUPS);
  for (const comp of Object.values(state.competitions)) {
    if ((comp.type === 'cup' || comp.type === 'domestic_cup') && comp.countryId) {
      cupIds.add(comp.id);
    }
  }

  let fixturesByCompetition: Map<CompetitionId, Fixture[]> | undefined;
  if (activeStage !== 'final') {
    fixturesByCompetition = new Map<CompetitionId, Fixture[]>();
    for (const fixture of season.fixtures) {
      if (fixture.stage !== activeStage || !cupIds.has(fixture.competitionId)) continue;
      const list = fixturesByCompetition.get(fixture.competitionId);
      if (list) list.push(fixture);
      else fixturesByCompetition.set(fixture.competitionId, [fixture]);
    }
  }

  for (const cupId of cupIds) {
    const stage = season.continentalStages[cupId];
    if (!stage || stage === 'complete' || stage !== activeStage) continue;

    if (activeStage === 'preliminary') {
      const allClubs = season.competitionClubs[cupId] ?? [];
      const targetBracket = targetBracketFor(allClubs.length);
      const firstBracketStage = firstBracketStageFor(targetBracket);
      const prelimClubCount = (allClubs.length - targetBracket) * 2;
      const byeClubs = allClubs.slice(0, allClubs.length - prelimClubCount);
      const winners = stageWinners(season, cupId, 'preliminary', fixturesByCompetition);
      addSingleLegRound(
        season,
        cupId,
        firstBracketStage,
        CUP_STAGE_WEEKS[firstBracketStage],
        [...byeClubs, ...winners],
        rng,
      );
    } else if (activeStage === 'round_of_32') {
      const winners = stageWinners(season, cupId, 'round_of_32', fixturesByCompetition);
      addSingleLegRound(season, cupId, 'round_of_16', CUP_STAGE_WEEKS.round_of_16, winners, rng);
    } else if (activeStage === 'round_of_16') {
      const winners = stageWinners(season, cupId, 'round_of_16', fixturesByCompetition);
      addSingleLegRound(season, cupId, 'quarter_final', CUP_STAGE_WEEKS.quarter_final, winners, rng);
    } else if (activeStage === 'quarter_final') {
      const winners = stageWinners(season, cupId, 'quarter_final', fixturesByCompetition);
      addSingleLegRound(season, cupId, 'semi_final', CUP_STAGE_WEEKS.semi_final, winners, rng);
    } else if (activeStage === 'semi_final') {
      const winners = stageWinners(season, cupId, 'semi_final', fixturesByCompetition);
      addSingleLegRound(season, cupId, 'final', CUP_STAGE_WEEKS.final, winners, rng);
    } else if (activeStage === 'final') {
      season.continentalStages[cupId] = 'complete';
    }
  }
}
