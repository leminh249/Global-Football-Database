import { getFlagUrl } from '../lib/assets';
import type {
  Club,
  Country,
  CountryId,
  GameState,
  NationalTeam,
  NationalTeamId,
  NationalTeamStrengthTier,
  NationalTeamTier,
  TeamId,
} from './types';

export interface ResolvedTeamInfo {
  id: TeamId;
  kind: 'club' | 'national';
  name: string;
  shortName: string;
  countryId: CountryId;
  country?: Country;
  href: string;
  club?: Club;
  nationalTeam?: NationalTeam;
  tier?: NationalTeamTier;
  strengthTier?: NationalTeamStrengthTier;
  flagCode?: string;
  flagUrl?: string;
}

export function nationalTeamIdFor(countryId: CountryId, tier: NationalTeamTier): NationalTeamId {
  return `nt:${tier}:${countryId}`;
}

export function isNationalTeamId(id: string): boolean {
  return id.startsWith('nt:');
}

export function getStrengthTierFromRank(fifaRank: number): NationalTeamStrengthTier {
  if (fifaRank <= 30) return 'strong';
  if (fifaRank <= 100) return 'average';
  return 'weak';
}

export function resolveTeamInfo(
  state: Pick<GameState, 'clubs' | 'nationalTeams' | 'countries'>,
  teamId: TeamId,
): ResolvedTeamInfo | null {
  const club = state.clubs[teamId];
  if (club) {
    const country = state.countries[club.countryId];
    return {
      id: club.id,
      kind: 'club',
      name: club.name,
      shortName: club.shortName,
      countryId: club.countryId,
      country,
      href: `/clubs/${club.id}`,
      club,
      flagCode: country?.flagCode,
      flagUrl: country?.flagCode ? getFlagUrl(country.flagCode, 80) : undefined,
    };
  }

  const nt = state.nationalTeams?.[teamId];
  if (!nt) return null;
  const country = state.countries[nt.countryId];
  const baseName = country?.name ?? nt.countryId;
  const baseShort = (country?.code ?? nt.countryId.replace('country:', '')).toUpperCase();
  const isU20 = nt.tier === 'u20';

  return {
    id: nt.id,
    kind: 'national',
    name: isU20 ? `${baseName} U20` : baseName,
    shortName: isU20 ? `${baseShort} U20` : baseShort,
    countryId: nt.countryId,
    country,
    href: `/national-teams/${nt.id}`,
    nationalTeam: nt,
    tier: nt.tier,
    strengthTier: nt.strengthTier,
    flagCode: country?.flagCode,
    flagUrl: country?.flagCode ? getFlagUrl(country.flagCode, 80) : undefined,
  };
}
