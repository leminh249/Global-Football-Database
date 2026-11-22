import { describe, expect, it } from 'vitest';
import { gameStateSchema } from '../../domain/schema';
import type { Club, Country, NationalTeam } from '../../domain/types';
import { makeClub, makeCountry, makeGameState } from '../../test/fixtures';
import { createRng } from '../rng';
import { deriveNationalTeamVenue, pickVenueHost } from './venues';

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
