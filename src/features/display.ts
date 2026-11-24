import { isNationalTeamId } from '../domain/teams';
import type { Club, ClubId, Country, Fixture, GameState, NationalTeamHonor, TeamId } from '../domain/types';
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
