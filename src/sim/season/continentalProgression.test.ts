import { describe, expect, it } from 'vitest';
import { makeCompetition, makeFixture, makeGameState, makeMatch, makeSeason, makeStanding } from '../../test/fixtures';
import { createRng } from '../rng';
import { advanceContinentalStages, generatePlayoffRound, generateRoundOf16, getLeaguePhaseRanking, getTieWinner } from './continentalProgression';

const UCL = 'competition:uefa-champions-league';
const UECL = 'competition:uefa-conference-league';
const clubIds = Array.from({ length: 36 }, (_, i) => `club:ucl-${i}`);

function baseSeason() {
  return makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 17,
    continentalStages: { [UCL]: 'league_phase' },
    standings: {
      [UCL]: clubIds.map((clubId, index) => makeStanding({
        competitionId: UCL,
        clubId,
        points: 100 - index,
        goalsFor: 100 - index,
      })),
    },
  });
}

describe('continental progression', () => {
  it('ranks the league phase and creates the play-off round', () => {
    const season = baseSeason();
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    expect(getLeaguePhaseRanking(season, UCL)[0].clubId).toBe('club:ucl-0');
    const fixtures = generatePlayoffRound(game, UCL, createRng('playoff'));
    expect(fixtures).toHaveLength(16);
    expect(new Set(fixtures.map((f) => f.round)).size).toBe(8);
    expect(fixtures.filter((f) => f.leg === 1)).toHaveLength(8);
    expect(fixtures.filter((f) => f.leg === 2)).toHaveLength(8);
    const firstTie = fixtures.filter((f) => f.round === 1).sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0));
    expect(firstTie[0]).toMatchObject({
      homeClubId: 'club:ucl-23',
      awayClubId: 'club:ucl-8',
      week: 19,
      leg: 1,
      stage: 'playoff',
    });
    expect(firstTie[1]).toMatchObject({
      homeClubId: 'club:ucl-8',
      awayClubId: 'club:ucl-23',
      week: 20,
      leg: 2,
      stage: 'playoff',
    });
    expect(firstTie[0].date.slice(0, 4)).toBe('2025');
    expect(season.continentalStages[UCL]).toBe('playoff');
  });

  it('creates the round of 16 from the top eight and play-off winners', () => {
    const season = baseSeason();
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    const playoffs = generatePlayoffRound(game, UCL, createRng('playoff-2'));
    for (const tie of new Set(playoffs.map((f) => f.round))) {
      const legs = playoffs.filter((f) => f.round === tie).sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0));
      const first = legs[0];
      const second = legs[1];
      const firstMatch = makeMatch({ id: `match:first:${tie}`, fixtureId: first.id, homeClubId: first.homeClubId, awayClubId: first.awayClubId, homeScore: 2, awayScore: 0 });
      const secondMatch = makeMatch({ id: `match:second:${tie}`, fixtureId: second.id, homeClubId: second.homeClubId, awayClubId: second.awayClubId, homeScore: 0, awayScore: 1 });
      first.status = 'completed'; first.matchId = firstMatch.id;
      second.status = 'completed'; second.matchId = secondMatch.id;
      season.matches[firstMatch.id] = firstMatch;
      season.matches[secondMatch.id] = secondMatch;
    }
    const r16 = generateRoundOf16(game, UCL, createRng('r16'));
    expect(r16).toHaveLength(16);
    const firstTie = r16.filter((f) => f.round === 1).sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0));
    expect(firstTie[0]).toMatchObject({
      homeClubId: 'club:ucl-23',
      awayClubId: 'club:ucl-0',
      week: 22,
      leg: 1,
      stage: 'round_of_16',
    });
    expect(firstTie[1]).toMatchObject({
      homeClubId: 'club:ucl-0',
      awayClubId: 'club:ucl-23',
      week: 23,
      leg: 2,
    });
    expect(season.continentalStages[UCL]).toBe('round_of_16');
  });

  it('advances every stage at the scheduled week', () => {
    const season = baseSeason();
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    advanceContinentalStages(game);
    expect(season.continentalStages[UCL]).toBe('playoff');
  });

  it('advances the Conference League at the scheduled week', () => {
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 17,
      continentalStages: { [UECL]: 'league_phase' },
      standings: {
        [UECL]: clubIds.map((clubId, index) => makeStanding({
          competitionId: UECL,
          clubId,
          points: 100 - index,
          goalsFor: 100 - index,
        })),
      },
    });
    const game = makeGameState({ seasons: [season], currentSeasonId: season.id });
    advanceContinentalStages(game);
    expect(season.continentalStages[UECL]).toBe('playoff');
    expect(season.fixtures.filter((fixture) => (
      fixture.competitionId === UECL && fixture.stage === 'playoff'
    ))).toHaveLength(16);
  });

  it('progresses 24-club, 16-club, and 8-club continental tournaments through knockout rounds', () => {
    // 16-club tournament: top 4 to quarter_final, 5..12 play 4 playoff ties
    const clubs16 = Array.from({ length: 16 }, (_, i) => `club:caf-${i}`);
    const season16 = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 17,
      continentalStages: { 'competition:caf-champions-league': 'league_phase' },
      standings: {
        'competition:caf-champions-league': clubs16.map((clubId, index) => makeStanding({
          competitionId: 'competition:caf-champions-league',
          clubId,
          points: 50 - index,
        })),
      },
    });
    const game16 = makeGameState({ seasons: [season16], currentSeasonId: season16.id });
    advanceContinentalStages(game16);
    expect(season16.continentalStages['competition:caf-champions-league']).toBe('playoff');
    expect(season16.fixtures.filter((f) => f.competitionId === 'competition:caf-champions-league' && f.stage === 'playoff')).toHaveLength(8);

    // 8-club tournament (OFC): top 4 advance to semi_final (weeks 29/30)
    const clubs8 = Array.from({ length: 8 }, (_, i) => `club:ofc-${i}`);
    const season8 = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 17,
      continentalStages: { 'competition:ofc-champions-league': 'league_phase' },
      standings: {
        'competition:ofc-champions-league': clubs8.map((clubId, index) => makeStanding({
          competitionId: 'competition:ofc-champions-league',
          clubId,
          points: 30 - index,
        })),
      },
    });
    const game8 = makeGameState({ seasons: [season8], currentSeasonId: season8.id });
    advanceContinentalStages(game8);
    expect(season8.continentalStages['competition:ofc-champions-league']).toBe('semi_final');
    expect(season8.fixtures.filter((f) => f.competitionId === 'competition:ofc-champions-league' && f.stage === 'semi_final')).toHaveLength(4);
  });

  it('resolves two-legged qualification (preliminary) ties at Week 2 with C1 losers dropping to C2, C2 losers dropping to C3, and C3 losers eliminated', () => {
    const ofcC1 = 'competition:ofc-champions-league';
    const ofcC2 = 'competition:ofc-development-league';
    const ofcC3 = 'competition:ofc-pacific-cup';
    const c1Direct = Array.from({ length: 6 }, (_, i) => `club:ofc-c1-dir-${i + 1}`);
    const c1Qual = ['club:ofc-c1-q1-seed', 'club:ofc-c1-q1-unseed', 'club:ofc-c1-q2-seed', 'club:ofc-c1-q2-unseed'];
    const c2Direct = Array.from({ length: 4 }, (_, i) => `club:ofc-c2-dir-${i + 1}`);
    const c2Qual = ['club:ofc-c2-q1-seed', 'club:ofc-c2-q1-unseed', 'club:ofc-c2-q2-seed', 'club:ofc-c2-q2-unseed'];
    const c3Direct = Array.from({ length: 4 }, (_, i) => `club:ofc-c3-dir-${i + 1}`);
    const c3Qual = ['club:ofc-c3-q1-seed', 'club:ofc-c3-q1-unseed', 'club:ofc-c3-q2-seed', 'club:ofc-c3-q2-unseed'];

    const prelimSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 2,
      continentalStages: {
        [ofcC1]: 'preliminary',
        [ofcC2]: 'preliminary',
        [ofcC3]: 'preliminary',
      },
      competitionClubs: {
        [ofcC1]: [...c1Direct, ...c1Qual],
        [ofcC2]: [...c2Direct, ...c2Qual],
        [ofcC3]: [...c3Direct, ...c3Qual],
      },
    });

    // Add 2 completed two-legged ties for C1, 2 for C2, and 2 for C3
    const ties = [
      { comp: ofcC1, round: 1, seed: c1Qual[0], unseed: c1Qual[1] },
      { comp: ofcC1, round: 2, seed: c1Qual[2], unseed: c1Qual[3] },
      { comp: ofcC2, round: 1, seed: c2Qual[0], unseed: c2Qual[1] },
      { comp: ofcC2, round: 2, seed: c2Qual[2], unseed: c2Qual[3] },
      { comp: ofcC3, round: 1, seed: c3Qual[0], unseed: c3Qual[1] },
      { comp: ofcC3, round: 2, seed: c3Qual[2], unseed: c3Qual[3] },
    ];
    for (const t of ties) {
      const f1 = makeFixture({
        id: `fixture:${t.comp}:prelim:${t.round}:1`,
        competitionId: t.comp,
        week: 1,
        round: t.round,
        stage: 'preliminary',
        leg: 1,
        homeClubId: t.unseed,
        awayClubId: t.seed,
        status: 'completed',
        matchId: `match:${t.comp}:prelim:${t.round}:1`,
      });
      const f2 = makeFixture({
        id: `fixture:${t.comp}:prelim:${t.round}:2`,
        competitionId: t.comp,
        week: 2,
        round: t.round,
        stage: 'preliminary',
        leg: 2,
        homeClubId: t.seed,
        awayClubId: t.unseed,
        status: 'completed',
        matchId: `match:${t.comp}:prelim:${t.round}:2`,
      });
      prelimSeason.fixtures.push(f1, f2);
      prelimSeason.matches[f1.matchId!] = makeMatch({
        id: f1.matchId!,
        fixtureId: f1.id,
        competitionId: t.comp,
        homeClubId: t.unseed,
        awayClubId: t.seed,
        homeScore: 0,
        awayScore: 2,
      });
      prelimSeason.matches[f2.matchId!] = makeMatch({
        id: f2.matchId!,
        fixtureId: f2.id,
        competitionId: t.comp,
        homeClubId: t.seed,
        awayClubId: t.unseed,
        homeScore: 1,
        awayScore: 0,
      });
    }

    const game = makeGameState({
      competitions: {
        [ofcC1]: { id: ofcC1, name: 'OFC CL', shortName: 'OCL', type: 'continental', countryId: null, tier: 1, logo: null, teamCount: 8, format: 'continental_league_phase' },
        [ofcC2]: { id: ofcC2, name: 'OFC DL', shortName: 'ODL', type: 'continental', countryId: null, tier: 2, logo: null, teamCount: 8, format: 'continental_league_phase' },
        [ofcC3]: { id: ofcC3, name: 'OFC PC', shortName: 'OPC', type: 'continental', countryId: null, tier: 3, logo: null, teamCount: 8, format: 'continental_league_phase' },
      },
      seasons: [prelimSeason],
      currentSeasonId: prelimSeason.id,
    });

    advanceContinentalStages(game, createRng('ofc-qual'));

    expect(prelimSeason.continentalStages[ofcC1]).toBe('league_phase');
    expect(prelimSeason.continentalStages[ofcC2]).toBe('league_phase');
    expect(prelimSeason.continentalStages[ofcC3]).toBe('league_phase');

    // C1 winners stay in C1; C1 losers drop to C2; C2 winners stay in C2; C2 losers drop to C3;
    // C3 winners enter C3; C3 losers (c3Qual[1], c3Qual[3]) are eliminated!
    expect(prelimSeason.competitionClubs[ofcC1]).toEqual([...c1Direct, c1Qual[0], c1Qual[2]]);
    expect(prelimSeason.competitionClubs[ofcC2]).toEqual([...c2Direct, c1Qual[1], c1Qual[3], c2Qual[0], c2Qual[2]]);
    expect(prelimSeason.competitionClubs[ofcC3]).toEqual([...c3Direct, c2Qual[1], c2Qual[3], c3Qual[0], c3Qual[2]]);
    expect(prelimSeason.competitionClubs[ofcC3]).not.toContain(c3Qual[1]);
    expect(prelimSeason.competitionClubs[ofcC3]).not.toContain(c3Qual[3]);
    expect(prelimSeason.standings[ofcC3].map((row) => row.clubId)).not.toContain(c3Qual[1]);
    expect(prelimSeason.standings[ofcC3].map((row) => row.clubId)).not.toContain(c3Qual[3]);
    expect(prelimSeason.standings[ofcC1]).toHaveLength(8);
    expect(prelimSeason.standings[ofcC2]).toHaveLength(8);
    expect(prelimSeason.standings[ofcC3]).toHaveLength(8);
  });
});

describe('getTieWinner', () => {
  function tieSeason(
    first: [number, number],
    second: [number, number],
    penalties: [number, number] | null = null,
  ) {
    const season = makeSeason({ id: 'season:2025-26', year: 2025, fixtures: [], standings: {} });
    const firstFixture = makeFixture({
      id: 'fixture:tie:1',
      competitionId: UCL,
      week: 29,
      round: 1,
      stage: 'semi_final',
      leg: 1,
      homeClubId: 'club:a',
      awayClubId: 'club:b',
      status: 'completed',
      matchId: 'match:tie:1',
    });
    const secondFixture = makeFixture({
      id: 'fixture:tie:2',
      competitionId: UCL,
      week: 30,
      round: 1,
      stage: 'semi_final',
      leg: 2,
      homeClubId: 'club:b',
      awayClubId: 'club:a',
      status: 'completed',
      matchId: 'match:tie:2',
    });
    season.fixtures.push(firstFixture, secondFixture);
    season.matches['match:tie:1'] = makeMatch({
      id: 'match:tie:1',
      fixtureId: firstFixture.id,
      competitionId: UCL,
      week: 29,
      homeClubId: 'club:a',
      awayClubId: 'club:b',
      homeScore: first[0],
      awayScore: first[1],
    });
    season.matches['match:tie:2'] = makeMatch({
      id: 'match:tie:2',
      fixtureId: secondFixture.id,
      competitionId: UCL,
      week: 30,
      homeClubId: 'club:b',
      awayClubId: 'club:a',
      homeScore: second[0],
      awayScore: second[1],
      homePenaltyScore: penalties?.[0] ?? null,
      awayPenaltyScore: penalties?.[1] ?? null,
    });
    return season;
  }

  it('uses the aggregate across both legs, not the second-leg result', () => {
    const season = tieSeason([2, 0], [1, 0]);
    expect(getTieWinner(season, UCL, 'semi_final', 1)).toBe('club:a');
  });

  it('falls back to the second-leg winner when the aggregate is level', () => {
    const season = tieSeason([1, 0], [1, 0], [3, 4]);
    expect(getTieWinner(season, UCL, 'semi_final', 1)).toBe('club:a');
  });

  it('returns null until both legs have been played', () => {
    const season = tieSeason([1, 0], [0, 0]);
    season.fixtures[1].matchId = null;
    expect(getTieWinner(season, UCL, 'semi_final', 1)).toBeNull();
  });

  it('resolves a single-match final', () => {
    const season = makeSeason({ fixtures: [], standings: {} });
    const final = makeFixture({
      id: 'fixture:final',
      competitionId: UCL,
      week: 33,
      round: 1,
      stage: 'final',
      leg: null,
      homeClubId: 'club:a',
      awayClubId: 'club:b',
      status: 'completed',
      matchId: 'match:final',
    });
    season.fixtures.push(final);
    season.matches['match:final'] = makeMatch({
      id: 'match:final',
      fixtureId: final.id,
      competitionId: UCL,
      homeClubId: 'club:a',
      awayClubId: 'club:b',
      homeScore: 1,
      awayScore: 2,
    });
    expect(getTieWinner(season, UCL, 'final', 1)).toBe('club:b');
  });

  it('ignores non-continental competitions such as Nations League in continentalStages', () => {
    const nlId = 'competition:uefa-nations-league';
    const season = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      currentWeek: 26,
      continentalStages: { [nlId]: 'quarter_final' },
      standings: { [nlId]: [makeStanding({ competitionId: nlId, clubId: 'nt:senior:country:esp', group: 'A1' })] },
    });
    const game = makeGameState({
      seasons: [season],
      currentSeasonId: season.id,
      competitions: {
        [nlId]: makeCompetition({
          id: nlId,
          type: 'international_nations_league',
          format: 'nations_league',
          countryId: null,
        }),
      },
    });
    expect(() => advanceContinentalStages(game)).not.toThrow();
    expect(season.continentalStages[nlId]).toBe('quarter_final');
  });
});
