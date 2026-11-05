import { describe, expect, it } from 'vitest';
import { makeFixture, makeMatch } from '../../test/fixtures';
import { applyResultToStandings, createStandings, sortStandings } from './standings';

describe('standings', () => {
  it('awards points, goals, and form', () => {
    const start = createStandings('competition:eng-premier-league', ['club:a', 'club:b', 'club:c']);
    const fixture = makeFixture({ homeClubId: 'club:a', awayClubId: 'club:b', competitionId: 'competition:eng-premier-league' });
    const match = makeMatch({ homeClubId: 'club:a', awayClubId: 'club:b', homeScore: 2, awayScore: 1 });
    const next = applyResultToStandings(start, fixture, match);
    const a = next.find((row) => row.clubId === 'club:a')!;
    const b = next.find((row) => row.clubId === 'club:b')!;
    expect(a).toMatchObject({ played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 2, goalsAgainst: 1, points: 3 });
    expect(b).toMatchObject({ played: 1, won: 0, drawn: 0, lost: 1, goalsFor: 1, goalsAgainst: 2, points: 0 });
    expect(a.form).toEqual(['W']);
    expect(b.form).toEqual(['L']);
  });

  it('sorts by points, goal difference, then goals scored', () => {
    const rows = [
      { competitionId: 'c', clubId: 'club:c', played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 1, goalsAgainst: 0, points: 3, form: [] },
      { competitionId: 'c', clubId: 'club:a', played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 3, goalsAgainst: 1, points: 3, form: [] },
      { competitionId: 'c', clubId: 'club:b', played: 1, won: 1, drawn: 0, lost: 0, goalsFor: 2, goalsAgainst: 0, points: 3, form: [] },
    ];
    expect(sortStandings(rows).map((row) => row.clubId)).toEqual(['club:a', 'club:b', 'club:c']);
  });
});
