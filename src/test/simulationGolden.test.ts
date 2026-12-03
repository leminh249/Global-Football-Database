import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import type { GameState } from '../domain/types';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';

const GOLDEN_HASH = '20d059c33cdec3f1aa81b9dfaf9dc154cd607ee688015e09b638e6b5f6dfc200';
const GOLDEN_BYTES = 134_807_599;

function canonicalSnapshot(game: GameState): string {
  const season = currentSeason(game);
  const matches = Object.keys(season.matches)
    .sort()
    .map((id) => season.matches[id]);
  const fixtures = [...season.fixtures].sort((a, b) => a.id.localeCompare(b.id));
  const players = Object.keys(game.players)
    .sort()
    .map((id) => {
      const player = game.players[id];
      return {
        id: player.id,
        clubId: player.clubId,
        squad: player.squad,
        retired: player.retired,
        form: player.form,
        morale: player.morale,
        fitness: player.fitness,
        injury: player.injury,
        suspensionMatches: player.suspensionMatches,
        seasonStats: player.seasonStats,
        attributes: player.attributes,
        injuryHistory: player.injuryHistory,
      };
    });
  const referees = Object.keys(game.referees)
    .sort()
    .map((id) => {
      const referee = game.referees[id];
      return {
        id: referee.id,
        matches: referee.matches,
        yellowCards: referee.yellowCards,
        redCards: referee.redCards,
        penalties: referee.penalties,
      };
    });
  const standings = Object.keys(season.standings)
    .sort()
    .map((competitionId) => ({
      competitionId,
      rows: season.standings[competitionId],
    }));

  return JSON.stringify({ matches, fixtures, players, referees, standings });
}

describe('simulation golden master', () => {
  it('preserves three weeks of scores, events, lineups, ratings, players, referees, and standings', () => {
    const game = createNewGame('golden-performance');
    for (let week = 0; week < 3; week += 1) advanceWeek(game);

    const snapshot = canonicalSnapshot(game);
    expect({ bytes: snapshot.length, hash: createHash('sha256').update(snapshot).digest('hex') })
      .toEqual({ bytes: GOLDEN_BYTES, hash: GOLDEN_HASH });
  }, 900_000);
});
