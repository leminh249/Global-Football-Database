import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PositionBadge } from './PositionBadge';

describe('PositionBadge', () => {
  it('colors each known position by its group', () => {
    const cases = [
      ['GK', 'bg-sky-200', 'text-black'],
      ['CB', 'bg-green-200', 'text-black'],
      ['LB', 'bg-green-200', 'text-black'],
      ['RB', 'bg-green-200', 'text-black'],
      ['DM', 'bg-yellow-300', 'text-black'],
      ['CM', 'bg-yellow-300', 'text-black'],
      ['AM', 'bg-yellow-300', 'text-black'],
      ['LW', 'bg-red-500', 'text-white'],
      ['RW', 'bg-red-500', 'text-white'],
      ['ST', 'bg-red-500', 'text-white'],
    ] as const;

    render(
      <>
        {cases.map(([position]) => (
          <PositionBadge key={position} position={position} />
        ))}
      </>,
    );

    for (const [position, background, text] of cases) {
      expect(screen.getByText(position)).toHaveClass(background, text);
    }
  });

  it('keeps neutral styling for an unknown position', () => {
    render(<PositionBadge position="Unknown" />);
    expect(screen.getByText('Unknown')).toHaveClass('bg-[var(--surface-2)]', 'text-[var(--muted)]');
  });
});
