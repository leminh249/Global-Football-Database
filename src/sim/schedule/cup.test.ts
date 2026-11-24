import { describe, expect, it } from 'vitest';
import { INTERNATIONAL_BREAK_WEEKS } from '../../domain/constants';
import { currentSeason } from '../../domain/selectors';
import { getChampion, getClubHonors } from '../../features/queries';
import { makeClub, makeCompetition, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
import { createNewGame } from '../generation/world';
import { createRng } from '../rng';
import { advanceWeek } from '../season/advance';
import { advanceMidseasonWeek } from '../season/midseason';
import { advanceDomesticCups, CUP_STAGE_WEEKS, DOMESTIC_CUPS, initializeDomesticCups } from './cup';

describe('domestic cups', () => {
  it('initializes all 5 domestic cups with all Tier 1 + Tier 2 clubs and preliminary fixtures in week 2', () => {
    const game = createNewGame('cup-seed');
    const season = currentSeason(game);

    const expectedCounts: Record<string, { teams: number; prelimMatches: number }> = {
      'competition:eng-fa-cup': { teams: 44, prelimMatches: 12 },
      'competition:esp-copa-del-rey': { teams: 42, prelimMatches: 10 },
      'competition:ita-coppa-italia': { teams: 40, prelimMatches: 8 },
      'competition:ger-dfb-pokal': { teams: 36, prelimMatches: 4 },
      'competition:fra-coupe-de-france': { teams: 36, prelimMatches: 4 },
    };

    expect(DOMESTIC_CUPS).toHaveLength(166);

    for (const [cupId, expected] of Object.entries(expectedCounts)) {
      const cup = game.competitions[cupId];
      expect(cup, cupId).toBeDefined();
      expect(['cup', 'domestic_cup']).toContain(cup.type);
      expect(cup.format).toBe('single_elimination');
      expect(cup.teamCount).toBe(expected.teams);
      expect(season.competitionClubs[cupId]).toHaveLength(expected.teams);

      const prelims = season.fixtures.filter(
        (fixture) => fixture.competitionId === cupId && fixture.stage === 'preliminary',
      );
      expect(prelims, cupId).toHaveLength(expected.prelimMatches);
      expect(prelims.every((fixture) => fixture.week === 2 && fixture.leg === null)).toBe(true);
    }
  });

  it('progresses all 5 domestic cups through single-leg knockout rounds to a final champion and awards club honors', () => {
    const game = createNewGame('cup-progression-seed');
    const season = currentSeason(game);

    for (let week = 1; week <= 32; week += 1) {
      advanceWeek(game);
      if (currentSeason(game).phase === 'midseason') {
        for (let windowWeek = 0; windowWeek < 4; windowWeek += 1) advanceMidseasonWeek(game);
      }
    }

    for (const cupId of DOMESTIC_CUPS) {
      if (!game.competitions[cupId]) continue;
      if (!season.competitionClubs[cupId]?.length) continue;
      const cupFixtures = season.fixtures.filter((fixture) => fixture.competitionId === cupId);
      const teamCount = game.competitions[cupId].teamCount;
      const expectedTotalMatches = teamCount - 1;
      expect(cupFixtures, cupId).toHaveLength(expectedTotalMatches);
      expect(cupFixtures.every((fixture) => fixture.status === 'completed' && fixture.leg === null)).toBe(true);

      if (teamCount >= 32) {
        expect(cupFixtures.filter((f) => f.stage === 'round_of_32')).toHaveLength(16);
      }
      if (teamCount >= 16) {
        expect(cupFixtures.filter((f) => f.stage === 'round_of_16')).toHaveLength(8);
      }
      expect(cupFixtures.filter((f) => f.stage === 'quarter_final')).toHaveLength(4);
      expect(cupFixtures.filter((f) => f.stage === 'semi_final')).toHaveLength(2);
      expect(cupFixtures.filter((f) => f.stage === 'final')).toHaveLength(1);

      const championId = getChampion(game, season.id, cupId);
      expect(championId, cupId).toMatch(/^club:/);

      const honors = getClubHonors(game, championId!);
      expect(honors.some((honor) => honor.competitionId === cupId && honor.seasonId === season.id)).toBe(true);
    }
  }, 300_000);

  it('starts a 16-club domestic cup directly at round_of_16 in week 10 (outside international breaks) and advances a 12-club cup from preliminary to quarter_final', () => {
    for (const stageWeek of Object.values(CUP_STAGE_WEEKS)) {
      expect((INTERNATIONAL_BREAK_WEEKS as readonly number[]).includes(stageWeek)).toBe(false);
    }
    const clubs16 = Object.fromEntries(
      Array.from({ length: 16 }, (_, i) => {
        const id = `club:bel-${i + 1}`;
        return [id, makeClub({ id, countryId: 'country:bel', competitionId: 'competition:bel-pro-league', tier: 1, reputation: 80 - i })];
      }),
    );
    const clubs12 = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => {
        const id = `club:sco-${i + 1}`;
        return [id, makeClub({ id, countryId: 'country:sco', competitionId: 'competition:sco-premiership', tier: 1, reputation: 80 - i })];
      }),
    );
    const season = makeSeason({ id: 'season:2025-26', year: 2025, currentWeek: 2 });
    const state = makeGameState({
      clubs: { ...clubs16, ...clubs12 },
      competitions: {
        'competition:bel-croky-cup': makeCompetition({
          id: 'competition:bel-croky-cup',
          type: 'cup',
          countryId: 'country:bel',
          tier: null,
          teamCount: 16,
          format: 'single_elimination',
        }),
        'competition:sco-scottish-cup': makeCompetition({
          id: 'competition:sco-scottish-cup',
          type: 'cup',
          countryId: 'country:sco',
          tier: null,
          teamCount: 12,
          format: 'single_elimination',
        }),
      },
      seasons: [season],
      currentSeasonId: season.id,
    });

    initializeDomesticCups(state, createRng('small-cups'));

    // 16-club cup starts directly at round_of_16 in week 10
    expect(season.continentalStages['competition:bel-croky-cup']).toBe('round_of_16');
    const belFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:bel-croky-cup');
    expect(belFixtures).toHaveLength(8);
    expect(belFixtures.every((f) => f.stage === 'round_of_16' && f.week === 10)).toBe(true);

    // 12-club cup plays 4 preliminary ties in week 2, then advances to quarter_final (8 clubs) in week 24
    expect(season.continentalStages['competition:sco-scottish-cup']).toBe('preliminary');
    const scoPrelims = season.fixtures.filter((f) => f.competitionId === 'competition:sco-scottish-cup' && f.stage === 'preliminary');
    expect(scoPrelims).toHaveLength(4);
    for (const f of scoPrelims) {
      const m = makeMatch({ id: `match:${f.id}`, fixtureId: f.id, competitionId: f.competitionId, homeClubId: f.homeClubId, awayClubId: f.awayClubId, homeScore: 2, awayScore: 0 });
      f.status = 'completed';
      f.matchId = m.id;
      season.matches[m.id] = m;
    }
    advanceDomesticCups(state, createRng('small-cups-adv'));
    expect(season.continentalStages['competition:sco-scottish-cup']).toBe('quarter_final');
    const scoQf = season.fixtures.filter((f) => f.competitionId === 'competition:sco-scottish-cup' && f.stage === 'quarter_final');
    expect(scoQf).toHaveLength(4);
    expect(scoQf.every((f) => f.week === 24)).toBe(true);
  });

  it('handles 8-team (quarter_final direct), 10-team (prelim 2 ties), and 12-team (prelim 4 ties) brackets correctly', () => {
    const clubs8 = Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => {
        const id = `club:can-${i + 1}`;
        return [id, makeClub({ id, countryId: 'country:can', competitionId: 'competition:can-canadian-premier-league', tier: 1, reputation: 60 - i })];
      }),
    );
    const clubs10 = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => {
        const id = `club:cro-${i + 1}`;
        return [id, makeClub({ id, countryId: 'country:cro', competitionId: 'competition:cro-hnl', tier: 1, reputation: 75 - i })];
      }),
    );
    const clubs12 = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => {
        const id = `club:sui-${i + 1}`;
        return [id, makeClub({ id, countryId: 'country:sui', competitionId: 'competition:sui-super-league', tier: 1, reputation: 75 - i })];
      }),
    );
    const season = makeSeason({ id: 'season:2025-26', year: 2025, currentWeek: 2 });
    const state = makeGameState({
      clubs: { ...clubs8, ...clubs10, ...clubs12 },
      competitions: {
        'competition:can-canadian-championship': makeCompetition({
          id: 'competition:can-canadian-championship',
          type: 'cup',
          countryId: 'country:can',
          tier: null,
          teamCount: 8,
          format: 'single_elimination',
        }),
        'competition:cro-croatian-cup': makeCompetition({
          id: 'competition:cro-croatian-cup',
          type: 'cup',
          countryId: 'country:cro',
          tier: null,
          teamCount: 10,
          format: 'single_elimination',
        }),
        'competition:sui-swiss-cup': makeCompetition({
          id: 'competition:sui-swiss-cup',
          type: 'cup',
          countryId: 'country:sui',
          tier: null,
          teamCount: 12,
          format: 'single_elimination',
        }),
      },
      seasons: [season],
      currentSeasonId: season.id,
    });

    initializeDomesticCups(state, createRng('test-small-brackets'));

    // 8-team cup starts directly at quarter_final in week 24
    expect(season.continentalStages['competition:can-canadian-championship']).toBe('quarter_final');
    const canFixtures = season.fixtures.filter((f) => f.competitionId === 'competition:can-canadian-championship');
    expect(canFixtures).toHaveLength(4);
    expect(canFixtures.every((f) => f.stage === 'quarter_final' && f.week === 24)).toBe(true);

    // 10-team cup has 2 prelim matches (4 teams) in week 2, 6 byes
    expect(season.continentalStages['competition:cro-croatian-cup']).toBe('preliminary');
    const croPrelims = season.fixtures.filter((f) => f.competitionId === 'competition:cro-croatian-cup' && f.stage === 'preliminary');
    expect(croPrelims).toHaveLength(2);
    for (const f of croPrelims) {
      const m = makeMatch({ id: `match:${f.id}`, fixtureId: f.id, competitionId: f.competitionId, homeClubId: f.homeClubId, awayClubId: f.awayClubId, homeScore: 1, awayScore: 0 });
      f.status = 'completed';
      f.matchId = m.id;
      season.matches[m.id] = m;
    }

    // 12-team cup has 4 prelim matches (8 teams) in week 2, 4 byes
    expect(season.continentalStages['competition:sui-swiss-cup']).toBe('preliminary');
    const suiPrelims = season.fixtures.filter((f) => f.competitionId === 'competition:sui-swiss-cup' && f.stage === 'preliminary');
    expect(suiPrelims).toHaveLength(4);
    for (const f of suiPrelims) {
      const m = makeMatch({ id: `match:${f.id}`, fixtureId: f.id, competitionId: f.competitionId, homeClubId: f.homeClubId, awayClubId: f.awayClubId, homeScore: 2, awayScore: 1 });
      f.status = 'completed';
      f.matchId = m.id;
      season.matches[m.id] = m;
    }

    advanceDomesticCups(state, createRng('test-small-adv'));

    expect(season.continentalStages['competition:cro-croatian-cup']).toBe('quarter_final');
    const croQf = season.fixtures.filter((f) => f.competitionId === 'competition:cro-croatian-cup' && f.stage === 'quarter_final');
    expect(croQf).toHaveLength(4);
    expect(croQf.every((f) => f.week === 24)).toBe(true);

    expect(season.continentalStages['competition:sui-swiss-cup']).toBe('quarter_final');
    const suiQf = season.fixtures.filter((f) => f.competitionId === 'competition:sui-swiss-cup' && f.stage === 'quarter_final');
    expect(suiQf).toHaveLength(4);
    expect(suiQf.every((f) => f.week === 24)).toBe(true);
  });
});
