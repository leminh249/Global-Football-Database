import type { Club, Competition } from '../domain/types';

/** Flags flagcdn does not carry in the wanted variant, bundled locally. */
const BUNDLED_FLAG_URLS: Readonly<Record<string, string>> = {
  // Peru state flag: national coat of arms centered on the triband.
  pe: '/assets/flags/pe-state-flag.svg',
  // Chinese Taipei sports flag: plum blossom on a white field.
  tw: '/assets/flags/chinese-taipei.svg',
};

export function getFlagUrl(flagCode: string, width: 20 | 40 | 80 | 160 = 80): string {
  return BUNDLED_FLAG_URLS[flagCode] ?? `https://flagcdn.com/w${width}/${flagCode}.png`;
}

export function getClubLogoSrc(club: Pick<Club, 'logo'>): string | null {
  return club.logo;
}

/**
 * Logos drawn in near-black monochrome disappear on the dark UI. These are
 * rendered as white silhouettes (brightness(0) invert(1)) instead — white
 * logo glyphs directly on the dark background, with no backing plate.
 */
export const WHITE_SILHOUETTE_LOGO_SRCS: ReadonlySet<string> = new Set([
  '/assets/clubs/ita-juventus.svg',
  '/assets/competitions/uefa-champions-league.svg',
]);

export function isWhiteSilhouetteLogo(src: string | null): boolean {
  return src !== null && WHITE_SILHOUETTE_LOGO_SRCS.has(src);
}

export function getCompetitionLogoSrc(competition: Pick<Competition, 'logo'> & Partial<Pick<Competition, 'id'>>): string | null {
  if (
    competition.logo === '/assets/competitions/fifa-world-cup.svg'
    || (!competition.logo && (competition.id === 'competition:fifa-world-cup' || competition.id?.startsWith('competition:wcq-')))
  ) {
    return '/assets/competitions/fifa-world-cup.png';
  }
  return competition.logo;
}
