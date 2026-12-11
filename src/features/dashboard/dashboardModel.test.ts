import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Competition, GameState, Player, Season, Transfer } from '../../domain/types';
import {
  makeClub,
  makeCompetition,
  makeCountry,
  makeFixture,
  makeGameState,
  makeMatch,
  makePlayer,
  makeSeason,
  makeStanding,
} from '../../test/fixtures';
import {
  DEFAULT_FOCUS_LEAGUE_ID,
  buildDashboardModel,
  describeTransferWindow,
  getLatestPlayedWeek,
  getLeadMatch,
  getLeagueOptions,
  getMatchScorers,
  getWeekResults,
  readStoredFocusLeague,
  resolveFocusLeagueId,
  writeStoredFocusLeague,
} from './dashboardModel';

const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });

const competitions: Record<string, Competition> = {
  'competition:tier-1': makeCompetition({ id: 'competition:tier-1', name: 'A League', shortName: 'A', type: 'league', tier: 1, teamCount: 2 }),
  'competition:zeta-league': makeCompetition({ id: 'competition:zeta-league', name: 'Zeta League', shortName: 'Zeta', type: 'league', tier: 1, teamCount: 2 }),
  'competition:tier-2': makeCompetition({ id: 'competition:tier-2', name: 'B League', shortName: 'B', type: 'league', tier: 2, teamCount: 2 }),
  'competition:empty': makeCompetition({ id: 'competition:empty', name: 'Empty League', shortName: 'Empty', type: 'league', tier: 1, teamCount: 0 }),
  'competition:cup': makeCompetition({ id: 'competition:cup', name: 'Cup', shortName: 'Cup', type: 'cup', tier: null, teamCount: 8, format: 'single_elimination' }),
};

const clubs = {
  'club:a1': makeClub({ id: 'club:a1', name: 'Alpha', competitionId: 'competition:tier-1', reputation: 80 }),
  'club:a2': makeClub({ id: 'club:a2', name: 'Beta', competitionId: 'competition:tier-1', reputation: 70 }),
  'club:b1': makeClub({ id: 'club:b1', name: 'Gamma', competitionId: 'competition:tier-2', reputation: 60 }),
  'club:b2': makeClub({ id: 'club:b2', name: 'Delta', competitionId: 'competition:tier-2', reputation: 50 }),
};

function makeScorers(): Record<string, Player> {
  return Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => {
      const goals = 6 - index;
      const player = makePlayer({
        id: `player:scorer-${index + 1}`,
        clubId: index % 2 === 0 ? 'club:a1' : 'club:a2',
        displayName: `Scorer ${index + 1}`,
        nationalityId: england.id,
        seasonStats: { appearances: 1, goals, assists: index, yellowCards: 0, redCards: 0, minutes: 90, ratingSum: 7 },
      });
      return [player.id, player];
    }),
  );
}

function makeTransfers(): Transfer[] {
  return [4, 1, 3, 2].map((week, index) => ({
    id: `transfer:${index + 1}`,
    seasonId: 'season:2025-26',
    type: 'player',
    window: 'midseason',
    week,
    playerId: `player:scorer-${index + 1}`,
    fromClubId: 'club:a1',
    toClubId: 'club:a2',
    fee: 1_000_000,
    salary: 50_000,
  }));
}

function baseSeason(overrides: Partial<Season> = {}): Season {
  const weekOne = makeMatch({
    id: 'match:older',
    competitionId: 'competition:tier-1',
    week: 1,
    homeClubId: 'club:a1',
    awayClubId: 'club:b1',
    homeScore: 1,
    awayScore: 0,
  });
  const lead = makeMatch({
    id: 'match:strong',
    competitionId: 'competition:tier-1',
    week: 2,
    date: '2025-08-23',
    homeClubId: 'club:a1',
    awayClubId: 'club:a2',
    homeScore: 3,
    awayScore: 1,
  });
  const other = makeMatch({
    id: 'match:second',
    competitionId: 'competition:tier-2',
    week: 2,
    date: '2025-08-24',
    homeClubId: 'club:b1',
    awayClubId: 'club:b2',
    homeScore: 0,
    awayScore: 0,
  });

  return makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 3,
    competitionClubs: {
      'competition:tier-1': ['club:a1', 'club:a2'],
      'competition:zeta-league': [],
      'competition:tier-2': ['club:b1', 'club:b2'],
      'competition:empty': [],
    },
    standings: {
      'competition:tier-1': [
        makeStanding({ competitionId: 'competition:tier-1', clubId: 'club:a1', points: 6, played: 2 }),
        makeStanding({ competitionId: 'competition:tier-1', clubId: 'club:a2', points: 0, played: 2 }),
      ],
      'competition:tier-2': [
        makeStanding({ competitionId: 'competition:tier-2', clubId: 'club:b1', points: 4, played: 2 }),
        makeStanding({ competitionId: 'competition:tier-2', clubId: 'club:b2', points: 1, played: 2 }),
      ],
    },
    fixtures: [
      makeFixture({ id: 'fixture:old', competitionId: 'competition:tier-1', week: 1, status: 'completed', matchId: weekOne.id }),
      makeFixture({ id: 'fixture:strong', competitionId: 'competition:tier-1', week: 2, status: 'completed', matchId: lead.id }),
      makeFixture({ id: 'fixture:second', competitionId: 'competition:tier-2', week: 2, status: 'completed', matchId: other.id }),
      makeFixture({ id: 'fixture:next-1', competitionId: 'competition:tier-1', week: 3, homeClubId: 'club:a1', awayClubId: 'club:b1' }),
      makeFixture({ id: 'fixture:next-2', competitionId: 'competition:tier-2', week: 3, homeClubId: 'club:a2', awayClubId: 'club:b2' }),
    ],
    matches: { [weekOne.id]: weekOne, [lead.id]: lead, [other.id]: other },
    transfers: makeTransfers(),
    ...overrides,
  });
}

function baseGame(season: Season, competitionMap: Record<string, Competition> = competitions): GameState {
  return makeGameState({
    countries: { [england.id]: england },
    competitions: competitionMap,
    clubs,
    players: makeScorers(),
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function makeGame(overrides: Partial<Season> = {}) {
  const season = baseSeason(overrides);
  return baseGame(season);
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('getLeagueOptions', () => {
  it('lists only leagues that have clubs in the season, tier first then name', () => {
    const season = baseSeason({
      competitionClubs: {
        'competition:tier-2': ['club:b1', 'club:b2'],
        'competition:tier-1': ['club:a1', 'club:a2'],
        'competition:zeta-league': ['club:a1'],
        'competition:empty': [],
      },
    });

    expect(getLeagueOptions(baseGame(season), season).map((competition) => competition.id)).toEqual([
      'competition:tier-1',
      'competition:zeta-league',
      'competition:tier-2',
    ]);
  });
});

describe('resolveFocusLeagueId', () => {
  it('prefers a valid stored focus, then the default league, then the first option', () => {
    const season = baseSeason({
      competitionClubs: {
        ...baseSeason().competitionClubs,
        'competition:eng-premier-league': ['club:a1', 'club:a2'],
      },
    });
    const game = baseGame(season, {
      ...competitions,
      'competition:eng-premier-league': makeCompetition({ id: DEFAULT_FOCUS_LEAGUE_ID, name: 'Premier League', tier: 1, teamCount: 2 }),
    });

    expect(resolveFocusLeagueId(game, season, 'competition:tier-2')).toBe('competition:tier-2');
    expect(resolveFocusLeagueId(game, season, 'competition:missing')).toBe(DEFAULT_FOCUS_LEAGUE_ID);
    expect(resolveFocusLeagueId(game, season, null)).toBe(DEFAULT_FOCUS_LEAGUE_ID);
  });

  it('falls back to the first league when the default is absent', () => {
    const season = baseSeason();
    expect(resolveFocusLeagueId(baseGame(season), season, 'competition:missing')).toBe('competition:tier-1');
  });

  it('returns null when the career has no leagues with clubs', () => {
    const season = baseSeason({
      competitionClubs: { 'competition:cup': ['club:a1', 'club:a2'] },
    });
    const game = baseGame(season, { 'competition:cup': competitions['competition:cup'] });
    expect(resolveFocusLeagueId(game, season, null)).toBeNull();
  });
});

describe('focus league storage', () => {
  it('reads and writes the focus league, swallowing storage errors', () => {
    writeStoredFocusLeague('competition:tier-2');
    expect(readStoredFocusLeague()).toBe('competition:tier-2');

    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readStoredFocusLeague()).toBeNull();
    getItem.mockRestore();

    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => writeStoredFocusLeague('competition:tier-1')).not.toThrow();
    setItem.mockRestore();
  });
});

describe('describeTransferWindow', () => {
  it('describes every transfer window phase', () => {
    expect(describeTransferWindow(baseSeason({ currentWeek: 3 }))).toBe('Mid-season window opens in week 18.');
    expect(describeTransferWindow(baseSeason({ phase: 'midseason', currentWeek: 17 }))).toBe('Mid-season window open. Clubs complete moves automatically.');
    expect(describeTransferWindow(baseSeason({ currentWeek: 18 }))).toBe('Clubs can complete moves this week.');
    expect(describeTransferWindow(baseSeason({ currentWeek: 21 }))).toBe('Clubs can complete moves this week.');
    expect(describeTransferWindow(baseSeason({ currentWeek: 22 }))).toBe('Off-season window opens after week 34.');
    expect(describeTransferWindow(baseSeason({ phase: 'offseason', offseasonWeek: 2 }))).toBe('Off-season window open until the new season starts.');
  });
});

describe('match selection', () => {
  it('selects the latest played week and its strongest match as the lead', () => {
    const season = baseSeason();
    const game = baseGame(season);

    expect(getLatestPlayedWeek(season)).toBe(2);
    expect(getLeadMatch(game, season)?.id).toBe('match:strong');
    expect(buildDashboardModel(game, null).leadMatch?.id).toBe('match:strong');
  });

  it('returns only other matches from that week, lead excluded and capped', () => {
    const season = baseSeason();
    const game = baseGame(season);

    expect(getWeekResults(game, season, 2, 'match:strong', 4).map((match) => match.id)).toEqual(['match:second']);
    expect(getWeekResults(game, season, 2, 'match:strong', 0)).toEqual([]);
    expect(buildDashboardModel(game, null).results.map((match) => match.id)).toEqual(['match:second']);
  });

  it('returns the biggest scheduled fixtures for the current week', () => {
    const model = buildDashboardModel(makeGame(), null);
    expect(model.upcoming.map((fixture) => fixture.id)).toEqual(['fixture:next-1', 'fixture:next-2']);
  });

  it('uses the strongest upcoming fixture as the lead when nothing has been played', () => {
    const season = baseSeason({ currentWeek: 1, matches: {}, transfers: [] });
    const game = baseGame(season, {
      ...competitions,
      'competition:tier-1': makeCompetition({ id: 'competition:tier-1', name: 'A League', shortName: 'A', type: 'league', tier: 1, teamCount: 2 }),
    });
    const model = buildDashboardModel(game, null);

    expect(model.latestWeek).toBeNull();
    expect(model.leadMatch).toBeNull();
    expect(model.leadFixture?.id).toBe('fixture:next-1');
    expect(model.upcoming.map((fixture) => fixture.id)).toEqual(['fixture:next-2']);
  });
});

describe('getMatchScorers', () => {
  it('groups scorers by team with minutes, marking penalties and own goals', () => {
    const game = makeGame();
    const match = makeMatch({
      homeClubId: 'club:a1',
      awayClubId: 'club:a2',
      events: [
        { id: 'ev:1', minute: 70, type: 'goal', clubId: 'club:a1', playerId: 'player:scorer-1', scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:2', minute: 10, type: 'penalty_goal', clubId: 'club:a1', playerId: 'player:scorer-2', scoreAfter: { home: 1, away: 0 } },
        { id: 'ev:3', minute: 30, type: 'own_goal', clubId: 'club:a2', playerId: 'player:scorer-3', scoreAfter: { home: 2, away: 0 } },
        { id: 'ev:4', minute: 50, type: 'goal', clubId: 'club:a1', playerId: 'player:scorer-6', scoreAfter: { home: 3, away: 0 } },
        { id: 'ev:5', minute: 20, type: 'yellow_card', clubId: 'club:a2', playerId: 'player:scorer-5' },
        { id: 'ev:6', minute: 60, type: 'goal', clubId: 'club:a1', playerId: 'player:scorer-5', scoreAfter: { home: 4, away: 0 } },
        { id: 'ev:7', minute: 40, type: 'goal', clubId: 'club:a1', playerId: 'player:scorer-6', scoreAfter: { home: 5, away: 0 } },
        { id: 'ev:8', minute: 80, type: 'goal', clubId: 'club:a2', playerId: 'player:scorer-1', scoreAfter: { home: 5, away: 1 } },
      ],
    });

    expect(getMatchScorers(game, match)).toEqual({
      home: [
        { playerId: 'player:scorer-2', name: 'Scorer 2', minutes: ["10' (pen)"] },
        { playerId: 'player:scorer-3', name: 'Scorer 3', minutes: ["30' (OG)"] },
        { playerId: 'player:scorer-6', name: 'Scorer 6', minutes: ["40'", "50'"] },
        { playerId: 'player:scorer-5', name: 'Scorer 5', minutes: ["60'"] },
        { playerId: 'player:scorer-1', name: 'Scorer 1', minutes: ["70'"] },
      ],
      away: [
        { playerId: 'player:scorer-1', name: 'Scorer 1', minutes: ["80'"] },
      ],
    });
  });
});

describe('buildDashboardModel', () => {
  it('builds the focus table, five scorers, three transfers, and the transfer note', () => {
    const model = buildDashboardModel(makeGame(), null);

    expect(model.focusCompetition?.id).toBe('competition:tier-1');
    expect(model.focusTable[0]?.clubId).toBe('club:a1');
    expect(model.scorers).toHaveLength(5);
    expect(model.scorers[0]?.goals).toBe(6);
    expect(model.transfers).toHaveLength(3);
    expect(model.transfers.map((transfer) => transfer.week)).toEqual([4, 3, 2]);
    expect(model.transferNote).toBe('Mid-season window opens in week 18.');
    expect(model.transferStatus).toEqual({ open: false, label: 'Window closed' });
  });

  it('uses the stored focus league for the table and champion lookup', () => {
    const model = buildDashboardModel(makeGame(), 'competition:tier-2');
    expect(model.focusCompetition?.id).toBe('competition:tier-2');
    expect(model.focusTable[0]?.clubId).toBe('club:b1');
  });

  it('hides the focus league when the career has no leagues', () => {
    const season = baseSeason({ competitionClubs: { 'competition:cup': ['club:a1', 'club:a2'] } });
    const game = baseGame(season, { 'competition:cup': competitions['competition:cup'] });
    const model = buildDashboardModel(game, null);

    expect(model.leagues).toEqual([]);
    expect(model.focusCompetition).toBeNull();
    expect(model.focusTable).toEqual([]);
    expect(model.championId).toBeNull();
  });
});
