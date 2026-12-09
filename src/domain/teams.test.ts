import { describe, expect, it } from 'vitest';
import {
  getStrengthTierFromRank,
  isNationalTeamId,
  nationalTeamIdFor,
  resolveTeamInfo,
} from './teams';
import {
  INTERNATIONAL_BREAK_WEEKS,
  MAJOR_NT_SQUAD,
  MIN_NT_SQUAD,
  STANDARD_NT_SQUAD,
} from './constants';
import type { Club, Country, NationalTeam } from './types';

const countryVie: Country = {
  id: 'country:vie',
  name: 'Vietnam',
  code: 'vn',
  flagCode: 'vn',
  confederation: 'AFC',
  strength: 2,
  fifaRank: 112,
};

const clubExample: Club = {
  id: 'club:hanoi',
  name: 'Hanoi FC',
  shortName: 'HAN',
  countryId: 'country:vie',
  city: 'Hanoi',
  stadium: 'Hang Day',
  capacity: 22000,
  founded: 2006,
  colors: { primary: '#5b21b6', secondary: '#ffffff' },
  logo: null,
  reputation: 60,
  transferBudget: 1_000_000,
  wageBudget: 500_000,
  competitionId: 'competition:vie-v-league-1',
  tier: 1,
  promotionHistory: [],
};

const ntVie: NationalTeam = {
  id: 'nt:senior:country:vie',
  countryId: 'country:vie',
  tier: 'senior',
  active: true,
  fifaPoints: 1165,
  fifaRank: 112,
  previousFifaRank: 115,
  strengthTier: 'weak',
  headCoachId: null,
  assistantCoachId: null,
  squadPlayerIds: [],
  form: ['W', 'D'],
  honors: [],
};

describe('domain/teams & international constants', () => {
  it('defines international constants', () => {
    expect(INTERNATIONAL_BREAK_WEEKS).toEqual([4, 8, 12, 16, 25, 31]);
    expect(MIN_NT_SQUAD).toBe(21);
    expect(STANDARD_NT_SQUAD).toBe(23);
    expect(MAJOR_NT_SQUAD).toBe(26);
  });

  it('builds and detects national team IDs', () => {
    expect(nationalTeamIdFor('country:vie', 'senior')).toBe('nt:senior:country:vie');
    expect(nationalTeamIdFor('country:vie', 'u20')).toBe('nt:u20:country:vie');
    expect(isNationalTeamId('nt:senior:country:vie')).toBe(true);
    expect(isNationalTeamId('nt:u20:country:vie')).toBe(true);
    expect(isNationalTeamId('club:hanoi')).toBe(false);
  });

  it('maps FIFA rank to strength tier', () => {
    expect(getStrengthTierFromRank(1)).toBe('strong');
    expect(getStrengthTierFromRank(30)).toBe('strong');
    expect(getStrengthTierFromRank(31)).toBe('average');
    expect(getStrengthTierFromRank(100)).toBe('average');
    expect(getStrengthTierFromRank(101)).toBe('weak');
    expect(getStrengthTierFromRank(211)).toBe('weak');
  });

  it('resolves both clubs and national teams with FlagCDN URL', () => {
    const state = {
      clubs: { [clubExample.id]: clubExample },
      nationalTeams: { [ntVie.id]: ntVie },
      countries: { [countryVie.id]: countryVie },
    };

    const clubInfo = resolveTeamInfo(state, clubExample.id);
    expect(clubInfo?.kind).toBe('club');
    expect(clubInfo?.name).toBe('Hanoi FC');
    expect(clubInfo?.href).toBe('/clubs/club:hanoi');

    const ntInfo = resolveTeamInfo(state, ntVie.id);
    expect(ntInfo?.kind).toBe('national');
    expect(ntInfo?.name).toBe('Vietnam');
    expect(ntInfo?.href).toBe('/national-teams/nt:senior:country:vie');
    expect(ntInfo?.flagCode).toBe('vn');
    expect(ntInfo?.flagUrl).toContain('flagcdn.com');
    expect(ntInfo?.tier).toBe('senior');
    expect(ntInfo?.strengthTier).toBe('weak');
  });

  it('formats U20 national team display names', () => {
    const ntU20: NationalTeam = {
      ...ntVie,
      id: 'nt:u20:country:vie',
      tier: 'u20',
    };
    const info = resolveTeamInfo(
      {
        clubs: {},
        nationalTeams: { [ntU20.id]: ntU20 },
        countries: { [countryVie.id]: countryVie },
      },
      ntU20.id,
    );
    expect(info?.name).toBe('Vietnam U20');
    expect(info?.shortName).toBe('VN U20');
  });
});
