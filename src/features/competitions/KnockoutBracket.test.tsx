import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Club, GameState, Season } from '../../domain/types';
import { makeClub, makeCompetition, makeFixture, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
import { KnockoutBracket } from './KnockoutBracket';

const COMPETITION_ID = 'competition:test-cup';

function club(id: string, name: string): Club {
  return makeClub({ id, name, shortName: name, countryId: 'country:eng' });
}

function makeBracketState(completedFinal: boolean): { game: GameState; season: Season } {
  const teams = [
    club('club:alpha', 'Alpha FC'),
    club('club:beta', 'Beta FC'),
    club('club:gamma', 'Gamma FC'),
    club('club:delta', 'Delta FC'),
    club('club:echo', 'Echo FC'),
    club('club:fox', 'Fox FC'),
  ];
  const competition = makeCompetition({ id: COMPETITION_ID, name: 'Test Cup' });
  const semi1 = makeFixture({
    id: 'fixture:semi-1',
    competitionId: COMPETITION_ID,
    stage: 'semi_final',
    round: 1,
    homeClubId: 'club:alpha',
    awayClubId: 'club:beta',
  });
  const semi2 = makeFixture({
    id: 'fixture:semi-2',
    competitionId: COMPETITION_ID,
    stage: 'semi_final',
    round: 2,
    homeClubId: 'club:gamma',
    awayClubId: 'club:delta',
  });
  const final = makeFixture({
    id: 'fixture:final',
    competitionId: COMPETITION_ID,
    stage: 'final',
    round: 1,
    homeClubId: 'club:echo',
    awayClubId: 'club:fox',
    matchId: completedFinal ? 'match:final' : null,
  });
  const finalMatch = makeMatch({
    id: 'match:final',
    fixtureId: final.id,
    competitionId: COMPETITION_ID,
    homeClubId: 'club:echo',
    awayClubId: 'club:fox',
  });
  const season = makeSeason({
    id: 'season:2025-26',
    competitionClubs: { [COMPETITION_ID]: teams.map((c) => c.id) },
    fixtures: [semi1, semi2, final],
    matches: completedFinal ? { 'match:final': finalMatch } : {},
  });
  const game = makeGameState({
    competitions: { [COMPETITION_ID]: competition },
    clubs: Object.fromEntries(teams.map((c) => [c.id, c])),
    seasons: [season],
    currentSeasonId: season.id,
  });
  return { game, season };
}

describe('KnockoutBracket', () => {
  it('renders only the selected round and switches with the round buttons', () => {
    const { game, season } = makeBracketState(false);
    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Alpha FC')).toBeTruthy();
    expect(screen.queryByText('Echo FC')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Final' }));

    expect(screen.getByText('Echo FC')).toBeTruthy();
    expect(screen.queryByText('Alpha FC')).toBeNull();
  });

  it('defaults to the latest round with a completed match', () => {
    const { game, season } = makeBracketState(true);
    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Echo FC')).toBeTruthy();
    expect(screen.queryByText('Alpha FC')).toBeNull();
  });

  it('keeps the hint copy and shows the empty state without fixtures', () => {
    const { game, season } = makeBracketState(false);
    season.fixtures = [];
    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Aggregate level after 180 minutes: extra time, then penalties.')).toBeTruthy();
    expect(screen.getByText('Knockout fixtures appear after the league phase.')).toBeTruthy();
  });

  it('renders the third-place play-off stage when present', () => {
    const { game, season } = makeBracketState(false);
    season.fixtures.push(
      makeFixture({
        id: 'fixture:third-place',
        competitionId: COMPETITION_ID,
        stage: 'third_place',
        round: 1,
        homeClubId: 'club:beta',
        awayClubId: 'club:delta',
      }),
    );

    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    const thirdPlaceBtn = screen.getByRole('button', { name: 'Third-place play-off' });
    fireEvent.click(thirdPlaceBtn);
    expect(screen.getByText('Beta FC')).toBeTruthy();
    expect(screen.getByText('Delta FC')).toBeTruthy();
  });

  it('uses single-match 90-minute copy for World Cup intercontinental play-offs', () => {
    const { game, season } = makeBracketState(false);
    game.competitions[COMPETITION_ID] = makeCompetition({
      id: COMPETITION_ID,
      name: 'World Cup Intercontinental Play-offs',
      type: 'international_qualifier',
      format: 'single_elimination',
    });
    season.fixtures = [];

    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Single match; level after 90 minutes goes to extra time and penalties.')).toBeTruthy();
    expect(screen.getByText('Play-off fixtures appear after the confederation qualifiers conclude.')).toBeTruthy();
  });
});
