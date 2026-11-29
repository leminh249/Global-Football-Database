import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Combobox } from './Combobox';

const sampleOptions = [
  { value: 'epl', label: 'Premier League', sublabel: 'England' },
  { value: 'la_liga', label: 'La Liga', sublabel: 'Spain' },
  { value: 'serie_a', label: 'Serie A', sublabel: 'Italy' },
  { value: 'v_league', label: 'V.League 1', sublabel: 'Vietnam' },
];

describe('Combobox', () => {
  it('renders with label and allOptionLabel placeholder', () => {
    render(
      <Combobox
        label="Competition"
        value="all"
        allOptionLabel="All competitions"
        options={sampleOptions}
        onChange={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('Competition');
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('placeholder', 'All competitions');
    expect(input).toHaveValue('');
  });

  it('filters options when typing and allows selecting an option', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Combobox
        label="Competition"
        value="all"
        allOptionLabel="All competitions"
        options={sampleOptions}
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText('Competition');
    await user.click(input);

    expect(screen.getByText('Premier League')).toBeInTheDocument();
    expect(screen.getByText('La Liga')).toBeInTheDocument();

    await user.type(input, 'Vietnam');
    expect(screen.queryByText('Premier League')).not.toBeInTheDocument();
    expect(screen.getByText('V.League 1')).toBeInTheDocument();

    await user.click(screen.getByText('V.League 1'));
    expect(onChange).toHaveBeenCalledWith('v_league');
  });

  it('navigates with keyboard and selects with Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Combobox
        label="Competition"
        value="all"
        allOptionLabel="All competitions"
        options={sampleOptions}
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText('Competition');
    await user.click(input);
    await user.type(input, 'spa'); // matches La Liga (sublabel: Spain)

    expect(screen.getByText('La Liga')).toBeInTheDocument();

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith('la_liga');
  });

  it('clears selection when clear button is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Combobox
        label="Competition"
        value="epl"
        allOptionLabel="All competitions"
        options={sampleOptions}
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText('Competition');
    expect(input).toHaveValue('Premier League');

    const clearBtn = screen.getByLabelText('Clear competition selection');
    await user.click(clearBtn);

    expect(onChange).toHaveBeenCalledWith('all');
  });

  it('supports direct value matching via fireEvent.change', () => {
    const onChange = vi.fn();

    render(
      <Combobox
        label="Competition"
        value="all"
        allOptionLabel="All competitions"
        options={sampleOptions}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByLabelText('Competition'), { target: { value: 'la_liga' } });
    expect(onChange).toHaveBeenCalledWith('la_liga');
  });

  it('shows no matches message when query does not match any item', async () => {
    const user = userEvent.setup();

    render(
      <Combobox
        label="Competition"
        value="all"
        options={sampleOptions}
        onChange={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('Competition');
    await user.click(input);
    await user.type(input, 'Nonexistent league');

    expect(screen.getByText(/No matching competition found/i)).toBeInTheDocument();
  });

  it('allows resetting by selecting the allOptionLabel item in dropdown', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Combobox
        label="Competition"
        value="epl"
        allOptionLabel="All competitions"
        options={sampleOptions}
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText('Competition');
    await user.click(input);
    await user.click(screen.getByText('All competitions'));

    expect(onChange).toHaveBeenCalledWith('all');
  });

  it('renders grouped options, filters by group or multi-token query, and navigates with keyboard', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const groupedOptions = [
      { value: 'epl', label: 'Premier League', sublabel: 'England', group: 'Top leagues' },
      { value: 'fa_cup', label: 'FA Cup', sublabel: 'England', group: 'Domestic cups' },
      { value: 'u20_wc', label: 'U20 World Cup', group: 'Youth' },
    ];

    render(
      <Combobox
        label="Competition"
        value="epl"
        clearable={false}
        options={groupedOptions}
        onChange={onChange}
      />,
    );

    const input = screen.getByRole('combobox', { name: 'Competition' });
    await user.click(input);

    const u20Option = screen.getByRole('option', { name: 'U20 World Cup' });
    expect(u20Option.closest('[role="group"]')).toHaveAttribute('aria-label', 'Youth');

    await user.type(input, 'eng cup');
    expect(screen.queryByRole('option', { name: /Premier League/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /FA Cup/ })).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('fa_cup');
  });
});
