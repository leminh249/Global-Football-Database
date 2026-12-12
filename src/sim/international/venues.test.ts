import { describe, expect, it } from 'vitest';
import { gameStateSchema } from '../../domain/schema';
import type { Club, Country, NationalTeam } from '../../domain/types';
import { makeClub, makeCountry, makeGameState } from '../../test/fixtures';
import { loadClubs, loadCountries } from '../../data/seedData';
import { createRng } from '../rng';
import {
  deriveCountryVenues,
  deriveNationalTeamVenue,
  getCountryStadiumPool,
  pickFixtureVenue,
  pickVenueHost,
  selectTournamentVenuePool,
} from './venues';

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

describe('sim/international/venues merged major stadiums & stage-aware allocation', () => {
  it('merges club and major stadiums, deduplicates accents/aliases, and prefers live higher capacities', () => {
    const oldTrafford = makeClub({
      id: 'club:mu',
      countryId: 'country:eng',
      stadium: 'Old Trafford',
      city: 'Manchester',
      capacity: 74_310,
    });
    const maracanaClub = makeClub({
      id: 'club:fla',
      countryId: 'country:bra',
      stadium: 'Maracana',
      city: 'Rio de Janeiro',
      capacity: 78_000,
    });
    const meazzaClub = makeClub({
      id: 'club:inter',
      countryId: 'country:ita',
      stadium: 'Giuseppe Meazza',
      city: 'Milan',
      capacity: 75_000,
    });
    const expandedWembleyClub = makeClub({
      id: 'club:wembley-edit',
      countryId: 'country:eng',
      stadium: 'Wembley Stadium',
      city: 'London',
      capacity: 95_000,
    });

    const state = makeGameState({
      clubs: {
        [oldTrafford.id]: oldTrafford,
        [maracanaClub.id]: maracanaClub,
        [meazzaClub.id]: meazzaClub,
      },
    });

    const engPool = getCountryStadiumPool(state, 'country:eng');
    expect(engPool[0]).toMatchObject({ stadium: 'Wembley Stadium', capacity: 90_000 });
    expect(deriveNationalTeamVenue(state, 'country:eng')).toEqual({
      stadium: 'Wembley Stadium',
      city: 'London',
    });

    const braPool = getCountryStadiumPool(state, 'country:bra');
    const maracanas = braPool.filter((v) => v.stadium.toLowerCase().includes('maracan'));
    expect(maracanas).toHaveLength(1);
    expect(maracanas[0].capacity).toBe(78_838);

    const itaPool = getCountryStadiumPool(state, 'country:ita');
    const milanSanSiros = itaPool.filter(
      (v) => v.stadium.toLowerCase().includes('meazza') || v.stadium.toLowerCase().includes('san siro'),
    );
    expect(milanSanSiros).toHaveLength(1);
    expect(milanSanSiros[0].capacity).toBe(75_817);

    // World Editor override: higher live club capacity beats seed capacity
    const editedState = makeGameState({
      clubs: { [oldTrafford.id]: oldTrafford, [expandedWembleyClub.id]: expandedWembleyClub },
    });
    const editedEngPool = getCountryStadiumPool(editedState, 'country:eng');
    expect(editedEngPool[0]).toMatchObject({ stadium: 'Wembley Stadium', capacity: 95_000 });
  });

  it('skips major-stadiums.json when state.clubs is completely empty (club-less synthetic world)', () => {
    const eng: Country = { ...makeCountry({ id: 'country:eng' }), name: 'England' };
    const state = makeGameState({ countries: { [eng.id]: eng }, clubs: {} });
    expect(getCountryStadiumPool(state, 'country:eng')).toEqual([]);
    expect(deriveNationalTeamVenue(state, 'country:eng')).toEqual({
      stadium: 'England National Stadium',
      city: 'England',
    });
  });

  it('builds a balanced 8-12 stadium World Cup pool and assigns marquee/SF/group stages appropriately', () => {
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const usa = nationalTeam({ id: 'nt:senior:country:usa', countryId: 'country:usa' });
    const can = nationalTeam({ id: 'nt:senior:country:can', countryId: 'country:can' });
    const mex = nationalTeam({ id: 'nt:senior:country:mex', countryId: 'country:mex' });
    const state = makeGameState({
      countries,
      clubs,
      nationalTeams: { [usa.id]: usa, [can.id]: can, [mex.id]: mex },
    });

    const wcPoolOpts = {
      venuePoolMin: 8,
      venuePoolMax: 12,
      baseMatchMinCapacity: 40_000,
      minStadiumsPerCoHost: 1,
    };
    const coHosts = [usa.id, can.id, mex.id];
    const pool = selectTournamentVenuePool(state, coHosts, wcPoolOpts);
    expect(pool.length).toBe(12);
    expect(new Set(pool.map((v) => v.stadium)).size).toBe(12);
    expect(pool.some((v) => v.hostId === usa.id)).toBe(true);
    expect(pool.some((v) => v.hostId === can.id)).toBe(true);
    expect(pool.some((v) => v.hostId === mex.id)).toBe(true);

    const capByStadium = new Map(pool.map((v) => [v.stadium, v.capacity]));
    const opening = pickFixtureVenue(state, coHosts, usa.id, 'nt:senior:country:bra', createRng('open'), {
      stage: 'group_stage',
      isOpeningMatch: true,
      fixtureIndex: 0,
      poolOptions: wcPoolOpts,
      marqueeMinCapacity: 75_000,
      semiFinalMinCapacity: 60_000,
    });
    expect(opening).not.toBeNull();
    expect(capByStadium.get(opening!.venueStadium)!).toBeGreaterThanOrEqual(75_000);

    const finalVenue = pickFixtureVenue(state, coHosts, 'nt:senior:country:bra', 'nt:senior:country:fra', createRng('final'), {
      stage: 'final',
      fixtureIndex: 0,
      poolOptions: wcPoolOpts,
      marqueeMinCapacity: 75_000,
      semiFinalMinCapacity: 60_000,
    });
    expect(finalVenue).not.toBeNull();
    expect(capByStadium.get(finalVenue!.venueStadium)!).toBeGreaterThanOrEqual(75_000);

    for (let i = 0; i < 2; i += 1) {
      const sf = pickFixtureVenue(state, coHosts, 'nt:senior:country:bra', 'nt:senior:country:arg', createRng(`sf-${i}`), {
        stage: 'semi_final',
        fixtureIndex: i,
        poolOptions: wcPoolOpts,
        marqueeMinCapacity: 75_000,
        semiFinalMinCapacity: 60_000,
      });
      expect(sf).not.toBeNull();
      expect(capByStadium.get(sf!.venueStadium)!).toBeGreaterThanOrEqual(60_000);
    }

    const groupStadiums = new Set<string>();
    for (let i = 0; i < 48; i += 1) {
      const v = pickFixtureVenue(state, coHosts, 'nt:senior:country:bra', 'nt:senior:country:ger', createRng(`g-${i}`), {
        stage: 'group_stage',
        fixtureIndex: i,
        poolOptions: wcPoolOpts,
        marqueeMinCapacity: 75_000,
        semiFinalMinCapacity: 60_000,
      });
      if (v) groupStadiums.add(v.venueStadium);
    }
    expect(groupStadiums.size).toBeGreaterThanOrEqual(10);
  });

  it('puts the opening match at the first host main stadium when co-hosts exist', () => {
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const usa = nationalTeam({ id: 'nt:senior:country:usa', countryId: 'country:usa' });
    const can = nationalTeam({ id: 'nt:senior:country:can', countryId: 'country:can' });
    const mex = nationalTeam({ id: 'nt:senior:country:mex', countryId: 'country:mex' });
    const state = makeGameState({
      countries,
      clubs,
      nationalTeams: { [usa.id]: usa, [can.id]: can, [mex.id]: mex },
    });
    const wcPoolOpts = {
      venuePoolMin: 8,
      venuePoolMax: 12,
      baseMatchMinCapacity: 40_000,
      minStadiumsPerCoHost: 1,
    };
    const coHosts = [mex.id, usa.id, can.id];
    const pool = selectTournamentVenuePool(state, coHosts, wcPoolOpts);
    const mexMain = pool.find((v) => v.hostId === mex.id)!;
    const baseOptions = {
      stage: 'group_stage' as const,
      isOpeningMatch: true,
      fixtureIndex: 0,
      poolOptions: wcPoolOpts,
      marqueeMinCapacity: 75_000,
      semiFinalMinCapacity: 60_000,
    };

    // A co-host other than the first plays the opener: still first host's stadium.
    const coHostPlays = pickFixtureVenue(state, coHosts, usa.id, 'nt:senior:country:bra', createRng('open-usa'), baseOptions);
    expect(coHostPlays).not.toBeNull();
    expect(coHostPlays!.venueHostId).toBe(mex.id);
    expect(coHostPlays!.venueStadium).toBe(mexMain.stadium);

    // Neither host plays: still first host's stadium.
    const neutral = pickFixtureVenue(state, coHosts, 'nt:senior:country:bra', 'nt:senior:country:fra', createRng('open-neutral'), baseOptions);
    expect(neutral).not.toBeNull();
    expect(neutral!.venueHostId).toBe(mex.id);
    expect(neutral!.venueStadium).toBe(mexMain.stadium);
  });

  it('puts the opening match at the first host main stadium even when it has no marquee stadium (NZL + AUS)', () => {
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const nzl = nationalTeam({ id: 'nt:senior:country:nzl', countryId: 'country:nzl' });
    const aus = nationalTeam({ id: 'nt:senior:country:aus', countryId: 'country:aus' });
    const state = makeGameState({
      countries,
      clubs,
      nationalTeams: { [nzl.id]: nzl, [aus.id]: aus },
    });
    const wcPoolOpts = {
      venuePoolMin: 8,
      venuePoolMax: 12,
      baseMatchMinCapacity: 40_000,
      minStadiumsPerCoHost: 1,
    };
    const coHosts = [nzl.id, aus.id];
    const pool = selectTournamentVenuePool(state, coHosts, wcPoolOpts);
    const nzlMain = pool.find((v) => v.hostId === nzl.id)!;
    expect(nzlMain.capacity).toBeLessThan(75_000);
    const baseOptions = {
      stage: 'group_stage' as const,
      isOpeningMatch: true,
      fixtureIndex: 0,
      poolOptions: wcPoolOpts,
      marqueeMinCapacity: 75_000,
      semiFinalMinCapacity: 60_000,
    };

    const nzlPlays = pickFixtureVenue(state, coHosts, nzl.id, 'nt:senior:country:bra', createRng('open-nzl'), baseOptions);
    expect(nzlPlays).not.toBeNull();
    expect(nzlPlays!.venueHostId).toBe(nzl.id);
    expect(nzlPlays!.venueStadium).toBe(nzlMain.stadium);

    const ausPlays = pickFixtureVenue(state, coHosts, aus.id, 'nt:senior:country:bra', createRng('open-aus'), baseOptions);
    expect(ausPlays).not.toBeNull();
    expect(ausPlays!.venueHostId).toBe(nzl.id);
    expect(ausPlays!.venueStadium).toBe(nzlMain.stadium);
  });

  it('deduplicates Spain Estadio Gran Canaria and New Caledonia Stade Numa-Daly Magenta against club data', () => {
    const countries = Object.fromEntries(loadCountries().map((c) => [c.id, c]));
    const clubs = Object.fromEntries(loadClubs().map((c) => [c.id, c]));
    const state = makeGameState({ countries, clubs });

    const espGranCanaria = getCountryStadiumPool(state, 'country:esp').filter((v) =>
      v.stadium.toLowerCase().includes('gran canaria'),
    );
    expect(espGranCanaria).toHaveLength(1);
    expect(espGranCanaria[0].capacity).toBe(44_484);

    const nclNumaDaly = getCountryStadiumPool(state, 'country:ncl').filter((v) =>
      v.stadium.toLowerCase().includes('numa-daly'),
    );
    expect(nclNumaDaly).toHaveLength(1);
    expect(nclNumaDaly[0].capacity).toBe(10_000);
  });

  it('rotates a 2-venue co-host across both of its stadiums even on strictly even fixtureIndex values', () => {
    const c1 = makeClub({ id: 'club:can1', countryId: 'country:test', stadium: 'West Dome', city: 'West', capacity: 55_000 });
    const c2 = makeClub({ id: 'club:can2', countryId: 'country:test', stadium: 'East Field', city: 'East', capacity: 45_000 });
    const host = nationalTeam({ id: 'nt:senior:country:test', countryId: 'country:test' });
    const state = makeGameState({
      clubs: { [c1.id]: c1, [c2.id]: c2 },
      nationalTeams: { [host.id]: host },
    });

    const picked = new Set<string>();
    for (const evenIdx of [0, 2, 4]) {
      const v = pickFixtureVenue(state, [host.id], host.id, 'nt:other', createRng(`even-${evenIdx}`), {
        stage: 'group_stage',
        fixtureIndex: evenIdx,
        poolOptions: { venuePoolMin: 2, venuePoolMax: 4, baseMatchMinCapacity: 30_000, minStadiumsPerCoHost: 2 },
      });
      if (v) picked.add(v.venueStadium);
    }
    expect(picked.size).toBe(2);
  });
});
