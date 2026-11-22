import { describe, expect, it } from 'vitest';
import { getFixtureStageLabel } from './display';

describe('getFixtureStageLabel', () => {
  it('labels international cup stages', () => {
    expect(getFixtureStageLabel('group_stage')).toBe('Group stage');
    expect(getFixtureStageLabel('round_of_16')).toBe('Round of 16');
    expect(getFixtureStageLabel('playoff')).toBe('Play-off');
    expect(getFixtureStageLabel('final')).toBe('Final');
  });

  it('returns null only for fixtures without a stage', () => {
    expect(getFixtureStageLabel(null)).toBeNull();
    expect(getFixtureStageLabel('league_phase')).toBe('League phase');
  });
});
