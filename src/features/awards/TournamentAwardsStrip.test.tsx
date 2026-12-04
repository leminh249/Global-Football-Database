import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  makeClub,
  makeCompetition,
  makeCountry,
  makeGameState,
  makePlayer,
  makeSeason,
} from '../../test/fixtures';
import { TournamentAwardsStrip } from './TournamentAwardsStrip';

describe('TournamentAwardsStrip', () => {
  const eng = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
  const club = makeClub({ id: 'club:alpha', name: 'Alpha FC', shortName: 'ALP', countryId: eng.id });
  const league = makeCompetition({ id: 'competition:pl', name: 'Premier League', type: 'league', countryId: eng.id });
  const wc = makeCompetition({ id: 'competition:fifa-wc', name: 'FIFA World Cup', type: 'international_tournament', countryId: null });
  const star = makePlayer({ id: 'player:star', displayName: 'Alex Star', position: 'ST', clubId: club.id, nationalityId: eng.id });
  const keeper = makePlayer({ id: 'player:gk', displayName: 'Sam Keeper', position: 'GK', clubId: club.id, nationalityId: eng.id });
  const young = makePlayer({ id: 'player:young', displayName: 'Leo Wonder', position: 'AM', clubId: club.id, nationalityId: eng.id });
  const season = makeSeason({ id: 'season:2024-25', year: 2024 });

  const game = makeGameState({
    countries: { [eng.id]: eng },
    clubs: { [club.id]: club },
    competitions: { [league.id]: league, [wc.id]: wc },
    players: { [star.id]: star, [keeper.id]: keeper, [young.id]: young },
    seasons: [season],
    currentSeasonId: season.id,
  });

  it('renders Best Player, Best Goalkeeper, and Best Young Player with links, ratings, and club context', () => {
    render(
      <MemoryRouter>
        <TournamentAwardsStrip
          game={game}
          seasonId={season.id}
          competitionId={league.id}
          showTeamLink
          awards={{
            bestPlayer: { playerId: star.id, position: 'ST', score: 8.6, detail: '8.60 avg rating · 22 goals · 8 assists', clubId: club.id },
            bestGoalkeeper: { playerId: keeper.id, position: 'GK', score: 7.9, detail: '7.90 avg rating · 0 goals · 0 assists', clubId: club.id },
            bestYoungPlayer: { playerId: young.id, position: 'AM', score: 8.1, detail: '8.10 avg rating · 9 goals · 11 assists', clubId: club.id },
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Best Player')).toBeInTheDocument();
    expect(screen.getByText('Best Goalkeeper')).toBeInTheDocument();
    expect(screen.getByText('Best Young Player')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Alex Star/ })).toHaveAttribute('href', `/players/${star.id}`);
    expect(screen.getByRole('link', { name: /Sam Keeper/ })).toHaveAttribute('href', `/players/${keeper.id}`);
    expect(screen.getByRole('link', { name: /Leo Wonder/ })).toHaveAttribute('href', `/players/${young.id}`);
    expect(screen.getAllByText('Alpha FC')).toHaveLength(3);
    expect(screen.getByRole('link', { name: /Team of the Tournament/i })).toHaveAttribute(
      'href',
      `/team-of-tournament?competitionId=${encodeURIComponent(league.id)}&seasonId=${encodeURIComponent(season.id)}`,
    );
  });

  it('shows nation context for international competitions and returns null when empty', () => {
    const { container } = render(
      <MemoryRouter>
        <TournamentAwardsStrip
          game={game}
          seasonId={season.id}
          competitionId={wc.id}
          awards={{}}
        />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();

    render(
      <MemoryRouter>
        <TournamentAwardsStrip
          game={game}
          seasonId={season.id}
          competitionId={wc.id}
          awards={{
            bestPlayer: { playerId: star.id, position: 'ST', score: 8.8, detail: '8.80 avg rating · 6 goals · 2 assists' },
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('Best Player')).toBeInTheDocument();
    expect(screen.queryByText('Best Goalkeeper')).not.toBeInTheDocument();
    expect(screen.getByText('England')).toBeInTheDocument();
  });
});
