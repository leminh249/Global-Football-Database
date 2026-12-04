import { describe, expect, it } from 'vitest';
import {
  makeClub,
  makeCompetition,
  makeFixture,
  makeGameState,
  makeMatch,
  makePlayer,
  makeSeason,
  makeStanding,
} from '../test/fixtures';
import {
  getClubCompetitionAchievements,
  getClubHonorSummary,
  getPlayerClubAchievements,
  getPlayerIndividualAwards,
  getTournamentAwards,
} from './achievements';

describe('achievements and individual awards queries', () => {
  it('computes league honors (#1-#3), league finishes (#4+), and in-progress leagues accurately', () => {
    const league = makeCompetition({ id: 'competition:eng-pl', name: 'Premier League', type: 'league', tier: 1 });
    const c1 = makeClub({ id: 'club:1', name: 'Club One', competitionId: league.id });
    const c2 = makeClub({ id: 'club:2', name: 'Club Two', competitionId: league.id });
    const c3 = makeClub({ id: 'club:3', name: 'Club Three', competitionId: league.id });
    const c4 = makeClub({ id: 'club:4', name: 'Club Four', competitionId: league.id });

    const doneSeason = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: { [league.id]: [c1.id, c2.id, c3.id, c4.id] },
      fixtures: [
        makeFixture({ id: 'f1', seasonId: 'season:2024-25', competitionId: league.id, homeClubId: c1.id, awayClubId: c2.id, status: 'completed', homeScore: 2, awayScore: 0 }),
      ],
      standings: {
        [league.id]: [
          makeStanding({ competitionId: league.id, clubId: c1.id, points: 90, played: 38 }),
          makeStanding({ competitionId: league.id, clubId: c2.id, points: 82, played: 38 }),
          makeStanding({ competitionId: league.id, clubId: c3.id, points: 74, played: 38 }),
          makeStanding({ competitionId: league.id, clubId: c4.id, points: 65, played: 38 }),
        ],
      },
    });

    const liveSeason = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [league.id]: [c1.id, c2.id, c3.id, c4.id] },
      fixtures: [
        makeFixture({ id: 'f2', seasonId: 'season:2025-26', competitionId: league.id, homeClubId: c1.id, awayClubId: c2.id, status: 'completed', homeScore: 1, awayScore: 0 }),
        makeFixture({ id: 'f3', seasonId: 'season:2025-26', competitionId: league.id, homeClubId: c3.id, awayClubId: c4.id, status: 'scheduled' }),
      ],
      standings: {
        [league.id]: [
          makeStanding({ competitionId: league.id, clubId: c1.id, points: 3, played: 1 }),
          makeStanding({ competitionId: league.id, clubId: c2.id, points: 0, played: 1 }),
          makeStanding({ competitionId: league.id, clubId: c3.id, points: 0, played: 0 }),
          makeStanding({ competitionId: league.id, clubId: c4.id, points: 0, played: 0 }),
        ],
      },
    });

    const state = makeGameState({
      competitions: { [league.id]: league },
      clubs: { [c1.id]: c1, [c2.id]: c2, [c3.id]: c3, [c4.id]: c4 },
      seasons: [doneSeason, liveSeason],
      currentSeasonId: liveSeason.id,
    });

    const c1Rows = getClubCompetitionAchievements(state, c1.id);
    expect(c1Rows).toHaveLength(2);
    expect(c1Rows[0]).toMatchObject({ seasonId: 'season:2025-26', outcome: 'in_progress', completed: false, isHonor: false, label: '#1 of 4' });
    expect(c1Rows[1]).toMatchObject({ seasonId: 'season:2024-25', outcome: 'winner', completed: true, isHonor: true, label: 'Winner', rank: 1, points: 90, played: 38 });

    expect(getClubCompetitionAchievements(state, c2.id)[1]).toMatchObject({ outcome: 'runner_up', isHonor: true, label: 'Runner-up', rank: 2 });
    expect(getClubCompetitionAchievements(state, c3.id)[1]).toMatchObject({ outcome: 'third_place', isHonor: true, label: '3rd place', rank: 3 });
    expect(getClubCompetitionAchievements(state, c4.id)[1]).toMatchObject({ outcome: 'league_finish', isHonor: false, label: '#4 of 4', rank: 4 });

    // Honors summary excludes in-progress and #4+
    expect(getClubHonorSummary(state, c1.id)).toEqual([
      { competitionId: league.id, competitionName: 'Premier League', competitionType: 'league', winners: ['season:2024-25'], runnersUp: [], thirdPlaces: [] },
    ]);
    expect(getClubHonorSummary(state, c4.id)).toEqual([]);
  });

  it('resolves knockout stages across cups, super cups, continental, club world cup, and youth competitions', () => {
    const cup = makeCompetition({ id: 'competition:fa-cup', name: 'FA Cup', type: 'domestic_cup', format: 'domestic_knockout' });
    const superCup = makeCompetition({ id: 'competition:eng-sc', name: 'Community Shield', type: 'domestic_super_cup', format: 'single_match_final' });
    const cwc = makeCompetition({ id: 'competition:fifa-cwc', name: 'Club World Cup', type: 'club_world_cup', format: 'group_knockout' });
    const c1 = makeClub({ id: 'club:1', name: 'Alpha' });
    const c2 = makeClub({ id: 'club:2', name: 'Beta' });
    const c3 = makeClub({ id: 'club:3', name: 'Gamma' });
    const c4 = makeClub({ id: 'club:4', name: 'Delta' });

    const cupSemi = makeMatch({ id: 'm:cup-sf', competitionId: cup.id, homeClubId: c1.id, awayClubId: c3.id, homeScore: 2, awayScore: 1 });
    const cupFinal = makeMatch({ id: 'm:cup-f', competitionId: cup.id, homeClubId: c1.id, awayClubId: c2.id, homeScore: 1, awayScore: 0 });
    const scFinal = makeMatch({ id: 'm:sc-f', competitionId: superCup.id, homeClubId: c1.id, awayClubId: c2.id, homeScore: 0, awayScore: 2 });
    const cwcThird = makeMatch({ id: 'm:cwc-3rd', competitionId: cwc.id, homeClubId: c3.id, awayClubId: c4.id, homeScore: 3, awayScore: 1 });

    const season = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: {
        [cup.id]: [c1.id, c2.id, c3.id, c4.id],
        [superCup.id]: [c1.id, c2.id],
        [cwc.id]: [c1.id, c2.id, c3.id, c4.id],
      },
      continentalStages: { [cup.id]: 'complete', [superCup.id]: 'complete', [cwc.id]: 'complete' },
      fixtures: [
        makeFixture({ id: 'f:cup-sf', seasonId: 'season:2024-25', competitionId: cup.id, stage: 'semi_final', homeClubId: c1.id, awayClubId: c3.id, status: 'completed', homeScore: 2, awayScore: 1, matchId: cupSemi.id }),
        makeFixture({ id: 'f:cup-f', seasonId: 'season:2024-25', competitionId: cup.id, stage: 'final', homeClubId: c1.id, awayClubId: c2.id, status: 'completed', homeScore: 1, awayScore: 0, matchId: cupFinal.id }),
        makeFixture({ id: 'f:sc-f', seasonId: 'season:2024-25', competitionId: superCup.id, stage: 'final', homeClubId: c1.id, awayClubId: c2.id, status: 'completed', homeScore: 0, awayScore: 2, matchId: scFinal.id }),
        makeFixture({ id: 'f:cwc-3rd', seasonId: 'season:2024-25', competitionId: cwc.id, stage: 'third_place', homeClubId: c3.id, awayClubId: c4.id, status: 'completed', homeScore: 3, awayScore: 1, matchId: cwcThird.id }),
      ],
      matches: {
        [cupSemi.id]: cupSemi,
        [cupFinal.id]: cupFinal,
        [scFinal.id]: scFinal,
        [cwcThird.id]: cwcThird,
      },
    });

    const state = makeGameState({
      competitions: { [cup.id]: cup, [superCup.id]: superCup, [cwc.id]: cwc },
      clubs: { [c1.id]: c1, [c2.id]: c2, [c3.id]: c3, [c4.id]: c4 },
      seasons: [season],
      currentSeasonId: season.id,
    });

    expect(getClubCompetitionAchievements(state, c1.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ competitionId: cup.id, outcome: 'winner', label: 'Winner', isHonor: true }),
        expect.objectContaining({ competitionId: superCup.id, outcome: 'runner_up', label: 'Runner-up', isHonor: true }),
      ]),
    );
    expect(getClubCompetitionAchievements(state, c3.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ competitionId: cup.id, outcome: 'semi_final', label: 'Semi-final', isHonor: false }),
        expect.objectContaining({ competitionId: cwc.id, outcome: 'third_place', label: '3rd place', isHonor: true }),
      ]),
    );
    expect(getClubCompetitionAchievements(state, c4.id)).toEqual([
      expect.objectContaining({ competitionId: cwc.id, outcome: 'fourth_place', label: '4th place', isHonor: false }),
    ]);
  });

  it('skips continental preliminary dropout rows when the club drops into a lower continental competition, but keeps lowest-tier preliminary exits', () => {
    const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'Champions League', type: 'continental', format: 'continental_league_phase' });
    const uel = makeCompetition({ id: 'competition:uefa-europa-league', name: 'Europa League', type: 'continental', format: 'continental_league_phase' });
    const uecls = makeCompetition({ id: 'competition:uefa-conference-league', name: 'Conference League', type: 'continental', format: 'continental_league_phase' });
    const dropper = makeClub({ id: 'club:dropper', name: 'Dropper FC' });
    const c3Loser = makeClub({ id: 'club:c3loser', name: 'C3 Exit FC' });
    const opp = makeClub({ id: 'club:opp', name: 'Opponent FC' });
    const p1 = makePlayer({ id: 'player:drop', clubId: dropper.id });

    const uclPrelim = makeMatch({
      id: 'm:ucl-p',
      competitionId: ucl.id,
      homeClubId: dropper.id,
      awayClubId: opp.id,
      homeScore: 0,
      awayScore: 2,
      homeLineup: { formation: '4-3-3', starters: [p1.id], bench: [], captainId: p1.id },
      playerRatings: { [p1.id]: 6.8 },
    });
    const uelQf = makeMatch({
      id: 'm:uel-qf',
      competitionId: uel.id,
      homeClubId: dropper.id,
      awayClubId: opp.id,
      homeScore: 1,
      awayScore: 2,
      homeLineup: { formation: '4-3-3', starters: [p1.id], bench: [], captainId: p1.id },
      playerRatings: { [p1.id]: 7.5 },
    });
    const c3Prelim = makeMatch({
      id: 'm:c3-p',
      competitionId: uecls.id,
      homeClubId: c3Loser.id,
      awayClubId: opp.id,
      homeScore: 0,
      awayScore: 1,
    });

    const season = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      // Mirrors continentalProgression.ts overwriting competitionClubs after preliminary round
      competitionClubs: {
        [ucl.id]: [opp.id],
        [uel.id]: [dropper.id, opp.id],
        [uecls.id]: [opp.id],
      },
      continentalStages: { [ucl.id]: 'complete', [uel.id]: 'complete', [uecls.id]: 'complete' },
      fixtures: [
        makeFixture({ id: 'f:ucl-p', seasonId: 'season:2024-25', competitionId: ucl.id, stage: 'preliminary', homeClubId: dropper.id, awayClubId: opp.id, status: 'completed', homeScore: 0, awayScore: 2, matchId: uclPrelim.id }),
        makeFixture({ id: 'f:uel-qf', seasonId: 'season:2024-25', competitionId: uel.id, stage: 'quarter_final', homeClubId: dropper.id, awayClubId: opp.id, status: 'completed', homeScore: 1, awayScore: 2, matchId: uelQf.id }),
        makeFixture({ id: 'f:c3-p', seasonId: 'season:2024-25', competitionId: uecls.id, stage: 'preliminary', homeClubId: c3Loser.id, awayClubId: opp.id, status: 'completed', homeScore: 0, awayScore: 1, matchId: c3Prelim.id }),
      ],
      matches: {
        [uclPrelim.id]: uclPrelim,
        [uelQf.id]: uelQf,
        [c3Prelim.id]: c3Prelim,
      },
    });

    const state = makeGameState({
      competitions: { [ucl.id]: ucl, [uel.id]: uel, [uecls.id]: uecls },
      clubs: { [dropper.id]: dropper, [c3Loser.id]: c3Loser, [opp.id]: opp },
      players: { [p1.id]: p1 },
      seasons: [season],
      currentSeasonId: season.id,
    });

    // Dropper FC gets ONLY UEL Quarter-final, NOT UCL Preliminary round
    const dropperRows = getClubCompetitionAchievements(state, dropper.id);
    expect(dropperRows).toHaveLength(1);
    expect(dropperRows[0]).toMatchObject({ competitionId: uel.id, outcome: 'quarter_final', label: 'Quarter-final' });

    // Player on Dropper FC also gets ONLY UEL
    const playerRows = getPlayerClubAchievements(state, p1.id);
    expect(playerRows).toHaveLength(1);
    expect(playerRows[0]).toMatchObject({ competitionId: uel.id, outcome: 'quarter_final', appearances: 1 });

    // C3 loser (no lower competition to drop into) keeps Preliminary round
    const c3Rows = getClubCompetitionAchievements(state, c3Loser.id);
    expect(c3Rows).toHaveLength(1);
    expect(c3Rows[0]).toMatchObject({ competitionId: uecls.id, outcome: 'preliminary', label: 'Preliminary round' });
  });

  it('tracks player club achievements by actual match participation across mid-season transfers', () => {
    const league = makeCompetition({ id: 'competition:pl', name: 'Premier League', type: 'league', tier: 1 });
    const cup = makeCompetition({ id: 'competition:cup', name: 'FA Cup', type: 'domestic_cup', format: 'domestic_knockout' });
    const clubA = makeClub({ id: 'club:a', name: 'Club A', competitionId: league.id });
    const clubB = makeClub({ id: 'club:b', name: 'Club B', competitionId: league.id });
    const player = makePlayer({ id: 'player:mover', clubId: clubB.id });
    const benchUnused = makePlayer({ id: 'player:unused', clubId: clubB.id });

    const leagueMatch = makeMatch({
      id: 'm:l1',
      competitionId: league.id,
      homeClubId: clubA.id,
      awayClubId: clubB.id,
      homeScore: 2,
      awayScore: 1,
      homeLineup: { formation: '4-3-3', starters: [player.id], bench: [], captainId: player.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [benchUnused.id], captainId: 'player:other' },
      playerRatings: { [player.id]: 8.1 }, // benchUnused did NOT play (not in playerRatings)
      events: [{ id: 'ev1', minute: 15, type: 'goal', clubId: clubA.id, playerId: player.id }],
    });
    const cupFinal = makeMatch({
      id: 'm:cf',
      competitionId: cup.id,
      homeClubId: clubB.id,
      awayClubId: clubA.id,
      homeScore: 1,
      awayScore: 0,
      homeLineup: { formation: '4-3-3', starters: [player.id], bench: [], captainId: player.id },
      awayLineup: { formation: '4-3-3', starters: [], bench: [], captainId: 'player:other' },
      playerRatings: { [player.id]: 7.9 },
      events: [{ id: 'ev2', minute: 70, type: 'goal', clubId: clubB.id, playerId: 'player:mate', relatedPlayerId: player.id }],
    });

    const season = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      competitionClubs: { [league.id]: [clubA.id, clubB.id], [cup.id]: [clubA.id, clubB.id] },
      continentalStages: { [cup.id]: 'complete' },
      fixtures: [
        makeFixture({ id: 'f:l1', seasonId: 'season:2024-25', competitionId: league.id, homeClubId: clubA.id, awayClubId: clubB.id, status: 'completed', homeScore: 2, awayScore: 1, matchId: leagueMatch.id }),
        makeFixture({ id: 'f:cf', seasonId: 'season:2024-25', competitionId: cup.id, stage: 'final', homeClubId: clubB.id, awayClubId: clubA.id, status: 'completed', homeScore: 1, awayScore: 0, matchId: cupFinal.id }),
      ],
      standings: {
        [league.id]: [
          makeStanding({ competitionId: league.id, clubId: clubA.id, points: 3, played: 1 }),
          makeStanding({ competitionId: league.id, clubId: clubB.id, points: 0, played: 1 }),
        ],
      },
      matches: { [leagueMatch.id]: leagueMatch, [cupFinal.id]: cupFinal },
    });

    const state = makeGameState({
      competitions: { [league.id]: league, [cup.id]: cup },
      clubs: { [clubA.id]: clubA, [clubB.id]: clubB },
      players: { [player.id]: player, [benchUnused.id]: benchUnused },
      seasons: [season],
      currentSeasonId: season.id,
    });

    const moverRows = getPlayerClubAchievements(state, player.id);
    expect(moverRows).toHaveLength(2);
    expect(moverRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ competitionId: league.id, clubId: clubA.id, outcome: 'winner', appearances: 1, goals: 1, assists: 0 }),
        expect.objectContaining({ competitionId: cup.id, clubId: clubB.id, outcome: 'winner', appearances: 1, goals: 0, assists: 1 }),
      ]),
    );
    expect(getPlayerClubAchievements(state, benchUnused.id)).toEqual([]);
  });

  it('aggregates finalized SeasonAwards (excluding provisional off-season & Contenders), lifetime legend deduplication, and tournament awards with legacy fallback', () => {
    const ucl = makeCompetition({ id: 'competition:ucl', name: 'UEFA Champions League', type: 'continental' });
    const wc = makeCompetition({ id: 'competition:fifa-wc', name: 'FIFA World Cup', type: 'international_tournament' });
    const star = makePlayer({ id: 'player:star', position: 'ST', birthDate: '2004-05-01' });
    const keeper = makePlayer({ id: 'player:gk', position: 'GK', birthDate: '1997-01-01' });

    const s2023 = makeSeason({ id: 'season:2023-24', year: 2023 });
    const s2024 = makeSeason({ id: 'season:2024-25', year: 2024 });
    const s2025 = makeSeason({ id: 'season:2025-26', year: 2025, phase: 'offseason', offseasonWeek: 4 }); // provisional!

    const state = makeGameState({
      competitions: { [ucl.id]: ucl, [wc.id]: wc },
      players: { [star.id]: star, [keeper.id]: keeper },
      seasons: [s2023, s2024, s2025],
      currentSeasonId: s2025.id,
      awards: {
        [s2023.id]: {
          seasonId: s2023.id,
          year: 2023,
          ballonDor: [{ personId: star.id, score: 8.2, detail: '8.20 avg rating' }],
          goldenBoot: [],
          youngPlayer: [],
          bestGoalkeeper: [],
          managerOfYear: [],
          legends: [{ personId: star.id, score: 150, detail: '220 club apps · 120 club goals · 30 caps · 30 goals' }],
          legendTopScorer: [
            { personId: star.id, score: 150, detail: '220 club apps · 120 club goals · 30 caps · 30 goals' },
            { personId: keeper.id, score: 140, detail: '210 club apps · 110 club goals · 30 caps · 30 goals' },
          ],
        },
        [s2024.id]: {
          seasonId: s2024.id,
          year: 2024,
          ballonDor: [
            { personId: keeper.id, score: 8.5, detail: '8.50 avg rating' },
            { personId: star.id, score: 8.3, detail: '8.30 avg rating' },
          ],
          goldenBoot: [],
          youngPlayer: [],
          bestGoalkeeper: [],
          managerOfYear: [],
          // Qualified legend again in 2024 -> should deduplicate to most recent (2024)
          legends: [{ personId: star.id, score: 180, detail: '250 club apps · 140 club goals · 40 caps · 40 goals' }],
          // Contender row -> must be ignored
          legendTopScorer: [{ personId: keeper.id, score: 10, detail: 'Contender · 50 club apps' }],
        },
        [s2025.id]: {
          // Provisional off-season week 4 -> must be ignored!
          seasonId: s2025.id,
          year: 2025,
          ballonDor: [{ personId: star.id, score: 9.0, detail: 'provisional' }],
          goldenBoot: [],
          youngPlayer: [],
          bestGoalkeeper: [],
          managerOfYear: [],
          legends: [],
          legendTopScorer: [],
        },
      },
      teamOfTournament: {
        [s2024.id]: {
          [ucl.id]: {
            seasonId: s2024.id,
            competitionId: ucl.id,
            formation: '4-3-3',
            players: [
              { playerId: keeper.id, position: 'GK', score: 7.9, detail: '7.90 avg rating · 0 goals · 0 assists' },
              { playerId: star.id, position: 'ST', score: 8.7, detail: '8.70 avg rating · 10 goals · 3 assists' },
            ],
            awards: {
              bestPlayer: { playerId: star.id, position: 'ST', score: 8.7, detail: '8.70 avg rating · 10 goals · 3 assists' },
              bestGoalkeeper: { playerId: keeper.id, position: 'GK', score: 7.9, detail: '7.90 avg rating · 0 goals · 0 assists' },
              bestYoungPlayer: { playerId: star.id, position: 'ST', score: 8.7, detail: '8.70 avg rating · 10 goals · 3 assists' },
            },
          },
          // Legacy snapshot without `.awards`
          [wc.id]: {
            seasonId: s2024.id,
            competitionId: wc.id,
            formation: '4-3-3',
            players: [
              { playerId: keeper.id, position: 'GK', score: 8.2, detail: '8.20 avg rating · 0 goals · 0 assists' },
              { playerId: star.id, position: 'ST', score: 8.6, detail: '8.60 avg rating · 6 goals · 2 assists' },
            ],
          },
        },
      },
    });

    const starAwards = getPlayerIndividualAwards(state, star.id);
    // No provisional 2025 Ballon d'Or
    expect(starAwards.some((a) => a.seasonId === s2025.id)).toBe(false);
    // Deduplicated lifetime Legend (only 2024) + Legend Top Scorer #1 (2023)
    expect(starAwards.filter((a) => a.kind === 'legend')).toHaveLength(1);
    expect(starAwards.find((a) => a.kind === 'legend')?.seasonId).toBe(s2024.id);
    expect(starAwards.filter((a) => a.kind === 'legend_top_scorer')).toHaveLength(1);
    // Both UCL (persisted) and WC (legacy fallback) tournament awards present with explicit competitionName
    expect(starAwards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'ballon_dor', seasonId: s2024.id, rank: 2 }),
        expect.objectContaining({ kind: 'ballon_dor', seasonId: s2023.id, rank: 1 }),
        expect.objectContaining({ kind: 'tournament_best_player', competitionId: ucl.id, competitionName: 'UEFA Champions League' }),
        expect.objectContaining({ kind: 'tournament_best_young_player', competitionId: ucl.id, competitionName: 'UEFA Champions League' }),
        expect.objectContaining({ kind: 'team_of_tournament', competitionId: ucl.id, competitionName: 'UEFA Champions League' }),
        expect.objectContaining({ kind: 'tournament_best_player', competitionId: wc.id, competitionName: 'FIFA World Cup' }),
        expect.objectContaining({ kind: 'tournament_best_young_player', competitionId: wc.id, competitionName: 'FIFA World Cup' }),
      ]),
    );

    const keeperAwards = getPlayerIndividualAwards(state, keeper.id);
    // Keeper was #2 in legendTopScorer in 2023 and Contender in 2024 -> must NOT get legend_top_scorer
    expect(keeperAwards.some((a) => a.kind === 'legend_top_scorer')).toBe(false);
    expect(keeperAwards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'tournament_best_goalkeeper', competitionId: ucl.id }),
        expect.objectContaining({ kind: 'tournament_best_goalkeeper', competitionId: wc.id }),
      ]),
    );

    // getTournamentAwards works for both persisted and legacy snapshots
    expect(getTournamentAwards(state, s2024.id, ucl.id)?.bestPlayer?.playerId).toBe(star.id);
    expect(getTournamentAwards(state, s2024.id, wc.id)?.bestGoalkeeper?.playerId).toBe(keeper.id);
    expect(getTournamentAwards(state, s2023.id, ucl.id)).toBeNull();
  });

  it('keeps continental direct qualifiers (top 4 in 16-club / top 8 in 24-36-club) marked in_progress during the playoff stage', () => {
    const ucl = makeCompetition({
      id: 'competition:uefa-cl',
      name: 'UEFA Champions League',
      type: 'continental',
      format: 'continental_league_phase',
      teamCount: 16,
    });
    const clubs = Array.from({ length: 16 }, (_, idx) => makeClub({ id: `club:c${idx + 1}`, name: `Club ${idx + 1}` }));
    const leagueFixtures = [];
    for (let i = 0; i < 16; i += 2) {
      leagueFixtures.push(
        makeFixture({
          id: `f:lp:${i}`,
          seasonId: 'season:2025-26',
          competitionId: ucl.id,
          stage: 'league_phase',
          homeClubId: clubs[i].id,
          awayClubId: clubs[i + 1].id,
          status: 'completed',
          homeScore: 2,
          awayScore: 0,
        }),
      );
    }
    // Ranks 5..12 (indices 4..11) play in the playoff round; ranks 1..4 have a bye; ranks 13..16 are eliminated
    const playoffFixtures = [
      makeFixture({
        id: 'f:po:1',
        seasonId: 'season:2025-26',
        competitionId: ucl.id,
        stage: 'playoff',
        homeClubId: clubs[4].id,
        awayClubId: clubs[11].id,
        status: 'scheduled',
      }),
    ];

    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [ucl.id]: clubs.map((c) => c.id) },
      continentalStages: { [ucl.id]: 'playoff' },
      fixtures: [...leagueFixtures, ...playoffFixtures],
      standings: {
        [ucl.id]: clubs.map((c, idx) => makeStanding({
          competitionId: ucl.id,
          clubId: c.id,
          points: 24 - idx,
          played: 8,
        })),
      },
    });

    const state = makeGameState({
      competitions: { [ucl.id]: ucl },
      clubs: Object.fromEntries(clubs.map((c) => [c.id, c])),
      seasons: [season],
      currentSeasonId: season.id,
    });

    // Top 4 direct qualifiers must still be in_progress during playoff round
    expect(getClubCompetitionAchievements(state, clubs[0].id)[0]).toMatchObject({
      competitionId: ucl.id,
      outcome: 'in_progress',
      completed: false,
    });
    expect(getClubCompetitionAchievements(state, clubs[3].id)[0]).toMatchObject({
      competitionId: ucl.id,
      outcome: 'in_progress',
      completed: false,
    });
    // Playoff participant is in_progress
    expect(getClubCompetitionAchievements(state, clubs[4].id)[0]).toMatchObject({
      competitionId: ucl.id,
      outcome: 'in_progress',
      completed: false,
    });
    // Eliminated 13th-place club is completed at League phase
    expect(getClubCompetitionAchievements(state, clubs[12].id)[0]).toMatchObject({
      competitionId: ucl.id,
      outcome: 'league_phase',
      completed: true,
      label: 'League phase',
    });
  });

  it('does not scan season.matches for persisted getTournamentAwards and scans legacy seasons at most once across multiple competitions', () => {
    const compA = makeCompetition({ id: 'competition:a', name: 'League A', type: 'league' });
    const compB = makeCompetition({ id: 'competition:b', name: 'League B', type: 'league' });
    const compC = makeCompetition({ id: 'competition:c', name: 'League C', type: 'league' });
    const star = makePlayer({ id: 'player:star', position: 'ST', birthDate: '2004-05-01' });

    let matchEnumerations = 0;
    const rawMatches = {
      'm:1': makeMatch({ id: 'm:1', competitionId: compA.id, playerRatings: { [star.id]: 8.0 } }),
    };
    const trackedMatches = new Proxy(rawMatches, {
      ownKeys(target) {
        matchEnumerations += 1;
        return Reflect.ownKeys(target);
      },
    });

    const season = makeSeason({
      id: 'season:2024-25',
      year: 2024,
      matches: trackedMatches,
    });

    // 1. Persisted awards lookup via getTournamentAwards must NOT enumerate season.matches at all
    const persistedState = makeGameState({
      competitions: { [compA.id]: compA },
      players: { [star.id]: star },
      seasons: [season],
      currentSeasonId: season.id,
      teamOfTournament: {
        [season.id]: {
          [compA.id]: {
            seasonId: season.id,
            competitionId: compA.id,
            formation: '4-3-3',
            players: [{ playerId: star.id, position: 'ST', score: 8.5, detail: '8.50 avg rating · 10 goals · 2 assists' }],
            awards: {
              bestPlayer: { playerId: star.id, position: 'ST', score: 8.5, detail: '8.50 avg rating · 10 goals · 2 assists' },
            },
          },
        },
      },
    });
    expect(getTournamentAwards(persistedState, season.id, compA.id)?.bestPlayer?.playerId).toBe(star.id);
    expect(getClubCompetitionAchievements(persistedState, 'club:a')).toEqual([]);
    expect(getClubHonorSummary(persistedState, 'club:a')).toEqual([]);
    expect(getPlayerIndividualAwards(persistedState, star.id).length).toBeGreaterThan(0);
    expect(matchEnumerations).toBe(0);

    // 2. Legacy snapshots across 3 competitions must enumerate season.matches at most once total
    const legacyState = makeGameState({
      competitions: { [compA.id]: compA, [compB.id]: compB, [compC.id]: compC },
      players: { [star.id]: star },
      seasons: [season],
      currentSeasonId: season.id,
      teamOfTournament: {
        [season.id]: {
          [compA.id]: {
            seasonId: season.id,
            competitionId: compA.id,
            formation: '4-3-3',
            players: [{ playerId: star.id, position: 'ST', score: 8.5, detail: '8.50 avg rating · 10 goals · 2 assists' }],
          },
          [compB.id]: {
            seasonId: season.id,
            competitionId: compB.id,
            formation: '4-3-3',
            players: [{ playerId: star.id, position: 'ST', score: 8.2, detail: '8.20 avg rating · 8 goals · 2 assists' }],
          },
          [compC.id]: {
            seasonId: season.id,
            competitionId: compC.id,
            formation: '4-3-3',
            players: [{ playerId: star.id, position: 'ST', score: 8.1, detail: '8.10 avg rating · 7 goals · 1 assists' }],
          },
        },
      },
    });
    matchEnumerations = 0;
    expect(getPlayerIndividualAwards(legacyState, star.id).length).toBeGreaterThan(0);
    expect(matchEnumerations).toBe(1);
  });
});
