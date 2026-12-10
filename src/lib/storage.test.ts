import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { buildSimulationDelta, captureStateCheckpoint } from '../sim/delta';
import { makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makePlayer, makeReferee, makeSeason, makeStaff } from '../test/fixtures';
import {
  clearCareer,
  clearWorldCloudMeta,
  deleteCareerDatabase,
  deleteWorld,
  deleteWorldTemplate,
  getActiveWorldId,
  getWorldRecord,
  hasCustomWorldTemplate,
  listSavedWorlds,
  loadCareer,
  loadWorld,
  loadWorldTemplate,
  markWorldCloudSynced,
  saveCareer,
  saveWorld,
  saveWorldTemplate,
  setActiveWorldId,
  setWorldCreatedBy,
  STORAGE_DB_VERSION,
} from './storage';

function career(label: string) {
  const country = makeCountry({ id: 'country:eng' });
  const competition = makeCompetition({ id: 'competition:mini', teamCount: 1, tier: 1, type: 'league' });
  const club = makeClub({ id: 'club:a', competitionId: competition.id, countryId: country.id });
  const player = makePlayer({ id: `player:${label}`, clubId: club.id, nationalityId: country.id, birthCountryId: country.id });
  const season = makeSeason({
    id: 'season:2025-26',
    competitionClubs: { [competition.id]: [club.id] },
    // The factory's default fixture and standings reference clubs and a
    // competition that this mini career does not contain.
    fixtures: [],
    standings: { [competition.id]: [] },
  });
  return makeGameState({
    seed: label,
    countries: { [country.id]: country },
    competitions: { [competition.id]: competition },
    clubs: { [club.id]: club },
    players: { [player.id]: player },
    staff: {},
    referees: {},
    seasons: [season],
    currentSeasonId: season.id,
  });
}

beforeEach(async () => {
  await deleteCareerDatabase();
});

describe('career storage', () => {
  it('round-trips a chunked world through load, cloud metadata and incremental saves', async () => {
    const state = career('chunked');
    const original = Object.values(state.players)[0];
    state.players = Object.fromEntries(Array.from({ length: 501 }, (_, i) => {
      const player = makePlayer({ ...original, id: `player:chunk-${i}` });
      return [player.id, player];
    }));
    await saveWorld('chunked', 'Chunked', state);
    const db = await openDB('gfd', STORAGE_DB_VERSION);
    expect(await db.count('worldChunks')).toBe(2);
    expect(Object.keys((await db.get('worlds', 'chunked')).state.players)).toHaveLength(0);
    db.close();
    expect((await loadWorld('chunked'))?.record.state.players).toEqual(state.players);
    await markWorldCloudSynced('chunked', 1, 1, 'user:chunked');
    expect((await getWorldRecord('chunked'))?.state.players).toEqual(state.players);
    const checkpoint = captureStateCheckpoint(state);
    state.players['player:chunk-0'].fitness = 42;
    state.seasons[0].currentWeek = 2;
    const delta = buildSimulationDelta(state, checkpoint)!;
    await saveWorld('chunked', 'Chunked', state, delta);
    const reloaded = await loadWorld('chunked');
    expect(reloaded?.record.state.players['player:chunk-0'].fitness).toBe(42);
    expect(reloaded?.record.state.seasons[0].currentWeek).toBe(2);
    expect(Object.keys(reloaded!.record.state.players)).toEqual(Object.keys(state.players));
    await deleteWorld('chunked');
    const cleaned = await openDB('gfd', STORAGE_DB_VERSION);
    expect(await cleaned.count('worldChunks')).toBe(0);
    cleaned.close();
  });
  it('round-trips the current career and keeps the previous save as backup', async () => {
    await saveCareer(career('first'));
    await saveCareer(career('second'));
    const loaded = await loadCareer();
    expect(loaded?.career.seed).toBe('second');
    expect(loaded?.restoredFromBackup).toBe(false);
    expect((await loadCareer())?.meta.lastSavedAt).toBeTruthy();
  });

  it('falls back to the backup when the current record is corrupt', async () => {
    await saveCareer(career('first'));
    await saveCareer(career('second'));
    const db = await openDB('gfd', STORAGE_DB_VERSION);
    await db.put('career', { corrupt: true } as never, 'current');
    db.close();
    const loaded = await loadCareer();
    expect(loaded?.career.seed).toBe('first');
    expect(loaded?.restoredFromBackup).toBe(true);
  });

  it('clears both records', async () => {
    await saveCareer(career('first'));
    await clearCareer();
    expect(await loadCareer()).toBeNull();
  });

  it('supports multi-world persistence: saving, listing, loading, deleting, and active pointers', async () => {
    const summary1 = await saveWorld('world-1', 'Premier League', career('alpha'));
    expect(summary1.id).toBe('world-1');
    expect(summary1.name).toBe('Premier League');

    await saveWorld('world-2', 'La Liga Glory', career('beta'));

    const list = await listSavedWorlds();
    expect(list).toHaveLength(2);
    expect(list.map((w) => w.id)).toContain('world-1');
    expect(list.map((w) => w.id)).toContain('world-2');

    const loaded1 = await loadWorld('world-1');
    expect(loaded1?.record.state.seed).toBe('alpha');
    expect(loaded1?.record.name).toBe('Premier League');

    await setActiveWorldId('world-2');
    expect(await getActiveWorldId()).toBe('world-2');

    await deleteWorld('world-2');
    expect(await loadWorld('world-2')).toBeNull();
    expect(await getActiveWorldId()).toBeNull();
    const listAfter = await listSavedWorlds();
    expect(listAfter).toHaveLength(1);
    expect(listAfter[0].id).toBe('world-1');
  });

  it('saves worlds without rewriting the legacy single-career stores', async () => {
    await saveWorld('world-fast', 'Fast World', career('fast-seed'));

    const db = await openDB('gfd', STORAGE_DB_VERSION);
    expect(await db.get('career', 'current')).toBeUndefined();
    expect(await db.get('backup', 'previous')).toBeUndefined();
    db.close();
  });

  it('migrates legacy single career into saved worlds store', async () => {
    await saveCareer(career('legacy-seed'));
    const list = await listSavedWorlds();
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0].seed).toBe('legacy-seed');
  });

  it('smoothly upgrades legacy v1 database lacking worlds and active stores', async () => {
    // 1. Manually simulate an existing v1 database with only career/backup/meta
    const v1Db = await openDB('gfd', 1, {
      upgrade(db) {
        db.createObjectStore('career');
        db.createObjectStore('backup');
        db.createObjectStore('meta');
      },
    });
    v1Db.close();

    // 2. Now open with the storage system
    const summary = await saveWorld('upgraded-world', 'Upgraded Career', career('upgraded-seed'));
    expect(summary.id).toBe('upgraded-world');

    const list = await listSavedWorlds();
    expect(list.some((w) => w.id === 'upgraded-world')).toBe(true);
  });

  it('recovers and creates missing stores if database already exists at version 3 without them', async () => {
    const v3Db = await openDB('gfd', 3, {
      upgrade(db) {
        db.createObjectStore('career');
        db.createObjectStore('backup');
        db.createObjectStore('meta');
      },
    });
    v3Db.close();

    const summary = await saveWorld('rescued-world', 'Rescued Career', career('rescued-seed'));
    expect(summary.id).toBe('rescued-world');
    const list = await listSavedWorlds();
    expect(list.some((w) => w.id === 'rescued-world')).toBe(true);
  });

  it('recovers and creates missing stores if database already exists at version 4 without them', async () => {
    const v4Db = await openDB('gfd', 4, {
      upgrade(db) {
        db.createObjectStore('career');
        db.createObjectStore('backup');
        db.createObjectStore('meta');
      },
    });
    v4Db.close();

    const summary = await saveWorld('rescued-v4-world', 'Rescued V4 Career', career('rescued-v4-seed'));
    expect(summary.id).toBe('rescued-v4-world');
    const list = await listSavedWorlds();
    expect(list.some((w) => w.id === 'rescued-v4-world')).toBe(true);
  });

  it('normalizes legacy abbreviated names when loading a saved world', async () => {
    const state = career('legacy-names');
    const player = Object.values(state.players)[0];
    player.displayName = 'S. Green';

    await saveWorld('world-legacy-names', 'Legacy Names', state);
    const loaded = await loadWorld('world-legacy-names');

    expect(loaded?.record.state.players[player.id].displayName).toBe('Sam Green');
  });

  it('preserves edited logos and names on seeded clubs and competitions across save and reload', async () => {
    const country = makeCountry({ id: 'country:eng' });
    const competition = makeCompetition({
      id: 'competition:eng-premier-league',
      name: 'Custom Premier League',
      logo: 'data:image/png;base64,custom-comp-logo',
      teamCount: 1,
      tier: 1,
      type: 'league',
    });
    const club = makeClub({
      id: 'club:eng-arsenal',
      name: 'Custom Arsenal',
      logo: 'data:image/png;base64,custom-club-logo',
      competitionId: competition.id,
      countryId: country.id,
    });
    const player = makePlayer({
      id: 'player:eng-001',
      clubId: club.id,
      nationalityId: country.id,
      birthCountryId: country.id,
    });
    const season = makeSeason({
      id: 'season:2025-26',
      competitionClubs: { [competition.id]: [club.id] },
      fixtures: [],
      standings: { [competition.id]: [] },
    });
    const state = makeGameState({
      seed: 'logo-persist',
      countries: { [country.id]: country },
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      players: { [player.id]: player },
      staff: {},
      referees: {},
      seasons: [season],
      currentSeasonId: season.id,
    });

    await saveWorld('world-logos', 'Logo World', state);
    const loaded = await loadWorld('world-logos');

    expect(loaded?.record.state.clubs[club.id].logo).toBe('data:image/png;base64,custom-club-logo');
    expect(loaded?.record.state.clubs[club.id].name).toBe('Custom Arsenal');
    expect(loaded?.record.state.competitions[competition.id].logo).toBe('data:image/png;base64,custom-comp-logo');
    expect(loaded?.record.state.competitions[competition.id].name).toBe('Custom Premier League');
  });

  it('refreshes stale built-in /assets/ logo paths on load without touching custom logos', async () => {
    const country = makeCountry({ id: 'country:eng' });
    const competition = makeCompetition({
      id: 'competition:eng-premier-league',
      name: 'Premier League',
      logo: '/assets/competitions/eng-premier-league.png',
      teamCount: 1,
      tier: 1,
      type: 'league',
    });
    const club = makeClub({
      id: 'club:ned-ajax',
      name: 'AFC Ajax',
      logo: '/assets/clubs/ned-ajax.png',
      competitionId: competition.id,
      countryId: country.id,
    });
    const player = makePlayer({
      id: 'player:refresh-1',
      clubId: club.id,
      nationalityId: country.id,
      birthCountryId: country.id,
    });
    const season = makeSeason({
      id: 'season:2025-26',
      competitionClubs: { [competition.id]: [club.id] },
      fixtures: [],
      standings: { [competition.id]: [] },
    });
    const state = makeGameState({
      seed: 'logo-refresh',
      countries: { [country.id]: country },
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
      players: { [player.id]: player },
      staff: {},
      referees: {},
      seasons: [season],
      currentSeasonId: season.id,
    });

    await saveWorld('world-logo-refresh', 'Logo Refresh World', state);
    const loaded = await loadWorld('world-logo-refresh');

    expect(loaded?.record.state.competitions[competition.id].logo).toBe('/assets/competitions/eng-premier-league.svg');
    expect(loaded?.record.state.clubs[club.id].logo).toBe('/assets/clubs/ned-ajax.svg');
  });

  it('deletes the only saved world after loading it without resurrecting legacy-world', async () => {
    await saveWorld('only-world', 'Solo World', career('solo-seed'));
    const loaded = await loadWorld('only-world');
    expect(loaded?.record.id).toBe('only-world');

    await deleteWorld('only-world');

    expect(await listSavedWorlds()).toEqual([]);
    expect(await getActiveWorldId()).toBeNull();
    expect(await loadCareer()).toBeNull();
  });

  it('deletes the only saved world even when legacy career and backup records already exist', async () => {
    await saveCareer(career('old-backup'));
    await saveCareer(career('old-current'));
    await saveWorld('world-only', 'Only World', career('only-seed'));

    await deleteWorld('world-only');

    expect(await listSavedWorlds()).toEqual([]);
    expect(await getActiveWorldId()).toBeNull();
    expect(await loadCareer()).toBeNull();
  });

  it('does not write legacy career or backup stores when loading a saved world', async () => {
    await saveWorld('world-clean-load', 'Clean Load', career('clean-seed'));
    await loadWorld('world-clean-load');

    const db = await openDB('gfd', STORAGE_DB_VERSION);
    try {
      expect(await db.get('career', 'current')).toBeUndefined();
      expect(await db.get('backup', 'previous')).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('stores lightweight summaries separately and backfills from v4 worlds store on upgrade', async () => {
    const state = career('v4-seed');
    const v4Db = await openDB('gfd', 4, {
      upgrade(db) {
        db.createObjectStore('career');
        db.createObjectStore('backup');
        db.createObjectStore('meta');
        db.createObjectStore('worlds');
        db.createObjectStore('active');
      },
    });
    try {
      await v4Db.put(
        'worlds',
        {
          id: 'v4-world',
          name: 'V4 World',
          seed: 'v4-seed',
          updatedAt: '2026-11-12T12:00:00.000Z',
          seasonYear: 2025,
          currentWeek: 1,
          clubCount: 1,
          state,
        },
        'v4-world',
      );
      await v4Db.put('active', 'v4-world', 'currentId');
    } finally {
      v4Db.close();
    }

    const list = await listSavedWorlds();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'v4-world', name: 'V4 World', seed: 'v4-seed' });
    expect(await getActiveWorldId()).toBe('v4-world');

    const db = await openDB('gfd', STORAGE_DB_VERSION);
    try {
      expect(await db.get('worldSummaries', 'v4-world')).toMatchObject({ id: 'v4-world', name: 'V4 World' });
    } finally {
      db.close();
    }
  });

  it('round-trips and deletes the global world template', async () => {
    expect(await loadWorldTemplate()).toBeNull();
    expect(await hasCustomWorldTemplate()).toBe(false);

    const country = makeCountry({ id: 'country:eng' });
    const competition = makeCompetition({ id: 'competition:eng-premier-league', teamCount: 1, tier: 1, type: 'league' });
    const club = makeClub({ id: 'club:eng-arsenal', name: 'Global Arsenal', competitionId: competition.id, countryId: country.id });

    await saveWorldTemplate({
      schemaVersion: 1,
      updatedAt: '2026-11-20T00:00:00.000Z',
      countries: { [country.id]: country },
      competitions: { [competition.id]: competition },
      clubs: { [club.id]: club },
    });

    expect(await hasCustomWorldTemplate()).toBe(true);
    const loaded = await loadWorldTemplate();
    expect(loaded?.clubs[club.id].name).toBe('Global Arsenal');
    expect(loaded?.competitions[competition.id].id).toBe(competition.id);

    await deleteWorldTemplate();
    expect(await hasCustomWorldTemplate()).toBe(false);
    expect(await loadWorldTemplate()).toBeNull();
  });

  it('persists weekly deltas incrementally without rewriting the base worlds record and reconstructs exact state on load', async () => {
    const country = makeCountry({ id: 'country:eng' });
    const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1, type: 'league' });
    const clubA = makeClub({ id: 'club:a', competitionId: competition.id, countryId: country.id });
    const clubB = makeClub({ id: 'club:b', competitionId: competition.id, countryId: country.id });
    const playersA = Array.from({ length: 11 }, (_, i) => makePlayer({
      id: `player:a-${i + 1}`,
      clubId: clubA.id,
      nationalityId: country.id,
      birthCountryId: country.id,
      fitness: 95,
    }));
    const playersB = Array.from({ length: 11 }, (_, i) => makePlayer({
      id: `player:b-${i + 1}`,
      clubId: clubB.id,
      nationalityId: country.id,
      birthCountryId: country.id,
      fitness: 92,
    }));
    const playerA = playersA[0];
    const playerB = playersB[0];
    const staffA = makeStaff({ id: 'staff:a-1', clubId: clubA.id, nationalityId: country.id });
    const staffB = makeStaff({ id: 'staff:b-1', clubId: clubB.id, nationalityId: country.id });
    const ref = makeReferee({ id: 'referee:1', nationalityId: country.id });
    const fix1 = makeFixture({
      id: 'fixture:1',
      seasonId: 'season:2025-26',
      competitionId: competition.id,
      week: 1,
      homeClubId: clubA.id,
      awayClubId: clubB.id,
    });
    const fix2 = makeFixture({
      id: 'fixture:2',
      seasonId: 'season:2025-26',
      competitionId: competition.id,
      week: 2,
      homeClubId: clubB.id,
      awayClubId: clubA.id,
    });
    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      currentWeek: 1,
      competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
      fixtures: [fix1, fix2],
      standings: { [competition.id]: [] },
      matches: {},
    });
    const state = makeGameState({
      seed: 'inc-seed',
      countries: { [country.id]: country },
      competitions: { [competition.id]: competition },
      clubs: { [clubA.id]: clubA, [clubB.id]: clubB },
      players: Object.fromEntries([...playersA, ...playersB].map((p) => [p.id, p])),
      staff: { [staffA.id]: staffA, [staffB.id]: staffB },
      referees: { [ref.id]: ref },
      seasons: [season],
      currentSeasonId: season.id,
    });

    // Initial full save (Week 1)
    await saveWorld('world-inc', 'Incremental World', state);

    // Week 1 -> 2 incremental save with match, fixture update, player stats & injury
    const cp1 = captureStateCheckpoint(state);
    const match1 = makeMatch({
      id: 'match:1',
      fixtureId: fix1.id,
      competitionId: competition.id,
      week: 1,
      homeClubId: clubA.id,
      awayClubId: clubB.id,
      homeScore: 2,
      awayScore: 0,
      homeLineup: { formation: '4-3-3', starters: playersA.map((p) => p.id), bench: [], captainId: playerA.id },
      awayLineup: { formation: '4-3-3', starters: playersB.map((p) => p.id), bench: [], captainId: playerB.id },
      homeCoachId: staffA.id,
      awayCoachId: staffB.id,
      refereeId: ref.id,
      playerRatings: { [playerA.id]: 8.1, [playerB.id]: 6.3 },
    });
    state.seasons[0].matches[match1.id] = match1;
    state.seasons[0].fixtures[0].status = 'completed';
    state.seasons[0].fixtures[0].homeScore = 2;
    state.seasons[0].fixtures[0].awayScore = 0;
    state.seasons[0].fixtures[0].matchId = match1.id;
    state.seasons[0].currentWeek = 2;
    state.players[playerA.id].fitness = 77;
    state.players[playerA.id].seasonStats.goals = 2;
    state.players[playerB.id].injury = { type: 'Hamstring', weeksOut: 3, occurredWeek: 1 };
    state.players[playerB.id].injuryHistory = [{ type: 'Hamstring', weeksOut: 3, occurredWeek: 1 }];
    state.referees[ref.id].matches = 1;
    const delta1 = buildSimulationDelta(state, cp1)!;

    await saveWorld('world-inc', 'Incremental World', state, delta1);

    // Week 2 -> 3 incremental save
    const cp2 = captureStateCheckpoint(state);
    state.seasons[0].currentWeek = 3;
    state.players[playerA.id].fitness = 85;
    state.players[playerA.id].seasonStats.goals = 3;
    state.players[playerB.id].injury = { type: 'Hamstring', weeksOut: 2, occurredWeek: 1 };
    const delta2 = buildSimulationDelta(state, cp2)!;

    await saveWorld('world-inc', 'Incremental World', state, delta2);

    // Base worlds record was NOT rewritten (still Week 1), while summary is Week 3
    const db = await openDB('gfd', STORAGE_DB_VERSION);
    try {
      const baseRecord = await db.get('worlds', 'world-inc');
      expect(baseRecord.currentWeek).toBe(1);
      const summary = await db.get('worldSummaries', 'world-inc');
      expect(summary.currentWeek).toBe(3);
    } finally {
      db.close();
    }

    // Loading reconstructs exact Week 3 state (including match & fixture & player scalars)
    const loaded = await loadWorld('world-inc');
    expect(loaded).not.toBeNull();
    expect(loaded!.record.currentWeek).toBe(3);
    expect(loaded!.record.state.seasons[0].currentWeek).toBe(3);
    expect(loaded!.record.state.seasons[0].matches['match:1']).toEqual(match1);
    expect(loaded!.record.state.seasons[0].fixtures[0].status).toBe('completed');
    expect(loaded!.record.state.players[playerA.id].fitness).toBe(85);
    expect(loaded!.record.state.players[playerA.id].seasonStats.goals).toBe(3);
    expect(loaded!.record.state.players[playerB.id].injury).toEqual({ type: 'Hamstring', weeksOut: 2, occurredWeek: 1 });
    expect(loaded!.record.state.referees[ref.id].matches).toBe(1);

    // Full save compacts and clears deltas
    await saveWorld('world-inc', 'Incremental World', loaded!.record.state);
    const dbCompacted = await openDB('gfd', STORAGE_DB_VERSION);
    try {
      expect((await dbCompacted.get('worlds', 'world-inc')).currentWeek).toBe(3);
      expect(await dbCompacted.count('worldDeltas')).toBe(0);
    } finally {
      dbCompacted.close();
    }

    // Deleting world cleans up delta & scalar stores too
    await deleteWorld('world-inc');
    const dbAfter = await openDB('gfd', STORAGE_DB_VERSION);
    try {
      expect(await dbAfter.count('worldDeltas')).toBe(0);
      expect(await dbAfter.count('worldPlayerScalars')).toBe(0);
    } finally {
      dbAfter.close();
    }
  });
});

describe('world revision and cloud metadata', () => {
  it('increments localRevision on each save and preserves cloud fields', async () => {
    const first = await saveWorld('rev-world', 'Revision World', career('rev-1'));
    expect(first.localRevision).toBe(1);

    expect(await markWorldCloudSynced('rev-world', 7, 1, 'user-a')).toBe(true);
    await setWorldCreatedBy('rev-world', 'creator-a');

    const second = await saveWorld('rev-world', 'Revision World', career('rev-2'));
    expect(second.localRevision).toBe(2);

    const record = await getWorldRecord('rev-world');
    expect(record?.localRevision).toBe(2);
    expect(record?.cloudRevision).toBe(7);
    expect(record?.cloudSyncedLocalRevision).toBe(1);
    expect(record?.cloudUserId).toBe('user-a');
    expect(record?.createdByUserId).toBe('creator-a');
    expect(record?.state.seed).toBe('rev-2');
  });

  it('leaves the active pointer untouched with activate: false', async () => {
    await saveWorld('active-one', 'One', career('active-one'));
    await saveWorld('active-two', 'Two', career('active-two'), { activate: false });
    expect(await getActiveWorldId()).toBe('active-one');

    await saveWorld('active-two', 'Two', career('active-two'));
    expect(await getActiveWorldId()).toBe('active-two');
  });

  it('treats a legacy record without metadata as revision 0', async () => {
    const db = await openDB('gfd', STORAGE_DB_VERSION, {
      upgrade(upgradeDb) {
        for (const store of ['career', 'backup', 'meta', 'worlds', 'active']) {
          upgradeDb.createObjectStore(store);
        }
      },
    });
    await db.put('worlds', {
      id: 'legacy-rev',
      name: 'Legacy',
      seed: 'legacy',
      updatedAt: '2020-01-01T00:00:00.000Z',
      seasonYear: 2025,
      currentWeek: 1,
      clubCount: 1,
      state: career('legacy'),
    }, 'legacy-rev');
    db.close();

    const summary = await saveWorld('legacy-rev', 'Legacy', career('legacy-new'));
    expect(summary.localRevision).toBe(1);
    expect(await getWorldRecord('legacy-rev')).toMatchObject({ localRevision: 1 });
  });

  it('exposes metadata in listSavedWorlds', async () => {
    await saveWorld('listed', 'Listed', career('listed'));
    await markWorldCloudSynced('listed', 3, 1, 'user-b');
    await setWorldCreatedBy('listed', 'creator-b');

    const listed = (await listSavedWorlds()).find((w) => w.id === 'listed');
    expect(listed?.localRevision).toBe(1);
    expect(listed?.cloudRevision).toBe(3);
    expect(listed?.cloudSyncedLocalRevision).toBe(1);
    expect(listed?.cloudUserId).toBe('user-b');
    expect(listed?.createdByUserId).toBe('creator-b');
  });

  it('marks synced only for the current local revision', async () => {
    await saveWorld('sync-world', 'Sync', career('sync'));

    expect(await markWorldCloudSynced('sync-world', 4, 1, 'user-c')).toBe(true);
    expect(await markWorldCloudSynced('missing-world', 4, 1, 'user-c')).toBe(false);
    expect(await markWorldCloudSynced('sync-world', 5, 0, 'user-d')).toBe(false);

    const record = await getWorldRecord('sync-world');
    expect(record?.cloudRevision).toBe(5);
    expect(record?.cloudUserId).toBe('user-d');
    expect(record?.cloudSyncedLocalRevision).toBe(1);
  });

  it('keeps cloudSyncedLocalRevision unset when a stale upload fails', async () => {
    await saveWorld('stale-world', 'Stale', career('stale'));

    expect(await markWorldCloudSynced('stale-world', 9, 0, 'user-e')).toBe(false);
    expect((await getWorldRecord('stale-world'))?.cloudSyncedLocalRevision).toBeUndefined();
  });

  it('clears cloud fields but keeps local state, revision, and creator', async () => {
    await saveWorld('clear-world', 'Clear', career('clear'));
    await markWorldCloudSynced('clear-world', 6, 1, 'user-f');
    await setWorldCreatedBy('clear-world', 'creator-f');

    await clearWorldCloudMeta('clear-world');

    const record = await getWorldRecord('clear-world');
    expect(record?.state.seed).toBe('clear');
    expect(record?.localRevision).toBe(1);
    expect(record?.cloudRevision).toBeUndefined();
    expect(record?.cloudSyncedLocalRevision).toBeUndefined();
    expect(record?.cloudUserId).toBeUndefined();
    expect(record?.createdByUserId).toBe('creator-f');
  });

  it('reads a record without changing the active pointer', async () => {
    await saveWorld('read-one', 'Read One', career('read-one'));
    await setActiveWorldId('read-one');

    expect(await getWorldRecord('missing-record')).toBeNull();
    expect((await getWorldRecord('read-one'))?.id).toBe('read-one');
    expect(await getActiveWorldId()).toBe('read-one');
  });

  it('deletes only the named world', async () => {
    await saveWorld('keep-world', 'Keep', career('keep'));
    await saveWorld('remove-world', 'Remove', career('remove'));
    await setActiveWorldId('keep-world');

    await deleteWorld('remove-world');

    expect(await getWorldRecord('remove-world')).toBeNull();
    expect(await getWorldRecord('keep-world')).not.toBeNull();
    expect(await getActiveWorldId()).toBe('keep-world');
  });

  it('replays incremental deltas in getWorldRecord and preserves advanced revision in markWorldCloudSynced', async () => {
    const state = career('inc-cloud');
    await saveWorld('inc-cloud', 'Inc Cloud', state);

    const cp = captureStateCheckpoint(state);
    state.seasons[0].currentWeek = 2;
    const player = Object.values(state.players)[0];
    player.fitness = 77;
    const delta = buildSimulationDelta(state, cp)!;
    const savedSummary = await saveWorld('inc-cloud', 'Inc Cloud', state, delta);
    expect(savedSummary.localRevision).toBe(2);
    expect(savedSummary.currentWeek).toBe(2);

    const record = await getWorldRecord('inc-cloud');
    expect(record?.currentWeek).toBe(2);
    expect(record?.localRevision).toBe(2);
    expect(record?.state.seasons[0].currentWeek).toBe(2);
    expect(record?.state.players[player.id].fitness).toBe(77);

    const synced = await markWorldCloudSynced('inc-cloud', 1, 2, 'user-inc');
    expect(synced).toBe(true);

    const listed = (await listSavedWorlds()).find((w) => w.id === 'inc-cloud');
    expect(listed?.currentWeek).toBe(2);
    expect(listed?.localRevision).toBe(2);
    expect(listed?.cloudSyncedLocalRevision).toBe(2);
    expect(listed?.cloudRevision).toBe(1);
  });

  it('compacts worldDeltas when saving a rollover delta', async () => {
    const state = career('rollover-compact');
    await saveWorld('rollover-compact', 'Rollover Compact', state);

    const cp1 = captureStateCheckpoint(state);
    state.seasons[0].currentWeek = 2;
    const delta1 = buildSimulationDelta(state, cp1)!;
    await saveWorld('rollover-compact', 'Rollover Compact', state, delta1);

    const cp2 = captureStateCheckpoint(state);
    const newSeason = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      currentWeek: 1,
      competitionClubs: state.seasons[0].competitionClubs,
    });
    const rolloverDelta = buildSimulationDelta(state, cp2, {
      newSeason,
      countries: state.countries,
      competitions: state.competitions,
      clubs: state.clubs,
      staff: state.staff,
      referees: state.referees,
    })!;
    state.seasons.push(newSeason);
    state.currentSeasonId = newSeason.id;
    await saveWorld('rollover-compact', 'Rollover Compact', state, rolloverDelta);

    const db = await openDB('gfd', STORAGE_DB_VERSION);
    try {
      const remainingDeltas = await db.getAll('worldDeltas');
      expect(remainingDeltas).toHaveLength(0);
    } finally {
      db.close();
    }
  });

  it('reloads a rolled-over world whose past season domestic matches were archived', async () => {
    const state = career('archived-reload');
    const season1 = state.seasons[0];
    const compId = Object.keys(state.competitions)[0];
    const clubA = Object.keys(state.clubs)[0];
    const clubB = 'club:b';
    state.clubs[clubB] = makeClub({ id: clubB, competitionId: compId, countryId: 'country:eng' });
    state.competitions[compId].teamCount = 2;
    season1.competitionClubs[compId] = [clubA, clubB];
    const refId = Object.keys(state.referees)[0];
    const staffIds = Object.keys(state.staff);
    const playerIds = Object.keys(state.players);
    const fixture1 = makeFixture({
      id: 'fixture:archived-s1',
      seasonId: season1.id,
      competitionId: compId,
      homeClubId: clubA,
      awayClubId: clubB,
      status: 'completed',
      homeScore: 2,
      awayScore: 1,
      matchId: 'match:archived-s1',
    });
    const match1 = makeMatch({
      id: 'match:archived-s1',
      fixtureId: fixture1.id,
      competitionId: compId,
      homeClubId: clubA,
      awayClubId: clubB,
      homeCoachId: staffIds[0],
      awayCoachId: staffIds[1] ?? staffIds[0],
      refereeId: refId,
      homeLineup: { formation: '4-3-3', starters: playerIds.slice(0, 1), bench: [], captainId: playerIds[0] },
      awayLineup: { formation: '4-3-3', starters: playerIds.slice(0, 1), bench: [], captainId: playerIds[0] },
      playerRatings: { [playerIds[0]]: 7.2 },
      events: [],
    });
    season1.fixtures.push(fixture1);
    season1.matches[match1.id] = match1;
    await saveWorld('archived-reload', 'Archived Reload', state);

    const newSeason = makeSeason({
      id: 'season:2026-27',
      year: 2026,
      currentWeek: 1,
      competitionClubs: season1.competitionClubs,
      fixtures: [],
      matches: {},
      standings: { [compId]: [] },
    });
    state.seasons.push(newSeason);
    state.currentSeasonId = newSeason.id;
    await saveWorld('archived-reload', 'Archived Reload', state);

    const loaded = await loadWorld('archived-reload');
    expect(loaded).not.toBeNull();
    expect(loaded!.record.state.currentSeasonId).toBe(newSeason.id);
    expect(loaded!.record.state.seasons[0].matches[match1.id]).toBeUndefined();
    expect(loaded!.record.state.seasons[0].fixtures[0].matchId).toBeNull();

    const record = await getWorldRecord('archived-reload');
    expect(record?.state.seasons[0].matches[match1.id]).toBeUndefined();
  });
});
