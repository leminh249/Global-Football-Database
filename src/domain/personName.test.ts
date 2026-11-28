import { describe, expect, it } from 'vitest';
import { buildDisplayName } from './personName';

describe('buildDisplayName', () => {
  it('preserves an explicitly chosen football mononym across normalization', () => {
    expect(buildDisplayName({
      firstName: 'Caio', lastName: 'Almeida', fullName: 'Caio Almeida', displayName: 'Caio',
    }, 'given-first')).toBe('Caio');
  });

  it('builds a two-part given-first name', () => {
    expect(buildDisplayName({
      firstName: 'Alex', lastName: 'Moreno', fullName: 'Alex Moreno',
    }, 'given-first')).toBe('Alex Moreno');
  });

  it('keeps a three-part family-first name', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'Nguyễn Văn An',
    }, 'family-first')).toBe('Nguyễn Văn An');
  });

  it('drops the second surname from a naturalized family-first name', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'Nguyễn Trần Văn An', naturalized: true,
    }, 'family-first')).toBe('Nguyễn Văn An');
  });

  it('keeps two parts when a naturalized family-first name has no middle name', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'Nguyễn Trần An', naturalized: true,
    }, 'family-first')).toBe('Nguyễn An');
  });

  it('preserves multi-word surnames', () => {
    expect(buildDisplayName({
      firstName: 'Maximiliano', lastName: 'Van der Meulen', fullName: 'Maximiliano Van der Meulen',
    }, 'given-first')).toBe('Maximiliano Van der Meulen');
  });

  it('falls back to a two-part name when fullName is malformed', () => {
    expect(buildDisplayName({
      firstName: 'An', lastName: 'Nguyễn', fullName: 'An Nguyễn',
    }, 'family-first')).toBe('Nguyễn An');
  });
});
