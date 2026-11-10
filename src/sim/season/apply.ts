import type { Fixture, GameState } from '../../domain/types';
import type { MatchSimulationResult } from '../match/engine';
import { applyResultToStandings } from './standings';

export function applyMatchResult(state: GameState, fixture: Fixture, result: MatchSimulationResult): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  season.matches[result.match.id] = result.match;

  fixture.status = 'completed';
  fixture.homeScore = result.match.homeScore;
  fixture.awayScore = result.match.awayScore;
  fixture.matchId = result.match.id;

  if (fixture.stage === null || fixture.stage === 'league_phase' || fixture.stage === 'group_stage') {
    const current = season.standings[fixture.competitionId];
    if (current) {
      season.standings[fixture.competitionId] = applyResultToStandings(current, fixture, result.match);
    }
  }

  for (const [id, player] of Object.entries(result.playerUpdates)) state.players[id] = player;
  state.referees[result.refereeUpdate.id] = result.refereeUpdate;
  state.updatedAt = new Date().toISOString();
}
