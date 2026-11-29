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

  it('locks ClubLogo images to a square object-contain box so crests of different aspect ratios stay aligned', () => {
    const club = makeClub({ name: 'Tottenham Hotspur', shortName: 'Spurs', logo: '/assets/clubs/eng-tottenham-hotspur.svg' });
    render(<ClubLogo club={club} size={44} />);
    const image = screen.getByRole('img', { name: 'Tottenham Hotspur logo' });
    expect(image).toHaveAttribute('width', '44');
    expect(image).toHaveAttribute('height', '44');
    expect(image).toHaveStyle({ width: '44px', height: '44px' });
    expect(image.className).toContain('object-contain');
  });

  it('defers sizing to explicit Tailwind size classes when provided', () => {
    const club = makeClub({ name: 'Manchester United', shortName: 'Man Utd', logo: '/assets/clubs/eng-manchester-united.svg' });
    render(<ClubLogo club={club} size={28} className="h-6 w-6 sm:h-7 sm:w-7" />);
    const image = screen.getByRole('img', { name: 'Manchester United logo' });
    expect(image.style.width).toBe('');
    expect(image.style.height).toBe('');
    expect(image.className).toContain('h-6 w-6 sm:h-7 sm:w-7');
  });
});
