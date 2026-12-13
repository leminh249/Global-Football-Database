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
 * Only genuinely dark monochrome glyphs belong here: SVG logos with no
 * explicit fill (rendered default-black, e.g. Juventus, Europa League) or a
 * single very dark colour (e.g. Champions League navy, Premier League deep
 * purple). They disappear on the dark UI, so they render as white
 * silhouettes (brightness(0) invert(1)) — no backing plate. Colourful or
 * multi-colour logos are never listed: they stay as they are.
 */
export const WHITE_SILHOUETTE_LOGO_SRCS: ReadonlySet<string> = new Set([
  '/assets/clubs/aia-diamond-fc-aia.svg',
  '/assets/clubs/aia-enforcers-fc.svg',
  '/assets/clubs/aia-lymers-fc.svg',
  '/assets/clubs/aia-uprising-fc-aia.svg',
  '/assets/clubs/aut-rheindorf-altach.svg',
  '/assets/clubs/ban-dhaka-mohammedan.svg',
  '/assets/clubs/ban-sheikh-russel-kc.svg',
  '/assets/clubs/ben-dadje.svg',
  '/assets/clubs/bih-zrinjski.svg',
  '/assets/clubs/can-vancouver-fc.svg',
  '/assets/clubs/chi-rangers-de-talca.svg',
  '/assets/clubs/cod-tp-mazembe.svg',
  '/assets/clubs/cro-sibenik.svg',
  '/assets/clubs/eng-derby-county.svg',
  '/assets/clubs/gab-fc-105-libreville.svg',
  '/assets/clubs/gab-oyem-ac.svg',
  '/assets/clubs/geo-dinamo-tbilisi.svg',
  '/assets/clubs/geo-torpedo-kutaisi.svg',
  '/assets/clubs/gre-asteras-tripolis.svg',
  '/assets/clubs/gum-bank-of-guam-strykers.svg',
  '/assets/clubs/gum-islanders-fc-guam.svg',
  '/assets/clubs/gum-napa-rovers.svg',
  '/assets/clubs/gum-sidekick-sc.svg',
  '/assets/clubs/gum-wings-fc-guam.svg',
  '/assets/clubs/hun-ujpest.svg',
  '/assets/clubs/ind-mumbai-city.svg',
  '/assets/clubs/ind-sreenidi-deccan.svg',
  '/assets/clubs/isr-hapoel-petah-tikva.svg',
  '/assets/clubs/ita-cesena.svg',
  '/assets/clubs/ita-juventus.svg',
  '/assets/clubs/ita-virtus-entella.svg',
  '/assets/clubs/lbn-al-ahed.svg',
  '/assets/clubs/lby-al-ahli-tripoli.svg',
  '/assets/clubs/mwi-mafco.svg',
  '/assets/clubs/mwi-red-lions.svg',
  '/assets/clubs/mwi-silver-strikers.svg',
  '/assets/clubs/ned-willem-ii.svg',
  '/assets/clubs/nga-sporting-lagos.svg',
  '/assets/clubs/nzl-western-suburbs.svg',
  '/assets/clubs/pak-afghan-fc-chaman.svg',
  '/assets/clubs/pak-karachi-port-trust.svg',
  '/assets/clubs/pak-sui-southern-gas.svg',
  '/assets/clubs/par-2-de-mayo.svg',
  '/assets/clubs/per-ada-jaen.svg',
  '/assets/clubs/rou-corvinul-hunedoara.svg',
  '/assets/clubs/rou-farul-constanta.svg',
  '/assets/clubs/rou-fc-voluntari.svg',
  '/assets/clubs/rou-metaloglobus.svg',
  '/assets/clubs/rus-torpedo-moscow.svg',
  '/assets/clubs/sui-etoile-carouge.svg',
  '/assets/clubs/sur-transvaal.svg',
  '/assets/clubs/uae-sharjah.svg',
  '/assets/clubs/ukr-kolos-kovalivka.svg',
  '/assets/competitions/aia-senior-male-league.svg',
  '/assets/competitions/ben-premier-league.svg',
  '/assets/competitions/bot-premier-league.svg',
  '/assets/competitions/com-premier-league.svg',
  '/assets/competitions/den-1st-division.svg',
  '/assets/competitions/den-danish-cup.svg',
  '/assets/competitions/eng-premier-league.svg',
  '/assets/competitions/gab-championnat-national-d1.svg',
  '/assets/competitions/gum-soccer-league.svg',
  '/assets/competitions/jpn-emperors-cup.svg',
  '/assets/competitions/mwi-super-league.svg',
  '/assets/competitions/nzl-charity-cup.svg',
  '/assets/competitions/nzl-nrfl-championship.svg',
  '/assets/competitions/tri-premier-league.svg',
  '/assets/competitions/uefa-champions-league.svg',
  '/assets/competitions/uefa-europa-league.svg',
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
