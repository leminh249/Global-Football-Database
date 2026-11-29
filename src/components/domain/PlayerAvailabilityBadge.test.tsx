import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerAvailabilityBadges } from './PlayerAvailabilityBadge';

const healthyPlayer = {
  injury: null,
  suspensionMatches: 0,
  internationalSuspensionMatches: 0,
  loan: undefined,
};

const loanedPlayer = {
  ...healthyPlayer,
  loan: { fromClubId: 'club:parent', untilSeason: 2026, transferId: 'transfer:loan' },
};

describe('PlayerAvailabilityBadges loan marker', () => {
  it('shows an on-loan badge with the end season while a loan is active', () => {
    render(<PlayerAvailabilityBadges player={loanedPlayer} />);

    const badge = screen.getByText('On loan');
    expect(badge.closest('[title]')).toHaveAttribute('title', 'On loan until 2026/27');
  });

  it('shows the compact Loan badge in dense tables', () => {
    render(<PlayerAvailabilityBadges player={loanedPlayer} compact />);

    expect(screen.getByText('Loan')).toBeInTheDocument();
  });

  it('removes the loan badge once the player is no longer on loan', () => {
    render(<PlayerAvailabilityBadges player={healthyPlayer} />);

    expect(screen.queryByText('On loan')).not.toBeInTheDocument();
    expect(screen.queryByText('Loan')).not.toBeInTheDocument();
  });
});
