import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeClub, makeCompetition, makeGameState, makeSeason, makeStanding,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionPage } from './CompetitionPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', shortName: 'Mini',
  teamCount: 2, tier: 1, type: 'league',
});
const a = makeClub({ id: 'club:a', name: 'Alpha', competitionId: competition.id });
const b = makeClub({ id: 'club:b', name: 'Beta', competitionId: competition.id });
const season = makeSeason({
  id: 'season:2025-26', year: 2025,
  competitionClubs: { [competition.id]: [a.id, b.id] },
  standings: {
    [competition.id]: [
      makeStanding({ competitionId: competition.id, clubId: a.id, points: 3, played: 1, goalsFor: 2, goalsAgainst: 1 }),
      makeStanding({ competitionId: competition.id, clubId: b.id, points: 0, played: 1, goalsFor: 1, goalsAgainst: 2 }),
    ],
  },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition },
      clubs: { [a.id]: a, [b.id]: b },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('CompetitionPage', () => {
  it('shows the league table and switches to the clubs tab', () => {
    render(
      <MemoryRouter initialEntries={['/competitions/competition:mini']}>
        <Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Mini League' })).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    expect(screen.getByRole('link', { name: /Alpha/ })).toBeInTheDocument();
  });
});
