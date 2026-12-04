import { isNationalTeamId } from '../domain/teams';
import type { Club, ClubId, Country, Fixture, FixtureStage, GameState, NationalTeamHonor, TeamId } from '../domain/types';
import { getFlagUrl } from '../lib/assets';

export type ClubDisplay = Pick<Club, 'name' | 'shortName' | 'logo' | 'colors'>;

const UNKNOWN_CLUB: ClubDisplay = {
  name: 'Unknown club',
  shortName: 'Unknown',
  logo: null,
  colors: { primary: '#334155', secondary: '#f8fafc' },
};

export function getTeamHref(teamId: TeamId): string {
  return isNationalTeamId(teamId) ? `/national-teams/${teamId}` : `/clubs/${teamId}`;
}

export function getClubDisplay(state: GameState, clubId: ClubId): ClubDisplay {
  const club = state.clubs[clubId];
  if (club) return club;

  const nt = state.nationalTeams?.[clubId];
  if (nt) {
    const country = state.countries[nt.countryId];
    const baseName = country?.name ?? nt.countryId;
    const code = (country?.code ?? nt.countryId.replace('country:', '')).toUpperCase();
    return {
      name: nt.tier === 'u20' ? `${baseName} U20` : baseName,
      shortName: nt.tier === 'u20' ? `${code} U20` : code,
      logo: country?.flagCode ? getFlagUrl(country.flagCode, 80) : null,
      colors: { primary: '#1d4ed8', secondary: '#ffffff' },
    };
  }

  return UNKNOWN_CLUB;
}

const FIXTURE_STAGE_LABELS: Partial<Record<FixtureStage, string>> = {
  preliminary: 'Preliminary round',
  round_of_32: 'Round of 32',
  league_phase: 'League phase',
  group_stage: 'Group stage',
  playoff: 'Play-off',
  round_of_16: 'Round of 16',
  quarter_final: 'Quarter-final',
  semi_final: 'Semi-final',
  third_place: 'Third-place play-off',
  final: 'Final',
};

export function getFixtureStageLabel(stage: FixtureStage | null): string | null {
  return stage ? (FIXTURE_STAGE_LABELS[stage] ?? null) : null;
}

export function getFixtureVenueLabel(game: GameState, fixture: Fixture): string | null {
  if (fixture.venueStadium) {
    return fixture.venueCity ? `${fixture.venueStadium} · ${fixture.venueCity}` : fixture.venueStadium;
  }
  if (!fixture.venueHostId) return null;
  const host = game.nationalTeams?.[fixture.venueHostId];
  if (!host) return null;
  const stadium = host.stadium ?? `${getCountryDisplay(game, host.countryId).name} National Stadium`;
  return host.city ? `${stadium} · ${host.city}` : stadium;
}

const UNKNOWN_COUNTRY: Omit<Country, 'id'> = {
  name: 'Unknown country',
  code: 'UNK',
  flagCode: '',
  confederation: 'UEFA',
  strength: 1,
};

export function getCountryDisplay(state: GameState, countryId: string): Country {
  return state.countries[countryId] ?? { ...UNKNOWN_COUNTRY, id: countryId };
}

export function getHonorPlacementMeta(placement: NationalTeamHonor['placement']): {
  label: string;
  pillClass: string;
  iconClass: string;
} {
  switch (placement) {
    case 'winner':
      return {
        label: 'Winner',
        pillClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
        iconClass: 'text-amber-400',
      };
    case 'runner_up':
      return {
        label: 'Runner-up',
        pillClass: 'border-slate-400/35 bg-slate-400/15 text-slate-200',
        iconClass: 'text-slate-300',
      };
    case 'third_place':
      return {
        label: '3rd place',
        pillClass: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
        iconClass: 'text-orange-400',
      };
  }
}

export type AchievementOutcomeKey =
  | 'winner'
  | 'runner_up'
  | 'third_place'
  | 'fourth_place'
  | 'semi_final'
  | 'quarter_final'
  | 'round_of_16'
  | 'playoff'
  | 'group_stage'
  | 'league_phase'
  | 'round_of_32'
  | 'preliminary'
  | 'league_finish'
  | 'in_progress';

export function getAchievementBadgeMeta(
  outcome: AchievementOutcomeKey,
  completed = true,
): {
  pillClass: string;
  iconClass: string;
  tier: 'gold' | 'silver' | 'bronze' | 'deep' | 'neutral' | 'live';
} {
  if (!completed || outcome === 'in_progress') {
    return {
      pillClass: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
      iconClass: 'text-sky-400',
      tier: 'live',
    };
  }
  switch (outcome) {
    case 'winner':
      return {
        pillClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
        iconClass: 'text-amber-400',
        tier: 'gold',
      };
    case 'runner_up':
      return {
        pillClass: 'border-slate-400/35 bg-slate-400/15 text-slate-200',
        iconClass: 'text-slate-300',
        tier: 'silver',
      };
    case 'third_place':
      return {
        pillClass: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
        iconClass: 'text-orange-400',
        tier: 'bronze',
      };
    case 'fourth_place':
    case 'semi_final':
    case 'quarter_final':
      return {
        pillClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
        iconClass: 'text-emerald-400',
        tier: 'deep',
      };
    default:
      return {
        pillClass: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]',
        iconClass: 'text-[var(--muted)]',
        tier: 'neutral',
      };
  }
}
