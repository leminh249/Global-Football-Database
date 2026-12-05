import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExportEnvelope } from '../../domain/schema';
import { makeCompetition, makeGameState, makeSeason } from '../../test/fixtures';
import { useCareerStore } from '../../store/careerStore';
import { DataPage } from './DataPage';

const replaceCareer = vi.fn();
const competition = makeCompetition({ teamCount: 1 });
const season = makeSeason({ id: 'season:2025-26', fixtures: [] });
const career = makeGameState({
  seed: 'seed-123',
  competitions: { [competition.id]: competition },
  seasons: [season], currentSeasonId: season.id,
});

beforeEach(() => {
  useCareerStore.setState({
    career,
    status: 'ready', error: null, restoredFromBackup: false,
    init: async () => undefined,
    replaceCareer,
  });
  replaceCareer.mockReset();
});

describe('DataPage', () => {
  it('shows the career summary and rejects an invalid import without replacing it', async () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);
    expect(screen.getByDisplayValue('seed-123')).toBeInTheDocument();
    expect(screen.getByText(/1 club/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/import career file/i);
    const file = new File(['{not json'], 'broken.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/not valid json/i));
    expect(replaceCareer).not.toHaveBeenCalled();
  });

  it('renders the page before the export size is calculated', async () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);

    expect(screen.getByText(/estimated size/i)).toHaveTextContent(/calculating/i);
    await waitFor(() => {
      expect(screen.getByText(/estimated size/i)).not.toHaveTextContent(/calculating/i);
    });
  });

  it('puts transfer actions first and the destructive action last', () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);

    const cardTitles = screen.getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    // The optional Cloud sync card is first; transfer actions stay in their original order.
    expect(cardTitles.slice(1, 3)).toEqual(['Send this world', 'Open another world']);
    expect(cardTitles.at(-1)).toBe('Delete this world');
    expect(screen.getByText('More options')).toBeInTheDocument();
  });

  it('explains that the world saves itself and where it is stored', () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);

    expect(screen.getByText(/saves itself here/i)).toBeInTheDocument();
    expect(screen.getByText(/clearing browser data/i)).toBeInTheDocument();
  });

  it('distinguishes replacing a world from adding one at the welcome screen', () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);

    expect(screen.getByText(/keep your current world/i)).toBeInTheDocument();
    expect(screen.getByText(/welcome → import world/i)).toBeInTheDocument();
  });

  it('previews a valid import even when File.text() would exceed string limits and confirms the replacement', async () => {
    render(<MemoryRouter><DataPage /></MemoryRouter>);
    const envelope = createExportEnvelope(career, '0.1.0', '2026-10-29T12:00:00.000Z');
    const file = new File([JSON.stringify(envelope)], 'career.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', {
      value: () => Promise.reject(new RangeError('Invalid string length')),
    });

    fireEvent.change(screen.getByLabelText(/import career file/i), {
      target: { files: [file] },
    });
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(screen.getByText('seed-123')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /replace current career/i }));
    await waitFor(() => expect(replaceCareer).toHaveBeenCalledWith(career));
  });

  it('exports the current world to JSON and shows confirmation status', async () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:data-export') as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      render(<MemoryRouter><DataPage /></MemoryRouter>);
      fireEvent.click(screen.getByRole('button', { name: /export world \(\.json\.gz\)/i }));

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(/exported gfd-career-seed-123-\d{8}\.json\.gz/i);
      });
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('shows exporting progress and clears status without error when the save dialog is canceled', async () => {
    let rejectPicker!: (reason?: unknown) => void;
    const showSaveFilePicker = vi.fn(() => new Promise((_, reject) => {
      rejectPicker = reject;
    }));
    const originalPicker = (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: showSaveFilePicker,
      configurable: true,
      writable: true,
    });

    try {
      render(<MemoryRouter><DataPage /></MemoryRouter>);
      fireEvent.click(screen.getByRole('button', { name: /export world \(\.json\.gz\)/i }));

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(/exporting/i);
      });

      rejectPicker(new DOMException('Aborted', 'AbortError'));

      await waitFor(() => {
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      if (originalPicker === undefined) {
        delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
      } else {
        Object.defineProperty(window, 'showSaveFilePicker', {
          value: originalPicker,
          configurable: true,
          writable: true,
        });
      }
    }
  });
});

describe('DataPage cloud-sync hash scroll', () => {
  const scrollIntoView = vi.fn();
  const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

  beforeEach(() => {
    scrollIntoView.mockReset();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('scrolls #cloud-sync into view when the route hash is #cloud-sync', () => {
    render(
      <MemoryRouter initialEntries={['/data#cloud-sync']}>
        <DataPage />
      </MemoryRouter>,
    );

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(document.getElementById('cloud-sync'));
  });

  it('does not scroll when the route has no hash', () => {
    render(
      <MemoryRouter initialEntries={['/data']}>
        <DataPage />
      </MemoryRouter>,
    );

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
