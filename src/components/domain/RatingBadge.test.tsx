import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RatingBadge } from './RatingBadge';

describe('RatingBadge', () => {
  it.each([
    { rating: 10.0, bg: 'bg-[#1d4ed8]', text: 'text-white', display: '10.0' },
    { rating: 9.0, bg: 'bg-[#1d4ed8]', text: 'text-white', display: '9.0' },
    { rating: 8.9, bg: 'bg-[#06b6d4]', text: 'text-[#04111a]', display: '8.9' },
    { rating: 8.0, bg: 'bg-[#06b6d4]', text: 'text-[#04111a]', display: '8.0' },
    { rating: 7.9, bg: 'bg-[#15803d]', text: 'text-white', display: '7.9' },
    { rating: 7.0, bg: 'bg-[#15803d]', text: 'text-white', display: '7.0' },
    { rating: 6.9, bg: 'bg-[#facc15]', text: 'text-[#09090b]', display: '6.9' },
    { rating: 6.5, bg: 'bg-[#facc15]', text: 'text-[#09090b]', display: '6.5' },
    { rating: 6.4, bg: 'bg-[#f97316]', text: 'text-[#09090b]', display: '6.4' },
    { rating: 6.0, bg: 'bg-[#f97316]', text: 'text-[#09090b]', display: '6.0' },
    { rating: 5.9, bg: 'bg-[#dc2626]', text: 'text-white', display: '5.9' },
    { rating: 3.0, bg: 'bg-[#dc2626]', text: 'text-white', display: '3.0' },
  ])('maps rating $rating to $bg + $text', ({ rating, bg, text, display }) => {
    render(<RatingBadge rating={rating} />);
    const badge = screen.getByLabelText(`Rating ${display}`);
    expect(badge).toHaveTextContent(display);
    expect(badge.className).toContain(bg);
    expect(badge.className).toContain(text);
    expect(badge.className).toContain('rounded-[5px]');
  });

  it('aligns tier color with rounded 1-decimal display value', () => {
    render(<RatingBadge rating={6.96} />);
    const badge = screen.getByLabelText('Rating 7.0');
    expect(badge).toHaveTextContent('7.0');
    expect(badge.className).toContain('bg-[#15803d]');
  });
});
