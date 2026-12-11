import { recordMatchStaffHistory } from '../../domain/selectors';
import { isNationalTeamId } from '../../domain/teams';
import type { Fixture, FormResult, GameState } from '../../domain/types';
import { updateFifaRankingsForMatch } from '../international/rankings';
import type { MatchSimulationResult } from '../match/engine';

export function applyMatchResult(state: GameState, fixture: Fixture, result: MatchSimulationResult): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  const match = result.match;
  season.matches[match.id] = match;
  recordMatchStaffHistory(state, season, match);

  fixture.status = 'completed';
  fixture.homeScore = match.homeScore;
  fixture.awayScore = match.awayScore;
  fixture.matchId = match.id;

  if (fixture.stage === null || fixture.stage === 'league_phase' || fixture.stage === 'group_stage') {
    const wcqStage = state.internationalCycle?.qualifierStage?.[fixture.competitionId];
    const hasSecondGroupStage = Boolean(
      state.internationalCycle?.qualifierRound2Groups?.[fixture.competitionId]
      && Object.keys(state.internationalCycle.qualifierRound2Groups[fixture.competitionId]).length > 0,
    );
    const skipArchivedWcqGroup =
      fixture.wcqRound !== undefined
      && (
        wcqStage === 'playoff'
        || wcqStage === 'complete'
        || (fixture.wcqRound === 1 && (wcqStage === 'round2' || wcqStage === 'round3'))
        || (fixture.wcqRound === 2 && wcqStage === 'round3' && hasSecondGroupStage && !fixture.id.includes(':r2:'))
      );
    const current = skipArchivedWcqGroup ? undefined : season.standings[fixture.competitionId];
    if (current) {
      let updated = 0;
      for (let i = 0; i < current.length; i += 1) {
        const row = current[i];
        const isHome = row.clubId === fixture.homeClubId;
        if (!isHome && row.clubId !== fixture.awayClubId) continue;
        const goalsFor = isHome ? match.homeScore : match.awayScore;
        const goalsAgainst = isHome ? match.awayScore : match.homeScore;
        const outcome: FormResult = goalsFor > goalsAgainst ? 'W' : goalsFor === goalsAgainst ? 'D' : 'L';
        const form = row.form.length >= 5
          ? [...row.form.slice(-4), outcome]
          : [...row.form, outcome];
        current[i] = {
          ...row,
          played: row.played + 1,
          won: row.won + (outcome === 'W' ? 1 : 0),
          drawn: row.drawn + (outcome === 'D' ? 1 : 0),
          lost: row.lost + (outcome === 'L' ? 1 : 0),
          goalsFor: row.goalsFor + goalsFor,
          goalsAgainst: row.goalsAgainst + goalsAgainst,
          points: row.points + (outcome === 'W' ? 3 : outcome === 'D' ? 1 : 0),
          form,
        };
        updated += 1;
        if (updated === 2) break;
      }
    }
  }

  for (const id in result.playerUpdates) {
    const updated = result.playerUpdates[id];
    // Domestic totals were archived before summer; keep club summer matches in that same season.
    if (state.competitions[fixture.competitionId]?.type === 'club_world_cup') {
      const before = state.players[id].seasonStats;
      const after = updated.seasonStats;
      const appearances = after.appearances - before.appearances;
      if (appearances > 0 && updated.clubId) {
        let history = updated.clubHistory.find(h => h.seasonId === season.id && h.clubId === updated.clubId);
        if (!history) {
          history = { seasonId: season.id, clubId: updated.clubId, appearances: 0, goals: 0, assists: 0, ratingSum: 0 };
          updated.clubHistory.push(history);
        }
        history.appearances += appearances;
        history.goals += after.goals - before.goals;
        history.assists += after.assists - before.assists;
        history.ratingSum = Math.round(((history.ratingSum ?? 0) + after.ratingSum - before.ratingSum) * 10) / 10;
      }
      updated.seasonStats = { ...before };
    }
    state.players[id] = updated;
  }
  state.referees[result.refereeUpdate.id] = result.refereeUpdate;

  const isIntl = Boolean(fixture.isInternational || isNationalTeamId(fixture.homeClubId));
  if (isIntl && state.nationalTeams) {
    const comp = state.competitions[fixture.competitionId];
    const compType = comp?.type ?? 'international_friendly';
    const isU20 = compType === 'international_u20' || state.nationalTeams[fixture.homeClubId]?.tier === 'u20';
    const isCompetitiveSenior = !isU20 && compType !== 'international_friendly';
    const isWorldCup = comp?.format === 'world_cup_32' || fixture.competitionId === 'competition:fifa-world-cup';

    const homeNt = state.nationalTeams[fixture.homeClubId];
    const awayNt = state.nationalTeams[fixture.awayClubId];

    // Record caps, goals, assists, and cap-tying
    const goalsByPlayer = new Map<string, number>();
    const assistsByPlayer = new Map<string, number>();
    for (const ev of match.events) {
      if ((ev.type === 'goal' || ev.type === 'penalty_goal') && ev.playerId) {
        goalsByPlayer.set(ev.playerId, (goalsByPlayer.get(ev.playerId) ?? 0) + 1);
        if (ev.relatedPlayerId) {
          assistsByPlayer.set(ev.relatedPlayerId, (assistsByPlayer.get(ev.relatedPlayerId) ?? 0) + 1);
        }
      }
    }

    const sidePairs: Array<{ nt: typeof homeNt; lineup: typeof match.homeLineup }> = [
      { nt: homeNt, lineup: match.homeLineup },
      { nt: awayNt, lineup: match.awayLineup },
    ];

    for (const { nt, lineup } of sidePairs) {
      if (!nt) continue;
      for (const pid of [...lineup.starters, ...lineup.bench]) {
        if (!(pid in match.playerRatings)) continue;
        const p = state.players[pid];
        if (!p) continue;
        if (isU20) {
          p.u20Caps = (p.u20Caps ?? 0) + 1;
          p.u20Goals = (p.u20Goals ?? 0) + (goalsByPlayer.get(pid) ?? 0);
          p.u20Assists = (p.u20Assists ?? 0) + (assistsByPlayer.get(pid) ?? 0);
        } else {
          p.internationalCaps = (p.internationalCaps ?? 0) + 1;
          p.internationalGoals = (p.internationalGoals ?? 0) + (goalsByPlayer.get(pid) ?? 0);
          p.internationalAssists = (p.internationalAssists ?? 0) + (assistsByPlayer.get(pid) ?? 0);
          if (isCompetitiveSenior && !p.capTiedCountryId) {
            p.capTiedCountryId = nt.countryId;
          }
        }
      }
    }

    // Update NT form
    const homeOutcome: FormResult =
      match.homeScore > match.awayScore ? 'W' : match.homeScore === match.awayScore ? 'D' : 'L';
    const awayOutcome: FormResult =
      match.awayScore > match.homeScore ? 'W' : match.awayScore === match.homeScore ? 'D' : 'L';
    if (homeNt) {
      homeNt.form = homeNt.form.length >= 5 ? [...homeNt.form.slice(-4), homeOutcome] : [...homeNt.form, homeOutcome];
    }
    if (awayNt) {
      awayNt.form = awayNt.form.length >= 5 ? [...awayNt.form.slice(-4), awayOutcome] : [...awayNt.form, awayOutcome];
    }

    // Update live FIFA Rankings for senior matches
    if (!isU20) {
      updateFifaRankingsForMatch(
        state,
        fixture.homeClubId,
        fixture.awayClubId,
        match.homeScore,
        match.awayScore,
        match.homePenaltyScore,
        match.awayPenaltyScore,
        compType,
        fixture.stage,
        isWorldCup,
      );
    }
  }
}
