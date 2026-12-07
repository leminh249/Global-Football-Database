import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeCountry, makeGameState, makePlayer, makeSeason, makeStaff } from '../../test/fixtures';
import { createRng, type Rng } from '../rng';
import { releasePlayer, runStaffMarket, runTransferWeek } from './ai';

function deterministicRng(): Rng {
  return {
    next: () => 0,
    int: (min) => min,
    chance: () => true,
    pick: (items) => items[0],
    shuffle: (items) => [...items],
    weighted: (items) => items[0].value,
  };
}

const competition = makeCompetition({ id: 'competition:mini', teamCount: 2, tier: 1 });
const clubA = makeClub({ id: 'club:a', name: 'A', competitionId: competition.id, transferBudget: 10_000_000, wageBudget: 10_000_000 });
const clubB = makeClub({ id: 'club:b', name: 'B', competitionId: competition.id, transferBudget: 10_000_000, wageBudget: 10_000_000 });

function squad(clubId: string, count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => makePlayer({
    id: `player:${prefix}-${index}`,
    clubId,
    position: index < 2 ? 'GK' : index % 3 === 0 ? 'CB' : index % 3 === 1 ? 'CM' : 'ST',
    value: 1_000_000,
    salary: 100_000,
    contractUntilSeason: 2028,
    attributes: { pace: 72, shooting: 72, passing: 72, dribbling: 72, defending: 72, physical: 72, goalkeeping: 72, potential: 80 },
  }));
}

function gameWith(countA: number, countB: number, freeAgents = 0) {
  const a = squad(clubA.id, countA, 'a');
  const b = squad(clubB.id, countB, 'b');
  const free = Array.from({ length: freeAgents }, (_, index) => makePlayer({
    id: `player:free-${index}`,
    clubId: null,
    position: 'ST',
    value: 500_000,
    salary: 50_000,
    contractUntilSeason: 2028,
  }));
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: { [competition.id]: [clubA.id, clubB.id] },
    freeAgentPlayerIds: free.map((player) => player.id),
  });
  return makeGameState({
    competitions: { [competition.id]: competition },
    clubs: { [clubA.id]: structuredClone(clubA), [clubB.id]: structuredClone(clubB) },
    players: Object.fromEntries([...a, ...b, ...free].map((player) => [player.id, player])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('runTransferWeek', () => {
  it.each(['release', 'sale'] as const)('protects the only owned keeper from %s even with a borrowed backup', (action) => {
    const game = gameWith(action === 'release' ? 27 : 23, 22);
    const keeper = game.players['player:a-0'];
    if (action === 'release') {
      for (const key of Object.keys(keeper.attributes) as Array<keyof typeof keeper.attributes>) keeper.attributes[key] = 10;
    }
    game.players['player:a-1'].loan = { fromClubId: clubB.id, untilSeason: 2026, transferId: 'transfer:backup' };
    game.players['player:b-0'].position = 'CB';
    game.players['player:b-1'].position = 'CB';
    const transfers = runTransferWeek({ state: game, window: action === 'release' ? 'offseason' : 'midseason', week: action === 'release' ? 1 : 18, rng: deterministicRng() });
    expect(keeper.clubId).toBe(clubA.id);
    expect(transfers.some((t) => t.playerId === keeper.id)).toBe(false);
  });

  it.each(['midseason', 'offseason'] as const)('loans for a positional deficit in a full squad during %s', (window) => {
    const game = gameWith(25, 26);
    game.clubs[clubB.id].transferBudget = 0;
    const transfers = runTransferWeek({ state: game, window, week: window === 'midseason' ? 18 : 1, rng: deterministicRng() });
    expect(transfers.some((t) => t.type === 'loan' && t.toClubId === clubB.id)).toBe(true);
  });

  it('counts existing loanees in squad size and payroll without selling them', () => {
    const game = gameWith(25, 22);
    game.clubs[clubB.id].transferBudget = 0;
    game.clubs[clubB.id].wageBudget = 2_200_000;
    for (const player of Object.values(game.players)) {
      if (player.clubId !== clubB.id) continue;
      player.position = 'ST';
    }
    const keeper = game.players['player:b-0'];
    keeper.position = 'GK';
    keeper.loan = { fromClubId: clubA.id, untilSeason: 2026, transferId: 'transfer:existing' };
    const transfers = runTransferWeek({ state: game, window: 'midseason', week: 18, rng: deterministicRng() });
    expect(transfers.filter((t) => t.toClubId === clubB.id)).toHaveLength(0);
    expect(keeper.clubId).toBe(clubB.id);
    expect(transfers.some((t) => t.playerId === keeper.id)).toBe(false);
  });

  it('signs a free agent for a club below the 22-player floor without going negative', () => {
    const game = gameWith(21, 22, 1);
    const transfers = runTransferWeek({ state: game, window: 'midseason', week: 18, rng: createRng('transfer-1') });
    const aPlayers = Object.values(game.players).filter((player) => player.clubId === clubA.id);
    expect(aPlayers.length).toBeGreaterThanOrEqual(22);
    expect(game.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(Object.values(game.players).filter((player) => player.clubId === null)).toHaveLength(0);
    expect(transfers.some((transfer) => transfer.playerId && transfer.toClubId === clubA.id)).toBe(true);
  });

  it('releases a surplus player down to 26 and never lets a club go negative', () => {
    const game = gameWith(27, 22, 0);
    const transfers = runTransferWeek({ state: game, window: 'offseason', week: 1, rng: createRng('transfer-2') });
    expect(Object.values(game.players).filter((player) => player.clubId === clubA.id).length).toBeLessThanOrEqual(26);
    expect(game.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(transfers.some((transfer) => transfer.toClubId === null)).toBe(true);
  });

  it('does not spend more than the budget and is deterministic', () => {
    const a = gameWith(21, 22, 1);
    const b = structuredClone(a);
    a.clubs[clubA.id] = { ...a.clubs[clubA.id], transferBudget: 0 };
    b.clubs[clubA.id] = { ...b.clubs[clubA.id], transferBudget: 0 };
    runTransferWeek({ state: a, window: 'midseason', week: 18, rng: createRng('transfer-3') });
    runTransferWeek({ state: b, window: 'midseason', week: 18, rng: createRng('transfer-3') });
    expect(a.clubs[clubA.id].transferBudget).toBeGreaterThanOrEqual(0);
    expect(a.seasons[0].transfers).toEqual(b.seasons[0].transfers);
  });

  it('does not release under-19 players or count them toward the senior squad limit', () => {
    const game = gameWith(26, 22, 0);
    const youth = Array.from({ length: 4 }, (_, index) => makePlayer({
      id: `player:a-youth-${index}`,
      clubId: clubA.id,
      position: 'CM',
      value: 200_000,
      salary: 10_000,
      contractUntilSeason: 2028,
    }));
    for (const player of youth) {
      player.squad = 'u19';
      game.players[player.id] = player;
    }

    const transfers = runTransferWeek({
      state: game,
      window: 'offseason',
      week: 1,
      rng: deterministicRng(),
    });

    expect(transfers.filter((transfer) => (
      transfer.fromClubId === clubA.id && transfer.toClubId === null
    ))).toHaveLength(0);
    expect(youth.every((player) => game.players[player.id].clubId === clubA.id)).toBe(true);
  });

  it('allows a club to sell a goalkeeper while it still has a backup in mid-season', () => {
    const game = gameWith(23, 22, 0);
    game.players['player:b-0'].position = 'CB';
    game.players['player:b-1'].position = 'CB';

    runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    const transfer = game.seasons[0].transfers.find((entry) => entry.playerId === 'player:a-0');
    expect(transfer).toMatchObject({ fromClubId: clubA.id, toClubId: clubB.id });
    expect(game.players['player:a-0'].clubId).toBe(clubB.id);
  });

  it('allows a free agent older than 31 to join during the mid-season window', () => {
    const game = gameWith(21, 22, 0);
    const veteran = makePlayer({
      id: 'player:veteran',
      clubId: null,
      birthDate: '1988-04-18',
      position: 'ST',
      value: 500_000,
      salary: 50_000,
      contractUntilSeason: 2028,
    });
    game.players[veteran.id] = veteran;
    game.seasons[0].freeAgentPlayerIds.push(veteran.id);

    runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    expect(veteran.clubId).toBe(clubA.id);
  });

  it('allows buying a player older than 31 from another club during the mid-season window', () => {
    const game = gameWith(21, 24, 0);
    for (const player of Object.values(game.players)) {
      if (player.clubId === clubB.id) player.birthDate = '1988-04-18';
    }

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    const clubToClub = transfers.find((transfer) => (
      transfer.fromClubId === clubB.id && transfer.toClubId === clubA.id
    ));
    expect(clubToClub).toBeDefined();
    expect(game.players[clubToClub!.playerId!].birthDate).toBe('1988-04-18');
  });

  it('allows releasing a goalkeeper from an overfull squad that has a backup in mid-season', () => {
    const game = gameWith(27, 22, 0);
    const keeper = game.players['player:a-0'];
    keeper.attributes = {
      pace: 30, shooting: 30, passing: 30, dribbling: 30,
      defending: 30, physical: 30, goalkeeping: 30, potential: 80,
    };

    runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    const releases = game.seasons[0].transfers.filter((transfer) => (
      transfer.fromClubId === clubA.id && transfer.toClubId === null
    ));
    expect(releases.map((transfer) => transfer.playerId)).toContain(keeper.id);
  });

  it('does not release a club’s only goalkeeper when trimming an overfull squad', () => {
    const game = gameWith(27, 22, 0);
    game.players['player:a-1'].position = 'CB';
    const keeper = game.players['player:a-0'];
    keeper.attributes = {
      pace: 30,
      shooting: 30,
      passing: 30,
      dribbling: 30,
      defending: 30,
      physical: 30,
      goalkeeping: 30,
      potential: 80,
    };

    runTransferWeek({
      state: game,
      window: 'offseason',
      week: 1,
      rng: deterministicRng(),
    });

    const squadA = Object.values(game.players).filter((player) => player.clubId === clubA.id);
    const releases = game.seasons[0].transfers.filter((transfer) => (
      transfer.fromClubId === clubA.id && transfer.toClubId === null
    ));
    expect(releases).toHaveLength(1);
    expect(releases[0].playerId).not.toBe(keeper.id);
    expect(squadA.length).toBeGreaterThanOrEqual(22);
    expect(squadA.filter((player) => player.position === 'GK').length).toBeGreaterThanOrEqual(1);
    expect(keeper.clubId).toBe(clubA.id);
  });

  it('loans a young fringe player to a short club without a fee or budget change', () => {
    const game = gameWith(25, 21, 0);
    for (const player of Object.values(game.players).filter((p) => p.clubId === clubB.id)) {
      player.value = 100_000_000; // no affordable permanent signing
    }
    game.clubs[clubB.id].transferBudget = 0;
    const budgets = {
      a: game.clubs[clubA.id].transferBudget,
      b: game.clubs[clubB.id].transferBudget,
    };

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    const loan = transfers.find((transfer) => transfer.type === 'loan');
    expect(loan).toBeDefined();
    expect(loan).toMatchObject({
      fromClubId: clubA.id,
      toClubId: clubB.id,
      fee: 0,
      loanUntilSeason: 2025,
    });
    const loaned = game.players[loan!.playerId!];
    expect(loaned.clubId).toBe(clubB.id);
    expect(loaned.loan).toEqual({
      fromClubId: clubA.id,
      untilSeason: 2025,
      transferId: loan!.id,
    });
    expect(game.clubs[clubA.id].transferBudget).toBe(budgets.a);
    expect(game.clubs[clubB.id].transferBudget).toBe(budgets.b);
  });

  it('uses a two-season loan only for a young squad in the off-season', () => {
    const young = gameWith(25, 21, 0);
    young.clubs[clubB.id].transferBudget = 0;
    for (const player of Object.values(young.players)) {
      if (player.clubId === clubA.id) player.birthDate = '2005-06-01';
    }
    runTransferWeek({
      state: young,
      window: 'offseason',
      week: 1,
      rng: deterministicRng(),
    });
    const loan = young.seasons[0].transfers.find((transfer) => transfer.type === 'loan');
    expect(loan?.loanUntilSeason).toBe(2027);

    const older = gameWith(25, 21, 0);
    older.clubs[clubB.id].transferBudget = 0;
    for (const player of Object.values(older.players)) {
      if (player.clubId === clubA.id) player.birthDate = '1999-06-01';
    }
    runTransferWeek({
      state: older,
      window: 'offseason',
      week: 1,
      rng: deterministicRng(),
    });
    expect(older.seasons[0].transfers.find((t) => t.type === 'loan')?.loanUntilSeason).toBe(2026);
  });

  it('never loans a player who is already on loan', () => {
    const game = gameWith(25, 21, 0);
    game.clubs[clubB.id].transferBudget = 0;
    const first = Object.values(game.players).find(
      (p) => p.clubId === clubA.id && p.position === 'CB',
    )!;
    first.loan = { fromClubId: clubA.id, untilSeason: 2025, transferId: 'transfer:existing' };

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });
    expect(transfers.some((t) => t.type === 'loan' && t.playerId === first.id)).toBe(false);
    expect(first.clubId).toBe(clubA.id);
  });

  it('never loans a weak-nation player to an elite club', () => {
    const game = loanFitGame({
      borrowerReputation: 90,
      lenderReputation: 40,
      lenderNationality: 'country:weak',
      form: 0.5,
    });
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(game.seasons[0].transfers.some((transfer) => transfer.type === 'loan')).toBe(false);
  });

  it('loans an in-form domestic player from a strong club', () => {
    const game = loanFitGame({
      borrowerReputation: 88,
      lenderReputation: 80,
      lenderNationality: 'country:eng',
      form: 9,
      appearances: 10,
    });
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    const loan = game.seasons[0].transfers.find((transfer) => transfer.type === 'loan');
    expect(loan?.toClubId).toBe('club:borrower');
    expect(game.players[loan!.playerId!].nationalityId).toBe('country:eng');
  });
});

function loanFitGame(input: {
  borrowerReputation: number;
  lenderReputation: number;
  lenderNationality: string;
  form: number;
  appearances?: number;
}) {
  const eng = makeCountry({ id: 'country:eng' });
  const weak = makeCountry({ id: 'country:weak', confederation: 'AFC', strength: 1, fifaRank: 210 });
  const borrower = makeClub({ id: 'club:borrower', countryId: eng.id, reputation: input.borrowerReputation, transferBudget: 0, wageBudget: 5_000_000 });
  const lender = makeClub({ id: 'club:lender', countryId: eng.id, reputation: input.lenderReputation, transferBudget: 5_000_000, wageBudget: 5_000_000 });
  const shortSquad = Array.from({ length: 21 }, (_, index) => makePlayer({
    id: `player:borrower-${index}`,
    clubId: borrower.id,
    position: index < 3 ? 'GK' : index < 11 ? 'CM' : 'ST',
  }));
  const lenderSquad = Array.from({ length: 25 }, (_, index) => makePlayer({
    id: `player:lender-${index}`,
    clubId: lender.id,
    position: 'CB',
    attributes: { pace: 75, shooting: 75, passing: 75, dribbling: 75, defending: 75, physical: 75, goalkeeping: 75, potential: 80 },
    nationalityId: input.lenderNationality,
    birthCountryId: input.lenderNationality,
    form: input.form,
    fitness: 90,
    seasonStats: {
      appearances: input.appearances ?? 0,
      goals: 0,
      assists: 0,
      minutes: 0,
      yellowCards: 0,
      redCards: 0,
      ratingSum: 0,
    },
  }));
  const season = makeSeason({ id: 'season:loan-fit', year: 2025 });
  return makeGameState({
    countries: { [eng.id]: eng, [weak.id]: weak },
    clubs: { [borrower.id]: borrower, [lender.id]: lender },
    players: Object.fromEntries([...shortSquad, ...lenderSquad].map((player) => [player.id, player])),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

describe('player destination realism', () => {
  function market(reputation: number, rating: number, appearances = 0, free = false) {
    const game = gameWith(21, 25, 0);
    game.clubs[clubA.id].reputation = reputation;
    game.clubs[clubB.id].reputation = 90;
    game.clubs[clubB.id].transferBudget = 0;
    const player = game.players['player:b-3'];
    player.position = 'CB';
    for (const key of Object.keys(player.attributes) as Array<keyof typeof player.attributes>) {
      player.attributes[key] = rating;
    }
    player.contractUntilSeason = 2026;
    player.seasonStats.appearances = appearances;
    // Isolate this player without letting another candidate fill the vacancy.
    for (const other of Object.values(game.players)) {
      if (other.id !== player.id) other.loan = { fromClubId: clubB.id, untilSeason: 2026, transferId: 'existing' };
    }
    if (free) {
      releasePlayer(game, player.id);
    }
    return { game, player };
  }

  it.each(['midseason', 'offseason'] as const)('blocks a huge step down despite an expiring contract in %s', (window) => {
    const { game, player } = market(40, 82, 25);
    runTransferWeek({ state: game, window, week: window === 'midseason' ? 18 : 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubB.id);
  });

  it('allows a fringe player to join a suitable mid-table club', () => {
    const { game, player } = market(70, 72);
    const moves = runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(moves).toContainEqual(expect.objectContaining({ type: 'player', playerId: player.id, toClubId: clubA.id }));
  });

  it('keeps an established starter from taking the same step down', () => {
    const { game, player } = market(70, 82, 25);
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubB.id);
  });

  it('retains starter status from recorded history after season stats reset', () => {
    const { game, player } = market(70, 82);
    player.clubHistory = [{ seasonId: game.currentSeasonId, clubId: clubB.id, appearances: 25, goals: 0, assists: 0, ratingSum: 175 }];
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubB.id);
  });

  it('allows an established starter to join a stronger club', () => {
    const { game, player } = market(95, 82, 25);
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubA.id);
  });

  it('does not let free agency bypass the player ability floor', () => {
    const { game, player } = market(40, 82, 25, true);
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBeNull();
  });

  it('allows a released fringe player to sign for a suitable mid-table club', () => {
    const { game, player } = market(70, 72, 0, true);
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubA.id);
  });

  it('allows a rep-25 micro-nation club to sign 30-OVR and 38-OVR free agents of its own tier', () => {
    for (const ovr of [30, 38]) {
      const { game, player } = market(25, ovr, 0, true);
      runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
      expect(player.clubId, `ovr=${ovr}`).toBe(clubA.id);
    }
  });

  it('does not use a loan to bypass the destination floor', () => {
    const { game, player } = market(40, 82, 25);
    game.clubs[clubA.id].transferBudget = 0;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubB.id);
    expect(player.loan).toBeUndefined();
  });

  it('offers a player to a stronger suitable club before a weaker bidder', () => {
    const { game, player } = market(80, 79);
    const stronger = makeClub({ id: 'club:stronger', competitionId: competition.id, reputation: 95, wageBudget: 10_000_000 });
    game.clubs[stronger.id] = stronger;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(stronger.id);
  });

  it.each(['midseason', 'offseason'] as const)('lets sustained form unlock a measured step up in %s', (window) => {
    for (const hot of [false, true]) {
      const { game, player } = market(72, 60, 10);
      game.clubs[clubB.id].reputation = 60;
      player.form = hot ? 9 : 6;
      player.seasonStats.ratingSum = hot ? 90 : 60;
      runTransferWeek({ state: game, window, week: window === 'midseason' ? 18 : 1, rng: deterministicRng() });
      expect(player.clubId).toBe(hot ? clubA.id : clubB.id);
    }
  });

  it.each(['sale', 'loan', 'free'] as const)('blocks an excessive step up through a %s even in excellent form', (route) => {
    const { game, player } = market(95, 60, 10, route === 'free');
    game.clubs[clubB.id].reputation = 60;
    player.form = 10;
    player.seasonStats.ratingSum = 100;
    if (route === 'loan') game.clubs[clubA.id].transferBudget = 0;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(route === 'free' ? null : clubB.id);
  });

  it('does not unlock a higher level after only two great games', () => {
    const { game, player } = market(72, 60, 2);
    game.clubs[clubB.id].reputation = 60;
    player.form = 10;
    player.seasonStats.ratingSum = 20;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubB.id);
  });

  it('uses the completed season for form after live stats reset', () => {
    const { game, player } = market(72, 60);
    game.clubs[clubB.id].reputation = 60;
    player.form = 9;
    player.clubHistory = [{ seasonId: game.currentSeasonId, clubId: clubB.id, appearances: 10, goals: 0, assists: 0, ratingSum: 90 }];
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubA.id);
  });

  it('prioritizes sustained form over a slightly stronger out-of-form free agent', () => {
    const game = gameWith(21, 22, 2);
    game.clubs[clubA.id].transferBudget = 0;
    const cold = game.players['player:free-0'];
    const hot = game.players['player:free-1'];
    for (const [player, rating, form] of [[cold, 74, 6], [hot, 72, 9]] as const) {
      for (const key of Object.keys(player.attributes) as Array<keyof typeof player.attributes>) player.attributes[key] = rating;
      player.attributes.potential = 80;
      player.form = form;
      player.seasonStats.appearances = 10;
      player.seasonStats.ratingSum = form * 10;
    }
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(hot.clubId).toBe(clubA.id);
  });

  it.each(['poor-average', 'old-history'] as const)('does not reward a high form value with %s', (caseName) => {
    const { game, player } = market(72, 60, caseName === 'poor-average' ? 10 : 0);
    game.clubs[clubB.id].reputation = 60;
    player.form = 9;
    player.seasonStats.ratingSum = caseName === 'poor-average' ? 60 : 0;
    player.clubHistory = [{ seasonId: 'season:2020-21', clubId: clubB.id, appearances: 20, goals: 0, assists: 0, ratingSum: 180 }];
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng: deterministicRng() });
    expect(player.clubId).toBe(clubB.id);
  });

  it.each(['sale', 'loan'] as const)('lets an in-form settled starter stay instead of accepting a %s', (route) => {
    const { game, player } = market(72, 60, 20);
    game.clubs[clubB.id].reputation = 60;
    player.form = 9;
    player.seasonStats.ratingSum = 180;
    player.contractUntilSeason = 2029;
    if (route === 'loan') game.clubs[clubA.id].transferBudget = 0;
    const rng = deterministicRng();
    rng.chance = (probability) => probability >= 0.3;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng });
    expect(player.clubId).toBe(clubB.id);
  });

  it('lets a fringe player consider the same opportunity for more playing time', () => {
    const { game, player } = market(72, 60, 6);
    game.clubs[clubB.id].reputation = 60;
    player.form = 9;
    player.seasonStats.ratingSum = 54;
    player.contractUntilSeason = 2029;
    const rng = deterministicRng();
    rng.chance = (probability) => probability >= 0.3;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng });
    expect(player.clubId).toBe(clubA.id);
  });

  it('lets an expiring starter consider an offer that a settled starter declines', () => {
    const { game, player } = market(72, 60, 20);
    game.clubs[clubB.id].reputation = 60;
    player.form = 9;
    player.seasonStats.ratingSum = 180;
    const rng = deterministicRng();
    rng.chance = (probability) => probability >= 0.3;
    runTransferWeek({ state: game, window: 'offseason', week: 1, rng });
    expect(player.clubId).toBe(clubA.id);
  });
});

describe('releasePlayer', () => {
  it('moves a player to free agency once and records the transfer', () => {
    const game = gameWith(27, 22, 0);
    const player = Object.values(game.players).find((candidate) => candidate.clubId === clubA.id)!;
    releasePlayer(game, player.id);
    releasePlayer(game, player.id);
    expect(game.players[player.id].clubId).toBeNull();
    expect(game.seasons[0].freeAgentPlayerIds.filter((id) => id === player.id)).toHaveLength(1);
    expect(game.seasons[0].transfers).toHaveLength(1);
    expect(game.seasons[0].transfers[0]).toMatchObject({
      type: 'player',
      playerId: player.id,
      fromClubId: clubA.id,
      toClubId: null,
      fee: 0,
      salary: 0,
    });
  });
});

describe('runStaffMarket', () => {
  it('signs a missing head coach from the free-agent staff pool', () => {
    const game = gameWith(22, 22, 0);
    const coach = makeStaff({ id: 'staff:free-coach', clubId: null, role: 'head_coach', salary: 500_000 });
    game.staff[coach.id] = coach;
    game.seasons[0].freeAgentStaffIds = [coach.id];

    const transfers = runStaffMarket(game, createRng('staff-market'), 'midseason');

    expect(game.staff[coach.id].clubId).toBe(clubA.id);
    expect(game.seasons[0].freeAgentStaffIds).not.toContain(coach.id);
    expect(transfers.some((transfer) => (
      transfer.type === 'staff'
      && transfer.staffId === coach.id
      && transfer.fromClubId === null
      && transfer.toClubId === clubA.id
    ))).toBe(true);
  });

  it('allows a club to buy a player directly from another club with surplus at that position', () => {
    // Club A has 21 players (deficit at ST), Club B has 24 players (several STs)
    const game = gameWith(21, 24, 0);
    game.clubs[clubA.id].transferBudget = 20_000_000;
    game.clubs[clubB.id].transferBudget = 5_000_000;

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 18,
      rng: deterministicRng(),
    });

    const clubToClub = transfers.find((t) => t.fromClubId === clubB.id && t.toClubId === clubA.id);
    expect(clubToClub).toBeDefined();
    expect(clubToClub!.fee).toBeGreaterThan(0);
    expect(game.players[clubToClub!.playerId!].clubId).toBe(clubA.id);
  });

  it('snapshots player stats into clubHistory and resets seasonStats when transferred midseason', () => {
    const game = gameWith(21, 23, 0);
    // Give all players at club B some stats
    for (const player of Object.values(game.players)) {
      if (player.clubId === clubB.id) {
        player.seasonStats = {
          appearances: 14,
          goals: 9,
          assists: 5,
          yellowCards: 1,
          redCards: 0,
          minutes: 1100,
          ratingSum: 102.5,
        };
      }
    }

    const transfers = runTransferWeek({
      state: game,
      window: 'midseason',
      week: 19,
      rng: deterministicRng(),
    });

    const clubToClub = transfers.find((t) => t.fromClubId === clubB.id && t.toClubId === clubA.id);
    expect(clubToClub).toBeDefined();

    const transferredPlayer = game.players[clubToClub!.playerId!];
    expect(transferredPlayer.clubId).toBe(clubA.id);
    expect(transferredPlayer.seasonStats.appearances).toBe(0);
    expect(transferredPlayer.seasonStats.goals).toBe(0);

    const historyEntry = transferredPlayer.clubHistory.find(
      (h) => h.clubId === clubB.id && h.seasonId === game.seasons[0].id,
    );
    expect(historyEntry).toBeDefined();
    expect(historyEntry?.appearances).toBe(14);
    expect(historyEntry?.goals).toBe(9);
  });

  it.each(['midseason', 'offseason'] as const)('preserves outgoing coach and promoted assistant history when poaching during %s', (window) => {
    const game = gameWith(22, 22, 0);
    game.seasons[0].phase = window;
    game.seasons[0].offseasonWeek = window === 'offseason' ? 1 : 0;
    game.clubs[clubA.id].reputation = 85;
    game.clubs[clubB.id].reputation = 60;

    const coachB = makeStaff({
      id: 'staff:coach-b',
      clubId: clubB.id,
      role: 'head_coach',
      salary: 200_000,
      clubHistory: [{ seasonId: 'season:2024-25', clubId: clubB.id, role: 'head_coach' }],
    });
    const assistantB = makeStaff({
      id: 'staff:asst-b',
      clubId: clubB.id,
      role: 'assistant',
      salary: 100_000,
      clubHistory: [{ seasonId: 'season:2024-25', clubId: clubB.id, role: 'assistant' }],
    });
    const freeCoach = makeStaff({
      id: 'staff:free-replacement',
      clubId: null,
      role: 'head_coach',
      salary: 150_000,
    });

    game.staff[coachB.id] = coachB;
    game.staff[assistantB.id] = assistantB;
    game.staff[freeCoach.id] = freeCoach;
    game.seasons[0].freeAgentStaffIds = [freeCoach.id];

    // Club A has no head coach
    const transfers = runStaffMarket(game, deterministicRng(), window);

    // Head coach was poached from Club B to Club A
    const poached = transfers.find((t) => t.staffId === coachB.id && t.fromClubId === clubB.id && t.toClubId === clubA.id);
    expect(poached).toBeDefined();
    expect(game.staff[coachB.id].clubId).toBe(clubA.id);
    if (window === 'midseason') {
      expect(coachB.clubHistory).toContainEqual({ seasonId: 'season:2025-26', clubId: clubB.id, role: 'head_coach' });
      expect(coachB.clubHistory).toContainEqual({ seasonId: 'season:2025-26', clubId: clubA.id, role: 'head_coach' });
      expect(assistantB.clubHistory).toContainEqual({ seasonId: 'season:2025-26', clubId: clubB.id, role: 'assistant' });
    }

    // Club B is NOT left without a head coach (either assistant promoted or free replacement hired)
    const clubBCoaches = Object.values(game.staff).filter((s) => s.clubId === clubB.id && s.role === 'head_coach');
    expect(clubBCoaches).toHaveLength(1);
  });

  it('skips unaffordable high-reputation blocks accurately when weak clubs search a large transfer pool', () => {
    const comp = makeCompetition({ id: 'competition:multi-tier', teamCount: 140, tier: 1 });
    const clubsMap: Record<string, typeof clubA> = {};
    const playersMap: Record<string, ReturnType<typeof makePlayer>> = {};
    const clubIds: string[] = [];

    // 70 rich elite clubs (rep 85, expensive players) + 70 weak tier-3 clubs (rep 40, cheap players)
    for (let c = 0; c < 140; c += 1) {
      const elite = c < 70;
      const cid = `club:t-${String(c).padStart(3, '0')}`;
      clubIds.push(cid);
      clubsMap[cid] = makeClub({
        id: cid,
        name: `Club ${c}`,
        competitionId: comp.id,
        reputation: elite ? 85 : 40,
        transferBudget: elite ? 100_000_000 : 1_500_000,
        wageBudget: elite ? 200_000_000 : 3_000_000,
      });
      const squadCount = elite ? 24 : (c === 70 ? 21 : 24);
      for (let p = 0; p < squadCount; p += 1) {
        const pid = `player:t-${String(c).padStart(3, '0')}-${p}`;
        playersMap[pid] = makePlayer({
          id: pid,
          clubId: cid,
          position: p < 2 ? 'GK' : p % 3 === 0 ? 'CB' : p % 3 === 1 ? 'CM' : 'ST',
          value: elite ? 40_000_000 : 200_000,
          salary: elite ? 5_000_000 : 50_000,
          contractUntilSeason: 2028,
          attributes: {
            pace: elite ? 75 : 45, shooting: elite ? 75 : 45, passing: elite ? 75 : 45,
            dribbling: elite ? 75 : 45, defending: elite ? 75 : 45, physical: elite ? 75 : 45,
            goalkeeping: elite ? 75 : 45, potential: elite ? 80 : 55,
          },
        });
      }
    }

    const season = makeSeason({
      id: 'season:2025-26',
      year: 2025,
      competitionClubs: { [comp.id]: clubIds },
      freeAgentPlayerIds: [],
    });
    const state = makeGameState({
      competitions: { [comp.id]: comp },
      clubs: clubsMap,
      players: playersMap,
      seasons: [season],
      currentSeasonId: season.id,
    });

    const t0 = performance.now();
    const moves = runTransferWeek({
      state,
      window: 'midseason',
      week: 18,
      rng: createRng('multi-tier-block-skip'),
    });
    const elapsedMs = performance.now() - t0;

    // Weak club 70 (short squad of 21) must still find an affordable transfer from another weak club
    const weakClubMove = moves.find((t) => t.toClubId === 'club:t-070');
    expect(weakClubMove).toBeDefined();
    expect(state.clubs['club:t-070'].transferBudget).toBeGreaterThanOrEqual(0);
    expect(elapsedMs).toBeLessThan(1_000);
  });

  function gameWithNationalCoach() {
    const game = gameWith(22, 22, 0);
    game.countries['country:bra'] = makeCountry({
      id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br',
      confederation: 'CONMEBOL', strength: 5, fifaRank: 5,
    });
    game.clubs[clubA.id].reputation = 98;
    const coach = makeStaff({
      id: 'staff:nt-coach', clubId: null, nationalTeamId: 'nt:senior:country:bra',
      role: 'head_coach', salary: 300_000, nationalityId: 'country:bra',
    });
    game.staff[coach.id] = coach;
    game.nationalTeams = {
      'nt:senior:country:bra': {
        id: 'nt:senior:country:bra', countryId: 'country:bra', tier: 'senior', active: true,
        fifaPoints: 1600, fifaRank: 5, previousFifaRank: 5, strengthTier: 'strong',
        headCoachId: coach.id, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
      },
    };
    return { game, coach };
  }

  it.each(['midseason', 'offseason'] as const)('keeps national history accurate when a club poaches its coach during %s', (window) => {
    const { game, coach } = gameWithNationalCoach();
    game.seasons[0].phase = window;
    game.seasons[0].offseasonWeek = window === 'offseason' ? 7 : 0;
    coach.nationalTeamHistory = [{ seasonId: 'season:2024-25', nationalTeamId: 'nt:senior:country:bra', role: 'head_coach' }];
    if (window === 'offseason') {
      coach.nationalTeamHistory.push({ seasonId: 'season:2026-27', nationalTeamId: 'nt:senior:country:bra', role: 'head_coach' });
    }
    const transfers = runStaffMarket(game, createRng('nt-poach-2'), window);

    const move = transfers.find((t) => (
      t.staffId === coach.id && t.fromNationalTeamId === 'nt:senior:country:bra' && t.toClubId === clubA.id
    ));
    expect(move).toBeDefined();
    expect(game.staff[coach.id].clubId).toBe(clubA.id);
    expect(game.staff[coach.id].nationalTeamId).toBeNull();
    if (window === 'midseason') {
      expect(coach.nationalTeamHistory).toContainEqual({ seasonId: 'season:2025-26', nationalTeamId: 'nt:senior:country:bra', role: 'head_coach' });
    } else {
      expect(coach.nationalTeamHistory).toEqual([{ seasonId: 'season:2024-25', nationalTeamId: 'nt:senior:country:bra', role: 'head_coach' }]);
    }
    expect(game.nationalTeams!['nt:senior:country:bra'].headCoachId).toBeTruthy();
    expect(game.nationalTeams!['nt:senior:country:bra'].headCoachId).not.toBe(coach.id);
    for (const member of Object.values(game.staff)) {
      expect(member.clubId === null || member.nationalTeamId == null).toBe(true);
    }
  });

  it('respects the reputation gate for national team coaches', () => {
    const { game, coach } = gameWithNationalCoach();
    game.clubs[clubA.id].reputation = 40;
    const transfers = runStaffMarket(game, createRng('nt-poach-blocked'), 'midseason');
    expect(transfers.some((t) => t.staffId === coach.id)).toBe(false);
    expect(game.staff[coach.id].nationalTeamId).toBe('nt:senior:country:bra');
  });
});

it.each(['midseason', 'offseason'] as const)('records staff hiring in the correct season during %s', (window) => {
 const game = gameWith(22, 22);
 game.seasons[0].phase = window;
 game.seasons[0].offseasonWeek = window === 'offseason' ? 1 : 0;
 const coach = makeStaff({ id: 'staff:new', clubId: null, role: 'head_coach', salary: 500_000 });
 game.staff[coach.id] = coach;
 game.seasons[0].freeAgentStaffIds = [coach.id];
 runStaffMarket(game, createRng('staff-market'), window);
 expect(coach.clubHistory).toContainEqual({ seasonId: window === 'offseason' ? 'season:2026-27' : 'season:2025-26', clubId: clubA.id, role: 'head_coach' });
});

it('removes unstarted next-season clubHistory when a coach leaves a club during offseason', () => {
  const game = gameWith(22, 22);
  game.seasons[0].phase = 'offseason';
  game.seasons[0].offseasonWeek = 3;
  const oldCoach = makeStaff({
    id: 'staff:departing-club-coach',
    clubId: clubA.id,
    role: 'head_coach',
    clubHistory: [
      { seasonId: 'season:2025-26', clubId: clubA.id, role: 'head_coach' },
      { seasonId: 'season:2026-27', clubId: clubA.id, role: 'head_coach' },
    ],
  });
  const clubBCoach = makeStaff({
    id: 'staff:club-b-coach',
    clubId: clubB.id,
    role: 'head_coach',
  });
  const replacement = makeStaff({
    id: 'staff:free-replacement',
    clubId: null,
    role: 'head_coach',
  });
  game.staff[oldCoach.id] = oldCoach;
  game.staff[clubBCoach.id] = clubBCoach;
  game.staff[replacement.id] = replacement;
  game.seasons[0].freeAgentStaffIds = [replacement.id];

  const rng = createRng('sack-offseason');
  let sacked = false;
  rng.chance = (p) => {
    if (p === 0.08 && !sacked) {
      sacked = true;
      return true;
    }
    return false;
  };
  runStaffMarket(game, rng, 'offseason', 3);

  expect(game.staff[oldCoach.id].clubId).toBeNull();
  expect(game.staff[oldCoach.id].clubHistory).toEqual([
    { seasonId: 'season:2025-26', clubId: clubA.id, role: 'head_coach' },
  ]);
});

describe('runStaffMarket regional & realism destination rules', () => {
  it.each(['head_coach', 'assistant'] as const)('blocks an elite domestic %s from joining a weak club', (role) => {
    const game = gameWith(22, 22);
    game.clubs[clubA.id].reputation = 35;
    delete game.clubs[clubB.id];
    const coach = makeStaff({ id: 'staff:elite', role, clubId: null });
    game.staff = { [coach.id]: coach };
    game.seasons[0].freeAgentStaffIds = [coach.id];
    runStaffMarket(game, deterministicRng(), 'offseason', 1);
    expect(coach.clubId).toBeNull();
    expect(game.seasons[0].freeAgentStaffIds).toContain(coach.id);
  });

  it.each(['head_coach', 'assistant'] as const)('allows a suitable %s to join a mid-table club', (role) => {
    const game = gameWith(22, 22);
    game.clubs[clubA.id].reputation = 70;
    delete game.clubs[clubB.id];
    const coach = makeStaff({ id: 'staff:mid-level', role, clubId: null });
    game.staff = { [coach.id]: coach };
    game.seasons[0].freeAgentStaffIds = [coach.id];
    runStaffMarket(game, deterministicRng(), 'offseason', 1);
    expect(coach.clubId).toBe(clubA.id);
  });

  it.each(['head_coach', 'assistant'] as const)('preserves the former club level of a free-agent %s', (role) => {
    const game = gameWith(22, 22);
    game.clubs[clubA.id].reputation = 40;
    game.clubs[clubB.id].reputation = 90;
    const coach = makeStaff({
      id: 'staff:former-elite', role, clubId: null,
      attributes: { tactics: 70, motivation: 70, youth: 70, negotiation: 70 },
      clubHistory: [{ seasonId: game.currentSeasonId, clubId: clubB.id, role }],
    });
    game.staff = {
      [coach.id]: coach,
      'staff:b-head': makeStaff({ id: 'staff:b-head', clubId: clubB.id, role: 'head_coach' }),
      'staff:b-assistant': makeStaff({ id: 'staff:b-assistant', clubId: clubB.id, role: 'assistant' }),
    };
    game.seasons[0].freeAgentStaffIds = [coach.id];
    const rng = deterministicRng();
    rng.chance = () => false;
    runStaffMarket(game, rng, 'offseason', 1);
    expect(coach.clubId).toBeNull();
  });

  function multiContinentCountries() {
    return {
      'country:eng': makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', confederation: 'UEFA', strength: 5, fifaRank: 4 }),
      'country:kor': makeCountry({ id: 'country:kor', name: 'South Korea', code: 'KOR', confederation: 'AFC', strength: 4, fifaRank: 30 }),
      'country:jpn': makeCountry({ id: 'country:jpn', name: 'Japan', code: 'JPN', confederation: 'AFC', strength: 4, fifaRank: 17 }),
      'country:afg': makeCountry({ id: 'country:afg', name: 'Afghanistan', code: 'AFG', confederation: 'AFC', strength: 1, fifaRank: 168 }),
      'country:sen': makeCountry({ id: 'country:sen', name: 'Senegal', code: 'SEN', confederation: 'CAF', strength: 4, fifaRank: 18 }),
      'country:mar': makeCountry({ id: 'country:mar', name: 'Morocco', code: 'MAR', confederation: 'CAF', strength: 4, fifaRank: 5 }),
    };
  }

  it('leaves a Korean free-agent coach unemployed instead of sending them to a European club', () => {
    const game = gameWith(22, 22, 0);
    game.countries = multiContinentCountries();
    const korCoach = makeStaff({
      id: 'staff:kor-free',
      clubId: null,
      nationalityId: 'country:kor',
      role: 'head_coach',
      attributes: { tactics: 84, motivation: 82, youth: 75, negotiation: 76 },
    });
    game.staff[korCoach.id] = korCoach;
    game.seasons[0].freeAgentStaffIds = [korCoach.id];

    const transfers = runStaffMarket(game, deterministicRng(), 'offseason', 1);

    expect(korCoach.clubId).toBeNull();
    expect(game.seasons[0].freeAgentStaffIds).toContain(korCoach.id);
    expect(transfers.some((t) => t.staffId === korCoach.id)).toBe(false);
  });

  it('prevents European clubs from poaching a Korean coach from a Korean club or South Korea national team', () => {
    const game = gameWith(22, 22, 0);
    game.countries = multiContinentCountries();
    game.clubs[clubA.id].countryId = 'country:eng';
    game.clubs[clubA.id].reputation = 92;
    game.clubs[clubB.id].countryId = 'country:kor';
    game.clubs[clubB.id].reputation = 70;

    const korClubCoach = makeStaff({
      id: 'staff:kor-club-hc',
      clubId: clubB.id,
      nationalityId: 'country:kor',
      role: 'head_coach',
      salary: 150_000,
    });
    const korNtCoach = makeStaff({
      id: 'staff:kor-nt-hc',
      clubId: null,
      nationalTeamId: 'nt:senior:country:kor',
      nationalityId: 'country:kor',
      role: 'head_coach',
      salary: 200_000,
    });
    game.staff[korClubCoach.id] = korClubCoach;
    game.staff[korNtCoach.id] = korNtCoach;
    game.nationalTeams = {
      'nt:senior:country:kor': {
        id: 'nt:senior:country:kor',
        countryId: 'country:kor',
        tier: 'senior',
        active: true,
        fifaPoints: 1520,
        fifaRank: 30,
        previousFifaRank: 30,
        strengthTier: 'average',
        headCoachId: korNtCoach.id,
        assistantCoachId: null,
        squadPlayerIds: [],
        form: [],
        honors: [],
      },
    };
    game.seasons[0].nationalCoachReviewedWindows = ['offseason'];

    const transfers = runStaffMarket(game, deterministicRng(), 'offseason', 1);

    expect(korClubCoach.clubId).toBe(clubB.id);
    expect(korNtCoach.nationalTeamId).toBe('nt:senior:country:kor');
    expect(korNtCoach.clubId).toBeNull();
    expect(transfers.some((t) => t.toClubId === clubA.id && (t.staffId === korClubCoach.id || t.staffId === korNtCoach.id))).toBe(false);
  });

  it('routes a Korean free-agent coach to a Korean club or another Asian club, preferring domestic', () => {
    const game = gameWith(22, 22, 0);
    game.countries = multiContinentCountries();
    game.clubs[clubA.id].countryId = 'country:eng';
    game.clubs[clubA.id].reputation = 90;
    game.clubs[clubB.id].countryId = 'country:jpn';
    game.clubs[clubB.id].reputation = 72;
    const korClub = makeClub({
      id: 'club:kor-ulsan',
      name: 'Ulsan',
      countryId: 'country:kor',
      competitionId: competition.id,
      reputation: 72,
    });
    game.clubs[korClub.id] = korClub;

    const korCoach = makeStaff({
      id: 'staff:kor-free-1',
      clubId: null,
      nationalityId: 'country:kor',
      role: 'head_coach',
      attributes: { tactics: 76, motivation: 74, youth: 70, negotiation: 70 },
    });
    const jpnCoach = makeStaff({
      id: 'staff:jpn-free-1',
      clubId: null,
      nationalityId: 'country:jpn',
      role: 'head_coach',
      attributes: { tactics: 76, motivation: 74, youth: 70, negotiation: 70 },
    });
    game.staff[korCoach.id] = korCoach;
    game.staff[jpnCoach.id] = jpnCoach;
    game.seasons[0].freeAgentStaffIds = [korCoach.id, jpnCoach.id];

    runStaffMarket(game, deterministicRng(), 'offseason', 1);

    // Domestic preference: Japan club picks Japanese coach, Korea club picks Korean coach, England hires neither
    expect(jpnCoach.clubId).toBe(clubB.id);
    expect(korCoach.clubId).toBe(korClub.id);

    // When only another Asian club has an opening (no Korean club open), Korean coach can join another Asian club
    const asiaOnly = gameWith(22, 22, 0);
    asiaOnly.countries = multiContinentCountries();
    asiaOnly.clubs[clubA.id].countryId = 'country:eng';
    asiaOnly.clubs[clubB.id].countryId = 'country:jpn';
    asiaOnly.clubs[clubB.id].reputation = 72;
    const korCoach2 = makeStaff({
      id: 'staff:kor-free-2',
      clubId: null,
      nationalityId: 'country:kor',
      role: 'head_coach',
      attributes: { tactics: 74, motivation: 72, youth: 70, negotiation: 70 },
    });
    asiaOnly.staff[korCoach2.id] = korCoach2;
    asiaOnly.seasons[0].freeAgentStaffIds = [korCoach2.id];

    runStaffMarket(asiaOnly, deterministicRng(), 'offseason', 1);
    expect(korCoach2.clubId).toBe(clubB.id);
  });

  it('applies the same continental and level-fit rules to African coaches and weak clubs', () => {
    const game = gameWith(22, 22, 0);
    game.countries = multiContinentCountries();
    game.clubs[clubA.id].countryId = 'country:eng';
    game.clubs[clubA.id].reputation = 88;
    game.clubs[clubB.id].countryId = 'country:mar';
    game.clubs[clubB.id].reputation = 68;
    const weakAfcClub = makeClub({
      id: 'club:afg-kabul',
      name: 'Kabul',
      countryId: 'country:afg',
      competitionId: competition.id,
      reputation: 32,
    });
    game.clubs[weakAfcClub.id] = weakAfcClub;

    const senCoach = makeStaff({
      id: 'staff:sen-free',
      clubId: null,
      nationalityId: 'country:sen',
      role: 'head_coach',
      attributes: { tactics: 76, motivation: 74, youth: 70, negotiation: 70 },
    });
    const topKorCoach = makeStaff({
      id: 'staff:kor-elite-free',
      clubId: null,
      nationalityId: 'country:kor',
      role: 'head_coach',
      attributes: { tactics: 84, motivation: 82, youth: 78, negotiation: 78 },
    });
    game.staff[senCoach.id] = senCoach;
    game.staff[topKorCoach.id] = topKorCoach;
    game.seasons[0].freeAgentStaffIds = [senCoach.id, topKorCoach.id];

    runStaffMarket(game, deterministicRng(), 'offseason', 1);

    // Senegalese coach goes to Moroccan (CAF) club, never England
    expect(senCoach.clubId).toBe(clubB.id);
    // Top Korean coach is not signed by a rep-32 Afghanistan club or England -> stays unemployed
    expect(topKorCoach.clubId).toBeNull();
  });
});
