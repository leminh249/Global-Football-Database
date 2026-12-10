import { describe, expect, it, vi } from 'vitest';
import { loadClubs, loadCountries, loadNamePools } from '../data/seedData';
import { archiveSeasonMatches, currentSeason } from '../domain/selectors';
import type { GameState } from '../domain/types';
import { makeCompetition, makeFixture, makeGameState, makeMatch, makePlayer, makeSeason, makeStaff } from '../test/fixtures';
import { generateSquad, generateYouthSquad } from './generation/players';
import { generateReferees } from './generation/referees';
import { generateClubStaff } from './generation/staff';
import { createRng } from './rng';
import { getWeekDate } from './schedule/calendar';
import { generateRoundRobin } from './schedule/roundRobin';
import { advanceWeek } from './season/advance';
import { advanceMidseasonWeek } from './season/midseason';
import { advanceOffseasonWeek } from './season/offseason';
import { createStandings } from './season/standings';
import { runStaffMarket } from './transfers/ai';
import {
  initializeWorldCupQualifiersForSeason,
  registerInternationalCompetitions,
} from './international';
import {
  applyPlayerScalars,
  applySimulationDelta,
  buildSimulationDelta,
  captureStateCheckpoint,
  stripPlayerScalars,
  type PlayerScalarSnapshot,
  type StoredSimulationDelta,
} from './delta';

const clubs = loadClubs().slice(0, 6);
const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
const namePools = loadNamePools();

function makeMiniCareer(seed = 'delta-test'): GameState {
  const players: GameState['players'] = {};
  const staff: GameState['staff'] = {};
  for (const club of clubs) {
    for (const player of generateSquad({
      club,
      countries,
      namePools,
      rng: createRng(`${seed}:sq:${club.id}`),
      seasonYear: 2025,
    })) {
      players[player.id] = player;
    }
    for (const youth of generateYouthSquad({
      club,
      countries,
      namePools,
      rng: createRng(`${seed}:ysq:${club.id}`),
      seasonYear: 2025,
    })) {
      players[youth.id] = youth;
    }
    for (const member of generateClubStaff({
      club,
      countries,
      namePools,
      rng: createRng(`${seed}:st:${club.id}`),
      seasonYear: 2025,
    })) {
      staff[member.id] = member;
    }
  }
  const referees = Object.fromEntries(
    generateReferees(20, { countries, namePools, rng: createRng(`${seed}:refs`) }).map((r) => [r.id, r]),
  );
  const competition = makeCompetition({
    id: 'competition:mini',
    name: 'Mini League',
    shortName: 'Mini',
    teamCount: clubs.length,
    tier: 1,
    type: 'league',
  });
  const clubIds = clubs.map((c) => c.id);
  const clubMap = Object.fromEntries(clubs.map((c) => [c.id, { ...c, competitionId: competition.id }]));
  const rounds = generateRoundRobin(clubIds, createRng(`${seed}:rr`));
  const fixtures = rounds.flatMap((pairs, idx) =>
    pairs.map((pair, pairIdx) =>
      makeFixture({
        id: `fixture:mini:${idx + 1}:${pairIdx + 1}`,
        seasonId: 'season:2025-26',
        competitionId: competition.id,
        week: idx + 1,
        round: idx + 1,
        date: getWeekDate(2025, idx + 1, 'weekend'),
        homeClubId: pair.homeClubId,
        awayClubId: pair.awayClubId,
      }),
    ),
  );
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    competitionClubs: { [competition.id]: clubIds },
    fixtures,
    standings: { [competition.id]: createStandings(competition.id, clubIds) },
  });

  return makeGameState({
    seed,
    countries,
    competitions: { [competition.id]: competition },
    clubs: clubMap,
    players,
    staff,
    referees,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('simulation delta round-trip', () => {
  it('publishes awards to the UI and persisted replay as soon as off-season begins', () => {
    const workerState = makeMiniCareer('awards-publication');
    currentSeason(workerState).currentWeek = 34;
    const base = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    advanceWeek(workerState);
    const delta = buildSimulationDelta(workerState, checkpoint)!;
    const next = applySimulationDelta(structuredClone(base), structuredClone(delta));
    expect(next.awards).toBeDefined();
    expect(next.awards).toEqual(workerState.awards);
    const { stored } = stripPlayerScalars(delta);
    const replayed = applySimulationDelta(structuredClone(base), JSON.parse(JSON.stringify(stored)));
    expect(replayed.awards).toEqual(workerState.awards);
  });

  it('transfers international career totals, eligibility and bans to the UI and persisted replay', () => {
    const player = makePlayer();
    const workerState = makeGameState({ players: { [player.id]: player } });
    const base = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    Object.assign(player, { internationalCaps: 3, internationalGoals: 2, internationalAssists: 1,
      u20Caps: 4, u20Goals: 2, u20Assists: 3, capTiedCountryId: player.nationalityId, internationalSuspensionMatches: 1 });
    const delta = buildSimulationDelta(workerState, checkpoint)!;
    const next = applySimulationDelta(structuredClone(base), structuredClone(delta));
    expect(next.players[player.id]).toEqual(player);
    const { stored } = stripPlayerScalars(delta);
    const replay = applySimulationDelta(structuredClone(base), JSON.parse(JSON.stringify(stored)));
    expect(replay.players[player.id]).toEqual(player);
    const nextCheckpoint = captureStateCheckpoint(workerState);
    player.internationalSuspensionMatches = 0;
    const nextDelta = buildSimulationDelta(workerState, nextCheckpoint)!;
    expect(applySimulationDelta(next, nextDelta).players[player.id].internationalSuspensionMatches).toBe(0);
  });
  it('reproduces exact GameState after regular advanceWeek via structuredClone-transferred delta', () => {
    const workerState = makeMiniCareer('delta-reg');
    const mainState = structuredClone(workerState);

    const checkpoint = captureStateCheckpoint(workerState);
    advanceWeek(workerState);
    const delta = buildSimulationDelta(workerState, checkpoint);

    expect(delta).not.toBeNull();
    // Simulate Web Worker transfer over postMessage
    const wireDelta = structuredClone(delta!, {
      transfer: [delta!.playerFloats.buffer, delta!.playerInts.buffer],
    });
    const nextMain = applySimulationDelta(mainState, wireDelta);

    expect(nextMain).toEqual(workerState);
    // Static reference maps are preserved without unnecessary cloning
    expect(nextMain.countries).toBe(mainState.countries);
    expect(nextMain.competitions).toBe(mainState.competitions);
    expect(nextMain.clubs).toBe(mainState.clubs);
  });

  it('reproduces exact GameState across midseason transfer window (week 18)', () => {
    const workerState = makeMiniCareer('delta-transfer');
    // Force a club short on players and give a free agent + injury so every patch field fires
    const season = currentSeason(workerState);
    season.currentWeek = 17;
    season.phase = 'midseason';
    season.midseasonWeek = 0;
    const club0Id = clubs[0].id;
    const club0Players = Object.values(workerState.players)
      .filter((p) => p.clubId === club0Id && p.squad !== 'u19')
      .slice(0, 5);
    for (const p of club0Players) {
      p.clubId = null;
      season.freeAgentPlayerIds.push(p.id);
    }
    const injured = Object.values(workerState.players).find((p) => p.clubId === clubs[1].id)!;
    injured.injury = { type: 'Hamstring', weeksOut: 2, occurredWeek: 17 };
    injured.seasonStats.appearances = 10;
    injured.seasonStats.goals = 4;

    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    advanceMidseasonWeek(workerState);
    const delta = buildSimulationDelta(workerState, checkpoint);

    expect(delta).not.toBeNull();
    expect(delta!.appendedTransfers.length).toBeGreaterThan(0);

    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));
    expect(nextMain).toEqual(workerState);
  });

  it('reproduces exact GameState when a midseason loan starts', () => {
    const workerState = makeMiniCareer('delta-loan');
    const season = currentSeason(workerState);
    season.currentWeek = 17;
    season.phase = 'midseason';
    season.midseasonWeek = 0;
    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);

    const lenderId = clubs[0].id;
    const borrowerId = clubs[1].id;
    const loaned = Object.values(workerState.players).find(
      (p) => p.clubId === lenderId && (p.squad ?? 'senior') === 'senior',
    )!;
    loaned.loan = {
      fromClubId: lenderId,
      untilSeason: season.year,
      transferId: 'transfer:loan-delta',
    };
    loaned.clubId = borrowerId;
    advanceMidseasonWeek(workerState);

    const delta = buildSimulationDelta(workerState, checkpoint);
    expect(delta).not.toBeNull();
    expect(delta!.playerPatches[loaned.id]?.loan).toEqual(loaned.loan);

    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));
    expect(nextMain).toEqual(workerState);
  });

  it('reproduces exact GameState across offseason week 0 -> 1 (finalizeSeasonHistory + healInjuries + transfers)', () => {
    const workerState = makeMiniCareer('delta-offseason');
    advanceWeek(workerState);
    advanceWeek(workerState);
    const season = currentSeason(workerState);
    season.currentWeek = 34;
    season.phase = 'offseason';
    season.offseasonWeek = 0;

    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    advanceOffseasonWeek(workerState);
    const delta = buildSimulationDelta(workerState, checkpoint);

    expect(delta).not.toBeNull();
    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));
    expect(nextMain).toEqual(workerState);
  });

  it('replays multiple stripped deltas followed by a single latest PlayerScalarSnapshot identically to full state', () => {
    const workerState = makeMiniCareer('delta-replay');
    const baseState = structuredClone(workerState);

    const storedDeltas: StoredSimulationDelta[] = [];
    let latestScalars: PlayerScalarSnapshot | null = null;

    for (let step = 0; step < 3; step += 1) {
      const checkpoint = captureStateCheckpoint(workerState);
      advanceWeek(workerState);
      const delta = buildSimulationDelta(workerState, checkpoint)!;
      const { stored, scalars } = stripPlayerScalars(delta);
      storedDeltas.push(structuredClone(stored));
      latestScalars = structuredClone(scalars);
    }

    let replayed = baseState;
    for (const stored of storedDeltas) {
      replayed = applySimulationDelta(replayed, stored);
    }
    applyPlayerScalars(replayed, latestScalars!);

    expect(replayed).toEqual(workerState);
  });

  it('propagates internationalCycle, nationalTeams, and WCQ standings across a FIFA break week delta', () => {
    const workerState = makeMiniCareer('delta-wcq');
    registerInternationalCompetitions(workerState);
    const season = currentSeason(workerState);

    // Activate 4 AFC senior national teams using generated player pools
    const afcCountryIds = ['country:jpn', 'country:kor', 'country:aus', 'country:vie'];
    workerState.nationalTeams = {};
    const allPlayerIds = Object.keys(workerState.players);
    afcCountryIds.forEach((cid, idx) => {
      const squad = allPlayerIds.slice(idx * 23, (idx + 1) * 23);
      for (const pid of squad) {
        workerState.players[pid].nationalityId = cid;
      }
      workerState.nationalTeams![`nt:senior:${cid}`] = {
        id: `nt:senior:${cid}`,
        countryId: cid,
        tier: 'senior',
        active: true,
        fifaPoints: 1600 - idx * 50,
        fifaRank: idx + 1,
        previousFifaRank: idx + 1,
        strengthTier: 'strong',
        headCoachId: null,
        assistantCoachId: null,
        squadPlayerIds: squad,
        form: [],
        honors: [],
      };
    });

    initializeWorldCupQualifiersForSeason(workerState, season, createRng('delta-wcq-init'));
    season.currentWeek = 4; // Jump directly to first FIFA break week

    const wcqCompId = 'competition:wcq-afc';
    const r1StandingsBefore = workerState.internationalCycle?.qualifierRound1Standings?.[wcqCompId] ?? [];
    expect(r1StandingsBefore.length).toBe(4);
    expect(r1StandingsBefore.every((r) => r.played === 0)).toBe(true);

    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    advanceWeek(workerState);
    const delta = buildSimulationDelta(workerState, checkpoint);

    expect(delta).not.toBeNull();
    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));

    // Main thread must receive updated internationalCycle standings (not stuck at 0 played / 0 pts)
    const workerR1 = workerState.internationalCycle?.qualifierRound1Standings?.[wcqCompId] ?? [];
    const mainR1 = nextMain.internationalCycle?.qualifierRound1Standings?.[wcqCompId] ?? [];
    expect(workerR1.some((r) => r.played > 0 && r.points > 0)).toBe(true);
    expect(mainR1).toEqual(workerR1);
    expect(nextMain.internationalCycle).toEqual(workerState.internationalCycle);
    expect(nextMain.nationalTeams).toEqual(workerState.nationalTeams);
  });

  it('propagates post-tournament national team coach departure and review state through simulation delta', () => {
    const workerState = makeMiniCareer('delta-wc-coach-exit');
    const worldCup = makeCompetition({ id: 'competition:fifa-world-cup', type: 'international_tournament' });
    workerState.competitions[worldCup.id] = worldCup;
    const season = currentSeason(workerState);
    season.phase = 'offseason';
    season.offseasonWeek = 7;
    season.continentalStages[worldCup.id] = 'complete';
    season.fixtures.push(makeFixture({
      id: 'fixture:wc-group',
      competitionId: worldCup.id,
      homeClubId: 'nt:senior:country:eng',
      awayClubId: 'nt:senior:country:fra',
      isInternational: true,
      stage: 'group_stage',
      status: 'completed',
      matchId: null,
    }));

    const engCoach = makeStaff({
      id: 'staff:wc-eng-head',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      nationalityId: 'country:eng',
      contractUntilSeason: 2030,
      nationalTeamHistory: [
        { seasonId: season.id, nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const engAsst = makeStaff({
      id: 'staff:wc-eng-asst',
      role: 'assistant',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      nationalityId: 'country:eng',
      contractUntilSeason: 2030,
    });
    workerState.staff[engCoach.id] = engCoach;
    workerState.staff[engAsst.id] = engAsst;
    workerState.nationalTeams = {
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1850,
        fifaRank: 4,
        previousFifaRank: 4,
        strengthTier: 'strong',
        headCoachId: engCoach.id,
        assistantCoachId: engAsst.id,
        squadPlayerIds: [],
        form: [],
        honors: [],
      },
    };

    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    const rng = createRng('delta-wc-review');
    vi.spyOn(rng, 'chance').mockImplementation((probability) => probability >= 0.5);
    runStaffMarket(workerState, rng, 'offseason', 7);
    const delta = buildSimulationDelta(workerState, checkpoint);

    expect(delta).not.toBeNull();
    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));
    expect(nextMain.staff[engCoach.id].nationalTeamId).toBeNull();
    expect(nextMain.nationalTeams).toEqual(workerState.nationalTeams);
    expect(currentSeason(nextMain).nationalCoachReviewedTournaments).toEqual(
      currentSeason(workerState).nationalCoachReviewedTournaments,
    );
    expect(currentSeason(nextMain).nationalCoachReviewedWindows).toEqual(
      currentSeason(workerState).nationalCoachReviewedWindows,
    );
    expect(nextMain).toEqual(workerState);
  });

  it('propagates midseason national team coach changes even without international fixtures', () => {
    const workerState = makeMiniCareer('delta-midseason-nt-coach');
    const season = currentSeason(workerState);
    season.phase = 'midseason';
    season.midseasonWeek = 1;
    const engCoach = makeStaff({
      id: 'staff:mid-eng-head',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      nationalityId: 'country:eng',
      contractUntilSeason: 2030,
      nationalTeamHistory: [
        { seasonId: season.id, nationalTeamId: 'nt:senior:country:eng', role: 'head_coach' },
      ],
    });
    const engAsst = makeStaff({
      id: 'staff:mid-eng-asst',
      role: 'assistant',
      clubId: null,
      nationalTeamId: 'nt:senior:country:eng',
      nationalityId: 'country:eng',
      contractUntilSeason: 2030,
    });
    workerState.staff[engCoach.id] = engCoach;
    workerState.staff[engAsst.id] = engAsst;
    workerState.nationalTeams = {
      'nt:senior:country:eng': {
        id: 'nt:senior:country:eng',
        countryId: 'country:eng',
        tier: 'senior',
        active: true,
        fifaPoints: 1850,
        fifaRank: 4,
        previousFifaRank: 4,
        strengthTier: 'strong',
        headCoachId: engCoach.id,
        assistantCoachId: engAsst.id,
        squadPlayerIds: [],
        form: [],
        honors: [],
      },
    };

    const mainState = structuredClone(workerState);
    const checkpoint = captureStateCheckpoint(workerState);
    const rng = createRng('delta-midseason-review');
    vi.spyOn(rng, 'chance').mockReturnValue(true);
    runStaffMarket(workerState, rng, 'midseason', 1);
    const delta = buildSimulationDelta(workerState, checkpoint);

    expect(delta).not.toBeNull();
    const nextMain = applySimulationDelta(mainState, structuredClone(delta!));
    expect(nextMain.staff[engCoach.id].nationalTeamId).toBeNull();
    expect(nextMain.nationalTeams).toEqual(workerState.nationalTeams);
    expect(nextMain).toEqual(workerState);
  });

  it('propagates residency tracking and residency naturalization fields through deltas and JSON storage', () => {
    const workerState = makeMiniCareer('delta-naturalization');
    const baseState = structuredClone(workerState);
    const [playerA, playerB] = Object.values(workerState.players);

    // Step 1: playerA accrues residency; playerB completes residency naturalization
    const cp1 = captureStateCheckpoint(workerState);
    playerA.residencyCountryId = 'country:eng';
    playerA.residencySeasons = 3;

    const originalNationality = playerB.nationalityId;
    const hostCountryId = originalNationality === 'country:eng' ? 'country:esp' : 'country:eng';
    playerB.residencyCountryId = hostCountryId;
    playerB.residencySeasons = 5;
    // Now naturalize playerB in the same rollover step (clearing residency, swapping nationality)
    playerB.secondNationalityId = originalNationality;
    playerB.nationalityId = hostCountryId;
    playerB.naturalized = true;
    delete playerB.residencyCountryId;
    delete playerB.residencySeasons;

    const delta1 = buildSimulationDelta(workerState, cp1)!;
    const { stored: stored1 } = stripPlayerScalars(delta1);
    const nextMain = applySimulationDelta(structuredClone(baseState), JSON.parse(JSON.stringify(stored1)));

    expect(nextMain.players[playerA.id].residencyCountryId).toBe('country:eng');
    expect(nextMain.players[playerA.id].residencySeasons).toBe(3);
    expect(nextMain.players[playerB.id].nationalityId).toBe(hostCountryId);
    expect(nextMain.players[playerB.id].secondNationalityId).toBe(originalNationality);
    expect(nextMain.players[playerB.id].naturalized).toBe(true);
    expect(nextMain.players[playerB.id].residencyCountryId).toBeUndefined();
    expect(nextMain.players[playerB.id].residencySeasons).toBeUndefined();

    // Step 2: playerA later clears residency when returning to their home country
    const cp2 = captureStateCheckpoint(workerState);
    delete playerA.residencyCountryId;
    delete playerA.residencySeasons;
    const delta2 = buildSimulationDelta(workerState, cp2)!;
    const { stored: stored2 } = stripPlayerScalars(delta2);
    const afterClear = applySimulationDelta(nextMain, JSON.parse(JSON.stringify(stored2)));

    expect(afterClear.players[playerA.id].residencyCountryId).toBeUndefined();
    expect(afterClear.players[playerA.id].residencySeasons).toBeUndefined();
  });

  it('propagates season.regionalAlternateSquads through worker deltas and JSON storage', () => {
    const workerState = makeMiniCareer('delta-regional-alt-squads');
    const baseState = structuredClone(workerState);
    const playerIds = Object.keys(workerState.players).slice(0, 3);

    const checkpoint = captureStateCheckpoint(workerState);
    currentSeason(workerState).regionalAlternateSquads = {
      'nt:senior:country:kor': playerIds,
    };

    const delta = buildSimulationDelta(workerState, checkpoint)!;
    expect(delta.regionalAlternateSquads).toEqual({
      'nt:senior:country:kor': playerIds,
    });

    const { stored } = stripPlayerScalars(delta);
    const replayed = applySimulationDelta(structuredClone(baseState), JSON.parse(JSON.stringify(stored)));
    expect(currentSeason(replayed).regionalAlternateSquads).toEqual({
      'nt:senior:country:kor': playerIds,
    });
  });

  it('propagates existing players attributes, value, and squad promotions across rollover deltas', () => {
    const workerState = makeMiniCareer('delta-rollover-attrs');
    const baseState = structuredClone(workerState);
    const players = Object.values(workerState.players);
    const senior = players.find((p) => p.squad === 'senior')!;
    const youth = players.find((p) => p.squad !== 'senior')!;
    expect(youth).toBeDefined();

    const checkpoint = captureStateCheckpoint(workerState);
    senior.attributes = { ...senior.attributes, pace: Math.min(99, senior.attributes.pace + 3), shooting: Math.max(1, senior.attributes.shooting - 2) };
    senior.value = senior.value + 5_000_000;
    youth.squad = 'senior';

    const newSeason = makeSeason({ id: 'season:2026-27', year: 2026, currentWeek: 1 });
    const rollover = {
      newSeason,
      countries: workerState.countries,
      competitions: workerState.competitions,
      clubs: workerState.clubs,
      staff: workerState.staff,
      referees: workerState.referees,
    };
    const delta = buildSimulationDelta(workerState, checkpoint, rollover)!;
    const replayBase = structuredClone(baseState);
    const attrsRef = replayBase.players[senior.id].attributes;
    const replayed = applySimulationDelta(replayBase, delta);

    expect(replayed.players[senior.id].attributes).toBe(attrsRef);
    expect(replayed.players[senior.id].attributes).toEqual(senior.attributes);
    expect(replayed.players[senior.id].value).toBe(senior.value);
    expect(replayed.players[youth.id].squad).toBe('senior');
  });

  it('archives the outgoing season when a rollover delta is applied', () => {
    const workerState = makeMiniCareer('delta-rollover-archive');
    const season = currentSeason(workerState);
    const continental = makeCompetition({
      id: 'competition:uefa-champions-league',
      type: 'continental',
      format: 'continental_league_phase',
    });
    workerState.competitions[continental.id] = continental;
    const leagueMatch = makeMatch({
      id: 'match:archive-league',
      events: [{ id: 'event:archive-1', minute: 9, type: 'goal', playerId: 'player:eng-001' }],
    });
    const continentalMatch = makeMatch({
      id: 'match:archive-cont',
      competitionId: continental.id,
      events: [{ id: 'event:archive-2', minute: 11, type: 'goal', playerId: 'player:eng-001' }],
    });
    season.matches[leagueMatch.id] = leagueMatch;
    season.matches[continentalMatch.id] = continentalMatch;
    const baseState = structuredClone(workerState);

    const checkpoint = captureStateCheckpoint(workerState);
    const newSeason = makeSeason({ id: 'season:2026-27', year: 2026, currentWeek: 1 });
    const rollover = {
      newSeason,
      countries: workerState.countries,
      competitions: workerState.competitions,
      clubs: workerState.clubs,
      staff: workerState.staff,
      referees: workerState.referees,
    };
    const delta = buildSimulationDelta(workerState, checkpoint, rollover)!;
    const replayed = applySimulationDelta(baseState, delta);

    const archived = replayed.seasons.find((s) => s.id === season.id)!;
    expect(archived.matches[leagueMatch.id]).toBeUndefined();
    expect(archived.matches[continentalMatch.id].events).toEqual([]);
    expect(archived.matches[continentalMatch.id].playerRatings).toEqual(continentalMatch.playerRatings);
    expect(archived.matches[continentalMatch.id].homeScore).toBe(continentalMatch.homeScore);
    expect(replayed.currentSeasonId).toBe(newSeason.id);
  });

  it('still builds a rollover delta after startNextSeason archives outgoing domestic matches', () => {
    const workerState = makeMiniCareer('delta-rollover-after-archive');
    const season = currentSeason(workerState);
    const leagueMatch = makeMatch({
      id: 'match:rolled-league',
      competitionId: 'competition:mini',
      events: [{ id: 'event:rolled-1', minute: 12, type: 'goal', playerId: 'player:eng-001' }],
    });
    season.matches[leagueMatch.id] = leagueMatch;
    const baseState = structuredClone(workerState);

    // Capture checkpoint before rollover (prevMatchCount = 1), then archive outgoing
    // matches just as startNextSeason() does before buildSimulationDelta() runs.
    const checkpoint = captureStateCheckpoint(workerState);
    archiveSeasonMatches(workerState, season);
    expect(Object.keys(season.matches)).toHaveLength(0);

    const newSeason = makeSeason({ id: 'season:2026-27', year: 2026, currentWeek: 1 });
    const rollover = {
      newSeason,
      countries: workerState.countries,
      competitions: workerState.competitions,
      clubs: workerState.clubs,
      staff: workerState.staff,
      referees: workerState.referees,
    };
    const delta = buildSimulationDelta(workerState, checkpoint, rollover);
    expect(delta).not.toBeNull();
    expect(delta!.newMatches).toEqual({});

    const replayed = applySimulationDelta(baseState, delta!);
    const archived = replayed.seasons.find((s) => s.id === season.id)!;
    expect(archived.matches[leagueMatch.id]).toBeUndefined();
    expect(replayed.currentSeasonId).toBe(newSeason.id);
  });
});
