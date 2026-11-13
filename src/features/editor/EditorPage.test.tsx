import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameState } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { makeClub, makeCompetition, makeCountry, makeGameState, makeSeason } from '../../test/fixtures';
import { processLogoFile } from './logoUpload';
import { EditorPage } from './EditorPage';

function makeEditorState(): GameState {
  const eng = makeCountry({ id: 'country:eng', name: 'England', code: 'ENG', flagCode: 'gb-eng' });
  const esp = makeCountry({ id: 'country:esp', name: 'Spain', code: 'ESP', flagCode: 'es' });
  const por = makeCountry({ id: 'country:por', name: 'Portugal', code: 'POR', flagCode: 'pt' });

  const engT1 = makeCompetition({
    id: 'competition:eng-t1',
    name: 'Premier League',
    shortName: 'EPL',
    countryId: 'country:eng',
    tier: 1,
    teamCount: 20,
    nextTeamCount: 20,
  });
  const engT2 = makeCompetition({
    id: 'competition:eng-t2',
    name: 'Championship',
    shortName: 'EFL',
    countryId: 'country:eng',
    tier: 2,
    teamCount: 20,
    nextTeamCount: 20,
  });
  const espT1 = makeCompetition({
    id: 'competition:esp-t1',
    name: 'La Liga',
    shortName: 'LAL',
    countryId: 'country:esp',
    tier: 1,
    teamCount: 0,
    nextTeamCount: 0,
  });

  const club1 = makeClub({
    id: 'club:eng-arsenal',
    name: 'Arsenal',
    shortName: 'Arsenal',
    countryId: 'country:eng',
    competitionId: 'competition:eng-t1',
    tier: 1,
    strength: 'strong',
    reputation: 88,
  });
  const club2 = makeClub({
    id: 'club:eng-leeds',
    name: 'Leeds United',
    shortName: 'Leeds',
    countryId: 'country:eng',
    competitionId: 'competition:eng-t2',
    tier: 2,
    strength: 'average',
    reputation: 68,
  });
  const club3 = makeClub({
    id: 'club:eng-moving',
    name: 'Brighton',
    shortName: 'Brighton',
    countryId: 'country:eng',
    competitionId: 'competition:eng-t1',
    nextCompetitionId: 'competition:eng-t2',
    tier: 1,
    strength: 'average',
    reputation: 72,
  });

  const season = makeSeason({
    competitionClubs: {
      'competition:eng-t1': ['club:eng-arsenal', 'club:eng-moving'],
      'competition:eng-t2': ['club:eng-leeds'],
      'competition:esp-t1': [],
    },
  });

  return makeGameState({
    countries: {
      'country:eng': eng,
      'country:esp': esp,
      'country:por': por,
    },
    competitions: {
      'competition:eng-t1': engT1,
      'competition:eng-t2': engT2,
      'competition:esp-t1': espT1,
    },
    clubs: {
      'club:eng-arsenal': club1,
      'club:eng-leeds': club2,
      'club:eng-moving': club3,
    },
    seasons: [season],
  });
}

describe('EditorPage', () => {
  let applyWorldEditMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const state = makeEditorState();
    applyWorldEditMock = vi.fn().mockImplementation(async (edit: (draft: GameState) => void) => {
      const current = useCareerStore.getState().career;
      if (!current) return false;
      const draft = structuredClone(current);
      edit(draft);
      useCareerStore.setState({ career: draft });
      return true;
    });

    useCareerStore.setState({
      career: state,
      status: 'ready',
      error: null,
      currentWorldName: 'My Test World',
      applyWorldEdit: applyWorldEditMock as unknown as (edit: (draft: GameState) => void) => Promise<boolean>,
    });
  });

  it('renders EmptyState linking to Welcome when no career is loaded', () => {
    useCareerStore.setState({ career: null });
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /welcome/i })).toHaveAttribute('href', '/');
  });

  it('renders header, tabs, and filters leagues and clubs by name or country', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'World Editor' })).toBeInTheDocument();
    expect(screen.getByText('My Test World')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to welcome/i })).toHaveAttribute('href', '/');

    expect(screen.getByRole('tab', { name: 'Leagues' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Clubs' })).toBeInTheDocument();

    expect(screen.getByText('Premier League')).toBeInTheDocument();
    expect(screen.getByText('La Liga')).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Search/i);
    fireEvent.change(searchInput, { target: { value: 'Spain' } });
    expect(screen.getByText('La Liga')).toBeInTheDocument();
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'Leeds' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    expect(screen.getByText('Leeds United')).toBeInTheDocument();
    expect(screen.queryByText('Arsenal')).not.toBeInTheDocument();
  });

  it('add league modal auto-suggests free tier, disables occupied tiers, and validates 0 or 3–24', async () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Add league/i }));
    const dialog = screen.getByRole('dialog');

    const countrySelect = within(dialog).getByLabelText(/Country/i) as HTMLSelectElement;
    const tierSelect = within(dialog).getByLabelText(/Division|Tier/i) as HTMLSelectElement;

    // England has tiers 1 and 2 occupied -> suggests tier 3, disables 1 & 2
    fireEvent.change(countrySelect, { target: { value: 'country:eng' } });
    expect(tierSelect.value).toBe('3');
    expect((within(tierSelect).getByRole('option', { name: /Tier 1/i }) as HTMLOptionElement).disabled).toBe(true);
    expect((within(tierSelect).getByRole('option', { name: /Tier 2/i }) as HTMLOptionElement).disabled).toBe(true);
    expect((within(tierSelect).getByRole('option', { name: /Tier 3/i }) as HTMLOptionElement).disabled).toBe(false);

    // Portugal has no leagues -> suggests tier 1
    fireEvent.change(countrySelect, { target: { value: 'country:por' } });
    expect(tierSelect.value).toBe('1');

    // Invalid team count (2) shows inline error
    fireEvent.change(within(dialog).getByLabelText(/League name/i), { target: { value: 'Primeira Liga' } });
    fireEvent.change(within(dialog).getByLabelText(/Team count/i), { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create league/i }));

    expect(within(dialog).getByText('Choose 0 (dormant) or 3–24 clubs.')).toBeInTheDocument();
    expect(applyWorldEditMock).not.toHaveBeenCalled();

    // Valid team count (18) succeeds
    fireEvent.change(within(dialog).getByLabelText(/Team count/i), { target: { value: '18' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create league/i }));

    await waitFor(() => {
      expect(applyWorldEditMock).toHaveBeenCalledTimes(1);
    });
  });

  it('edit league modal shows now -> next and warns on tier downgrade', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    const row = screen.getByText('Premier League').closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: /Edit/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/now 2 → next 20/i)).toBeInTheDocument();

    const tierSelect = within(dialog).getByLabelText(/Division|Tier/i) as HTMLSelectElement;
    // Lowering Premier League from Tier 1 to Tier 3 (free in England) warns about strength downgrade
    fireEvent.change(tierSelect, { target: { value: '3' } });
    expect(within(dialog).getByText(/strength/i)).toBeInTheDocument();
  });

  it('club modal groups leagues, filters strengths, uses legalStrengthsForMove on move, and shows pending move note', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));

    // Add club: grouped leagues and filtered strengths
    fireEvent.click(screen.getByRole('button', { name: /Add club/i }));
    let dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('optgroup').length).toBeGreaterThanOrEqual(2);

    const leagueSelect = within(dialog).getByLabelText(/League/i) as HTMLSelectElement;
    const strengthSelect = within(dialog).getByLabelText(/Strength/i) as HTMLSelectElement;

    fireEvent.change(leagueSelect, { target: { value: 'competition:eng-t2' } });
    const t2Options = Array.from(strengthSelect.options).map((o) => o.value);
    expect(t2Options).toEqual(['average', 'weak']);
    expect(
      within(dialog).getByText('Strength affects reputation and newly generated players. Existing squads are unchanged.'),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Cancel/i }));

    // Edit club with pending move (Brighton: currently EPL tier 1 -> Championship tier 2)
    const brightonRow = screen.getByText('Brighton').closest('tr')!;
    fireEvent.click(within(brightonRow).getByRole('button', { name: /Edit/i }));
    dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Currently: Premier League\. Moves to: Championship next season\./i)).toBeInTheDocument();

    // Changing to another league updates the hint dynamically
    fireEvent.change(within(dialog).getByLabelText(/League/i), { target: { value: 'competition:esp-t1' } });
    expect(within(dialog).getByText(/Currently: Premier League\. Moves to: La Liga next season\./i)).toBeInTheDocument();

    // Reverting to current league clears the pending move hint
    fireEvent.change(within(dialog).getByLabelText(/League/i), { target: { value: 'competition:eng-t1' } });
    expect(within(dialog).queryByText(/Moves to:/i)).not.toBeInTheDocument();

    // Edit Arsenal and change league to Championship -> label changes and legalStrengthsForMove applies
    fireEvent.click(within(dialog).getByRole('button', { name: /Cancel/i }));
    const arsenalRow = screen.getByText('Arsenal').closest('tr')!;
    fireEvent.click(within(arsenalRow).getByRole('button', { name: /Edit/i }));
    dialog = screen.getByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/League/i), { target: { value: 'competition:eng-t2' } });
    expect(within(dialog).getByLabelText(/League \(takes effect next season\)/i)).toBeInTheDocument();
    const moveStrengthSelect = within(dialog).getByLabelText(/Strength/i) as HTMLSelectElement;
    expect(Array.from(moveStrengthSelect.options).map((o) => o.value)).toEqual(['average', 'weak']);
  });

  it('delete modal shows current membership count and permanent-history warning', async () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    // Premier League has 2 current members (Arsenal + Brighton), even though Brighton moves next season
    const row = screen.getByText('Premier League').closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: /Delete/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/2 clubs/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/history .* is permanent/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Delete league' })).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    });
  });

  it('readiness panel lists dormant warnings and rollover errors', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/La Liga is dormant/i)).toBeInTheDocument();
    expect(screen.getByText(/Premier League has 1 club/i)).toBeInTheDocument();
  });

  it('disables mutating actions while loading or simulating', () => {
    useCareerStore.setState({ status: 'simulating' });
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /Add league/i })).toBeDisabled();
    expect(screen.getByText(/busy/i)).toBeInTheDocument();
  });

  it('shows inline submitError in LeagueModal and ClubModal when applyWorldEdit returns false', async () => {
    applyWorldEditMock.mockImplementation(async () => {
      useCareerStore.setState({ error: 'Duplicate league name in country' });
      return false;
    });

    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    // LeagueModal
    fireEvent.click(screen.getByRole('button', { name: /Add league/i }));
    let dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/League name/i), { target: { value: 'Liga NOS' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create league/i }));

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Duplicate league name in country');
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Cancel/i }));

    // ClubModal
    applyWorldEditMock.mockImplementation(async () => {
      useCareerStore.setState({ error: 'Club name already exists' });
      return false;
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));
    fireEvent.click(screen.getByRole('button', { name: /Add club/i }));
    dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Club name/i), { target: { value: 'FC Porto' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create club/i }));

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Club name already exists');
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('processLogoFile', () => {
  it('rejects unsupported MIME types and files over 2 MB', async () => {
    const badType = new File(['hello'], 'logo.gif', { type: 'image/gif' });
    await expect(processLogoFile(badType)).rejects.toThrow('Choose a PNG, JPEG, WebP or SVG under 2 MB.');

    const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    await expect(processLogoFile(oversized)).rejects.toThrow('Choose a PNG, JPEG, WebP or SVG under 2 MB.');
  });
});
