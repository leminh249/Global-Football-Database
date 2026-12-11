import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  makeCompetition,
  makeCountry,
  makeGameState,
  makeSeason,
} from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionsPage } from './CompetitionsPage';

const engCountry = makeCountry({
  id: 'country:eng',
  name: 'England',
  code: 'ENG',
  flagCode: 'gb-eng',
  confederation: 'UEFA',
});

const braCountry = makeCountry({
  id: 'country:bra',
  name: 'Brazil',
  code: 'BRA',
  flagCode: 'br',
  confederation: 'CONMEBOL',
});

const topLeague = makeCompetition({
  id: 'competition:top-league',
  name: 'Premier League',
  shortName: 'Premier League',
  type: 'league',
  tier: 1,
  countryId: engCountry.id,
});
const secondLeague = makeCompetition({
  id: 'competition:second-league',
  name: 'Championship',
  shortName: 'Championship',
  type: 'league',
  tier: 2,
  countryId: engCountry.id,
});
const domesticCup = makeCompetition({
  id: 'competition:eng-fa-cup',
  name: 'FA Cup',
  shortName: 'FA Cup',
  type: 'domestic_cup',
  countryId: engCountry.id,
});
const superCup = makeCompetition({
  id: 'competition:eng-community-shield',
  name: 'Community Shield',
  shortName: 'Community Shield',
  type: 'domestic_super_cup',
  countryId: engCountry.id,
});
const europeanCup = makeCompetition({
  id: 'competition:uefa-champions-league',
  name: 'UEFA Champions League',
  shortName: 'Champions League',
  type: 'continental',
  countryId: null,
});
const conmebolCup = makeCompetition({
  id: 'competition:conmebol-libertadores',
  name: 'Copa Libertadores',
  shortName: 'Libertadores',
  type: 'continental',
  countryId: null,
});
const youthLeague = makeCompetition({
  id: 'competition:uefa-youth-league',
  name: 'UEFA Youth League',
  shortName: 'Youth League',
  type: 'youth',
  countryId: null,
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
    [conmebolCup.id]: [],
    [youthLeague.id]: [],
  },
  standings: {},
  fixtures: [],
  matches: {},
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      countries: {
        [engCountry.id]: engCountry,
        [braCountry.id]: braCountry,
      },
      competitions: {
        [topLeague.id]: topLeague,
        [secondLeague.id]: secondLeague,
        [domesticCup.id]: domesticCup,
        [superCup.id]: superCup,
        [europeanCup.id]: europeanCup,
        [conmebolCup.id]: conmebolCup,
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
  it('shows only featured popular competitions by default and reveals all on Show all', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('UEFA Champions League')).toBeInTheDocument();
    expect(screen.getByText('Copa Libertadores')).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();
    expect(screen.queryByText('Championship')).not.toBeInTheDocument();
    expect(screen.queryByText('FA Cup')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 2 featured of 7 competitions/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Show all competitions/i }));

    expect(screen.getByText('Premier League')).toBeInTheDocument();
    expect(screen.getByText('Championship')).toBeInTheDocument();
    expect(screen.getByText(/Showing 7 of 7 competitions/)).toBeInTheDocument();
  });

  it('searching from the featured default searches every competition, not only featured ones', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByRole('searchbox', { name: /Search competitions/i }), 'Championship');

    expect(screen.getByText('Championship')).toBeInTheDocument();
    expect(screen.queryByText('UEFA Champions League')).not.toBeInTheDocument();
  });

  it('renders all competition groups with their tournaments and initial counts', () => {
    render(
      <MemoryRouter initialEntries={['/competitions?category=all']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /Top divisions/ })).toBeInTheDocument();
    expect(screen.getByText('Premier League')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Second divisions/ })).toBeInTheDocument();
    expect(screen.getByText('Championship')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Domestic cups/ })).toBeInTheDocument();
    expect(screen.getByText('FA Cup')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Super cups/ })).toBeInTheDocument();
    expect(screen.getByText('Community Shield')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Continental/ })).toBeInTheDocument();
    expect(screen.getByText('UEFA Champions League')).toBeInTheDocument();
    expect(screen.getByText('Copa Libertadores')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /Youth competitions/ })).toBeInTheDocument();
    expect(screen.getByText('UEFA Youth League')).toBeInTheDocument();

    expect(screen.getByText(/Showing 7 of 7 competitions/)).toBeInTheDocument();
  });

  it('filters by search keyword matching competition name', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search competitions/i });
    await user.type(searchInput, 'Premier');

    expect(screen.getByText('Premier League')).toBeInTheDocument();
    expect(screen.queryByText('Championship')).not.toBeInTheDocument();
    expect(screen.queryByText('FA Cup')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 7 competitions/)).toBeInTheDocument();
  });

  it('filters by search keyword matching country name', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search competitions/i });
    await user.type(searchInput, 'England');

    expect(screen.getByText('Premier League')).toBeInTheDocument();
    expect(screen.getByText('Championship')).toBeInTheDocument();
    expect(screen.getByText('FA Cup')).toBeInTheDocument();
    expect(screen.getByText('Community Shield')).toBeInTheDocument();
    expect(screen.queryByText('Copa Libertadores')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 4 of 7 competitions/)).toBeInTheDocument();
  });

  it('filters by confederation', async () => {
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const confSelect = screen.getByRole('combobox', { name: /Confederation/i });
    fireEvent.change(confSelect, { target: { value: 'CONMEBOL' } });

    expect(screen.getByText('Copa Libertadores')).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();
    expect(screen.queryByText('UEFA Champions League')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 7 competitions/)).toBeInTheDocument();
  });

  it('filters by category', async () => {
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const categorySelect = screen.getByRole('combobox', { name: /Category/i });
    fireEvent.change(categorySelect, { target: { value: 'domestic_cups' } });

    expect(screen.getByText('FA Cup')).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();
    expect(screen.queryByText('UEFA Champions League')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 7 competitions/)).toBeInTheDocument();
  });

  it('shows EmptyState when no competitions match, and resets when Clear filters is clicked', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search competitions/i });
    await user.type(searchInput, 'nonexistent tournament');

    expect(screen.getByText(/No competitions match your search/i)).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();

    const resetButton = screen.getByRole('button', { name: /Clear filters/i });
    await user.click(resetButton);

    // Clearing filters returns to the featured default, not to every competition.
    expect(screen.getByText('UEFA Champions League')).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();
    expect(screen.queryByText('Championship')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 2 featured of 7 competitions/)).toBeInTheDocument();
  });

  it('renders active filter pills and allows removing them individually or clearing all', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/competitions']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search competitions/i });
    await user.type(searchInput, 'Premier');

    const categorySelect = screen.getByRole('combobox', { name: /Category/i });
    fireEvent.change(categorySelect, { target: { value: 'top' } });

    expect(screen.getByText('Active filters:')).toBeInTheDocument();
    expect(screen.getByText('Search: "Premier"')).toBeInTheDocument();
    expect(screen.getByText('Category: Top divisions')).toBeInTheDocument();

    // Remove search filter individually
    const removeSearchBtn = screen.getByRole('button', { name: 'Remove filter: Search: "Premier"' });
    await user.click(removeSearchBtn);

    expect(screen.queryByText('Search: "Premier"')).not.toBeInTheDocument();
    expect(screen.getByText('Category: Top divisions')).toBeInTheDocument();

    // Click Clear all
    const clearAllBtn = screen.getByRole('button', { name: 'Clear all' });
    await user.click(clearAllBtn);

    expect(screen.queryByText('Active filters:')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 2 featured of 7 competitions/)).toBeInTheDocument();
  });

  it('renders Third divisions group, third category filter, and dormant league target', () => {
    const thirdLeague = makeCompetition({
      id: 'competition:third-league',
      name: 'League One',
      shortName: 'League One',
      type: 'league',
      tier: 3,
      countryId: engCountry.id,
      teamCount: 0,
      nextTeamCount: 18,
      createdSeasonId: season.id,
    });
    const current = useCareerStore.getState().career!;
    useCareerStore.setState({
      career: {
        ...current,
        competitions: {
          ...current.competitions,
          [thirdLeague.id]: thirdLeague,
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/competitions?category=all']}>
        <Routes>
          <Route path="/competitions" element={<CompetitionsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /Third divisions/ })).toBeInTheDocument();
    expect(screen.getByText('League One')).toBeInTheDocument();
    expect(screen.getByText(/No clubs yet/)).toBeInTheDocument();
    expect(screen.getByText(/18 clubs/)).toBeInTheDocument();

    const categorySelect = screen.getByRole('combobox', { name: /Category/i });
    fireEvent.change(categorySelect, { target: { value: 'third' } });
    expect(screen.getByText('League One')).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();
  });
});
