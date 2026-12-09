import { MAJOR_NT_SQUAD, U20_NT_SQUAD } from '../../domain/constants';
import { currentSeason } from '../../domain/selectors';
import type { Club, GameState, NationalTeam, NationalTeamId } from '../../domain/types';
import { createRng } from '../rng';
import {
  getSummerTournamentsForYear,
  INTERNATIONAL_COMPETITIONS,
} from './competitions';
import { initializeNationsLeagueForSeason } from './nationsLeague';
import { initializeWorldCupQualifiersForSeason } from './qualifiers';
import { ensureMidseasonTournamentHosts, ensureSummerTournamentHosts } from './tournaments';
import { bootstrapNationalTeams } from './squads';
import { ensureNationalTeamStaff } from './staff';
import { initializeU20QualifiersForSeason } from './u20Qualifiers';
import { registerClubWorldCup } from '../schedule/clubWorldCup';

export function registerInternationalCompetitions(state: GameState): void {
  const activeSeason = state.seasons.find((s) => s.id === state.currentSeasonId);
  for (const comp of INTERNATIONAL_COMPETITIONS) {
    const existing = state.competitions[comp.id];
    if (!existing) {
      state.competitions[comp.id] = { ...comp };
    } else {
      if (!existing.logo && comp.logo) {
        existing.logo = comp.logo;
      }
      const hasActiveFixtures = Boolean(
        activeSeason?.fixtures.some((fixture) => fixture.competitionId === comp.id),
      );
      const hasRevealedDraw = Boolean(activeSeason?.tournamentDraws?.[comp.id]);
      if (!hasActiveFixtures && !hasRevealedDraw) {
        existing.teamCount = comp.teamCount;
        existing.format = comp.format;
      }
    }
  }
}

export function ensureInternationalState(state: GameState): void {
  registerClubWorldCup(state);
  registerInternationalCompetitions(state);
  const season = currentSeason(state);
  const onDate = `${season.year}-09-01`;

  const needsBootstrap = !state.nationalTeams || Object.keys(state.nationalTeams).length === 0;
  if (needsBootstrap) {
    bootstrapNationalTeams(state, onDate);
    ensureNationalTeamStaff(state, createRng(`${state.seed}:nt-staff:bootstrap`), season.year);
    initializeWorldCupQualifiersForSeason(
      state,
      season,
      createRng(`${state.seed}:${season.id}:wcq`),
    );
  }
  ensureSummerTournamentHosts(state, season);
  ensureMidseasonTournamentHosts(state, season);
  initializeU20QualifiersForSeason(
    state,
    season,
    createRng(`${state.seed}:${season.id}:u20q`),
  );
  initializeNationsLeagueForSeason(
    state,
    season,
    createRng(`${state.seed}:${season.id}:nations-league`),
  );
}

export function buildNationalTeamClubAdapter(
  state: GameState,
  nt: NationalTeam,
): Club {
  const country = state.countries[nt.countryId];
  const rep =
    nt.strengthTier === 'strong' ? 88 : nt.strengthTier === 'average' ? 70 : 52;
  const code = (country?.code ?? nt.countryId.replace('country:', '')).toUpperCase();
  const name = nt.tier === 'u20' ? `${country?.name ?? nt.countryId} U20` : (country?.name ?? nt.countryId);

  return {
    id: nt.id,
    name,
    shortName: nt.tier === 'u20' ? `${code} U20` : code,
    countryId: nt.countryId,
    city: nt.city ?? country?.name ?? '',
    stadium: nt.stadium ?? `${country?.name ?? ''} National Stadium`,
    capacity: 50000,
    founded: 1900,
    colors: { primary: '#1d4ed8', secondary: '#ffffff' },
    logo: null,
    reputation: rep,
    transferBudget: 0,
    wageBudget: 0,
    competitionId: 'competition:fifa-world-cup',
    tier: 1,
    promotionHistory: [],
  };
}

export function buildSummerTargetSquadSizes(
  state: GameState,
  summerYear: number,
): Record<NationalTeamId, number> {
  const sizes: Record<NationalTeamId, number> = {};
  if (!state.nationalTeams) return sizes;
  const specs = getSummerTournamentsForYear(summerYear);
  const hasSeniorMajor = specs.some((s) => s.kind === 'world_cup' || s.kind === 'continental');
  const hasU20Tournament = specs.some((s) => s.kind === 'u20_world_cup' || s.kind === 'u20_continental');

  for (const nt of Object.values(state.nationalTeams)) {
    if (nt.tier === 'senior' && nt.active && hasSeniorMajor) {
      sizes[nt.id] = MAJOR_NT_SQUAD;
    } else if (nt.tier === 'u20' && nt.active && hasU20Tournament) {
      sizes[nt.id] = U20_NT_SQUAD;
    }
  }
  return sizes;
}

export {
  bootstrapNationalTeams,
  computeCallUpScore,
  getU20EligibilityWindow,
  isPlayerEligibleForNationalTeam,
  refreshNationalTeamSquads,
} from './squads';
export { ensureNationalTeamStaff, processNationalStaffContracts } from './staff';
export {
  areGeographicallyCompatible,
  canFitWorldCupDirectSlots,
  evaluateBidEligibility,
  getHostingRequirementSpec,
  getPrimaryHostConfederation,
  getVenuePoolOptionsForCompetition,
  HOSTING_REQUIREMENTS,
  selectQualifiedTournamentHosts,
  type CapacityTierRule,
  type HostingRequirementSpec,
} from './hosting';
export {
  deriveCountryVenues,
  deriveNationalTeamVenue,
  getCountryStadiumPool,
  pickFixtureVenue,
  pickVenueHost,
  selectTournamentVenuePool,
  type FixtureVenueOptions,
  type StadiumVenue,
  type TournamentVenuePoolOptions,
  type VenueInfo,
} from './venues';
export {
  advanceWorldCupQualifiers,
  areConfederationQualifiersComplete,
  CONTINENTAL_CUP_QUOTA,
  getConfederationDirectSlots,
  getQualifierDetailedStatuses,
  getQualifierTeamStatuses,
  getWcqBestRankedSpec,
  getWcqBestRankedSpecs,
  getWcqRound1Fixtures,
  getWorldCupHostIds,
  initializeWorldCupQualifiersForSeason,
  isCompressedWcqCycle,
  isWorldCupQualificationComplete,
  recordIntercontinentalPlayoffWinners,
  resolveWcqCycleView,
  scheduleIntercontinentalPlayoffs,
  resolveWorldCupQualifiedTeams,
  syncQualifierStandingsToCycle,
  WCQ_PRE_PLAYOFF_WEEK,
  type QualifierStatusDetail,
  type WcqBestRankedSpec,
  type WcqCycleView,
} from './qualifiers';
export {
  getBestRankedTierRows,
  normalizeCrossGroupStandings,
  rankTeamsByGroupTier,
  sortCrossGroupStandings,
  type BestRankedRow,
} from './crossGroup';
export { scheduleFriendliesForBreakWeek, scheduleU20FriendliesForBreakWeek } from './friendlies';
export {
  advanceNationsLeagueStages,
  computeNationsLeagueContinentalQualifiers,
  getContinentalQualifiersForSummer,
  getFedContinentalTournament,
  getFeedingNationsLeagueYear,
  getNationsLeagueContinentalQualifiedSet,
  getNationsLeaguePositionZone,
  getNationsLeagueTierSizes,
  initializeNationsLeagueForSeason,
  isNationsLeagueSeason,
  type NationsLeagueTier,
} from './nationsLeague';
export {
  advanceMidseasonTournamentStages,
  advanceSummerTournamentStages,
  buildRegionalAlternateSquadsForSeason,
  ensureMidseasonTournamentHosts,
  ensureSummerTournamentHosts,
  getSummerTournamentHostIds,
  getTournamentHostIds,
  initializeMidseasonTournaments,
  initializeSummerTournaments,
  resolveArabCupDefendingChampion,
  revealSummerTournamentDraws,
  selectArabCupHost,
} from './tournaments';
export {
  advanceU20Qualifiers,
  getU20QualifierQualifiedTeams,
  getU20QualifierTargetSlots,
  initializeU20QualifiersForSeason,
  isInauguralU20WcQualifierSeason,
  isU20QualifierCompetition,
  selectContinentalU20Hosts,
} from './u20Qualifiers';
export {
  DRAWN_TOURNAMENT_IDS,
  INTERNATIONAL_COMPETITIONS,
  isDrawnTournament,
  isInternationalCompetition,
  getMidseasonTournamentsForYear,
  getSummerTournamentsForYear,
  NATIONS_LEAGUE_COMPETITION_BY_CONFEDERATION,
  REGIONAL_MEMBERSHIP,
  U20_CONTINENTAL_COMPETITION_BY_CONFEDERATION,
  U20_WORLD_CUP_SLOTS,
  U20Q_COMPETITION_BY_CONFEDERATION,
  WCQ_COMPETITION_BY_CONFEDERATION,
  WORLD_CUP_SLOTS,
  type SummerTournamentSpec,
  type TournamentSpec,
} from './competitions';
