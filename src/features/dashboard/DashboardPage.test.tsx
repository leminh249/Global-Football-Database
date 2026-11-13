import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import {
  makeClub, makeCompetition, makeCountry, makeGameState, makeMatch, makePlayer, makeSeason, makeStanding,
} from '../../test/fixtures';
import { DashboardPage } from './DashboardPage';

function setup() {
  const england = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
  const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
  const ucl = makeCompetition({ id: 'competition:uefa-champions-league', name: 'UEFA Champions League', shortName: 'UCL', teamCount: 2, tier: null, type: 'continental', format: 'continental_league_phase' });
  const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
  const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
  const leagueScorer = makePlayer({
    id: 'player:league', clubId: a.id, displayName: 'League Ace', nationalityId: england.id,
    seasonStats: { appearances: 1, goals: 1, assists: 0, yellowCards: 0, redCards: 0, minutes: 90, ratingSum: 7.8 },
  });
  const uclScorer = makePlayer({
    id: 'player:ucl', clubId: b.id, displayName: 'UCL Hero', nationalityId: england.id,
    seasonStats: { appearances: 1, goals: 2, assists: 0, yellowCards: 0, redCards: 0, minutes: 90, ratingSum: 8.5 },
  });
  const leagueMatch = makeMatch({
    id: 'match:l1', fixtureId: 'fix:l1', competitionId: competition.id,
    homeClubId: a.id, awayClubId: b.id, homeScore: 1, awayScore: 0,
    events: [{ id: 'ev:l1', minute: 15, type: 'goal', clubId: a.id, playerId: leagueScorer.id, scoreAfter: { home: 1, away: 0 } }],
    playerRatings: { [leagueScorer.id]: 7.8 },
  });
  const uclMatch = makeMatch({
    id: 'match:u1', fixtureId: 'fix:u1', competitionId: ucl.id,
    homeClubId: b.id, awayClubId: a.id, homeScore: 2, awayScore: 0,
    events: [
      { id: 'ev:u1', minute: 20, type: 'goal', clubId: b.id, playerId: uclScorer.id, scoreAfter: { home: 1, away: 0 } },
      { id: 'ev:u2', minute: 50, type: 'goal', clubId: b.id, playerId: uclScorer.id, scoreAfter: { home: 2, away: 0 } },
    ],
    playerRatings: { [uclScorer.id]: 8.5 },
  });
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    competitionClubs: {
      [competition.id]: [a.id, b.id],
      [ucl.id]: [a.id, b.id],
    },
    standings: { [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1 }),
    ] },
    matches: { [leagueMatch.id]: leagueMatch, [uclMatch.id]: uclMatch },
  });
  useCareerStore.setState({
    career: makeGameState({
      countries: { [england.id]: england },
      competitions: { [competition.id]: competition, [ucl.id]: ucl },
      clubs: { [a.id]: a, [b.id]: b },
      players: { [leagueScorer.id]: leagueScorer, [uclScorer.id]: uclScorer },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
}

beforeEach(setup);

describe('DashboardPage', () => {
  it('renders the season, league table, per-competition top scorers filter, and transfer state', () => {
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getAllByText('Mini League').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Alpha').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/window closed/i)).toBeInTheDocument();
    expect(screen.getByText(/no transfers yet/i)).toBeInTheDocument();

    expect(screen.getByText('UCL Hero')).toBeInTheDocument();
    expect(screen.getByText('League Ace')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Top scorers competition'), { target: { value: 'competition:uefa-champions-league' } });
    expect(screen.getByText('UCL Hero')).toBeInTheDocument();
    expect(screen.queryByText('League Ace')).not.toBeInTheDocument();
  });

  it('renders "Switch world" button and calls exitToCareerHub when clicked', () => {
    const exitToCareerHubSpy = vi.fn();
    useCareerStore.setState({
      exitToCareerHub: exitToCareerHubSpy,
      currentWorldName: 'Premier League Dynasty',
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const switchWorldBtn = screen.getByRole('button', { name: /Switch world/i });
    expect(switchWorldBtn).toBeInTheDocument();
    expect(screen.getByText('Premier League Dynasty')).toBeInTheDocument();

    fireEvent.click(switchWorldBtn);
    expect(exitToCareerHubSpy).toHaveBeenCalled();
  });
});
