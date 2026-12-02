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
  const entered = new Map<string, number>();
  const exited = new Map<string, number>();

  const recordSide = (
    tallies: Map<string, Performance>,
    lineup: Season['matches'][string]['homeLineup'],
    result: number,
    ratings: Record<string, number>,
    duration: number,
  ) => {
    const recordIds = (ids: readonly string[]) => {
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i];
        const rating = ratings[id];
        if (rating === undefined) continue;
        const start = entered.get(id);
        if (start === undefined) continue;
        const minutes = Math.max(0, (exited.get(id) ?? duration) - start);
        if (minutes === 0) continue;
        let tally = tallies.get(id);
        if (!tally) {
          tally = { minutes: 0, ratingMinutes: 0, resultMinutes: 0 };
          tallies.set(id, tally);
        }
        tally.minutes += minutes;
        tally.ratingMinutes += rating * minutes;
        tally.resultMinutes += result * minutes;
      }
    };
    recordIds(lineup.starters);
    recordIds(lineup.bench);
  };

  for (const matchId in season.matches) {
    const match = season.matches[matchId];
    const tallies = isNationalTeamId(match.homeClubId) ? international : domestic;
    entered.clear();
    exited.clear();
    const homeStarters = match.homeLineup.starters;
    for (let i = 0; i < homeStarters.length; i += 1) entered.set(homeStarters[i], 0);
    const awayStarters = match.awayLineup.starters;
    for (let i = 0; i < awayStarters.length; i += 1) entered.set(awayStarters[i], 0);

    const events = match.events;
    const duration = match.duration;
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      const type = event.type;
      if (type === 'substitution') {
        const minute = Math.max(0, Math.min(duration, event.minute));
        if (event.playerId) exited.set(event.playerId, minute);
        if (event.relatedPlayerId) entered.set(event.relatedPlayerId, minute);
      } else if (
        (type === 'red_card' || type === 'second_yellow' || type === 'injury')
        && event.playerId
      ) {
        const minute = Math.max(0, Math.min(duration, event.minute));
        exited.set(event.playerId, minute);
      }
    }

    const homeResult = match.homeScore === match.awayScore ? 0.5 : match.homeScore > match.awayScore ? 1 : 0;
    recordSide(tallies, match.homeLineup, homeResult, match.playerRatings, duration);
    recordSide(tallies, match.awayLineup, 1 - homeResult, match.playerRatings, duration);
  }

  const signal = (tally: Performance | undefined, fullMinutes: number): number | undefined => {
    if (!tally || tally.minutes < fullMinutes / 2) return undefined;
    const rating = tally.ratingMinutes / tally.minutes;
    const results = tally.resultMinutes / tally.minutes;
    return Math.max(-1, Math.min(1, (rating - 6.6) * 0.8 + (results - 0.5) * 0.5))
      * Math.min(1, tally.minutes / fullMinutes);
  };
  const changes = new Map<string, number>();
  for (const [id, clubTally] of domestic) {
    const club = signal(clubTally, 900);
    const national = signal(international.get(id), 360);
    // A short international campaign cannot outweigh a substantial club season.
    const combined = club === undefined ? (national ?? 0) : national === undefined ? club : club * 0.8 + national * 0.2;
    changes.set(id, combined >= 0.5 ? 1 : combined <= -0.5 ? -1 : 0);
  }
  for (const [id, intlTally] of international) {
    if (domestic.has(id)) continue;
    const national = signal(intlTally, 360);
    const combined = national ?? 0;
    changes.set(id, combined >= 0.5 ? 1 : combined <= -0.5 ? -1 : 0);
  }
  return changes;
}
