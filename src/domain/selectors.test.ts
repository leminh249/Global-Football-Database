import { describe, expect, it } from 'vitest';
import { makeGameState, makePlayer, makeStaff } from '../test/fixtures';
import { getAssistantCoach, getClubPlayers, getClubPayroll, getFreeAgentPlayers, getHeadCoach } from './selectors';

describe('selectors', () => {
  it('reads club players, staff, payroll, and free agents', () => {
    const squad = [
      makePlayer({ id: 'player:1', clubId: 'club:eng-arsenal', salary: 100 }),
      makePlayer({ id: 'player:2', clubId: 'club:eng-arsenal', salary: 200 }),
      makePlayer({ id: 'player:3', clubId: null, salary: 0 }),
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
    expect(getClubPayroll(game.players, 'club:eng-arsenal')).toBe(300);
    expect(getFreeAgentPlayers(game)).toHaveLength(1);
    expect(getHeadCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:1');
    expect(getAssistantCoach(game.staff, 'club:eng-arsenal')?.id).toBe('staff:2');
  });
});
