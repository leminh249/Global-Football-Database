import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeSeason } from '../../test/fixtures';
import { SeasonSelector } from './SeasonSelector';

it('finds an archived season by typing its year across a long history', async () => {
  const seasons = Array.from({ length: 150 }, (_, i) => makeSeason({ id: `season:${2025 + i}`, year: 2025 + i }));
  const onChange = vi.fn();
  render(<SeasonSelector seasons={seasons} value="season:2174" onChange={onChange} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole('combobox', { name: 'Season' }), '2025');
  await user.click(screen.getByRole('option', { name: /2025/ }));
  expect(onChange).toHaveBeenCalledWith('season:2025');
});
