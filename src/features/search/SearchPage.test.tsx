import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as display from '../display';
import { makeClub, makeCompetition, makeGameState, makePlayer, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { SearchPage } from './SearchPage';

const competition = makeCompetition({
  id: 'competition:mini', name: 'Mini League', teamCount: 1, tier: 1, type: 'league',
});
const club = makeClub({ id: 'club:a', name: 'Alpha Athletic', competitionId: competition.id });
const player = makePlayer({ id: 'player:a', clubId: club.id, displayName: 'Nico Alpha' });
const season = makeSeason({
  id: 'season:2025-26', competitionClubs: { [competition.id]: [club.id] },
});

beforeEach(() => {
  useCareerStore.setState({
    career: makeGameState({
      competitions: { [competition.id]: competition }, clubs: { [club.id]: club },
      players: { [player.id]: player }, seasons: [season], currentSeasonId: season.id,
    }),
    status: 'ready', error: null, restoredFromBackup: false, init: async () => undefined,
  });
});

describe('SearchPage', () => {
  it('counts every match but only builds the visible twenty player results', async () => {
    const players = Array.from({ length: 1501 }, (_, i) => makePlayer({ ...player, id: `player:many-${i}`, displayName: `Common ${String(i).padStart(4, '0')}` }));
    useCareerStore.setState({ career: { ...useCareerStore.getState().career!, players: Object.fromEntries(players.map(p => [p.id, p])) } });
    const lookup = vi.spyOn(display, 'getClubDisplay');
    try {
      render(<MemoryRouter initialEntries={['/search?q=common']}><SearchPage /></MemoryRouter>);
      expect(await screen.findByText('1,501 results across 1 group')).toBeInTheDocument();
      expect(screen.getByText('Showing 20 of 1501')).toBeInTheDocument();
      expect(lookup.mock.calls.length).toBeLessThanOrEqual(20);
    } finally { lookup.mockRestore(); }
  });
  it('uses singular labels for one result in one group', () => {
    render(<MemoryRouter initialEntries={['/search?q=nico']}><SearchPage /></MemoryRouter>);
    expect(screen.getByText('1 result across 1 group')).toBeInTheDocument();
  });

  it('groups matching clubs and players', () => {
    render(<MemoryRouter initialEntries={['/search?q=alpha']}><SearchPage /></MemoryRouter>);
    expect(screen.getByText('Clubs')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alpha Athletic' })).toBeInTheDocument();
    expect(screen.getByText('Players')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nico Alpha/ })).toBeInTheDocument();
  });
});
