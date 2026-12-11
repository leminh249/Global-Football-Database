import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import type { Competition, Season } from '../../domain/types';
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
import { DashboardPage } from './DashboardPage';

interface SetupOptions {
  season?: Partial<Season>;
  competitions?: Record<string, Competition>;
  alphaName?: string;
  leadPenalties?: { home: number; away: number };
}

function setup(options: SetupOptions = {}) {
  window.localStorage.clear();

  const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
  const mini = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
  const other = makeCompetition({ id: 'competition:other', name: 'Other League', shortName: 'Other', teamCount: 2, tier: 2, type: 'league' });
  const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'UEFA Champions League', shortName: 'UCL', teamCount: 2, tier: null, type: 'continental', format: 'continental_league_phase' });

  const alpha = makeClub({ id: 'club:alpha', name: options.alphaName ?? 'Alpha', competitionId: mini.id, reputation: 80 });
  const beta = makeClub({ id: 'club:beta', name: 'Beta', competitionId: mini.id, reputation: 70 });
  const gamma = makeClub({ id: 'club:gamma', name: 'Gamma', competitionId: other.id, reputation: 60 });
  const delta = makeClub({ id: 'club:delta', name: 'Delta', competitionId: other.id, reputation: 50 });

  const leagueAce = makePlayer({
    id: 'player:league', clubId: alpha.id, displayName: 'League Ace', nationalityId: england.id,
    seasonStats: { appearances: 2, goals: 5, assists: 1, yellowCards: 0, redCards: 0, minutes: 180, ratingSum: 15.6 },
  });
  const uclHero = makePlayer({
    id: 'player:ucl', clubId: beta.id, displayName: 'UCL Hero', nationalityId: england.id,
    seasonStats: { appearances: 2, goals: 2, assists: 0, yellowCards: 0, redCards: 0, minutes: 180, ratingSum: 15 },
  });
  const betaBack = makePlayer({
    id: 'player:back', clubId: beta.id, displayName: 'Beta Back', nationalityId: england.id,
  });

  const leadMatch = makeMatch({
    id: 'match:lead', competitionId: mini.id, week: 2, date: '2025-08-23',
    homeClubId: alpha.id, awayClubId: beta.id, homeScore: 3, awayScore: 1,
    homePenaltyScore: options.leadPenalties?.home ?? null,
    awayPenaltyScore: options.leadPenalties?.away ?? null,
    events: [
      { id: 'ev:1', minute: 12, type: 'goal', clubId: alpha.id, playerId: leagueAce.id, scoreAfter: { home: 1, away: 0 } },
      { id: 'ev:2', minute: 44, type: 'own_goal', clubId: beta.id, playerId: betaBack.id, scoreAfter: { home: 2, away: 0 } },
    ],
    playerRatings: { [leagueAce.id]: 8.4 },
  });
  const otherMatch = makeMatch({
    id: 'match:other', competitionId: other.id, week: 2, date: '2025-08-24',
    homeClubId: gamma.id, awayClubId: delta.id, homeScore: 0, awayScore: 0,
  });
  const olderMatch = makeMatch({
    id: 'match:older', competitionId: mini.id, week: 1, date: '2025-08-16',
    homeClubId: alpha.id, awayClubId: gamma.id, homeScore: 1, awayScore: 0,
  });

  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 3,
    phase: 'regular',
    competitionClubs: {
      [mini.id]: [alpha.id, beta.id],
      [other.id]: [gamma.id, delta.id],
      [ucl.id]: [alpha.id, gamma.id],
    },
    standings: {
      [mini.id]: [
        makeStanding({ competitionId: mini.id, clubId: alpha.id, points: 6, played: 2 }),
        makeStanding({ competitionId: mini.id, clubId: beta.id, points: 0, played: 2 }),
      ],
      [other.id]: [
        makeStanding({ competitionId: other.id, clubId: gamma.id, points: 4, played: 2 }),
        makeStanding({ competitionId: other.id, clubId: delta.id, points: 1, played: 2 }),
      ],
    },
    fixtures: [
      makeFixture({ id: 'fixture:older', competitionId: mini.id, week: 1, status: 'completed', matchId: olderMatch.id }),
      makeFixture({ id: 'fixture:lead', competitionId: mini.id, week: 2, status: 'completed', matchId: leadMatch.id }),
      makeFixture({ id: 'fixture:other', competitionId: other.id, week: 2, status: 'completed', matchId: otherMatch.id }),
      makeFixture({ id: 'fixture:next-1', competitionId: mini.id, week: 3, homeClubId: alpha.id, awayClubId: gamma.id }),
      makeFixture({ id: 'fixture:next-2', competitionId: other.id, week: 3, homeClubId: beta.id, awayClubId: delta.id }),
    ],
    matches: { [leadMatch.id]: leadMatch, [otherMatch.id]: otherMatch, [olderMatch.id]: olderMatch },
    transfers: [],
    ...options.season,
  });

  useCareerStore.setState({
    career: makeGameState({
      countries: { [england.id]: england },
      competitions: options.competitions ?? { [mini.id]: mini, [other.id]: other, [ucl.id]: ucl },
      clubs: { [alpha.id]: alpha, [beta.id]: beta, [gamma.id]: gamma, [delta.id]: delta },
      players: { [leagueAce.id]: leagueAce, [uclHero.id]: uclHero, [betaBack.id]: betaBack },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    exitToCareerHub: vi.fn(),
    currentWorldName: undefined,
    init: async () => undefined,
  });
}

beforeEach(() => setup());

function renderPage() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
}

describe('DashboardPage', () => {
  it('renders one lead scoreline, last results, next fixtures, a single table, scorers, and transfers', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Matchday briefing' })).toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(1);

    const lead = screen.getByRole('article', { name: 'Lead story' });
    expect(within(lead).getByText('3–1')).toBeInTheDocument();
    expect(within(lead).getByText('Alpha')).toBeInTheDocument();
    expect(within(lead).getByText(/OG/)).toBeInTheDocument();
    expect(within(lead).getByText("12'")).toBeInTheDocument();
    expect(within(lead).getByText('Beta Back')).toBeInTheDocument();

    const results = screen.getByRole('heading', { name: 'Last results' }).closest('section')!;
    expect(within(results).getByText('Gamma')).toBeInTheDocument();
    expect(within(results).queryByText('Alpha')).not.toBeInTheDocument();

    const next = screen.getByRole('heading', { name: 'Next up' }).closest('section')!;
    expect(within(next).getByText('Alpha')).toBeInTheDocument();
    expect(within(next).getByText('Gamma')).toBeInTheDocument();

    const focus = screen.getByRole('heading', { name: 'Focus league' }).closest('section')!;
    expect(within(focus).getByText('Alpha')).toBeInTheDocument();

    expect(screen.getAllByText('League Ace').length).toBeGreaterThan(0);
    expect(screen.getByText('UCL Hero')).toBeInTheDocument();
    expect(screen.queryByLabelText('Top scorers competition')).not.toBeInTheDocument();
    expect(screen.getByText(/window closed/i)).toBeInTheDocument();
    expect(screen.getByText('Mid-season window opens in week 18.')).toBeInTheDocument();
  });

  it('switches the focus table and remembers the pinned league', () => {
    renderPage();

    fireEvent.change(screen.getByLabelText('Focus league'), { target: { value: 'competition:other' } });

    const focus = screen.getByRole('heading', { name: 'Focus league' }).closest('section')!;
    expect(within(focus).getByText('Gamma')).toBeInTheDocument();
    expect(within(focus).queryByText('Alpha')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('gfd.focusLeague')).toBe('competition:other');
  });

  it('renders "Switch world" button and calls exitToCareerHub when clicked', () => {
    const exitToCareerHubSpy = vi.fn();
    useCareerStore.setState({
      exitToCareerHub: exitToCareerHubSpy,
      currentWorldName: 'Premier League Dynasty',
    });

    renderPage();

    const switchWorldBtn = screen.getByRole('button', { name: /Switch world/i });
    expect(switchWorldBtn).toBeInTheDocument();
    expect(screen.getByText('Premier League Dynasty')).toBeInTheDocument();

    fireEvent.click(switchWorldBtn);
    expect(exitToCareerHubSpy).toHaveBeenCalled();
  });
});

describe('DashboardPage seasons and edge cases', () => {
  it('shows the focus-league champion and off-season progress instead of results', () => {
    setup({
      season: {
        phase: 'offseason',
        offseasonWeek: 3,
        fixtures: [
          makeFixture({ id: 'fixture:older', competitionId: 'competition:mini', week: 1, status: 'completed', matchId: 'match:older' }),
          makeFixture({ id: 'fixture:lead', competitionId: 'competition:mini', week: 2, status: 'completed', matchId: 'match:lead' }),
          makeFixture({ id: 'fixture:other', competitionId: 'competition:other', week: 2, status: 'completed', matchId: 'match:other' }),
          makeFixture({ id: 'fixture:next-2', competitionId: 'competition:other', week: 3, homeClubId: 'club:beta', awayClubId: 'club:delta' }),
        ],
      },
    });
    renderPage();

    expect(screen.getByText('Champions')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/advance off-season week/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Next up' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Last results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Season review' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(1);
  });

  it('shows mid-season transfer progress instead of match results', () => {
    setup({
      season: { currentWeek: 17, phase: 'midseason', midseasonWeek: 2 },
    });
    renderPage();

    expect(screen.getByRole('heading', { name: /mid-season transfer/i })).toBeInTheDocument();
    expect(screen.getByText('2/4')).toBeInTheDocument();
    expect(screen.getByText(/simulate transfer week/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Next up' })).not.toBeInTheDocument();
  });

  it('uses the biggest scheduled fixture as the lead before any match is played', () => {
    setup({
      season: {
        currentWeek: 1,
        matches: {},
        fixtures: [
          makeFixture({ id: 'fixture:only', competitionId: 'competition:mini', week: 1, status: 'scheduled', homeClubId: 'club:alpha', awayClubId: 'club:gamma' }),
        ],
      },
    });
    renderPage();

    const lead = screen.getByRole('article', { name: 'Lead story' });
    expect(within(lead).getByText('v')).toBeInTheDocument();
    expect(within(lead).getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('No matches played yet.')).toBeInTheDocument();
  });

  it('hides the focus controls when the career has no leagues', () => {
    const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'UEFA Champions League', shortName: 'UCL', teamCount: 2, tier: null, type: 'continental', format: 'continental_league_phase' });
    setup({
      competitions: { [ucl.id]: ucl },
      season: { competitionClubs: { [ucl.id]: ['club:alpha', 'club:gamma'] } },
    });
    renderPage();

    expect(screen.queryByLabelText('Focus league')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Focus league' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Matchday briefing' })).toBeInTheDocument();
  });

  it('truncates long club names without losing the full value', () => {
    const longName = 'Alpha Football Club With An Extremely Long Name That Overflows';
    setup({ alphaName: longName });
    renderPage();

    expect(screen.getAllByTitle(longName).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Matchday briefing' })).toBeInTheDocument();
  });

  it('shows the penalty shootout score on the lead story', () => {
    setup({ leadPenalties: { home: 4, away: 3 } });
    renderPage();

    const lead = screen.getByRole('article', { name: 'Lead story' });
    expect(within(lead).getByText('3–1')).toBeInTheDocument();
    expect(within(lead).getByText('4–3 pens')).toBeInTheDocument();
  });

  it('degrades to Season complete when the off-season has no champion', () => {
    setup({
      season: {
        phase: 'offseason',
        offseasonWeek: 1,
        fixtures: [
          makeFixture({ id: 'fixture:pending', competitionId: 'competition:mini', week: 1, status: 'scheduled', homeClubId: 'club:alpha', awayClubId: 'club:beta' }),
        ],
      },
    });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Season complete' })).toBeInTheDocument();
    expect(screen.getByText('No champion decided for the focus league.')).toBeInTheDocument();
  });
});
