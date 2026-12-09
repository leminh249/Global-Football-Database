import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OvrBadge } from './OvrBadge';
import { getOvrToneClasses } from './ovrToneClasses';

describe('OvrBadge', () => {
  it('maps OVR tiers to the exact color and contrast palette', () => {
    expect(getOvrToneClasses(92)).toContain('bg-[#1d4ed8]');
    expect(getOvrToneClasses(90)).toContain('text-white');

    expect(getOvrToneClasses(89)).toContain('bg-[#38bdf8]');
    expect(getOvrToneClasses(80)).toContain('text-[#04111a]');

    expect(getOvrToneClasses(79)).toContain('bg-[#15803d]');
    expect(getOvrToneClasses(70)).toContain('text-white');

    expect(getOvrToneClasses(69)).toContain('bg-[#facc15]');
    expect(getOvrToneClasses(65)).toContain('text-[#09090b]');

    expect(getOvrToneClasses(64)).toContain('bg-[#f97316]');
    expect(getOvrToneClasses(60)).toContain('text-[#09090b]');

    expect(getOvrToneClasses(59)).toContain('bg-[#dc2626]');
    expect(getOvrToneClasses(1)).toContain('text-white');
  });

  it('renders a square badge with rounded OVR numeral', () => {
    render(<OvrBadge value={84.6} />);
    const badge = screen.getByLabelText('OVR 85');
    expect(badge).toHaveTextContent('85');
    expect(badge.className).toContain('bg-[#38bdf8]');
  });
});
