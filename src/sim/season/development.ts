import { isNationalTeamId } from '../../domain/teams';
import type { Season } from '../../domain/types';

interface Performance {
  minutes: number;
  ratingMinutes: number;
  resultMinutes: number;
}

/** Reads match records because club season totals are reset before summer. */
export function getSeasonPerformanceChanges(season: Season): Map<string, number> {
  const domestic = new Map<string, Performance>();
  const international = new Map<string, Performance>();
  for (const match of Object.values(season.matches)) {
    const tallies = isNationalTeamId(match.homeClubId) ? international : domestic;
    const entered = new Map<string, number>();
    const exited = new Map<string, number>();
    for (const id of [...match.homeLineup.starters, ...match.awayLineup.starters]) entered.set(id, 0);
    for (const event of match.events) {
      const minute = Math.max(0, Math.min(match.duration, event.minute));
      if (event.type === 'substitution') {
        if (event.playerId) exited.set(event.playerId, minute);
        if (event.relatedPlayerId) entered.set(event.relatedPlayerId, minute);
      } else if ((event.type === 'red_card' || event.type === 'second_yellow' || event.type === 'injury') && event.playerId) {
        exited.set(event.playerId, minute);
      }
    }
    const homeResult = match.homeScore === match.awayScore ? 0.5 : match.homeScore > match.awayScore ? 1 : 0;
    for (const [lineup, result] of [[match.homeLineup, homeResult], [match.awayLineup, 1 - homeResult]] as const) {
      for (const id of [...lineup.starters, ...lineup.bench]) {
        const rating = match.playerRatings[id];
        const start = entered.get(id);
        if (rating === undefined || start === undefined) continue;
        const minutes = Math.max(0, (exited.get(id) ?? match.duration) - start);
        if (minutes === 0) continue;
        const tally = tallies.get(id) ?? { minutes: 0, ratingMinutes: 0, resultMinutes: 0 };
        tally.minutes += minutes;
        tally.ratingMinutes += rating * minutes;
        tally.resultMinutes += result * minutes;
        tallies.set(id, tally);
      }
    }
  }

  const signal = (tally: Performance | undefined, fullMinutes: number): number | undefined => {
    if (!tally || tally.minutes < fullMinutes / 2) return undefined;
    const rating = tally.ratingMinutes / tally.minutes;
    const results = tally.resultMinutes / tally.minutes;
    return Math.max(-1, Math.min(1, (rating - 6.6) * 0.8 + (results - 0.5) * 0.5))
      * Math.min(1, tally.minutes / fullMinutes);
  };
  const changes = new Map<string, number>();
  for (const id of new Set([...domestic.keys(), ...international.keys()])) {
    const club = signal(domestic.get(id), 900);
    const national = signal(international.get(id), 360);
    // A short international campaign cannot outweigh a substantial club season.
    const combined = club === undefined ? (national ?? 0) : national === undefined ? club : club * 0.8 + national * 0.2;
    changes.set(id, combined >= 0.5 ? 1 : combined <= -0.5 ? -1 : 0);
  }
  return changes;
}
