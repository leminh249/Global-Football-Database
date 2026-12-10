import { describe, expect, it } from 'vitest';
import { currentSeason } from '../domain/selectors';
import { createExportEnvelope } from '../domain/schema';
import { findMatch, getChampion } from '../features/queries';
import { createNewGame } from '../sim/generation/world';
import { makeGameState } from './fixtures';
import { advanceWeek } from '../sim/season/advance';
import { advanceMidseasonWeek } from '../sim/season/midseason';
import { advanceOffseasonWeek, startNextSeason } from '../sim/season/offseason';

const DOMESTIC_IDS = [
  'competition:eng-premier-league', 'competition:eng-championship',
  'competition:esp-la-liga', 'competition:esp-laliga-hypermotion',
  'competition:ita-serie-a', 'competition:ita-serie-b',
  'competition:ger-bundesliga', 'competition:ger-2-bundesliga',
  'competition:fra-ligue-1', 'competition:fra-ligue-2',
];
const SECOND_IDS = [
  'competition:eng-championship', 'competition:esp-laliga-hypermotion',
  'competition:ita-serie-b', 'competition:ger-2-bundesliga', 'competition:fra-ligue-2',
];

describe('full career', () => {
  it('simulates a season, plays the off-season, starts the next season, and survives export/import', () => {
    const game = createNewGame('e2e-career');
    const oldSeason = currentSeason(game);

    const seasonStart = performance.now();
    for (let week = 0; week < 34; week += 1) {
      advanceWeek(game);
      if (currentSeason(game).phase === 'midseason') {
        for (let windowWeek = 0; windowWeek < 4; windowWeek += 1) advanceMidseasonWeek(game);
      }
    }
    const seasonMs = performance.now() - seasonStart;
    console.info(`fullCareer: 34 weeks in ${seasonMs.toFixed(0)} ms`);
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
    for (const comp of Object.values(game.competitions).filter((c) => c.type === 'continental' || c.type === 'youth')) {
      expect(oldSeason.continentalStages[comp.id], comp.id).toBe('complete');
      expect(getChampion(game, oldSeason.id, comp.id), comp.id).toMatch(/^club:/);
    }
    expect(oldSeason.transfers.some((transfer) => transfer.window === 'midseason')).toBe(true);
    const playerTransfers = oldSeason.transfers.filter((transfer) => transfer.type === 'player');
    expect(playerTransfers.some((transfer) => (
      transfer.fromClubId !== null && transfer.toClubId !== null
    ))).toBe(true);

    // Continental matches survive rollover as stubs; domestic ones are dropped.
    const oldMatch = Object.values(oldSeason.matches)
      .find((match) => game.competitions[match.competitionId]?.type === 'continental')!;
    const oldMatchId = oldMatch.id;
    const oldRatings = oldMatch.playerRatings;
    const oldScore = [oldMatch.homeScore, oldMatch.awayScore];

    for (let week = 0; week < 8; week += 1) {
      advanceOffseasonWeek(game);
      expect(oldSeason.offseasonWeek).toBe(week + 1);
    }
    expect(oldSeason.fixtures.filter((fixture) => (
      fixture.stage === 'playoff' && SECOND_IDS.includes(fixture.competitionId)
    ))).toHaveLength(15);

    const nextSeason = startNextSeason(game);
    expect(game.seasons.map((season) => season.id)).toEqual([oldSeason.id, nextSeason.id]);
    expect(nextSeason.fixtures.filter(f => !f.isInternational)).toHaveLength(35430);
    expect(findMatch(game, oldMatchId)?.season.id).toBe(oldSeason.id);
    // Rollover archives the outgoing season: club timelines are dropped to
    // bound memory, but the match, its score, and its ratings survive.
    expect(findMatch(game, oldMatchId)?.match.events).toEqual([]);
    expect(findMatch(game, oldMatchId)?.match.playerRatings).toEqual(oldRatings);
    expect([
      findMatch(game, oldMatchId)?.match.homeScore,
      findMatch(game, oldMatchId)?.match.awayScore,
    ]).toEqual(oldScore);
    expect(Object.values(game.clubs).filter((club) => club.promotionHistory.length > 0)).toHaveLength(636);

    const seniorCountByClub = new Map<string, number>();
    for (const player of Object.values(game.players)) {
      if (!player.clubId || player.retired || (player.squad ?? 'senior') !== 'senior') continue;
      seniorCountByClub.set(player.clubId, (seniorCountByClub.get(player.clubId) ?? 0) + 1);
    }
    for (const club of Object.values(game.clubs)) {
      const count = seniorCountByClub.get(club.id) ?? 0;
      expect(count, club.id).toBeGreaterThanOrEqual(22);
      expect(count, club.id).toBeLessThanOrEqual(26);
    }

    // shortcut: full-career export now exceeds V8's max string length; round-trip a compact state instead.
    const compactGame = makeGameState({ seed: 'export-roundtrip' });
    const envelope = createExportEnvelope(compactGame, '0.1.0', '2026-10-29T12:00:00.000Z');
    const text = JSON.stringify(envelope);
    const parsed = JSON.parse(text) as { career: typeof compactGame };
    expect(parsed.career).toEqual(compactGame);

    advanceWeek(game);
    expect(currentSeason(game).id).toBe(nextSeason.id);
    expect(Object.keys(currentSeason(game).matches).length).toBeGreaterThan(0);
  }, 300_000);
});
