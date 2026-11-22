import { isNationalTeamId } from '../domain/teams';
import type { Club, ClubId, Country, Fixture, FixtureStage, GameState, TeamId } from '../domain/types';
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
