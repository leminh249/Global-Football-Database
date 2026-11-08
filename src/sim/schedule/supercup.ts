import type {
  ClubId,
  CompetitionId,
  Fixture,
  GameState,
  Season,
} from '../../domain/types';
import type { Rng } from '../rng';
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

function defaultSuperCupPair(
  state: GameState,
  competitionId: CompetitionId,
): { homeClubId: ClubId; awayClubId: ClubId } | null {
  const fixed = SEASON_1_SUPER_CUP_PAIRS[competitionId];
  if (fixed && state.clubs[fixed.home] && state.clubs[fixed.away]) {
    return { homeClubId: fixed.home, awayClubId: fixed.away };
  }
  const conf = CONFEDERATION_PYRAMIDS.find((p) => p.superCup === competitionId);
  if (conf) {
    const countrySet = new Set(conf.countries);
    const ranked = Object.values(state.clubs)
      .filter((c) => countrySet.has(c.countryId) && c.tier === 1)
      .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
    if (ranked.length >= 2) {
      return { homeClubId: ranked[0].id, awayClubId: ranked[1].id };
    }
    return null;
  }
  const comp = state.competitions[competitionId];
  if (comp?.countryId) {
    const ranked = Object.values(state.clubs)
      .filter((c) => c.countryId === comp.countryId && c.tier === 1)
      .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
    if (ranked.length >= 2) {
      return { homeClubId: ranked[0].id, awayClubId: ranked[1].id };
    }
  }
  return null;
}

export function selectSuperCupParticipants(
  state: GameState,
  previousSeason: Season,
  competitionId: CompetitionId,
): { homeClubId: ClubId; awayClubId: ClubId } {
  const fallback = defaultSuperCupPair(state, competitionId) ?? {
    homeClubId: 'club:esp-real-madrid' as ClubId,
    awayClubId: 'club:ita-atalanta' as ClubId,
  };

  const conf = CONFEDERATION_PYRAMIDS.find((p) => p.superCup === competitionId);
  if (conf) {
    const c1Champion = getChampion(state, previousSeason.id, conf.c1);
    const c2Champion = getChampion(state, previousSeason.id, conf.c2);

    const homeClubId = c1Champion ?? fallback.homeClubId;
    const awayClubId =
      c2Champion && c2Champion !== homeClubId
        ? c2Champion
        : fallback.awayClubId !== homeClubId
          ? fallback.awayClubId
          : fallback.homeClubId;

    return { homeClubId, awayClubId };
  }

  const leagueId = SUPER_CUP_LEAGUES[competitionId];
  const cupId = SUPER_CUP_CUPS[competitionId];

  const leagueChampion = leagueId ? getChampion(state, previousSeason.id, leagueId) : null;
  const cupChampion = cupId ? getChampion(state, previousSeason.id, cupId) : null;

  const table = leagueId ? getCompetitionTable(previousSeason, leagueId) : [];
  const leagueRunnerUp = table[1]?.clubId ?? table[0]?.clubId;

  const home = leagueChampion ?? table[0]?.clubId ?? fallback.homeClubId;
  let away = cupChampion ?? leagueRunnerUp ?? fallback.awayClubId;

  if (home === away) {
    away = leagueRunnerUp && leagueRunnerUp !== home
      ? leagueRunnerUp
      : table[2]?.clubId ?? (fallback.awayClubId !== home ? fallback.awayClubId : fallback.homeClubId);
  }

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
  _rng: Rng,
  previousSeason?: Season,
): GameState {
  const season = state.seasons.find((s) => s.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');

  for (const cupId of ALL_SUPER_CUPS) {
    if (!state.competitions[cupId]) continue;

    let participants: { homeClubId: ClubId; awayClubId: ClubId } | null;

    if (!previousSeason) {
      participants = defaultSuperCupPair(state, cupId);
      if (!participants) continue;
    } else {
      participants = selectSuperCupParticipants(state, previousSeason, cupId);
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
    for (const cupId of ALL_SUPER_CUPS) {
      const fixture = season.fixtures.find(
        (f) => f.competitionId === cupId && f.stage === 'final' && f.week === 1,
      );
      if (fixture && fixture.status === 'completed') {
        season.continentalStages[cupId] = 'complete';
      }
    }
  }
}
