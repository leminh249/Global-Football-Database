import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeClub, makeGameState, makeSeason, makeStanding } from '../../test/fixtures';
import { CLUB_WORLD_CUP, CLUB_WORLD_CUP_COMPETITION } from '../../sim/schedule/clubWorldCup';
import { useCareerStore } from '../../store/careerStore';
import { CompetitionPage } from './CompetitionPage';
import { matchesCategory } from './competitionFilters';

function renderCup(tab = 'table', drawn = true) {
  const clubs = Array.from({ length: 32 }, (_, i) => makeClub({ id: `club:${i}`, name: `Club ${i}` }));
  const groups = Object.fromEntries([... 'ABCDEFGH'].map((g, i) => [g, clubs.slice(i * 4, i * 4 + 4).map(c => c.id)]));
  const season = makeSeason({ year: 2028, fixtures: [],
    competitionClubs: { [CLUB_WORLD_CUP]: drawn ? clubs.map(c => c.id) : [] },
    standings: { [CLUB_WORLD_CUP]: drawn ? Object.entries(groups).flatMap(([group, ids]) => ids.map(clubId => makeStanding({ competitionId: CLUB_WORLD_CUP, clubId, group }))) : [] },
    tournamentDraws: drawn ? { [CLUB_WORLD_CUP]: { hosts: [clubs[0].id], groups } } : {},
  });
  useCareerStore.setState({ career: makeGameState({ competitions: { [CLUB_WORLD_CUP]: CLUB_WORLD_CUP_COMPETITION }, clubs: Object.fromEntries(clubs.map(c => [c.id, c])), seasons: [season], currentSeasonId: season.id }), status: 'ready' });
  render(<MemoryRouter initialEntries={[`/competitions/${CLUB_WORLD_CUP}?tab=${tab}`]}><Routes><Route path="/competitions/:competitionId" element={<CompetitionPage />} /></Routes></MemoryRouter>);
}

describe('Club World Cup page', () => {
  it('shows all eight club group tables and the four-year format', () => {
    renderCup();
    expect(screen.getByText(/Every 4 years from 2025/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'FIFA Club World Cup logo' })).toHaveAttribute('src', '/assets/competitions/fifa-club-world-cup.svg');
    for (const group of 'ABCDEFGH') expect(screen.getByRole('table', { name: `Group ${group} table` })).toBeInTheDocument();
    expect(screen.getByText('Club 0').closest('a')).toHaveAttribute('href', '/clubs/club:0');
    expect(matchesCategory(CLUB_WORLD_CUP_COMPETITION, 'continental')).toBe(true);
    expect(matchesCategory(CLUB_WORLD_CUP_COMPETITION, 'international')).toBe(false);
  });

  it('shows the club draw and host representative', () => {
    renderCup('draw');
    expect(screen.getByRole('heading', { name: 'Hosts' })).toBeInTheDocument();
    expect(screen.getAllByText('Club 0').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Group H' })).toBeInTheDocument();
  });

  it('explains when the next draw is available', () => {
    renderCup('draw', false);
    expect(screen.getByText(/Club World Cup draw.*off-season/i)).toBeInTheDocument();
    expect(screen.queryByText(/March international break/)).not.toBeInTheDocument();
  });
});
