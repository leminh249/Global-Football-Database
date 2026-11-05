import type { ClubId, CompetitionId, Fixture, FormResult, Match, Standing } from '../../domain/types';

export function createStandings(competitionId: CompetitionId, clubIds: ClubId[]): Standing[] {
  return clubIds.map((clubId) => ({
    competitionId,
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  }));
}

export function sortStandings(standings: Standing[]): Standing[] {
  return [...standings].sort((a, b) => (
    b.points - a.points
    || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
    || b.goalsFor - a.goalsFor
    || a.clubId.localeCompare(b.clubId)
  ));
}

export function applyResultToStandings(
  standings: Standing[],
  fixture: Fixture,
  match: Match,
): Standing[] {
  return standings.map((row) => {
    if (row.clubId !== fixture.homeClubId && row.clubId !== fixture.awayClubId) return row;
    const isHome = row.clubId === fixture.homeClubId;
    const goalsFor = isHome ? match.homeScore : match.awayScore;
    const goalsAgainst = isHome ? match.awayScore : match.homeScore;
    const result: FormResult = goalsFor > goalsAgainst ? 'W' : goalsFor === goalsAgainst ? 'D' : 'L';
    return {
      ...row,
      played: row.played + 1,
      won: row.won + (result === 'W' ? 1 : 0),
      drawn: row.drawn + (result === 'D' ? 1 : 0),
      lost: row.lost + (result === 'L' ? 1 : 0),
      goalsFor: row.goalsFor + goalsFor,
      goalsAgainst: row.goalsAgainst + goalsAgainst,
      points: row.points + (result === 'W' ? 3 : result === 'D' ? 1 : 0),
      form: [...row.form, result].slice(-5),
    };
  });
}
