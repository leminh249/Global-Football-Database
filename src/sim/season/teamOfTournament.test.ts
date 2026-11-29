import { describe, expect, it } from 'vitest';
import { FORMATION_SLOTS } from '../../domain/constants';
import type { Match, Player } from '../../domain/types';
import { makeCompetition, makeGameState, makeMatch, makePlayer, makeSeason } from '../../test/fixtures';
import { computeTeamOfTournament, TEAM_XI_MIN_APPEARANCES } from './teamOfTournament';

const LEAGUE = 'competition:eng-premier-league';
const WCQ = 'competition:wcq-uefa';
const FRIENDLY = 'competition:international-friendlies';
const U20 = 'competition:fifa-u20-world-cup';

const competitions = {
  [LEAGUE]: makeCompetition({ id: LEAGUE, type: 'league' }),
  [WCQ]: makeCompetition({ id: WCQ, type: 'international_qualifier' }),
  [FRIENDLY]: makeCompetition({ id: FRIENDLY, type: 'international_friendly' }),
  [U20]: makeCompetition({ id: U20, type: 'international_u20' }),
};

function playersFor(positions: Player['position'][]): Player[] {
  return positions.map((position, index) => makePlayer({
    id: `player:p${index}`,
    displayName: `Player ${index}`,
    position,
  }));
}

function matchesFor(competitionId: string, roster: Player[], apps: number): Match[] {
  return Array.from({ length: apps }, (_, week) => makeMatch({
    id: `match:${competitionId}:${week}`,
    competitionId,
    playerRatings: Object.fromEntries(roster.map((player) => [player.id, 7])),
  }));
}

function worldFor(roster: Player[], matches: Match[]) {
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    matches: Object.fromEntries(matches.map((match) => [match.id, match])),
  });
  const game = makeGameState({
    players: Object.fromEntries(roster.map((player) => [player.id, player])),
    competitions,
    seasons: [season],
    currentSeasonId: season.id,
  });
  return { game, season };
}

describe('computeTeamOfTournament', () => {
  it('returns an empty map for a season with no matches', () => {
    const { game, season } = worldFor([], []);
    expect(computeTeamOfTournament(game, season)).toEqual({});
  });

  it('skips qualifiers and friendlies but keeps U20 and league matches', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const matches = [LEAGUE, WCQ, FRIENDLY, U20].flatMap((id) => matchesFor(id, roster, TEAM_XI_MIN_APPEARANCES));
    const { game, season } = worldFor(roster, matches);

    expect(Object.keys(computeTeamOfTournament(game, season)).sort()).toEqual([LEAGUE, U20].sort());
  });

  it('excludes players below the appearance floor', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const short = worldFor(roster, matchesFor(LEAGUE, roster, TEAM_XI_MIN_APPEARANCES - 1));
    expect(computeTeamOfTournament(short.game, short.season)[LEAGUE].players).toHaveLength(0);

    const full = worldFor(roster, matchesFor(LEAGUE, roster, TEAM_XI_MIN_APPEARANCES));
    expect(computeTeamOfTournament(full.game, full.season)[LEAGUE].players).toHaveLength(11);
  });

  it('keeps competitions separate and records the competition average as score', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const league = matchesFor(LEAGUE, roster, 3).map((match) => ({ ...match, playerRatings: { ...match.playerRatings, 'player:p0': 9 } }));
    const u20 = matchesFor(U20, roster, 3);
    const { game, season } = worldFor(roster, [...league, ...u20]);
    const result = computeTeamOfTournament(game, season);

    expect(result[LEAGUE].players.find((entry) => entry.playerId === 'player:p0')?.score).toBe(9);
    expect(result[U20].players.find((entry) => entry.playerId === 'player:p0')?.score).toBe(7);
    expect(result[LEAGUE].seasonId).toBe(season.id);
  });

  it('picks the formation whose slots fit the available players best', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const { game, season } = worldFor(roster, matchesFor(LEAGUE, roster, 3));
    const xi = computeTeamOfTournament(game, season)[LEAGUE];

    expect(xi.formation).toBe('4-3-3');
    expect(xi.players).toHaveLength(11);
    expect(xi.players.map((entry) => entry.position)).toEqual(FORMATION_SLOTS['4-3-3']);
  });

  it('produces identical results for repeated calls with the same state', () => {
    const roster = playersFor(FORMATION_SLOTS['4-3-3']);
    const { game, season } = worldFor(roster, matchesFor(LEAGUE, roster, 3));
    expect(computeTeamOfTournament(game, season)).toEqual(computeTeamOfTournament(game, season));
  });
});
