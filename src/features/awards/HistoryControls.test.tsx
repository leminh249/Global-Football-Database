import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HistoryFilterBar } from './HistoryControls';

describe('HistoryFilterBar searchable comboboxes', () => {
  const seasonOptions = [
    { value: 'season:2025-26', label: '2025/26' },
    { value: 'season:2024-25', label: '2024/25' },
    { value: 'season:2023-24', label: '2023/24' },
  ];
  const competitionOptions = [
    { value: 'competition:pl', label: 'Premier League' },
    { value: 'competition:ucl', label: 'UEFA Champions League' },
    { value: 'competition:fa', label: 'FA Cup' },
  ];

  it('lets users search and select seasons and competitions by typing partial queries', async () => {
    const user = userEvent.setup();
    const onSeasonChange = vi.fn();
    const onCompetitionChange = vi.fn();

    render(
      <HistoryFilterBar
        seasonValue="all"
        onSeasonChange={onSeasonChange}
        seasonOptions={seasonOptions}
        seasonAriaLabel="Filter honors by season"
        competitionValue="all"
        onCompetitionChange={onCompetitionChange}
        competitionOptions={competitionOptions}
        competitionAriaLabel="Filter honors by competition"
      />,
    );

    const seasonInput = screen.getByRole('combobox', { name: 'Filter honors by season' });
    expect(seasonInput).toHaveAttribute('aria-autocomplete', 'list');

    await user.click(seasonInput);
    await user.type(seasonInput, '2024');
    expect(screen.getByRole('option', { name: '2024/25' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '2023/24' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '2025/26' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: '2024/25' }));
    expect(onSeasonChange).toHaveBeenCalledWith('season:2024-25');

    const compInput = screen.getByRole('combobox', { name: 'Filter honors by competition' });
    expect(compInput).toHaveAttribute('aria-autocomplete', 'list');

    await user.click(compInput);
    await user.type(compInput, 'champions');
    expect(screen.getByRole('option', { name: 'UEFA Champions League' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'FA Cup' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'UEFA Champions League' }));
    expect(onCompetitionChange).toHaveBeenCalledWith('competition:ucl');
  });
});
