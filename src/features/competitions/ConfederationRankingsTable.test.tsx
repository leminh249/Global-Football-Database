import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { GameState } from '../../domain/types';
import { computeAllConfederationRankings } from '../../sim/schedule/coefficients';
import {
  makeClub,
  makeCompetition,
  makeCountry,
  makeGameState,
  makeSeason,
} from '../../test/fixtures';
import { computeSlotTotals, getRowSlotTotal } from './confederationRankingsModel';
import { ConfederationRankingsTable } from './ConfederationRankingsTable';

function buildFixtureGame(options?: { omitContinentalCompetitions?: boolean }): GameState {
  const eng = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng', confederation: 'UEFA', strength: 5, fifaRank: 4 });
  const esp = makeCountry({ id: 'country:esp', name: 'Spain', code: 'ESP', flagCode: 'es', confederation: 'UEFA', strength: 5, fifaRank: 3 });
  const bra = makeCountry({ id: 'country:bra', name: 'Brazil', code: 'BRA', flagCode: 'br', confederation: 'CONMEBOL', strength: 5, fifaRank: 5 });

  const engLeague = makeCompetition({
    id: 'competition:eng-premier-league',
    name: 'Premier League',
    shortName: 'Premier League',
    type: 'league',
    tier: 1,
    countryId: eng.id,
    teamCount: 20,
  });
  const espLeague = makeCompetition({
    id: 'competition:esp-la-liga',
    name: 'La Liga',
    shortName: 'La Liga',
    type: 'league',
    tier: 1,
    countryId: esp.id,
    teamCount: 20,
  });
  const braLeague = makeCompetition({
    id: 'competition:bra-serie-a',
    name: 'Brasileirão Série A',
    shortName: 'Série A',
    type: 'league',
    tier: 1,
    countryId: bra.id,
    teamCount: 20,
  });

  const continentalCompetitions = options?.omitContinentalCompetitions
    ? []
    : [
        makeCompetition({
          id: 'competition:uefa-champions-league',
          name: 'UEFA Champions League',
          shortName: 'Champions League',
          type: 'continental',
          countryId: null,
          teamCount: 36,
        }),
        makeCompetition({
          id: 'competition:uefa-europa-league',
          name: 'UEFA Europa League',
          shortName: 'Europa League',
          type: 'continental',
          countryId: null,
          teamCount: 36,
        }),
        makeCompetition({
          id: 'competition:uefa-conference-league',
          name: 'UEFA Conference League',
          shortName: 'Conference League',
          type: 'continental',
          countryId: null,
          teamCount: 36,
        }),
        makeCompetition({
          id: 'competition:conmebol-libertadores',
          name: 'CONMEBOL Libertadores',
          shortName: 'Libertadores',
          type: 'continental',
          countryId: null,
          teamCount: 24,
        }),
        makeCompetition({
          id: 'competition:conmebol-sudamericana',
          name: 'CONMEBOL Sudamericana',
          shortName: 'Sudamericana',
          type: 'continental',
          countryId: null,
          teamCount: 24,
        }),
        makeCompetition({
          id: 'competition:conmebol-copa-conmebol',
          name: 'Copa CONMEBOL',
          shortName: 'Copa CONMEBOL',
          type: 'continental',
          countryId: null,
          teamCount: 24,
        }),
      ];

  const competitions = Object.fromEntries(
    [engLeague, espLeague, braLeague, ...continentalCompetitions].map((c) => [c.id, c]),
  );

  const clubs = Object.fromEntries(
    [
      makeClub({ id: 'club:eng-1', name: 'Arsenal', competitionId: engLeague.id, countryId: eng.id, reputation: 90 }),
      makeClub({ id: 'club:esp-1', name: 'Real Madrid', competitionId: espLeague.id, countryId: esp.id, reputation: 92 }),
      makeClub({ id: 'club:bra-1', name: 'Flamengo', competitionId: braLeague.id, countryId: bra.id, reputation: 84 }),
    ].map((c) => [c.id, c]),
  );

  const season = makeSeason({
    id: 'season:2025-26',
    year: 2025,
    competitionClubs: {
      [engLeague.id]: ['club:eng-1'],
      [espLeague.id]: ['club:esp-1'],
      [braLeague.id]: ['club:bra-1'],
    },
  });

  return makeGameState({
    countries: { [eng.id]: eng, [esp.id]: esp, [bra.id]: bra },
    competitions,
    clubs,
    seasons: [season],
    currentSeasonId: season.id,
  });
}

function renderTable(game: GameState) {
  return render(
    <MemoryRouter>
      <ConfederationRankingsTable game={game} />
    </MemoryRouter>,
  );
}

describe('ConfederationRankingsTable', () => {
  it('identifies the target season so projected slots are not confused with current entrants', () => {
    renderTable(buildFixtureGame());
    expect(screen.getByText(/Projected entries for 2026\/27/)).toBeInTheDocument();
  });

  it('renders UEFA competition names, separate LP/QP columns, accurate row/footer totals, and accessible zero cells', () => {
    const game = buildFixtureGame();
    const expectedRows = computeAllConfederationRankings(game).UEFA;
    const expectedTotals = computeSlotTotals(expectedRows);

    renderTable(game);

    // Tabpanel is linked to the active UEFA tab
    const uefaTab = screen.getByRole('tab', { name: 'UEFA' });
    expect(uefaTab).toHaveAttribute('aria-selected', 'true');
    expect(uefaTab).toHaveAttribute('tabindex', '0');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', uefaTab.id);

    // Summary strip displays full UEFA competition names linked to competition pages
    expect(screen.getByRole('link', { name: 'UEFA Champions League' })).toHaveAttribute(
      'href',
      '/competitions/competition:uefa-champions-league',
    );
    expect(screen.getByRole('link', { name: 'UEFA Europa League' })).toHaveAttribute(
      'href',
      '/competitions/competition:uefa-europa-league',
    );
    expect(screen.getByRole('link', { name: 'UEFA Conference League' })).toHaveAttribute(
      'href',
      '/competitions/competition:uefa-conference-league',
    );

    const table = screen.getByRole('table');
    const [thead, tbody, tfoot] = within(table).getAllByRole('rowgroup');

    // 2-tier header shows competition short names and 3 LP + 3 QP columns plus Tot
    expect(within(thead).getByRole('link', { name: /Champions League/i })).toHaveAttribute(
      'href',
      '/competitions/competition:uefa-champions-league',
    );
    expect(within(thead).getAllByRole('columnheader', { name: 'LP' })).toHaveLength(3);
    expect(within(thead).getAllByRole('columnheader', { name: 'QP' })).toHaveLength(3);
    expect(within(thead).getByRole('columnheader', { name: 'Tot' })).toBeInTheDocument();

    // First row displays non-zero slot values, sr-only "0" for zero slots, and accurate row total
    const firstRow = expectedRows[0];
    const firstTr = within(tbody).getAllByRole('row')[0];
    const firstRowCells = within(firstTr).getAllByRole('cell');
    expect(firstRowCells[firstRowCells.length - 1]).toHaveTextContent(
      String(getRowSlotTotal(firstRow.slots)),
    );
    expect(within(tbody).getAllByText('—').length).toBeGreaterThan(0);
    expect(within(tbody).getAllByText('0', { selector: '.sr-only' }).length).toBeGreaterThan(0);

    // Footer row summarizes all 6 LP/QP columns and grand total accurately
    const footCells = within(tfoot).getAllByRole('cell');
    expect(footCells[0]).toHaveTextContent('Total');
    expect(footCells[2]).toHaveTextContent(String(expectedTotals.c1Direct));
    expect(footCells[3]).toHaveTextContent(String(expectedTotals.c1Qual));
    expect(footCells[4]).toHaveTextContent(String(expectedTotals.c2Direct));
    expect(footCells[5]).toHaveTextContent(String(expectedTotals.c2Qual));
    expect(footCells[6]).toHaveTextContent(String(expectedTotals.c3Direct));
    expect(footCells[7]).toHaveTextContent(String(expectedTotals.c3Qual));
    expect(footCells[8]).toHaveTextContent(String(expectedTotals.total));
  });

  it('supports keyboard arrow navigation and updates headers and totals across confederation tabs', async () => {
    const user = userEvent.setup();
    const game = buildFixtureGame();
    const conmebolTotals = computeSlotTotals(computeAllConfederationRankings(game).CONMEBOL);
    renderTable(game);

    const uefaTab = screen.getByRole('tab', { name: 'UEFA' });
    uefaTab.focus();
    await user.keyboard('{ArrowRight}');

    const conmebolTab = screen.getByRole('tab', { name: 'CONMEBOL' });
    expect(conmebolTab).toHaveAttribute('aria-selected', 'true');
    expect(conmebolTab).toHaveFocus();

    expect(screen.getByRole('link', { name: 'CONMEBOL Libertadores' })).toHaveAttribute(
      'href',
      '/competitions/competition:conmebol-libertadores',
    );
    expect(screen.getByRole('link', { name: 'CONMEBOL Sudamericana' })).toHaveAttribute(
      'href',
      '/competitions/competition:conmebol-sudamericana',
    );
    expect(screen.getByRole('link', { name: 'Copa CONMEBOL' })).toHaveAttribute(
      'href',
      '/competitions/competition:conmebol-copa-conmebol',
    );

    const table = screen.getByRole('table');
    const [thead, , tfoot] = within(table).getAllByRole('rowgroup');
    expect(within(thead).getByRole('link', { name: /Libertadores/i })).toHaveAttribute(
      'href',
      '/competitions/competition:conmebol-libertadores',
    );
    const footCells = within(tfoot).getAllByRole('cell');
    expect(footCells[footCells.length - 1]).toHaveTextContent(String(conmebolTotals.total));
  });

  it('renders empty state without a table across confederations with no active leagues', async () => {
    const user = userEvent.setup();
    const game = buildFixtureGame();
    renderTable(game);

    for (const conf of ['CONCACAF', 'AFC', 'CAF', 'OFC'] as const) {
      await user.click(screen.getByRole('tab', { name: conf }));
      expect(screen.getByText(/No active top-tier leagues/i)).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    }
  });

  it('falls back to C1/C2/C3 labels without broken links when continental competitions are missing', () => {
    const game = buildFixtureGame({ omitContinentalCompetitions: true });
    renderTable(game);

    const table = screen.getByRole('table');
    const thead = within(table).getAllByRole('rowgroup')[0];
    expect(within(thead).getByText('C1')).toBeInTheDocument();
    expect(within(thead).getByText('C2')).toBeInTheDocument();
    expect(within(thead).getByText('C3')).toBeInTheDocument();
    expect(within(thead).queryByRole('link')).not.toBeInTheDocument();
  });
});
