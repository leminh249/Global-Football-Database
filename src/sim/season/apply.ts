import type { Fixture, FormResult, GameState } from '../../domain/types';
import type { MatchSimulationResult } from '../match/engine';

export function applyMatchResult(state: GameState, fixture: Fixture, result: MatchSimulationResult): void {
  const season = state.seasons.find((candidate) => candidate.id === state.currentSeasonId);
  if (!season) throw new Error('Current season not found');
  const match = result.match;
  season.matches[match.id] = match;

  fixture.status = 'completed';
  fixture.homeScore = match.homeScore;
  fixture.awayScore = match.awayScore;
  fixture.matchId = match.id;

  if (fixture.stage === null || fixture.stage === 'league_phase' || fixture.stage === 'group_stage') {
    const current = season.standings[fixture.competitionId];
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
    state.players[id] = result.playerUpdates[id];
  }
  state.referees[result.refereeUpdate.id] = result.refereeUpdate;
}
