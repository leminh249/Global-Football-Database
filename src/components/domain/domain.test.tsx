import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeClub, makeCompetition, makeCountry } from '../../test/fixtures';
import { ClubLogo, CompetitionLogo, Flag } from './index';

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

  it('renders dark monochrome club logos as white silhouettes visible on dark backgrounds', () => {
    const club = makeClub({ name: 'Juventus', shortName: 'Juventus', logo: '/assets/clubs/ita-juventus.svg' });
    render(<ClubLogo club={club} size={44} />);
    const image = screen.getByRole('img', { name: 'Juventus logo' });
    expect(image.style.filter).toContain('brightness(0)');
    expect(image.style.filter).toContain('invert(1)');
  });

  it('renders the dark Champions League logo as a white silhouette', () => {
    const competition = makeCompetition({
      id: 'competition:uefa-champions-league',
      name: 'UEFA Champions League',
      shortName: 'UCL',
      logo: '/assets/competitions/uefa-champions-league.svg',
    });
    render(<CompetitionLogo competition={competition} size={44} />);
    const image = screen.getByRole('img', { name: 'UEFA Champions League logo' });
    expect(image.style.filter).toContain('brightness(0)');
    expect(image.style.filter).toContain('invert(1)');
  });

  it('renders the truly dark Europa League and Premier League logos as white silhouettes', () => {
    const uel = makeCompetition({
      id: 'competition:uefa-europa-league',
      name: 'UEFA Europa League',
      shortName: 'UEL',
      logo: '/assets/competitions/uefa-europa-league.svg',
    });
    render(<CompetitionLogo competition={uel} size={44} />);
    expect(screen.getByRole('img', { name: 'UEFA Europa League logo' }).style.filter).toContain('brightness(0)');

    const pl = makeCompetition({
      id: 'competition:eng-premier-league',
      name: 'Premier League',
      shortName: 'PL',
      logo: '/assets/competitions/eng-premier-league.svg',
    });
    render(<CompetitionLogo competition={pl} size={44} />);
    expect(screen.getByRole('img', { name: 'Premier League logo' }).style.filter).toContain('brightness(0)');
  });

  it('keeps the colourful World Cup emblem unfiltered', () => {
    const competition = makeCompetition({
      id: 'competition:fifa-world-cup',
      name: 'FIFA World Cup',
      shortName: 'WC',
      logo: '/assets/competitions/fifa-world-cup.png',
    });
    render(<CompetitionLogo competition={competition} size={44} />);
    const image = screen.getByRole('img', { name: 'FIFA World Cup logo' });
    expect(image.style.filter).toBe('');
  });

  it('keeps River Plate colorful crest unfiltered', () => {
    const club = makeClub({ name: 'River Plate', shortName: 'River Plate', logo: '/assets/clubs/arg-river-plate.svg' });
    render(<ClubLogo club={club} size={44} />);
    const image = screen.getByRole('img', { name: 'River Plate logo' });
    expect(image.style.filter).toBe('');
  });

  it('keeps colorful club logos unfiltered', () => {
    const club = makeClub({ name: 'Arsenal', shortName: 'Arsenal', logo: '/assets/clubs/eng-arsenal.svg' });
    render(<ClubLogo club={club} size={44} />);
    const image = screen.getByRole('img', { name: 'Arsenal logo' });
    expect(image.style.filter).toBe('');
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
