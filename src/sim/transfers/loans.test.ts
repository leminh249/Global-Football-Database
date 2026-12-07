import { describe, expect, it } from 'vitest';
import { currentSeason, getClubPlayers } from '../../domain/selectors';
import { createNewGame } from '../generation/world';
import { isPlayerEligibleForNationalTeam, selectNationalSquad } from '../international/squads';
import { advanceMidseasonWeek } from '../season/midseason';
import { advanceOffseasonWeek, startNextSeason } from '../season/offseason';

describe('loans in a generated world', () => {
  it('creates loans in both windows and the following year, retaining club and national eligibility', () => {
    const game = createNewGame('loan-world-regression');
    const season = currentSeason(game);
    season.phase = 'midseason';
    for (let week = 0; week < 4; week += 1) advanceMidseasonWeek(game);
    const winterLoans = season.transfers.filter((t) => t.type === 'loan');
    expect(winterLoans.length).toBeGreaterThan(0);
    expect(winterLoans.every((t) => t.loanUntilSeason === 2025)).toBe(true);

    const loan = winterLoans[0];
    const player = game.players[loan.playerId!];
    expect(getClubPlayers(game.players, loan.toClubId!, 'senior')).toContain(player);
    expect(getClubPlayers(game.players, loan.fromClubId!, 'senior')).not.toContain(player);
    expect(isPlayerEligibleForNationalTeam(player, 'senior', player.nationalityId, '2026-01-01')).toBe(true);
    player.injury = null;
    expect(selectNationalSquad([player], 23)).toContain(player.id);
    player.seasonStats = { appearances: 8, goals: 3, assists: 2, minutes: 720, yellowCards: 0, redCards: 0, ratingSum: 60 };

    season.phase = 'offseason';
    for (let week = 0; week < 8; week += 1) advanceOffseasonWeek(game);
    // Archive preserves loan marker and stats (plus any summer club match if the borrower played one).
    const archivedLoan = game.players[loan.playerId!].clubHistory.find(
      (entry) => entry.seasonId === season.id && entry.clubId === loan.toClubId,
    );
    expect(archivedLoan).toMatchObject({
      seasonId: season.id, clubId: loan.toClubId, isLoan: true, goals: 3, assists: 2,
    });
    expect(archivedLoan!.appearances).toBeGreaterThanOrEqual(8);
    const summerLoans = season.transfers.filter((t) => t.type === 'loan' && t.window === 'offseason');
    expect(summerLoans.length).toBeGreaterThan(0);
    expect(summerLoans.some((t) => t.loanUntilSeason === 2026)).toBe(true);
    expect(summerLoans.some((t) => t.loanUntilSeason === 2027)).toBe(true);
    startNextSeason(game);
    expect(game.players[loan.playerId!].loan).toBeUndefined();
    expect(season.transfers.some((t) => t.type === 'loan' && t.playerId === player.id && t.toClubId === loan.fromClubId)).toBe(true);

    const nextSeason = currentSeason(game);
    nextSeason.phase = 'midseason';
    for (let week = 0; week < 4; week += 1) advanceMidseasonWeek(game);
    const nextWinterLoans = nextSeason.transfers.filter((t) => t.type === 'loan');
    expect(nextWinterLoans.length).toBeGreaterThan(0);
    expect(nextWinterLoans.every((t) => t.loanUntilSeason === 2026)).toBe(true);
  }, 240_000);
});
