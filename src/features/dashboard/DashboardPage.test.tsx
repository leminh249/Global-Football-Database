import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCareerStore } from '../../store/careerStore';
import { makeClub, makeCompetition, makeGameState, makeSeason, makeStanding } from '../../test/fixtures';
import { DashboardPage } from './DashboardPage';

function setup() {
  const competition = makeCompetition({ id: 'competition:mini', name: 'Mini League', shortName: 'Mini', teamCount: 2, tier: 1, type: 'league' });
  const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
  const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    currentWeek: 1,
    competitionClubs: { [competition.id]: [a.id, b.id] },
    standings: { [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1 }),
    ] },
  });
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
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
  it('renders the season, league table, and transfer state', () => {
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Mini League')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText(/window closed/i)).toBeInTheDocument();
    expect(screen.getByText(/no transfers yet/i)).toBeInTheDocument();
  });
});
