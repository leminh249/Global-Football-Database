import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeCompetition,
  makeGameState,
  makeSeason,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionsPage } from './CompetitionsPage';

const topLeague = makeCompetition({
  id: 'competition:top-league',
  name: 'Premier League',
  type: 'league',
  tier: 1,
});
const secondLeague = makeCompetition({
  id: 'competition:second-league',
  name: 'Championship',
  type: 'league',
  tier: 2,
});
const domesticCup = makeCompetition({
  id: 'competition:eng-fa-cup',
  name: 'FA Cup',
  type: 'domestic_cup',
});
const superCup = makeCompetition({
  id: 'competition:eng-community-shield',
  name: 'Community Shield',
  type: 'domestic_super_cup',
});
const europeanCup = makeCompetition({
  id: 'competition:uefa-champions-league',
  name: 'UEFA Champions League',
  type: 'continental',
});
const youthLeague = makeCompetition({
  id: 'competition:uefa-youth-league',
  name: 'UEFA Youth League',
  type: 'youth',
});

const season = makeSeason({
  id: 'season:2025-26',
  year: 2025,
  competitionClubs: {
    [topLeague.id]: [],
    [secondLeague.id]: [],
    [domesticCup.id]: [],
    [superCup.id]: [],
    [europeanCup.id]: [],
    [youthLeague.id]: [],
  },
  standings: {},
  fixtures: [],
  matches: {},
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: {
        [topLeague.id]: topLeague,
        [secondLeague.id]: secondLeague,
        [domesticCup.id]: domesticCup,
        [superCup.id]: superCup,
        [europeanCup.id]: europeanCup,
        [youthLeague.id]: youthLeague,
      },
      seasons: [season],
      currentSeasonId: season.id,
    }),
    status: 'ready',
    error: null,
    restoredFromBackup: false,
    init: async () => undefined,
  });
});

describe('CompetitionsPage', () => {
  it('renders all 6 competition groups with their tournaments', () => {
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Top divisions' })).toBeInTheDocument();
    expect(screen.getByText('Premier League')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Second divisions' })).toBeInTheDocument();
    expect(screen.getByText('Championship')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Domestic cups' })).toBeInTheDocument();
    expect(
      screen.getByText('Single-elimination national cups across all 63 active football nations.'),
    ).toBeInTheDocument();
    expect(screen.getByText('FA Cup')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Super cups' })).toBeInTheDocument();
    expect(screen.getByText('Community Shield')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Continental' })).toBeInTheDocument();
    expect(screen.getByText('UEFA Champions League')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Youth competitions' })).toBeInTheDocument();
    expect(screen.getByText('UEFA Youth League')).toBeInTheDocument();
  });
});
