import { describe, expect, it, vi } from 'vitest';
import type { NationalTeam, TransferWindow } from '../../domain/types';
import { gameStateSchema } from '../../domain/schema';
import { loadCountries } from '../../data/seedData';
import { makeCompetition, makeFixture, makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { createRng } from '../rng';
import { runStaffMarket } from '../transfers/ai';
import { advanceMidseasonWeek } from '../season/midseason';
import { advanceOffseasonWeek } from '../season/offseason';

function tournamentGame() {
  const competition = makeCompetition({ id: 'competition:fifa-world-cup', type: 'international_tournament' });
  const season = makeSeason({
    phase: 'offseason', offseasonWeek: 7,
    competitionClubs: {}, standings: {},
    continentalStages: { [competition.id]: 'complete' },
    fixtures: [makeFixture({
      competitionId: competition.id, homeClubId: 'nt:eng', awayClubId: 'nt:fra',
      isInternational: true, stage: 'group_stage', status: 'completed', matchId: null,
    })],
  });
  const teams = ['eng', 'fra'].map((code): NationalTeam => ({
    id: `nt:${code}`, countryId: `country:${code}`, tier: 'senior', active: true,
    fifaRank: 5, previousFifaRank: 5, fifaPoints: 1800, strengthTier: 'strong',
    headCoachId: `staff:${code}`, assistantCoachId: `staff:${code}-assistant`,
    squadPlayerIds: [], form: [], honors: [],
  }));
  const staff = teams.flatMap((team) => [
    makeStaff({ id: team.headCoachId!, clubId: null, nationalTeamId: team.id, nationalityId: team.countryId, contractUntilSeason: 2030 }),
    makeStaff({ id: team.assistantCoachId!, role: 'assistant', clubId: null, nationalTeamId: team.id, nationalityId: team.countryId, contractUntilSeason: 2030 }),
  ]);
  const state = makeGameState({
    countries: Object.fromEntries(loadCountries().map((country) => [country.id, country])),
    competitions: { [competition.id]: competition }, clubs: {}, players: {},
    nationalTeams: Object.fromEntries(teams.map((team) => [team.id, team])),
    staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    seasons: [season], currentSeasonId: season.id,
  });
  teams[1].honors.push({ seasonId: season.id, competitionId: competition.id, competitionName: competition.name, year: 2026, placement: 'winner' });
  const rng = createRng('post-tournament');
  vi.spyOn(rng, 'chance').mockImplementation((probability) => probability >= 0.5);
  return { state, season, competition, teams, rng };
}

describe('post-tournament national coach review', () => {
  it('dates missing national staff hired in the first summer week to the coming season', () => {
    const { state, season } = tournamentGame();
    state.staff = {};
    state.competitions = {};
    season.fixtures = [];
    season.continentalStages = {};
    season.offseasonWeek = 0;
    for (const team of Object.values(state.nationalTeams!)) {
      team.headCoachId = null;
      team.assistantCoachId = null;
      for (let i = 0; i < 23; i += 1) {
        const player = makePlayer({ id: `player:${team.id}:${i}`, clubId: null, nationalityId: team.countryId, position: i < 3 ? 'GK' : 'CM' });
        state.players[player.id] = player;
      }
    }
    advanceOffseasonWeek(state);
    const history = Object.values(state.staff).flatMap(member => member.nationalTeamHistory ?? []);
    expect(history.length).toBeGreaterThan(0);
    expect(history.every(entry => entry.seasonId === 'season:2026-27')).toBe(true);
  });

  it.each(['midseason', 'offseason'] as TransferWindow[])('replaces a coach after a completed tournament during %s', (window) => {
    const { state, season, teams, rng } = tournamentGame();
    season.phase = window;
    const oldHead = teams[0].headCoachId!;
    state.staff[oldHead].nationalTeamHistory = [
      { seasonId: 'season:2025-26', nationalTeamId: teams[0].id, role: 'head_coach' },
      ...(window === 'offseason' ? [{ seasonId: 'season:2026-27', nationalTeamId: teams[0].id, role: 'head_coach' as const }] : []),
    ];
    const assistant = teams[0].assistantCoachId;
    const transfers = runStaffMarket(state, rng, window, 7);

    expect(teams[0].headCoachId).not.toBe(oldHead);
    expect(teams[0].assistantCoachId).toBe(assistant);
    expect(teams[1].headCoachId).toBe('staff:fra');
    expect(state.staff[oldHead].nationalTeamId).toBeNull();
    expect(state.staff[oldHead].nationalTeamHistory).toEqual([
      { seasonId: 'season:2025-26', nationalTeamId: teams[0].id, role: 'head_coach' },
    ]);
    expect(season.freeAgentStaffIds).toContain(oldHead);
    const replacement = state.staff[teams[0].headCoachId!];
    expect(replacement.nationalTeamId).toBe(teams[0].id);
    expect(replacement.clubId).toBeNull();
    expect(replacement.nationalTeamHistory?.at(-1)?.nationalTeamId).toBe(teams[0].id);
    expect(transfers).toEqual(expect.arrayContaining([
      expect.objectContaining({ staffId: oldHead, fromNationalTeamId: teams[0].id, window, week: 7 }),
      expect.objectContaining({ staffId: replacement.id, toNationalTeamId: teams[0].id, window, week: 7 }),
    ]));
    expect(season.transfers).toEqual(transfers);
  });

  it('waits until the whole tournament is complete and ignores other competitions', () => {
    const { state, season, competition, teams, rng } = tournamentGame();
    season.continentalStages[competition.id] = 'final';
    runStaffMarket(state, rng, 'offseason', 6);
    expect(teams[0].headCoachId).toBe('staff:eng');
    season.continentalStages[competition.id] = 'complete';
    season.fixtures[0].status = 'scheduled';
    runStaffMarket(state, rng, 'offseason', 7);
    expect(teams[0].headCoachId).toBe('staff:eng');
    season.fixtures[0].status = 'completed';
    competition.type = 'international_qualifier';
    runStaffMarket(state, rng, 'offseason', 8);
    expect(teams[0].headCoachId).toBe('staff:eng');
  });

  it('persists a decision to retain a coach and does not review again after loading', () => {
    const { state, rng } = tournamentGame();
    vi.mocked(rng.chance).mockReturnValue(false);
    runStaffMarket(state, rng, 'offseason', 7);
    const restored = gameStateSchema.parse(JSON.parse(JSON.stringify(state)));
    vi.mocked(rng.chance).mockReturnValue(true);
    expect(runStaffMarket(restored, rng, 'offseason', 8)).toEqual([]);
    expect(restored.nationalTeams!['nt:eng'].headCoachId).toBe('staff:eng');
  });

  it.each(['winner', 'runner_up', 'third_place'] as const)('can replace a %s coach with a lower probability', (placement) => {
    const { state, season, teams, rng } = tournamentGame();
    teams[1].honors[0].placement = placement;
    vi.mocked(rng.chance).mockReturnValue(true);
    runStaffMarket(state, rng, 'offseason', 7);
    expect(teams[1].headCoachId).not.toBe('staff:fra');
    expect(rng.chance).toHaveBeenCalledWith(placement === 'winner' ? 0.05 : 0.1);
    expect(season.freeAgentStaffIds).toContain('staff:fra');
  });

  it('gives knockout coaches a lower turnover probability than group-stage exits', () => {
    const { state, season, rng } = tournamentGame();
    season.fixtures[0].stage = 'quarter_final';
    runStaffMarket(state, rng, 'offseason', 7);
    expect(rng.chance).toHaveBeenCalledWith(0.25);
  });

  it.each(['international_u20', 'international_regional'] as const)('supports %s tournaments and skips inactive teams', (type) => {
    const { state, competition, teams, rng } = tournamentGame();
    competition.type = type;
    teams[0].tier = 'u20';
    teams[1].active = false;
    vi.mocked(rng.chance).mockReturnValue(true);
    runStaffMarket(state, rng, 'offseason', 7);
    expect(teams[0].headCoachId).not.toBe('staff:eng');
    expect(teams[1].headCoachId).toBe('staff:fra');
    expect(rng.chance).toHaveBeenCalledWith(0.65);
  });

  it('ignores u20_qualifier competitions so completed U-20 qualifiers never trigger false post-tournament sackings', () => {
    const { state, competition, teams, rng } = tournamentGame();
    competition.type = 'international_u20';
    competition.format = 'u20_qualifier';
    teams[0].tier = 'u20';
    teams[1].tier = 'u20';
    teams[0].honors = [];
    teams[1].honors = [];
    state.seasons[0].nationalCoachReviewedWindows = ['offseason'];
    vi.mocked(rng.chance).mockReturnValue(true);

    runStaffMarket(state, rng, 'offseason', 7);

    expect(teams[0].headCoachId).toBe('staff:eng');
    expect(teams[1].headCoachId).toBe('staff:fra');
  });

  it('does not judge a newly appointed coach on the previous coach tournament results', () => {
    const { state, teams, rng } = tournamentGame();
    teams[0].headCoachId = null;
    state.staff['staff:eng'].nationalTeamId = null;
    const transfers = runStaffMarket(state, rng, 'offseason', 7);
    expect(teams[0].headCoachId).toBeTruthy();
    expect(transfers.some((transfer) => transfer.fromNationalTeamId === teams[0].id)).toBe(false);
  });

  it.each(['midseason', 'offseason'] as TransferWindow[])('also reviews non-participants once per %s window', (window) => {
    const { state, season, teams, rng } = tournamentGame();
    season.fixtures = [];
    season.continentalStages = {};
    vi.mocked(rng.chance).mockReturnValue(true);
    runStaffMarket(state, rng, window, 1);
    expect(teams[0].headCoachId).not.toBe('staff:eng');
    expect(teams[1].headCoachId).not.toBe('staff:fra');
    expect(rng.chance).toHaveBeenCalledWith(0.2);
    const restored = gameStateSchema.parse(JSON.parse(JSON.stringify(state)));
    expect(runStaffMarket(restored, rng, window, 2)).toEqual([]);
    const nextWindow = window === 'offseason' ? 'midseason' : 'offseason';
    const oldHead = restored.nationalTeams!['nt:eng'].headCoachId;
    runStaffMarket(restored, rng, nextWindow, 1);
    expect(restored.nationalTeams!['nt:eng'].headCoachId).not.toBe(oldHead);
  });

  it('keeps some coaches for the entire season and changes others deterministically through real windows', () => {
    let changed = 0;
    let retained = 0;
    for (let index = 0; index < 20; index += 1) {
      const { state, season } = tournamentGame();
      state.seed = `coach-window:${index}`;
      season.phase = 'midseason';
      season.fixtures = [];
      season.continentalStages = {};
      const repeat = structuredClone(state);
      for (const game of [state, repeat]) {
        for (let week = 0; week < 4; week += 1) advanceMidseasonWeek(game);
        game.seasons[0].phase = 'offseason';
        // Start at week 7 to isolate the market from summer tournament setup.
        game.seasons[0].offseasonWeek = 7;
        advanceOffseasonWeek(game);
      }
      expect(state.staff).toEqual(repeat.staff);
      expect(state.seasons[0].transfers).toEqual(repeat.seasons[0].transfers);
      for (const code of ['eng', 'fra']) {
        if (state.nationalTeams![`nt:${code}`].headCoachId === `staff:${code}`) retained += 1;
        else changed += 1;
      }
    }
    expect(changed).toBeGreaterThan(0);
    expect(retained).toBeGreaterThan(0);
  });

  it('skips reviewing the head coach for a regional cup when the team also participated in the World Cup', () => {
    const { state, season, teams, rng } = tournamentGame();
    const regional = makeCompetition({ id: 'competition:eaff-e1-championship', type: 'international_regional' });
    state.competitions[regional.id] = regional;
    // Mark World Cup as already reviewed, and complete EAFF where nt:eng exited in group stage (would otherwise be 65% sacked).
    season.competitionClubs['competition:fifa-world-cup'] = ['nt:eng', 'nt:fra'];
    season.competitionClubs[regional.id] = ['nt:eng', 'nt:fra'];
    season.nationalCoachReviewedTournaments = ['competition:fifa-world-cup'];
    season.continentalStages[regional.id] = 'complete';
    season.fixtures.push(
      makeFixture({
        id: 'fixture:eaff-1',
        competitionId: regional.id,
        homeClubId: 'nt:eng',
        awayClubId: 'nt:fra',
        isInternational: true,
        stage: 'group_stage',
        status: 'completed',
        matchId: null,
      }),
    );

    runStaffMarket(state, rng, 'offseason', 7);
    expect(teams[0].headCoachId).toBe('staff:eng');
    expect(teams[1].headCoachId).toBe('staff:fra');
  });

  it('excludes assistant-led alternate-squad regional cups from post-tournament sacking AND tournamentParticipants so routine 20% review still applies', () => {
    const { state, season, teams, rng } = tournamentGame();
    const arabCup = makeCompetition({ id: 'competition:fifa-arab-cup', type: 'international_regional' });
    state.competitions = { [arabCup.id]: arabCup };
    season.fixtures = [
      makeFixture({
        id: 'fixture:arab-1',
        competitionId: arabCup.id,
        homeClubId: 'nt:eng',
        awayClubId: 'nt:fra',
        isInternational: true,
        stage: 'group_stage',
        status: 'completed',
        matchId: null,
      }),
    ];
    season.continentalStages = { [arabCup.id]: 'complete' };
    season.competitionClubs = { [arabCup.id]: ['nt:eng', 'nt:fra'] };
    season.regionalAlternateSquads = { 'nt:eng': ['p:alt:1'], 'nt:fra': ['p:alt:2'] };
    teams[0].honors = [];
    teams[1].honors = [];

    // With threshold >= 0.5: post-tournament 0.65 would fire, routine 0.2 does NOT fire.
    runStaffMarket(state, rng, 'offseason', 7);
    expect(teams[0].headCoachId).toBe('staff:eng');
    expect(teams[1].headCoachId).toBe('staff:fra');
    // Both teams were checked under the routine 0.2 non-participant review (not made immune).
    expect(rng.chance).toHaveBeenCalledWith(0.2);

    // When a team has NO assistant coach (head coach led the regional cup), post-tournament review still applies.
    const headLed = tournamentGame();
    headLed.state.competitions = { [arabCup.id]: arabCup };
    headLed.season.fixtures = [
      makeFixture({
        id: 'fixture:arab-2',
        competitionId: arabCup.id,
        homeClubId: 'nt:eng',
        awayClubId: 'nt:fra',
        isInternational: true,
        stage: 'group_stage',
        status: 'completed',
        matchId: null,
      }),
    ];
    headLed.season.continentalStages = { [arabCup.id]: 'complete' };
    headLed.season.competitionClubs = { [arabCup.id]: ['nt:eng', 'nt:fra'] };
    headLed.season.regionalAlternateSquads = { 'nt:eng': ['p:alt:1'] };
    headLed.teams[0].assistantCoachId = null;
    headLed.teams[0].honors = [];
    runStaffMarket(headLed.state, headLed.rng, 'offseason', 7);
    expect(headLed.teams[0].headCoachId).not.toBe('staff:eng');
  });
});
