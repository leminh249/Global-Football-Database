import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../test/fixtures';
import { clearCareer, deleteCareerDatabase, deleteWorld, getActiveWorldId, listSavedWorlds, loadCareer, loadWorld, saveCareer, saveWorld, setActiveWorldId, STORAGE_DB_VERSION } from './storage';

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
});
