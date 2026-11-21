import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldTemplate } from '../../domain/types';
import { useCareerStore } from '../../store/careerStore';
import { makeClub, makeCompetition, makeCountry } from '../../test/fixtures';
import { processLogoFile } from './logoUpload';
import { EditorPage } from './EditorPage';

function makeEditorTemplate(): WorldTemplate {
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
    type: 'league',
  });
  const engT2 = makeCompetition({
    id: 'competition:eng-t2',
    name: 'Championship',
    shortName: 'EFL',
    countryId: 'country:eng',
    tier: 2,
    teamCount: 20,
    type: 'league',
  });
  const espT1 = makeCompetition({
    id: 'competition:esp-t1',
    name: 'La Liga',
    shortName: 'LAL',
    countryId: 'country:esp',
    tier: 1,
    teamCount: 0,
    type: 'league',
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
    id: 'club:eng-brighton',
    name: 'Brighton',
    shortName: 'Brighton',
    countryId: 'country:eng',
    competitionId: 'competition:eng-t1',
    tier: 1,
    strength: 'average',
    reputation: 72,
  });

  return {
    schemaVersion: 1,
    updatedAt: '2026-11-20T00:00:00.000Z',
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
      'club:eng-brighton': club3,
    },
  };
}

describe('EditorPage (Global World Editor)', () => {
  let applyTemplateEditMock: ReturnType<typeof vi.fn>;
  let loadGlobalTemplateMock: ReturnType<typeof vi.fn>;
  let resetGlobalTemplateMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const template = makeEditorTemplate();
    loadGlobalTemplateMock = vi.fn().mockImplementation(async () => {
      const current = useCareerStore.getState().worldTemplate ?? template;
      useCareerStore.setState({ worldTemplate: current });
      return current;
    });
    applyTemplateEditMock = vi.fn().mockImplementation(async (edit: (draft: WorldTemplate) => void) => {
      const current = useCareerStore.getState().worldTemplate;
      if (!current) return false;
      const draft = structuredClone(current);
      edit(draft);
      useCareerStore.setState({ worldTemplate: draft, hasCustomTemplate: true });
      return true;
    });
    resetGlobalTemplateMock = vi.fn().mockImplementation(async () => {
      useCareerStore.setState({ worldTemplate: makeEditorTemplate(), hasCustomTemplate: false });
      return true;
    });

    useCareerStore.setState({
      career: null,
      status: 'ready',
      error: null,
      worldTemplate: template,
      hasCustomTemplate: false,
      loadGlobalTemplate: loadGlobalTemplateMock as unknown as () => Promise<WorldTemplate>,
      applyTemplateEdit: applyTemplateEditMock as unknown as (edit: (draft: WorldTemplate) => void) => Promise<boolean>,
      resetGlobalTemplate: resetGlobalTemplateMock as unknown as () => Promise<boolean>,
    });
  });

  it('loads global template on mount and works with zero saved worlds (career: null)', async () => {
    useCareerStore.setState({ worldTemplate: null });
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(loadGlobalTemplateMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('heading', { name: 'World Editor' })).toBeInTheDocument();
  });

  it('renders global database header, tabs, and filters leagues and clubs by name or country', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'World Editor' })).toBeInTheDocument();
    expect(screen.getByText(/Global database/i)).toBeInTheDocument();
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

    fireEvent.change(countrySelect, { target: { value: 'country:eng' } });
    expect(tierSelect.value).toBe('3');
    expect((within(tierSelect).getByRole('option', { name: /Tier 1/i }) as HTMLOptionElement).disabled).toBe(true);
    expect((within(tierSelect).getByRole('option', { name: /Tier 2/i }) as HTMLOptionElement).disabled).toBe(true);
    expect((within(tierSelect).getByRole('option', { name: /Tier 3/i }) as HTMLOptionElement).disabled).toBe(false);

    fireEvent.change(countrySelect, { target: { value: 'country:por' } });
    expect(tierSelect.value).toBe('1');

    fireEvent.change(within(dialog).getByLabelText(/League name/i), { target: { value: 'Primeira Liga' } });
    fireEvent.change(within(dialog).getByLabelText(/Team count/i), { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create league/i }));

    expect(within(dialog).getByText('Choose 0 (dormant) or 3–24 clubs.')).toBeInTheDocument();
    expect(applyTemplateEditMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Team count/i), { target: { value: '18' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create league/i }));

    await waitFor(() => {
      expect(applyTemplateEditMock).toHaveBeenCalledTimes(1);
    });
  });

  it('edit league modal shows current club count and warns on tier downgrade', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    const row = screen.getByText('Premier League').closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: /Edit/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Current clubs: 2/i)).toBeInTheDocument();

    const tierSelect = within(dialog).getByLabelText(/Division|Tier/i) as HTMLSelectElement;
    fireEvent.change(tierSelect, { target: { value: '3' } });
    expect(within(dialog).getByText(/strength/i)).toBeInTheDocument();
  });

  it('club modal groups leagues and adjusts allowed strengths immediately when changing league', async () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Clubs' }));

    fireEvent.click(screen.getByRole('button', { name: /Add club/i }));
    let dialog = screen.getByRole('dialog');
    expect(dialog.querySelectorAll('optgroup').length).toBeGreaterThanOrEqual(2);

    const leagueSelect = within(dialog).getByLabelText(/League/i) as HTMLSelectElement;
    const strengthSelect = within(dialog).getByLabelText(/Strength/i) as HTMLSelectElement;

    fireEvent.change(leagueSelect, { target: { value: 'competition:eng-t2' } });
    expect(Array.from(strengthSelect.options).map((o) => o.value)).toEqual(['average', 'weak']);
    fireEvent.click(within(dialog).getByRole('button', { name: /Cancel/i }));

    // Edit Arsenal and move to Championship -> takes effect directly in global template
    const arsenalRow = screen.getByText('Arsenal').closest('tr')!;
    fireEvent.click(within(arsenalRow).getByRole('button', { name: /Edit/i }));
    dialog = screen.getByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/League/i), { target: { value: 'competition:eng-t2' } });
    const moveStrengthSelect = within(dialog).getByLabelText(/Strength/i) as HTMLSelectElement;
    expect(Array.from(moveStrengthSelect.options).map((o) => o.value)).toEqual(['average', 'weak']);
    fireEvent.click(within(dialog).getByRole('button', { name: /Save changes/i }));

    await waitFor(() => {
      expect(useCareerStore.getState().worldTemplate?.clubs['club:eng-arsenal'].competitionId).toBe('competition:eng-t2');
    });
  });

  it('delete modal names club count and notes existing saved worlds stay untouched', async () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    const row = screen.getByText('Premier League').closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: /Delete/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/2 clubs/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/existing saved worlds/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Delete league' })).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    });
  });

  it('readiness panel lists dormant warnings and new-world errors', () => {
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/La Liga is dormant/i)).toBeInTheDocument();
    expect(screen.getByText(/Premier League has 2 clubs \(target 20\)/i)).toBeInTheDocument();
  });

  it('resets the global template back to default after confirmation', async () => {
    useCareerStore.setState({ hasCustomTemplate: true });
    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset to default/i }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Reset database/i }));

    await waitFor(() => {
      expect(resetGlobalTemplateMock).toHaveBeenCalledTimes(1);
    });
  });

  it('shows inline submitError in LeagueModal and ClubModal when applyTemplateEdit returns false', async () => {
    applyTemplateEditMock.mockImplementation(async () => {
      useCareerStore.setState({ error: 'Duplicate league name in country' });
      return false;
    });

    render(
      <MemoryRouter>
        <EditorPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Add league/i }));
    let dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/League name/i), { target: { value: 'Liga NOS' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Create league/i }));

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Duplicate league name in country');
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Cancel/i }));

    applyTemplateEditMock.mockImplementation(async () => {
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
