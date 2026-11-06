import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tabs } from './Tabs';

describe('Tabs', () => {
  it('switches panels and supports arrow-key navigation', () => {
    render(<Tabs defaultValue="timeline" items={[
      { value: 'timeline', label: 'Timeline', panel: <p>Events</p> },
      { value: 'lineups', label: 'Lineups', panel: <p>XI</p> },
    ]} />);
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Events')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Timeline' }), { key: 'ArrowRight' });
    expect(screen.getByText('XI')).toBeInTheDocument();
  });
});
