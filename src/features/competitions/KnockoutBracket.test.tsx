import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Club, GameState, NationalTeam, Season } from '../../domain/types';
import { makeClub, makeCompetition, makeCountry, makeFixture, makeGameState, makeMatch, makeSeason } from '../../test/fixtures';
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

  it('shows each single-leg playoff fixture as its own tie when both share a round', () => {
    const teams = [
      club('club:alpha', 'Alpha FC'),
      club('club:beta', 'Beta FC'),
      club('club:gamma', 'Gamma FC'),
      club('club:delta', 'Delta FC'),
    ];
    const competition = makeCompetition({ id: COMPETITION_ID, name: 'Test Cup' });
    const fixtures = [
      makeFixture({
        id: 'fixture:playoff-1', competitionId: COMPETITION_ID, stage: 'playoff',
        round: 1, leg: null, homeClubId: teams[0].id, awayClubId: teams[1].id,
      }),
      makeFixture({
        id: 'fixture:playoff-2', competitionId: COMPETITION_ID, stage: 'playoff',
        round: 1, leg: null, homeClubId: teams[2].id, awayClubId: teams[3].id,
      }),
    ];
    const season = makeSeason({
      id: 'season:2025-26',
      competitionClubs: { [COMPETITION_ID]: teams.map((c) => c.id) },
      fixtures,
    });
    const game = makeGameState({
      competitions: { [COMPETITION_ID]: competition },
      clubs: Object.fromEntries(teams.map((c) => [c.id, c])),
      seasons: [season],
      currentSeasonId: season.id,
    });

    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    expect(document.querySelectorAll('article')).toHaveLength(2);
    expect(screen.getByText('Tie 1')).toBeTruthy();
    expect(screen.getByText('Tie 2')).toBeTruthy();
  });

  it('shows the World Cup third-place play-off as its own stage', () => {
    const teams = [club('club:alpha', 'Alpha FC'), club('club:beta', 'Beta FC')];
    const competition = makeCompetition({ id: COMPETITION_ID, name: 'Test Cup' });
    const fixture = makeFixture({
      id: 'fixture:third-place', competitionId: COMPETITION_ID, stage: 'third_place',
      round: 1, leg: null, homeClubId: teams[0].id, awayClubId: teams[1].id,
    });
    const season = makeSeason({
      id: 'season:2025-26',
      competitionClubs: { [COMPETITION_ID]: teams.map((c) => c.id) },
      fixtures: [fixture],
    });
    const game = makeGameState({
      competitions: { [COMPETITION_ID]: competition },
      clubs: Object.fromEntries(teams.map((c) => [c.id, c])),
      seasons: [season],
      currentSeasonId: season.id,
    });

    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Third-place play-off' }));
    expect(screen.getByText('Alpha FC')).toBeTruthy();
    expect(screen.getAllByText('Third-place play-off').length).toBeGreaterThan(0);
  });

  it('shows AET on a single-leg tie decided in extra time', () => {
    const { game, season } = makeBracketState(true);
    const final = season.fixtures.find((f) => f.stage === 'final')!;
    final.status = 'completed';
    season.matches[final.matchId!].duration = 120;

    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={COMPETITION_ID} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/AET/)).toBeTruthy();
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

  it('renders NationalTeamLogo with rounded flagcdn styling for national teams in knockout ties', () => {
    const bra = makeCountry({ id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br', confederation: 'CONMEBOL' });
    const fra = makeCountry({ id: 'country:fra', name: 'France', code: 'FRA', flagCode: 'fr', confederation: 'UEFA' });
    const braNt: NationalTeam = {
      id: 'nt:senior:country:bra', countryId: bra.id, tier: 'senior', active: true,
      strengthTier: 'strong', fifaRank: 1, previousFifaRank: 1, fifaPoints: 1800,
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const fraNt: NationalTeam = {
      id: 'nt:senior:country:fra', countryId: fra.id, tier: 'senior', active: true,
      strengthTier: 'strong', fifaRank: 2, previousFifaRank: 2, fifaPoints: 1790,
      headCoachId: null, assistantCoachId: null, squadPlayerIds: [], form: [], honors: [],
    };
    const wc = makeCompetition({
      id: 'competition:fifa-world-cup', name: 'FIFA World Cup',
      type: 'international_tournament', format: 'world_cup_32',
    });
    const finalFixture = makeFixture({
      id: 'fixture:wc-final', competitionId: wc.id, stage: 'final', round: 1, leg: null,
      homeClubId: braNt.id, awayClubId: fraNt.id, isInternational: true,
    });
    const season = makeSeason({
      id: 'season:2025-26',
      competitionClubs: { [wc.id]: [braNt.id, fraNt.id] },
      fixtures: [finalFixture],
    });
    const game = makeGameState({
      countries: { [bra.id]: bra, [fra.id]: fra },
      competitions: { [wc.id]: wc },
      nationalTeams: { [braNt.id]: braNt, [fraNt.id]: fraNt },
      seasons: [season],
      currentSeasonId: season.id,
    });

    render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={wc.id} />
      </MemoryRouter>,
    );

    const braFlag = screen.getByRole('img', { name: 'Brazil' });
    const fraFlag = screen.getByRole('img', { name: 'France' });
    expect(braFlag.getAttribute('src')).toContain('flagcdn.com');
    expect(braFlag.className).toContain('rounded-[4px]');
    expect(braFlag.className).toContain('object-cover');
    expect(fraFlag.className).toContain('rounded-[4px]');
    expect(fraFlag.className).toContain('object-cover');
  });

  it('renders single-match knockout rules and group-stage empty copy for FIFA Arab Cup while keeping AFF two-legged', () => {
    const arabCup = makeCompetition({
      id: 'competition:fifa-arab-cup',
      name: 'FIFA Arab Cup',
      type: 'international_regional',
      format: 'group_knockout',
    });
    const affCup = makeCompetition({
      id: 'competition:aff-championship',
      name: 'AFF Championship',
      type: 'international_regional',
      format: 'group_knockout',
    });
    const season = makeSeason({ id: 'season:2025-26', fixtures: [] });
    const game = makeGameState({
      competitions: { [arabCup.id]: arabCup, [affCup.id]: affCup },
      seasons: [season],
      currentSeasonId: season.id,
    });

    const { rerender } = render(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={arabCup.id} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Single match; level after 90 minutes goes to extra time and penalties.')).toBeTruthy();
    expect(screen.getByText('Knockout fixtures appear after the group stage.')).toBeTruthy();

    rerender(
      <MemoryRouter>
        <KnockoutBracket game={game} season={season} competitionId={affCup.id} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Aggregate level after 180 minutes: extra time, then penalties.')).toBeTruthy();
    expect(screen.getByText('Knockout fixtures appear after the group stage.')).toBeTruthy();
  });
});
