import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeClub, makeCountry } from '../../test/fixtures';
import { ClubLogo, Flag } from './index';

describe('domain media components', () => {
  it('renders a flagcdn image with an accessible country name', () => {
    render(<Flag country={makeCountry({ name: 'Brazil', flagCode: 'bra' })} />);
    const image = screen.getByRole('img', { name: 'Brazil' });
    expect(image).toHaveAttribute('src', 'https://flagcdn.com/w80/bra.png');
  });

  it('falls back to text when a flag image fails', () => {
    render(<Flag country={makeCountry({ name: 'England', flagCode: 'gb-eng' })} />);
    fireEvent.error(screen.getByRole('img', { name: 'England' }));
    expect(screen.getByText('GB-ENG')).toBeInTheDocument();
  });

  it('shows a text badge for a club without a logo', () => {
    const club = makeClub({ name: 'Arsenal', shortName: 'Arsenal', logo: null, colors: { primary: '#ef0107', secondary: '#ffffff' } });
    render(<ClubLogo club={club} />);
    expect(screen.getByLabelText('Arsenal badge')).toHaveTextContent('ARS');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
