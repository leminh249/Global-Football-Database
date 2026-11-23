import { describe, expect, it } from 'vitest';
import { makeGameState, makePlayer, makeStaff } from '../test/fixtures';
import {
  getAssistantCoach,
  getClub,
  getClubPlayers,
  getClubYouthPlayers,
  getClubPayroll,
  getCompetition,
  getFreeAgentPlayers,
  getHeadCoach,
  getPlayer,
  getReferee,
  getSeason,
  getStaffMember,
} from './selectors';

describe('selectors', () => {
  it('reads club players, staff, payroll, and free agents', () => {
    const squad = [
      makePlayer({ id: 'player:1', clubId: 'club:eng-arsenal', salary: 100, squad: 'senior' as const }),
      makePlayer({ id: 'player:2', clubId: 'club:eng-arsenal', salary: 200, squad: 'senior' as const }),
      makePlayer({ id: 'player:3', clubId: null, salary: 0 }),
      makePlayer({ id: 'player:u1', clubId: 'club:eng-arsenal', salary: 20, squad: 'u19' as const }),
    ];
    const staff = [
      makeStaff({ id: 'staff:1', clubId: 'club:eng-arsenal', role: 'head_coach' }),
      makeStaff({ id: 'staff:2', clubId: 'club:eng-arsenal', role: 'assistant' }),
    ];
    const game = makeGameState({
      players: Object.fromEntries(squad.map((player) => [player.id, player])),
      staff: Object.fromEntries(staff.map((member) => [member.id, member])),
    });
    expect(getClubPlayers(game.players, 'club:eng-arsenal')).toHaveLength(2);
    expect(getClubPlayers(game.players, 'club:eng-arsenal', 'u19')).toHaveLength(1);
    expect(getClubYouthPlayers(game.players, 'club:eng-arsenal')).toHaveLength(1);
    expect(getClubYouthPlayers(game.players, 'club:eng-arsenal')[0].id).toBe('player:u1');
    expect(getClubPayroll(game.players, 'club:eng-arsenal')).toBe(300);
    expect(getFreeAgentPlayers(game)).toHaveLength(1);
    expect(getHeadCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:1');
    expect(getAssistantCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:2');
  });

  it('reads entities by id and returns null for unknown ids', () => {
    const game = makeGameState();
    expect(getSeason(game, game.currentSeasonId)?.id).toBe(game.currentSeasonId);
    expect(getCompetition(game, 'competition:eng-premier-league')?.name).toBe('Premier League');
    expect(getClub(game, 'club:eng-arsenal')?.name).toBe('Arsenal');
    expect(getPlayer(game, 'player:eng-001')?.displayName).toBe('Sam Green');
    expect(getStaffMember(game, 'staff:eng-001')?.displayName).toBe('Alex Morgan');
    expect(getReferee(game, 'referee:eng-001')?.displayName).toBe('Mark Cole');

    expect(getSeason(game, 'season:missing')).toBeNull();
    expect(getCompetition(game, 'competition:missing')).toBeNull();
    expect(getClub(game, 'club:missing')).toBeNull();
    expect(getPlayer(game, 'player:missing')).toBeNull();
    expect(getStaffMember(game, 'staff:missing')).toBeNull();
    expect(getReferee(game, 'referee:missing')).toBeNull();
  });

  it('excludes overage U19 players when an eligibility date is provided', () => {
    const players = {
      'player:u19-ok': makePlayer({
        id: 'player:u19-ok',
        clubId: 'club:eng-arsenal',
        squad: 'u19',
        birthDate: '2007-06-01',
      }),
      'player:u19-overage': makePlayer({
        id: 'player:u19-overage',
        clubId: 'club:eng-arsenal',
        squad: 'u19',
        birthDate: '2005-01-01',
      }),
    };
    const eligible = getClubYouthPlayers(players, 'club:eng-arsenal', '2026-09-01');
    expect(eligible.map((p) => p.id)).toEqual(['player:u19-ok']);
  });
});
