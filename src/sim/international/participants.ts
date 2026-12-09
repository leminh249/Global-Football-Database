import { SANCTIONED_COUNTRIES } from '../../domain/constants';
import type { CompetitionId, GameState, NationalTeamId, Season } from '../../domain/types';
import {
  getMidseasonTournamentsForYear,
  getSummerTournamentsForYear,
  REGIONAL_MEMBERSHIP,
  U20_WORLD_CUP_SLOTS,
  WCQ_COMPETITION_BY_CONFEDERATION,
} from './competitions';
import { getContinentalQualifiersForSummer } from './nationsLeague';
import { getConfirmedQualifierTeams } from './qualifiers';
import { getDirectTournamentParticipants, getTournamentHostIds } from './tournaments';

/** Read-only preview: never use the seeding fallback to invent qualification. */
export function getTournamentTeamIds(state: GameState, season: Season, competitionId: CompetitionId): NationalTeamId[] {
  const registered = season.competitionClubs[competitionId];
  if (registered?.length) return registered;
  const draw = season.tournamentDraws?.[competitionId];
  if (draw) return [...new Set([...draw.hosts, ...Object.values(draw.groups).flat()])];
  if (season.id !== state.currentSeasonId) return registered ?? [];
  const spec =
    getMidseasonTournamentsForYear(season.year).find((entry) => entry.competitionId === competitionId)
    ?? getSummerTournamentsForYear(season.year + 1).find((entry) => entry.competitionId === competitionId);
  if (!spec) return registered ?? [];
  const hosts = getTournamentHostIds(state, season, spec);
  let qualified: NationalTeamId[] = [];
  let maxPreviewTeams = spec.targetTeams;
  const cycle = state.internationalCycle;
  if (spec.kind === 'world_cup' && cycle?.targetWorldCupYear === season.year + 1) {
    qualified = [...Object.keys(WCQ_COMPETITION_BY_CONFEDERATION).flatMap((conf) =>
      getConfirmedQualifierTeams(state, season, conf as keyof typeof WCQ_COMPETITION_BY_CONFEDERATION)), ...cycle.playoffWinners];
  } else if (spec.kind === 'continental' && spec.confederation) {
    const excluded = new Set(hosts);
    const quota = Math.max(0, spec.targetTeams - hosts.length);
    qualified = getContinentalQualifiersForSummer(state, spec.confederation, season.year + 1)
      .filter((id) => !excluded.has(id))
      .slice(0, quota);
  } else if (spec.kind === 'regional') {
    if (spec.hasPreliminaryPlayoff && spec.regionalZone) {
      const members = new Set(REGIONAL_MEMBERSHIP[spec.regionalZone]);
      qualified = Object.values(state.nationalTeams ?? {})
        .filter((team) => team.tier === 'senior' && team.active && !SANCTIONED_COUNTRIES.has(team.countryId) && members.has(team.countryId))
        .sort((a, b) => a.fifaRank - b.fifaRank || a.id.localeCompare(b.id))
        .map((team) => team.id);
      maxPreviewTeams = Math.max(spec.targetTeams, REGIONAL_MEMBERSHIP[spec.regionalZone].length);
    } else {
      qualified = getDirectTournamentParticipants(state, season, spec);
    }
  } else if (spec.kind === 'u20_continental' && spec.confederation) {
    const locked = cycle?.u20ContinentalQualifiers?.[`${spec.confederation}:${season.year + 1}`];
    qualified = locked?.length ? locked : getDirectTournamentParticipants(state, season, spec);
  } else if (spec.kind === 'u20_world_cup') {
    qualified = Object.entries(U20_WORLD_CUP_SLOTS).flatMap(([conf, quota]) => {
      const confHosts = hosts.filter((id) => state.countries[state.nationalTeams?.[id]?.countryId ?? '']?.confederation === conf);
      const available = Math.max(0, quota - confHosts.length);
      const locked = cycle?.u20Qualifiers?.[`${conf}:${season.year + 1}`];
      if (locked) return locked.filter((id) => !hosts.includes(id)).slice(0, available);
      const continental = getSummerTournamentsForYear(season.year).find((entry) => entry.kind === 'u20_continental' && entry.confederation === conf);
      const previous = state.seasons.find((entry) => entry.year + 1 === season.year);
      // Reaching a knockout round guarantees its worst finishing position.
      return (previous?.fixtures ?? []).filter((fixture) => fixture.competitionId === continental?.competitionId
        && ((fixture.stage === 'semi_final' && available >= 4)
          || (fixture.stage === 'final' && available >= 2)))
        .flatMap((fixture) => [fixture.homeClubId, fixture.awayClubId])
        .filter((id) => !hosts.includes(id));
    });
  }
  return [...new Set([...hosts, ...qualified])].filter((id) => {
    const team = state.nationalTeams?.[id];
    return team?.active && !SANCTIONED_COUNTRIES.has(team.countryId);
  }).slice(0, maxPreviewTeams);
}
