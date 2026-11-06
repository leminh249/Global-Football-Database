import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason } from '../test/fixtures';
import { clearCareer, deleteCareerDatabase, loadCareer, saveCareer } from './storage';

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
    const db = await openDB('gfd', 1);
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
});
