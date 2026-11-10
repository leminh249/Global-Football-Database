import fs from 'node:fs';
import crypto from 'node:crypto';

export const compWikiNames = {
  // UEFA (24)
  'sui-super-league': 'Swiss_Super_League_logo.svg',
  'sui-swiss-cup': 'Swiss_Cup_logo.svg',
  'sui-super-cup': 'Swiss_SuperCup_logo.svg',
  'cro-hnl': 'Hrvatska_nogometna_liga_logo.svg',
  'cro-croatian-cup': 'Croatian_Football_Cup_logo.svg',
  'cro-super-cup': 'Croatian_Super_Cup_logo.svg',
  'den-superliga': 'Danish_Superliga_logo.svg',
  'den-danish-cup': 'Danish_Cup_logo.svg',
  'den-super-cup': 'Danish_Super_Cup_logo.svg',
  'aut-bundesliga': 'Austrian_Football_Bundesliga_logo.svg',
  'aut-austrian-cup': 'Austrian_Cup_logo.svg',
  'aut-super-cup': 'Austrian_Supercup_logo.svg',
  'nor-eliteserien': 'Eliteserien_logo.svg',
  'nor-norwegian-cup': 'Norwegian_Football_Cup_logo.svg',
  'nor-super-cup': 'Superfinalen_logo.svg',
  'swe-allsvenskan': 'Allsvenskan_logo.svg',
  'swe-svenska-cupen': 'Svenska_Cupen_logo.svg',
  'swe-super-cup': 'Svenska_Supercupen_logo.svg',
  'pol-ekstraklasa': 'Ekstraklasa_logo.svg',
  'pol-polish-cup': 'Polish_Cup_logo.svg',
  'pol-super-cup': 'Polish_Super_Cup_logo.svg',
  'ukr-premier-league': 'Ukrainian_Premier_League_logo.svg',
  'ukr-ukrainian-cup': 'Ukrainian_Cup_logo.svg',
  'ukr-super-cup': 'Ukrainian_Super_Cup_logo.svg',

  // CONMEBOL (15)
  'ecu-ligapro': 'LigaPro_Ecuador_logo.svg',
  'ecu-copa-ecuador': 'Copa_Ecuador_logo.svg',
  'ecu-super-cup': 'Supercopa_de_Ecuador_logo.svg',
  'par-primera-division': 'Primera_Division_de_Paraguay_logo.svg',
  'par-copa-paraguay': 'Copa_Paraguay_logo.svg',
  'par-super-cup': 'Supercopa_Paraguay_logo.svg',
  'ven-liga-futve': 'Liga_FUTVE_logo.svg',
  'ven-copa-venezuela': 'Copa_Venezuela_logo.svg',
  'ven-super-cup': 'Supercopa_de_Venezuela_logo.svg',
  'per-liga-1': 'Liga_1_Peru_logo.svg',
  'per-copa-bicentenario': 'Copa_Bicentenario_logo.svg',
  'per-super-cup': 'Supercopa_Peruana_logo.svg',
  'bol-division-profesional': 'Division_de_Futbol_Profesional_logo.svg',
  'bol-copa-bolivia': 'Copa_Bolivia_logo.svg',
  'bol-super-cup': 'Supercopa_de_Bolivia_logo.svg',

  // CONCACAF (18)
  'can-canadian-premier-league': 'Canadian_Premier_League_logo.svg',
  'can-canadian-championship': 'Canadian_Championship_logo.svg',
  'can-super-cup': 'Canadian_Super_Cup_logo.svg',
  'pan-lpf': 'Liga_Panamena_de_Futbol_logo.svg',
  'pan-copa-panama': 'Copa_Panama_logo.svg',
  'pan-super-cup': 'Supercopa_de_Panama_logo.svg',
  'hon-liga-nacional': 'Liga_Nacional_de_Futbol_Profesional_de_Honduras_logo.svg',
  'hon-copa-presidente': 'Copa_Presidente_Honduras_logo.svg',
  'hon-super-cup': 'Supercopa_de_Honduras_logo.svg',
  'jam-premier-league': 'Jamaica_Premier_League_logo.svg',
  'jam-champions-cup': 'JFF_Champions_Cup_logo.svg',
  'jam-super-cup': 'Jamaica_Super_Cup_logo.svg',
  'cuw-prome-divishon': 'Curacao_Prome_Divishon_logo.svg',
  'cuw-kopa-antiano': 'Kopa_Antiano_logo.svg',
  'cuw-super-cup': 'Curacao_Super_Cup_logo.svg',
  'hai-ligue-haitienne': 'Ligue_Haitienne_logo.svg',
  'hai-coupe-dhaiti': 'Coupe_d_Haiti_logo.svg',
  'hai-super-cup': 'Supercoupe_d_Haiti_logo.svg',

  // AFC (21)
  'irn-persian-gulf-pro-league': 'Persian_Gulf_Pro_League_logo.svg',
  'irn-hazfi-cup': 'Hazfi_Cup_logo.svg',
  'irn-super-cup': 'Iranian_Super_Cup_logo.svg',
  'uzb-super-league': 'Uzbekistan_Super_League_logo.svg',
  'uzb-uzbekistan-cup': 'Uzbekistan_Cup_logo.svg',
  'uzb-super-cup': 'Uzbekistan_Super_Cup_logo.svg',
  'qat-stars-league': 'Qatar_Stars_League_logo.svg',
  'qat-emir-of-qatar-cup': 'Emir_of_Qatar_Cup_logo.svg',
  'qat-super-cup': 'Qatar_Super_Cup_logo.svg',
  'irq-stars-league': 'Iraq_Stars_League_logo.svg',
  'irq-iraq-fa-cup': 'Iraq_FA_Cup_logo.svg',
  'irq-super-cup': 'Iraqi_Super_Cup_logo.svg',
  'uae-pro-league': 'UAE_Pro_League_logo.svg',
  'uae-presidents-cup': 'UAE_President_Cup_logo.svg',
  'uae-super-cup': 'UAE_Super_Cup_logo.svg',
  'jor-pro-league': 'Jordanian_Pro_League_logo.svg',
  'jor-jordan-fa-cup': 'Jordan_FA_Cup_logo.svg',
  'jor-super-cup': 'Jordan_Super_Cup_logo.svg',
  'oma-professional-league': 'Oman_Professional_League_logo.svg',
  'oma-sultan-qaboos-cup': 'Sultan_Qaboos_Cup_logo.svg',
  'oma-super-cup': 'Oman_Super_Cup_logo.svg',

  // CAF (18)
  'sen-ligue-1': 'Ligue_1_Senegal_logo.svg',
  'sen-senegal-fa-cup': 'Senegal_FA_Cup_logo.svg',
  'sen-super-cup': 'Senegal_Super_Cup_logo.svg',
  'civ-ligue-1': 'Ligue_1_de_Cote_d_Ivoire_logo.svg',
  'civ-coupe-de-cote-divoire': 'Coupe_de_Cote_d_Ivoire_logo.svg',
  'civ-super-cup': 'Supercoupe_Felix_Houphouet-Boigny_logo.svg',
  'nga-npfl': 'Nigeria_Premier_Football_League_logo.svg',
  'nga-federation-cup': 'Nigeria_Federation_Cup_logo.svg',
  'nga-super-cup': 'Nigeria_Super_Cup_logo.svg',
  'cod-linafoot': 'Linafoot_logo.svg',
  'cod-coupe-du-congo': 'Coupe_du_Congo_logo.svg',
  'cod-super-cup': 'Supercoupe_du_Congo_logo.svg',
  'cmr-elite-one': 'Elite_One_logo.svg',
  'cmr-cameroon-cup': 'Cameroon_Cup_logo.svg',
  'cmr-super-cup': 'Super_Coupe_Roger_Milla_logo.svg',
  'mli-ligue-1': 'Malian_Premiere_Division_logo.svg',
  'mli-malian-cup': 'Malian_Cup_logo.svg',
  'mli-super-cup': 'Super_Coupe_du_Mali_logo.svg',

  // OFC (6)
  'sol-telekom-s-league': 'Telekom_S-League_logo.svg',
  'sol-solomon-cup': 'Solomon_Cup_logo.svg',
  'sol-super-cup': 'Solomon_Islands_Super_Cup_logo.svg',
  'ncl-super-ligue': 'Super_Ligue_New_Caledonia_logo.svg',
  'ncl-coupe-de-caledonie': 'Coupe_de_Caledonie_logo.svg',
  'ncl-super-cup': 'Supercoupe_de_Caledonie_logo.svg',
};

const comps = JSON.parse(fs.readFileSync('src/data/seed/competitions.json', 'utf8'));
const manifest = JSON.parse(fs.readFileSync('src/data/assets-manifest.json', 'utf8'));
const missingComps = comps.filter(c => !manifest.competitions[c.logo]);

console.log('Missing competitions:', missingComps.length);
console.log('Defined compWikiNames:', Object.keys(compWikiNames).length);

let unmapped = 0;
for (const c of missingComps) {
  const slug = c.logo.replace('/assets/competitions/', '').replace('.svg', '');
  if (!compWikiNames[slug]) {
    console.error('Unmapped competition slug:', slug);
    unmapped++;
  }
}
console.log('Unmapped count:', unmapped);
