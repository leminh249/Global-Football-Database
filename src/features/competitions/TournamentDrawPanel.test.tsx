import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Country, GameState, NationalTeam, Season } from '../../domain/types';
import { getFixtureVenueLabel } from '../display';
import { makeCompetition, makeFixture, makeGameState, makeSeason } from '../../test/fixtures';
import { TournamentDrawPanel } from './TournamentDrawPanel';

const WC = 'competition:fifa-world-cup';

function country(id: string, name: string): Country {
  return {
    id,
    name,
    code: id.slice(-2).toUpperCase(),
    flagCode: id.slice(-2),
    confederation: 'UEFA',
    strength: 4,
    fifaRank: 10,
  };
}

function team(countryId: string): NationalTeam {
  return {
    id: `nt:senior:${countryId}`,
    countryId,
    tier: 'senior',
    active: true,
    fifaPoints: 1700,
    fifaRank: 10,
    previousFifaRank: 10,
    strengthTier: 'strong',
    headCoachId: null,
    assistantCoachId: null,
    squadPlayerIds: [],
    form: [],
    honors: [],
    stadium: `${countryId} Stadium`,
    city: `${countryId} City`,
  };
}

function drawState(withDraw: boolean): { game: GameState; season: Season } {
  const countryIds = ['country:aa', 'country:bb', 'country:cc', 'country:dd'];
  const countries = Object.fromEntries(countryIds.map((id) => [id, country(id, `${id.slice(-2)}land`)]));
  const nationalTeams = Object.fromEntries(countryIds.map((id) => [team(id).id, team(id)]));
  const season = makeSeason({
    tournamentDraws: withDraw ? {
      [WC]: {
        hosts: [team('country:aa').id, team('country:bb').id],
        groups: {
          A: [team('country:aa').id, team('country:cc').id],
          B: [team('country:bb').id, team('country:dd').id],
        },
      },
    } : undefined,
  });
  const game = makeGameState({
    countries,
    nationalTeams,
    competitions: { [WC]: makeCompetition({ id: WC, name: 'FIFA World Cup' }) },
    seasons: [season],
    currentSeasonId: season.id,
  });
  return { game, season };
}

describe('TournamentDrawPanel', () => {
  it('shows hosts with stadiums and every group', () => {
    const { game, season } = drawState(true);
    render(
      <MemoryRouter>
        <TournamentDrawPanel game={game} season={season} competition={game.competitions[WC]} />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('aaland').length).toBeGreaterThan(0);
    expect(screen.getAllByText('bbland').length).toBeGreaterThan(0);
    expect(screen.getByText(/country:aa Stadium/)).toBeTruthy();
    expect(screen.getByText(/country:bb Stadium/)).toBeTruthy();
    expect(screen.getByText('Group A')).toBeTruthy();
    expect(screen.getByText('Group B')).toBeTruthy();
    expect(screen.getByText('A1')).toBeTruthy();
    expect(screen.getByText('A2')).toBeTruthy();
    expect(screen.getByText('B1')).toBeTruthy();
    expect(screen.getByText('B2')).toBeTruthy();
    expect(screen.getAllByText('ccland').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ddland').length).toBeGreaterThan(0);
  });

  it('renders draw pots when pots are stored on the draw', () => {
    const { game, season } = drawState(true);
    season.tournamentDraws![WC].pots = [
      [team('country:aa').id, team('country:bb').id],
      [team('country:cc').id, team('country:dd').id],
    ];
    render(
      <MemoryRouter>
        <TournamentDrawPanel game={game} season={season} competition={game.competitions[WC]} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Pots')).toBeTruthy();
    expect(screen.getByText('Pot 1')).toBeTruthy();
    expect(screen.getByText('Pot 2')).toBeTruthy();
  });

  it('shows a pending message before the draw', () => {
    const { game, season } = drawState(false);
    render(
      <MemoryRouter>
        <TournamentDrawPanel game={game} season={season} competition={game.competitions[WC]} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Draw will be revealed after the March international break.')).toBeTruthy();
  });

  it('explains when a tournament is not scheduled for the selected season', () => {
    const { game, season } = drawState(false);
    season.year = 2026; // Summer 2027 has no FIFA World Cup
    render(
      <MemoryRouter>
        <TournamentDrawPanel game={game} season={season} competition={game.competitions[WC]} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/No FIFA World Cup is scheduled for summer 2027/i)).toBeTruthy();
  });

  it('shows mid-season pending and off-cycle messages for FIFA Arab Cup before the draw', () => {
    const { game, season } = drawState(false);
    const arabCup = makeCompetition({
      id: 'competition:fifa-arab-cup',
      name: 'FIFA Arab Cup',
      type: 'international_regional',
    });
    game.competitions[arabCup.id] = arabCup;
    season.year = 2025;

    const { rerender } = render(
      <MemoryRouter>
        <TournamentDrawPanel game={game} season={season} competition={arabCup} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText('Draw will be revealed after the late-November qualifying play-offs.'),
    ).toBeTruthy();

    season.year = 2026;
    rerender(
      <MemoryRouter>
        <TournamentDrawPanel game={game} season={{ ...season }} competition={arabCup} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText(/No FIFA Arab Cup is scheduled for the 2026–27 season/i),
    ).toBeTruthy();
  });
});

describe('getFixtureVenueLabel', () => {
  it('renders the host stadium and city for a hosted fixture', () => {
    const { game } = drawState(true);
    const fixture = makeFixture({ venueHostId: team('country:aa').id });

    expect(getFixtureVenueLabel(game, fixture)).toBe('country:aa Stadium · country:aa City');
  });

  it('returns null when no venue host is recorded', () => {
    const { game } = drawState(true);
    expect(getFixtureVenueLabel(game, makeFixture())).toBeNull();
  });

  it('prefers fixture-specific venueStadium and venueCity over host default stadium', () => {
    const { game } = drawState(true);
    const fixture = makeFixture({
      venueHostId: team('country:aa').id,
      venueStadium: 'Olympic Arena',
      venueCity: 'North City',
    });

    expect(getFixtureVenueLabel(game, fixture)).toBe('Olympic Arena · North City');
  });

  it('falls back to a national stadium for a legacy host without a stadium', () => {
    const { game } = drawState(true);
    const host = game.nationalTeams![team('country:aa').id];
    delete host.stadium;
    expect(getFixtureVenueLabel(game, makeFixture({ venueHostId: host.id })))
      .toContain('National Stadium');
  });
});
