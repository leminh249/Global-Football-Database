import type { Club, Competition } from '../domain/types';

export function getFlagUrl(flagCode: string, width: 20 | 40 | 80 | 160 = 80): string {
  return `https://flagcdn.com/w${width}/${flagCode}.png`;
}

export function getClubLogoSrc(club: Pick<Club, 'logo'>): string | null {
  return club.logo;
}

export function getCompetitionLogoSrc(competition: Pick<Competition, 'logo'>): string | null {
  return competition.logo;
}
