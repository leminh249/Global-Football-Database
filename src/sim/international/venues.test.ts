import { describe, expect, it } from 'vitest';
import { gameStateSchema } from '../../domain/schema';
import type { Club, Country, NationalTeam } from '../../domain/types';
import { makeClub, makeCountry, makeGameState } from '../../test/fixtures';
import { createRng } from '../rng';
import { deriveCountryVenues, deriveNationalTeamVenue, pickFixtureVenue, pickVenueHost } from './venues';

function nationalTeam(overrides: Partial<NationalTeam> = {}): NationalTeam {
  return {
    id: 'nt:senior:country:test',
    countryId: 'country:test',
    tier: 'senior',
    active: true,
    fifaPoints: 1500,
    fifaRank: 50,
    previousFifaRank: 50,
    strengthTier: 'average',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
    ...overrides,
  };
}

describe('sim/international/venues', () => {
  it("derives the stadium from the country's largest club", () => {
    const small = makeClub({ id: 'club:small', countryId: 'country:test', stadium: 'Small Park', city: 'Smalltown', capacity: 10_000 });
    const large = makeClub({ id: 'club:large', countryId: 'country:test', stadium: 'Grand Arena', city: 'Capital', capacity: 60_000 });
    const state = makeGameState({ clubs: { [small.id]: small, [large.id]: large } });

    expect(deriveNationalTeamVenue(state, 'country:test')).toEqual({ stadium: 'Grand Arena', city: 'Capital' });
  });

  it('falls back to a national stadium when the country has no clubs', () => {
    const country: Country = { ...makeCountry({ id: 'country:test' }), name: 'Testland' };
    const state = makeGameState({ countries: { [country.id]: country }, clubs: {} });

    expect(deriveNationalTeamVenue(state, 'country:test')).toEqual({
      stadium: 'Testland National Stadium',
      city: 'Testland',
    });
  });

  it('parses a legacy national team without venue fields', () => {
    const country = makeCountry({ id: 'country:test' });
    const club: Club = makeClub({ countryId: country.id });
    const state = makeGameState({
      countries: { [country.id]: country },
      clubs: { [club.id]: club },
      nationalTeams: { [nationalTeam().id]: nationalTeam() },
    });

    expect(gameStateSchema.safeParse(state).success).toBe(true);
  });
});

describe('sim/international/venues pickVenueHost', () => {
  it('prefers a host that is playing in the fixture', () => {
    expect(pickVenueHost(['nt:a', 'nt:b', 'nt:c'], 'nt:x', 'nt:b', createRng('venue-1')))
      .toBe('nt:b');
  });

  it('picks one of the hosts when neither side is hosting', () => {
    const hosts = ['nt:a', 'nt:b', 'nt:c'];
    const host = pickVenueHost(hosts, 'nt:x', 'nt:y', createRng('venue-2'));
    expect(hosts).toContain(host);
  });

  it('returns null when there are no hosts', () => {
    expect(pickVenueHost([], 'nt:x', 'nt:y', createRng('venue-3'))).toBeNull();
  });
});

describe('sim/international/venues multi-stadium selection', () => {
  it('derives distinct stadiums sorted by club capacity descending up to the limit', () => {
    const c1 = makeClub({ id: 'club:1', countryId: 'country:test', stadium: 'Mega Bowl', city: 'Capital', capacity: 80_000 });
    const c2 = makeClub({ id: 'club:2', countryId: 'country:test', stadium: 'City Arena', city: 'Metro', capacity: 55_000 });
    const c3 = makeClub({ id: 'club:3', countryId: 'country:test', stadium: 'Mega Bowl', city: 'Capital', capacity: 45_000 });
    const c4 = makeClub({ id: 'club:4', countryId: 'country:test', stadium: 'Port Field', city: 'Harbor', capacity: 30_000 });
    const state = makeGameState({
      clubs: { [c1.id]: c1, [c2.id]: c2, [c3.id]: c3, [c4.id]: c4 },
    });

    expect(deriveCountryVenues(state, 'country:test', 2)).toEqual([
      { stadium: 'Mega Bowl', city: 'Capital' },
      { stadium: 'City Arena', city: 'Metro' },
    ]);
    expect(deriveCountryVenues(state, 'country:test')).toEqual([
      { stadium: 'Mega Bowl', city: 'Capital' },
      { stadium: 'City Arena', city: 'Metro' },
      { stadium: 'Port Field', city: 'Harbor' },
    ]);
  });

  it('falls back cleanly when a host country has 0 or 1 clubs', () => {
    const country: Country = { ...makeCountry({ id: 'country:tiny' }), name: 'Tinyland' };
    const emptyState = makeGameState({ countries: { [country.id]: country }, clubs: {} });
    expect(deriveCountryVenues(emptyState, 'country:tiny')).toEqual([
      { stadium: 'Tinyland National Stadium', city: 'Tinyland' },
    ]);

    const onlyClub = makeClub({ id: 'club:only', countryId: 'country:tiny', stadium: 'Island Park', city: 'Atoll', capacity: 5_000 });
    const singleState = makeGameState({
      countries: { [country.id]: country },
      clubs: { [onlyClub.id]: onlyClub },
    });
    expect(deriveCountryVenues(singleState, 'country:tiny')).toEqual([
      { stadium: 'Island Park', city: 'Atoll' },
    ]);
  });

  it('picks multiple distinct stadiums across fixtures for a multi-club host', () => {
    const clubs = [
      makeClub({ id: 'club:1', countryId: 'country:test', stadium: 'Stadium One', city: 'City A', capacity: 70_000 }),
      makeClub({ id: 'club:2', countryId: 'country:test', stadium: 'Stadium Two', city: 'City B', capacity: 60_000 }),
      makeClub({ id: 'club:3', countryId: 'country:test', stadium: 'Stadium Three', city: 'City C', capacity: 50_000 }),
      makeClub({ id: 'club:4', countryId: 'country:test', stadium: 'Stadium Four', city: 'City D', capacity: 40_000 }),
    ];
    const host = nationalTeam({ id: 'nt:senior:country:test', countryId: 'country:test' });
    const state = makeGameState({
      clubs: Object.fromEntries(clubs.map((c) => [c.id, c])),
      nationalTeams: { [host.id]: host },
    });

    expect(pickFixtureVenue(state, [], 'nt:x', 'nt:y', createRng('empty'))).toBeNull();

    const stadiums = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const picked = pickFixtureVenue(state, [host.id], 'nt:x', host.id, createRng(`fix-${i}`));
      expect(picked?.venueHostId).toBe(host.id);
      if (picked) stadiums.add(picked.venueStadium);
    }
    expect(stadiums.size).toBeGreaterThan(1);
  });
});
