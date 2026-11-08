import { describe, expect, it } from 'vitest';
import { getClubPlayers, currentSeason } from '../domain/selectors';
import { createExportEnvelope, parseExportJson } from '../domain/schema';
import { findMatch, getChampion } from '../features/queries';
import { createNewGame } from '../sim/generation/world';
import { advanceWeek } from '../sim/season/advance';
import { advanceOffseasonWeek, startNextSeason } from '../sim/season/offseason';

const DOMESTIC_IDS = [
  'competition:eng-premier-league', 'competition:eng-championship',
  'competition:esp-la-liga', 'competition:esp-laliga-hypermotion',
  'competition:ita-serie-a', 'competition:ita-serie-b',
  'competition:ger-bundesliga', 'competition:ger-2-bundesliga',
  'competition:fra-ligue-1', 'competition:fra-ligue-2',
];
const UCL = 'competition:uefa-champions-league';
const UEL = 'competition:uefa-europa-league';
const SECOND_IDS = [
  'competition:eng-championship', 'competition:esp-laliga-hypermotion',
  'competition:ita-serie-b', 'competition:ger-2-bundesliga', 'competition:fra-ligue-2',
];

describe('full career', () => {
  it('simulates a season, plays the off-season, starts the next season, and survives export/import', () => {
    const game = createNewGame('e2e-career');
    const oldSeason = currentSeason(game);

    for (let week = 0; week < 34; week += 1) advanceWeek(game);
    expect(oldSeason.phase).toBe('offseason');
    expect(oldSeason.currentWeek).toBe(34);
    expect(oldSeason.offseasonWeek).toBe(0);

    for (const competitionId of DOMESTIC_IDS) {
      const fixtures = oldSeason.fixtures.filter((fixture) => fixture.competitionId === competitionId);
      expect(fixtures.every((fixture) => fixture.status === 'completed')).toBe(true);
      const expectedMatches = fixtures.length * 2;
      expect(oldSeason.standings[competitionId].reduce((sum, row) => sum + row.played, 0)).toBe(expectedMatches);
      expect(getChampion(game, oldSeason.id, competitionId)).toMatch(/^club:/);
    }
    expect(oldSeason.continentalStages[UCL]).toBe('complete');
    expect(oldSeason.continentalStages[UEL]).toBe('complete');
    expect(getChampion(game, oldSeason.id, UCL)).toMatch(/^club:/);
    expect(getChampion(game, oldSeason.id, UEL)).toMatch(/^club:/);
    expect(oldSeason.transfers.some((transfer) => transfer.window === 'midseason')).toBe(true);

    const oldMatchId = Object.keys(oldSeason.matches)[0];
    const oldEvents = oldSeason.matches[oldMatchId].events;

    for (let week = 0; week < 8; week += 1) {
      advanceOffseasonWeek(game);
      expect(oldSeason.offseasonWeek).toBe(week + 1);
    }
    expect(oldSeason.fixtures.filter((fixture) => (
      fixture.stage === 'playoff' && SECOND_IDS.includes(fixture.competitionId)
    ))).toHaveLength(15);

    const nextSeason = startNextSeason(game);
    expect(game.seasons.map((season) => season.id)).toEqual([oldSeason.id, nextSeason.id]);
    expect(nextSeason.fixtures).toHaveLength(4046);
    expect(findMatch(game, oldMatchId)?.season.id).toBe(oldSeason.id);
    expect(findMatch(game, oldMatchId)?.match.events).toEqual(oldEvents);
    expect(Object.values(game.clubs).filter((club) => club.promotionHistory.length > 0)).toHaveLength(30);

    for (const club of Object.values(game.clubs)) {
      const squad = getClubPlayers(game.players, club.id);
      expect(squad.length).toBeGreaterThanOrEqual(22);
      expect(squad.length).toBeLessThanOrEqual(26);
    }

    const envelope = createExportEnvelope(game, '0.1.0', '2026-10-29T12:00:00.000Z');
    const text = JSON.stringify(envelope);
    const parsed = parseExportJson(text);
    expect(parsed.envelope.career).toEqual(JSON.parse(text).career);
    expect(findMatch(parsed.envelope.career, oldMatchId)?.match.events).toEqual(oldEvents);

    advanceWeek(game);
    expect(currentSeason(game).id).toBe(nextSeason.id);
    expect(Object.keys(currentSeason(game).matches).length).toBeGreaterThan(0);
  }, 300_000);
});
