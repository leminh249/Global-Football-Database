import { describe, expect, it } from 'vitest';
import {
  bootstrapNationalTeams,
  computeCallUpScore,
  isPlayerEligibleForNationalTeam,
  refreshNationalTeamSquads,
  selectNationalSquad,
} from './squads';
import { recalculateAllFifaRanks, seedFifaPoints } from './rankings';
import type { Country, GameState, Player, Position } from '../../domain/types';

function makePlayer(
  id: string,
  nationalityId: string,
  position: Position,
  opts?: Partial<Player>,
): Player {
  return {
    id,
    clubId: 'club:test',
    squad: 'senior',
    retired: false,
    firstName: 'First',
    lastName: id,
    displayName: `F. ${id}`,
    fullName: `First ${id}`,
    birthDate: '2000-05-01',
    nationalityId,
    birthCountryId: nationalityId,
    naturalized: false,
    position,
    secondaryPositions: [],
    foot: 'right',
    heightCm: 180,
    weightKg: 75,
    attributes: {
      pace: 75,
      shooting: 75,
      passing: 75,
      dribbling: 75,
      defending: 75,
      physical: 75,
      goalkeeping: position === 'GK' ? 75 : 20,
      potential: 80,
    },
    value: 1_000_000,
    salary: 50_000,
    contractUntilSeason: 2028,
    form: 7,
    morale: 75,
    fitness: 90,
    injuryProneness: 20,
    discipline: 80,
    injury: null,
    injuryHistory: [],
    suspensionMatches: 0,
    seasonStats: {
      appearances: 10,
      goals: 2,
      assists: 1,
      yellowCards: 0,
      redCards: 0,
      minutes: 900,
      ratingSum: 70,
    },
    clubHistory: [],
    transferHistory: [],
    ...opts,
  };
}

function makePool(countryId: string, count: number, birthDate = '2000-05-01'): Player[] {
  const positions: Position[] = [
    'GK', 'GK', 'GK',
    'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB',
    'DM', 'DM', 'CM', 'CM', 'CM', 'AM', 'AM',
    'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST', 'ST', 'ST', 'ST',
  ];
  return Array.from({ length: count }, (_, idx) =>
    makePlayer(`player:${countryId}:${idx}`, countryId, positions[idx % positions.length], {
      birthDate,
      form: 5 + (idx % 5),
      fitness: 70 + (idx % 30),
    }),
  );
}

describe('sim/international/squads', () => {
  it('activates nations with >= 21 eligible players and keeps < 21 inactive', () => {
    const cBig: Country = {
      id: 'country:big',
      name: 'Bigland',
      code: 'bg',
      flagCode: 'bg',
      confederation: 'UEFA',
      strength: 4,
      fifaRank: 15,
    };
    const cSmall: Country = {
      id: 'country:small',
      name: 'Smallland',
      code: 'sm',
      flagCode: 'sm',
      confederation: 'OFC',
      strength: 1,
      fifaRank: 190,
    };

    const playersList = [...makePool('country:big', 28), ...makePool('country:small', 20)];
    const players = Object.fromEntries(playersList.map((p) => [p.id, p]));
    const state = {
      countries: { [cBig.id]: cBig, [cSmall.id]: cSmall },
      players,
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');

    expect(state.nationalTeams!['nt:senior:country:big'].active).toBe(true);
    expect(state.nationalTeams!['nt:senior:country:big'].squadPlayerIds.length).toBe(23);
    expect(state.nationalTeams!['nt:senior:country:small'].active).toBe(false);
    expect(state.nationalTeams!['nt:senior:country:small'].squadPlayerIds.length).toBe(0);
  });

  it('calls up 26 players for major tournaments and prioritizes form & fitness while excluding injured', () => {
    const pool = makePool('country:vie', 30);
    // Make player 29 injured even with high form/fitness
    pool[29].injury = { type: 'Hamstring', weeksOut: 3, occurredWeek: 2 };
    pool[29].form = 10;
    pool[29].fitness = 100;

    // Make player 28 super high form/fitness vs player 27 low form/fitness
    pool[28].form = 9.5;
    pool[28].fitness = 98;
    pool[27].form = 2.0;
    pool[27].fitness = 40;

    expect(computeCallUpScore(pool[28])).toBeGreaterThan(computeCallUpScore(pool[27]));

    const squad = selectNationalSquad(pool, 26);
    expect(squad.length).toBe(26);
    expect(squad).not.toContain(pool[29].id);
    expect(squad).toContain(pool[28].id);

    const gks = squad.filter((id) => pool.find((p) => p.id === id)?.position === 'GK');
    expect(gks.length).toBeGreaterThanOrEqual(2);
  });

  it('gives higher FIFA-ranked nation priority for uncapped dual-nationals and respects cap-tying', () => {
    const cTop: Country = {
      id: 'country:top',
      name: 'Topland',
      code: 'tp',
      flagCode: 'tp',
      confederation: 'UEFA',
      strength: 5,
      fifaRank: 5,
    };
    const cMid: Country = {
      id: 'country:mid',
      name: 'Midland',
      code: 'md',
      flagCode: 'md',
      confederation: 'CAF',
      strength: 3,
      fifaRank: 55,
    };

    const topPool = makePool('country:top', 22);
    const midPool = makePool('country:mid', 22);
    const dualStar = makePlayer('player:dual-star', 'country:mid', 'ST', {
      secondNationalityId: 'country:top',
      form: 10,
      fitness: 100,
      attributes: {
        pace: 92, shooting: 92, passing: 90, dribbling: 92, defending: 50, physical: 85, goalkeeping: 20, potential: 95,
      },
    });
    const capTiedStar = makePlayer('player:captied-star', 'country:top', 'ST', {
      secondNationalityId: 'country:mid',
      capTiedCountryId: 'country:mid',
      form: 10,
      fitness: 100,
      attributes: {
        pace: 92, shooting: 92, passing: 90, dribbling: 92, defending: 50, physical: 85, goalkeeping: 20, potential: 95,
      },
    });

    const players = Object.fromEntries(
      [...topPool, ...midPool, dualStar, capTiedStar].map((p) => [p.id, p]),
    );
    const state = {
      countries: { [cTop.id]: cTop, [cMid.id]: cMid },
      players,
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');

    const topSquad = state.nationalTeams!['nt:senior:country:top'].squadPlayerIds;
    const midSquad = state.nationalTeams!['nt:senior:country:mid'].squadPlayerIds;

    expect(topSquad).toContain(dualStar.id);
    expect(midSquad).not.toContain(dualStar.id);
    expect(midSquad).toContain(capTiedStar.id);
    expect(topSquad).not.toContain(capTiedStar.id);
  });

  it('gives Senior squad exclusive priority over U20 when a young star is called into both', () => {
    const cArg: Country = {
      id: 'country:arg',
      name: 'Argentina',
      code: 'ar',
      flagCode: 'ar',
      confederation: 'CONMEBOL',
      strength: 5,
      fifaRank: 1,
    };

    const seniorPool = makePool('country:arg', 24, '1999-01-01');
    // The senior team may call up the best U20-eligible players, so the pool
    // needs enough depth for the U20 squad to stay above the 21-player floor.
    const u20Pool = makePool('country:arg', 40, '2007-03-01').map((p, i) => ({
      ...p,
      id: `player:arg:u20:${i}`,
      attributes: {
        ...p.attributes,
        pace: 65, shooting: 65, passing: 65, dribbling: 65, defending: 65, physical: 65,
        goalkeeping: p.position === 'GK' ? 65 : 20,
      },
    }));
    const wonderkid = makePlayer('player:wonderkid', 'country:arg', 'ST', {
      birthDate: '2007-05-01',
      form: 10,
      fitness: 100,
      attributes: {
        pace: 93, shooting: 93, passing: 90, dribbling: 94, defending: 50, physical: 82, goalkeeping: 20, potential: 96,
      },
    });

    const players = Object.fromEntries(
      [...seniorPool, ...u20Pool, wonderkid].map((p) => [p.id, p]),
    );
    const state = {
      countries: { [cArg.id]: cArg },
      players,
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');
    refreshNationalTeamSquads(state, '2026-06-01');

    const seniorSquad = state.nationalTeams!['nt:senior:country:arg'].squadPlayerIds;
    const u20Squad = state.nationalTeams!['nt:u20:country:arg'].squadPlayerIds;

    expect(seniorSquad).toContain(wonderkid.id);
    expect(u20Squad).not.toContain(wonderkid.id);
    expect(u20Squad.length).toBeGreaterThanOrEqual(21);
  });

  it('calls up naturalized players ONLY for their current sporting nationality, never their birth country', () => {
    const cSwe: Country = {
      id: 'country:swe',
      name: 'Sweden',
      code: 'se',
      flagCode: 'se',
      confederation: 'UEFA',
      strength: 4,
      fifaRank: 18, // Higher FIFA rank than Japan in this test
    };
    const cJpn: Country = {
      id: 'country:jpn',
      name: 'Japan',
      code: 'jp',
      flagCode: 'jp',
      confederation: 'AFC',
      strength: 4,
      fifaRank: 25,
    };

    const swePool = makePool('country:swe', 23);
    const jpnPool = makePool('country:jpn', 23);
    // Born in Sweden, naturalized as Japan -> must ONLY be eligible for Japan, NEVER Sweden
    const naturalizedJapanStar = makePlayer('player:swe-born-jpn-nat', 'country:jpn', 'ST', {
      birthCountryId: 'country:swe',
      secondNationalityId: 'country:swe',
      naturalized: true,
      form: 10,
      fitness: 100,
      attributes: {
        pace: 94, shooting: 94, passing: 91, dribbling: 94, defending: 45, physical: 84, goalkeeping: 20, potential: 95,
      },
    });

    const players = Object.fromEntries(
      [...swePool, ...jpnPool, naturalizedJapanStar].map((p) => [p.id, p]),
    );
    const state = {
      countries: { [cSwe.id]: cSwe, [cJpn.id]: cJpn },
      players,
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');

    const sweSquad = state.nationalTeams!['nt:senior:country:swe'].squadPlayerIds;
    const jpnSquad = state.nationalTeams!['nt:senior:country:jpn'].squadPlayerIds;

    expect(jpnSquad).toContain(naturalizedJapanStar.id);
    expect(sweSquad).not.toContain(naturalizedJapanStar.id);
  });

  it('never calls up injured players even when healthy pool drops below 21', () => {
    const cTest: Country = {
      id: 'country:inj',
      name: 'Injuryland',
      code: 'ij',
      flagCode: 'ij',
      confederation: 'UEFA',
      strength: 3,
      fifaRank: 40,
    };
    const pool = makePool('country:inj', 22);
    // 20 healthy + 2 injured = 22 total, so fallback must NOT drag injured players in
    pool[20].injury = { type: 'ACL', weeksOut: 6, occurredWeek: 2 };
    pool[21].injury = { type: 'Hamstring', weeksOut: 3, occurredWeek: 2 };

    const state = {
      countries: { [cTest.id]: cTest },
      players: Object.fromEntries(pool.map((p) => [p.id, p])),
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');
    const team = state.nationalTeams!['nt:senior:country:inj'];
    expect(team.active).toBe(false);
    expect(team.squadPlayerIds).toEqual([]);
    expect(team.squadPlayerIds).not.toContain(pool[20].id);
    expect(team.squadPlayerIds).not.toContain(pool[21].id);
  });

  it('enforces 2025 FIFA U-20 World Cup birth-date window (2005-01-01 to 2009-12-31), 21-man squad, and >= 3 GKs', () => {
    const cChi: Country = {
      id: 'country:chi',
      name: 'Chile',
      code: 'cl',
      flagCode: 'cl',
      confederation: 'CONMEBOL',
      strength: 4,
      fifaRank: 30,
    };
    const eligiblePool = makePool('country:chi', 26, '2006-06-15');
    const tooOld = makePlayer('player:chi:too-old', 'country:chi', 'ST', {
      birthDate: '2004-12-31',
      form: 10,
      fitness: 100,
      attributes: {
        pace: 95, shooting: 95, passing: 95, dribbling: 95, defending: 60, physical: 90, goalkeeping: 20, potential: 98,
      },
    });
    const tooYoung = makePlayer('player:chi:too-young', 'country:chi', 'ST', {
      birthDate: '2010-01-01',
      form: 10,
      fitness: 100,
      attributes: {
        pace: 95, shooting: 95, passing: 95, dribbling: 95, defending: 60, physical: 90, goalkeeping: 20, potential: 98,
      },
    });
    const seniorPool = makePool('country:chi', 24, '1998-04-01').map((p, i) => ({
      ...p,
      id: `player:chi:sr:${i}`,
      attributes: {
        ...p.attributes,
        pace: 85, shooting: 85, passing: 85, dribbling: 85, defending: 85, physical: 85,
        goalkeeping: p.position === 'GK' ? 85 : 20,
      },
    }));

    const state = {
      countries: { [cChi.id]: cChi },
      players: Object.fromEntries([...seniorPool, ...eligiblePool, tooOld, tooYoung].map((p) => [p.id, p])),
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');
    const u20 = state.nationalTeams!['nt:u20:country:chi'];
    expect(u20.active).toBe(true);
    expect(u20.squadPlayerIds).toHaveLength(21);
    expect(u20.squadPlayerIds).not.toContain(tooOld.id);
    expect(u20.squadPlayerIds).not.toContain(tooYoung.id);
    const gkCount = u20.squadPlayerIds.filter((id) => state.players[id].position === 'GK').length;
    expect(gkCount).toBeGreaterThanOrEqual(3);
  });

  it('lets senior coaches call up U-20 players based on current form and OVR rather than raw potential', () => {
    const inFormU20 = makePlayer('player:u20:inform', 'country:arg', 'ST', {
      birthDate: '2007-05-01',
      form: 8.5,
      fitness: 92,
      attributes: {
        pace: 78, shooting: 78, passing: 78, dribbling: 78, defending: 50, physical: 78, goalkeeping: 20, potential: 80,
      },
    });
    const lowOvrHighPotU20 = makePlayer('player:u20:raw', 'country:arg', 'ST', {
      birthDate: '2008-05-01',
      form: 6.0,
      fitness: 95,
      attributes: {
        pace: 62, shooting: 62, passing: 62, dribbling: 62, defending: 45, physical: 62, goalkeeping: 20, potential: 98,
      },
    });
    const comparableVet = makePlayer('player:vet', 'country:arg', 'ST', {
      birthDate: '1997-05-01',
      form: 8.5,
      fitness: 92,
      attributes: {
        pace: 78, shooting: 78, passing: 78, dribbling: 78, defending: 50, physical: 78, goalkeeping: 20, potential: 78,
      },
    });

    const youthCoachCtx = { tier: 'senior' as const, coachYouth: 90, onDate: '2026-03-01' };
    const veteranCoachCtx = { tier: 'senior' as const, coachYouth: 30, onDate: '2026-03-01' };

    // Youth-minded coach gives an edge to an in-form, senior-caliber U-20 player over an equal veteran
    expect(computeCallUpScore(inFormU20, youthCoachCtx)).toBeGreaterThan(
      computeCallUpScore(comparableVet, youthCoachCtx),
    );
    // Veteran-minded coach prefers the established player when form is modest
    const modestU20 = { ...inFormU20, form: 6.0 };
    const modestVet = { ...comparableVet, form: 6.0 };
    expect(computeCallUpScore(modestVet, veteranCoachCtx)).toBeGreaterThan(
      computeCallUpScore(modestU20, veteranCoachCtx),
    );
    // High potential alone never beats clearly higher current OVR & form
    expect(computeCallUpScore(lowOvrHighPotU20, youthCoachCtx)).toBeLessThan(
      computeCallUpScore(comparableVet, youthCoachCtx),
    );
  });

  it('prevents a senior cap-tied U-20 dual-national from playing U-20 for their second nationality', () => {
    const capTiedU20 = makePlayer('player:captied-u20', 'country:fra', 'CM', {
      birthDate: '2007-04-01',
      secondNationalityId: 'country:mar',
      capTiedCountryId: 'country:fra',
    });

    expect(isPlayerEligibleForNationalTeam(capTiedU20, 'u20', 'country:fra', '2026-06-01', 2027)).toBe(true);
    expect(isPlayerEligibleForNationalTeam(capTiedU20, 'u20', 'country:mar', '2026-06-01', 2027)).toBe(false);
  });

  it('allows idle senior teams U-20 stars to join U-20 squads when seniorBlockingTeamIds scopes summer conflicts', () => {
    const cEsp: Country = {
      id: 'country:esp',
      name: 'Spain',
      code: 'es',
      flagCode: 'es',
      confederation: 'UEFA',
      strength: 5,
      fifaRank: 2,
    };

    const seniorPool = makePool('country:esp', 24, '1999-01-01');
    const u20Pool = makePool('country:esp', 26, '2007-03-01').map((p, i) => ({
      ...p,
      id: `player:esp:u20:${i}`,
      attributes: {
        ...p.attributes,
        pace: 66, shooting: 66, passing: 66, dribbling: 66, defending: 66, physical: 66,
        goalkeeping: p.position === 'GK' ? 66 : 20,
      },
    }));
    const u20Star = makePlayer('player:esp:star', 'country:esp', 'ST', {
      birthDate: '2007-05-01',
      form: 9.5,
      fitness: 98,
      attributes: {
        pace: 91, shooting: 91, passing: 89, dribbling: 92, defending: 50, physical: 82, goalkeeping: 20, potential: 94,
      },
    });

    const state = {
      countries: { [cEsp.id]: cEsp },
      players: Object.fromEntries([...seniorPool, ...u20Pool, u20Star].map((p) => [p.id, p])),
    } as unknown as GameState;

    bootstrapNationalTeams(state, '2025-09-01');

    // Empty seniorBlockingTeamIds -> Spain senior is idle this summer, so u20Star plays U-20 World Cup!
    refreshNationalTeamSquads(state, '2027-06-01', undefined, 2027, new Set());
    expect(state.nationalTeams!['nt:senior:country:esp'].squadPlayerIds).toContain(u20Star.id);
    expect(state.nationalTeams!['nt:u20:country:esp'].squadPlayerIds).toContain(u20Star.id);

    // Active senior tournament -> Spain senior blocks u20Star from U-20 squad
    refreshNationalTeamSquads(state, '2027-06-01', undefined, 2027, new Set(['nt:senior:country:esp']));
    expect(state.nationalTeams!['nt:senior:country:esp'].squadPlayerIds).toContain(u20Star.id);
    expect(state.nationalTeams!['nt:u20:country:esp'].squadPlayerIds).not.toContain(u20Star.id);
  });
});

describe('sim/international/squads November FIFA snapshot', () => {
  function makeRankedState(seed: string, ranks: Record<string, number> = {}): GameState {
    const ids = Object.keys(ranks).length > 0
      ? Object.keys(ranks)
      : Array.from({ length: 24 }, (_, index) => `country:n${index}`);
    const countries = Object.fromEntries(ids.map((id, index) => {
      const country: Country = {
        id,
        name: id,
        code: id.slice(-2),
        flagCode: id.slice(-2),
        confederation: 'UEFA',
        strength: 3,
        fifaRank: ranks[id] ?? index + 1,
      };
      return [id, country];
    }));
    return { seed, countries, players: {}, clubs: {} } as unknown as GameState;
  }

  function rankMap(state: GameState): Record<string, number> {
    return Object.fromEntries(
      Object.values(state.nationalTeams ?? {})
        .filter((team) => team.tier === 'senior')
        .map((team) => [team.countryId, team.fifaRank]),
    );
  }

  it('starts every world from the November snapshot rank, so strong nations stay strong', () => {
    const state = makeRankedState('world-1', {
      'country:esp': 1,
      'country:arg': 2,
      'country:bra': 7,
    });
    bootstrapNationalTeams(state, '2025-09-01');

    expect(rankMap(state)).toEqual({ 'country:esp': 1, 'country:arg': 2, 'country:bra': 7 });
    expect(state.nationalTeams!['nt:senior:country:bra'].strengthTier).toBe('strong');
  });

  it('keeps worlds independent as soon as results change a ranking', () => {
    const first = makeRankedState('same-start');
    const second = makeRankedState('same-start');
    bootstrapNationalTeams(first, '2025-09-01');
    bootstrapNationalTeams(second, '2025-09-01');
    expect(rankMap(first)).toEqual(rankMap(second));

    first.nationalTeams!['nt:senior:country:n0'].fifaPoints = 0;
    recalculateAllFifaRanks(first);

    expect(rankMap(first)).not.toEqual(rankMap(second));
  });

  it('keeps national team points consistent with the snapshot rank', () => {
    const state = makeRankedState('consistency-world');
    bootstrapNationalTeams(state, '2025-09-01');

    for (const team of Object.values(state.nationalTeams ?? {})) {
      expect(team.fifaPoints).toBe(seedFifaPoints(team.fifaRank));
    }
  });

  it('leaves country fifaRank untouched so player generation stays deterministic', () => {
    const state = makeRankedState('generation-world');
    const before = Object.fromEntries(
      Object.values(state.countries).map((country) => [country.id, country.fifaRank]),
    );
    bootstrapNationalTeams(state, '2025-09-01');

    expect(Object.fromEntries(
      Object.values(state.countries).map((country) => [country.id, country.fifaRank]),
    )).toEqual(before);
  });

  it('does not reset an existing world on a second bootstrap', () => {
    const state = makeRankedState('idempotent-world');
    bootstrapNationalTeams(state, '2025-09-01');
    const ranks = rankMap(state);
    bootstrapNationalTeams(state, '2026-09-01');

    expect(rankMap(state)).toEqual(ranks);
  });
});
