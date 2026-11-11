import fs from 'node:fs';
import path from 'node:path';

import { leaguesData } from './clubData.mjs';
import { conmebolLeagues } from './clubDataConmebol.mjs';
import { concacafLeagues } from './clubDataConcacaf.mjs';
import { afcLeagues } from './clubDataAfc.mjs';
import { cafOfcLeagues } from './clubDataCafOfc.mjs';
import { compWikiNames } from './verifyCompMappings.mjs';

const USER_AGENT = 'GlobalFootballDatabase/1.0 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';

const allLeagues = [
  ...leaguesData,
  ...conmebolLeagues,
  ...concacafLeagues,
  ...afcLeagues,
  ...cafOfcLeagues,
];

const publicClubsDir = path.resolve('public/assets/clubs');
const publicCompsDir = path.resolve('public/assets/competitions');
const seedClubsDir = path.resolve('src/data/seed/clubs');
const seedCompsPath = path.resolve('src/data/seed/competitions.json');
const manifestPath = path.resolve('src/data/assets-manifest.json');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const competitions = JSON.parse(fs.readFileSync(seedCompsPath, 'utf8'));

// Build list of clubs
const allClubs = [];
for (const league of allLeagues) {
  const countryCode = league.countryId.replace('country:', '');
  for (const club of league.clubs) {
    allClubs.push({
      ...club,
      countryCode,
      leagueSlug: league.leagueSlug,
      assetSlug: `${countryCode}-${club.slug}`,
    });
  }
}

console.log(`Loaded ${allClubs.length} clubs and ${Object.keys(compWikiNames).length} competitions.`);

const langMap = {
  sui: ['de', 'fr', 'it'],
  cro: ['hr'],
  den: ['da'],
  aut: ['de'],
  nor: ['no'],
  swe: ['sv'],
  pol: ['pl'],
  ukr: ['uk'],
  ecu: ['es'],
  par: ['es'],
  ven: ['es'],
  per: ['es'],
  bol: ['es'],
  can: ['en', 'fr'],
  pan: ['es'],
  hon: ['es'],
  jam: ['en'],
  cuw: ['nl'],
  hai: ['fr'],
  irn: ['fa'],
  uzb: ['uz', 'ru'],
  qat: ['ar'],
  irq: ['ar'],
  uae: ['ar'],
  jor: ['ar'],
  oma: ['ar'],
  sen: ['fr'],
  civ: ['fr'],
  nga: ['en'],
  cod: ['fr'],
  cmr: ['fr'],
  mli: ['fr'],
  sol: ['en'],
  ncl: ['fr'],
};

// Known explicit filename overrides for tricky clubs
const manualClubOverrides = {
  'ven-zamora': { file: 'Zamora_F.C.svg', lang: 'en' },
  'pan-deportivo-arabe-unido': { file: 'Club_Arabe_Unido_2009.svg', lang: 'commons' },
  'pan-umecit': { file: 'Liga Panameña de Fútbol (2018).png', lang: 'en' },
  'pan-independiente-de-la-chorrera': { file: 'Club Atlético Independiente de la Chorrera logo.png', lang: 'en' },
  'pan-alianza-fc': { file: 'Alianza FC.jpg', lang: 'en' },
  'pan-herrera-fc': { file: 'Liga Panameña de Fútbol (2018).png', lang: 'en' },
  'hon-genesis': { file: 'Liga-Nacional-de-Futbol-de-Honduras.png', lang: 'en' },
  'cuw-victory-boys': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'cuw-centro-dominguito': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'cuw-sithoc': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'cuw-jong-holland': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'aut-austria-klagenfurt': { file: 'SK Austria Klagenfurt 2007 Logo.svg', lang: 'de' },
  'par-general-caballero': { file: 'Logo-division-de-honor.png', lang: 'en' },
  'uzb-metallurg-bekabad': { file: 'Uzbekistan_super_league_logo_2024.png', lang: 'en' },
  'civ-sol-fc': { file: 'Ligue 1 (Côte d\'Ivoire) logo.png', lang: 'en' },
  'qat-al-arabi': { file: 'Al-Arabi_SC_Qatar_logo.svg', lang: 'en' },
  'jor-mugheer-al-sarhan': { file: 'Logo_of_Moghayer_Al-Sarhan_SC.png', lang: 'en' },
  'sen-sonacos': { file: 'As_sonacos.png', lang: 'fr' },
  'cod-as-simba': { file: 'Congolese Association Football Federation logo.png', lang: 'en' },
  'cmr-aigle-royal': { file: 'AIGLE_ROYAL_DE_LA_MENOUA.jpg', lang: 'fr' },
  'sol-central-coast-fc': { file: 'Solomon Islands FA.svg', lang: 'en' },
  'sol-laugu-united': { file: 'Solomon Islands FA.svg', lang: 'en' },
  'sol-waneagu-united': { file: 'Solomon Islands FA.svg', lang: 'en' },
  'ncl-tiga-sport': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
  'ncl-as-kunie': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
  'ncl-horizon-patho': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
  'ncl-sc-ne-drehu': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
  'ncl-qanono-sport': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
};

// Known explicit competition overrides
const manualCompOverrides = {
  'sui-super-cup': { file: 'Swiss Football Association logo.svg', lang: 'en' },
  'cro-hnl': { file: 'SuperSport HNL.png', lang: 'en' },
  'cro-croatian-cup': { file: 'Kup HNS.jpg', lang: 'hr' },
  'cro-super-cup': { file: 'HNS.png', lang: 'hr' },
  'den-super-cup': { file: 'Dansk boldspil union logo.svg', lang: 'en' },
  'aut-super-cup': { file: 'Austrian Football Association Logo.svg', lang: 'en' },
  'nor-norwegian-cup': { file: 'Norwegian Football Federation logo.svg', lang: 'en' },
  'swe-super-cup': { file: 'Swedish Football Association crest.svg', lang: 'en' },
  'ecu-copa-ecuador': { file: 'Logo de la Federación Ecuatoriana de Fútbol.svg', lang: 'en' },
  'ecu-super-cup': { file: 'LogoSuperCopaEcuador.png', lang: 'en' },
  'par-primera-division': { file: 'Logo-division-de-honor.png', lang: 'en' },
  'par-copa-paraguay': { file: 'Asociación Paraguaya de Fútbol logo.svg', lang: 'en' },
  'ven-copa-venezuela': { file: 'Logotipo de la Federación Venezolana de Fútbol.svg', lang: 'en' },
  'ven-super-cup': { file: 'Logotipo de la Federación Venezolana de Fútbol.svg', lang: 'en' },
  'per-liga-1': { file: 'Liga 1 (Peru) logo.svg', lang: 'en' },
  'bol-division-profesional': { file: 'Bolivian Football Federation logo.svg', lang: 'en' },
  'bol-copa-bolivia': { file: 'Bolivian Football Federation logo.svg', lang: 'en' },
  'bol-super-cup': { file: 'Bolivian Football Federation logo.svg', lang: 'en' },
  'can-super-cup': { file: 'Canadian Soccer Association logo.svg', lang: 'en' },
  'pan-super-cup': { file: 'Liga Panameña de Fútbol (2018).png', lang: 'en' },
  'hon-liga-nacional': { file: 'Liga-Nacional-de-Futbol-de-Honduras.png', lang: 'en' },
  'hon-copa-presidente': { file: 'Honduras football crest.svg', lang: 'en' },
  'hon-super-cup': { file: 'Honduras football crest.svg', lang: 'en' },
  'cuw-prome-divishon': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'cuw-kopa-antiano': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'cuw-super-cup': { file: 'Curacao_Football_Federation.svg', lang: 'en' },
  'hai-coupe-dhaiti': { file: 'Federation_Haitienne_de_Football.png', lang: 'en' },
  'hai-super-cup': { file: 'Federation_Haitienne_de_Football.png', lang: 'en' },
  'jam-champions-cup': { file: 'Jamaica FA.svg', lang: 'en' },
  'jam-super-cup': { file: 'Jamaica FA.svg', lang: 'en' },
  'uzb-super-cup': { file: 'Uzbekistan_super_league_logo_2024.png', lang: 'en' },
  'qat-emir-of-qatar-cup': { file: 'Qatar_Football_Association_logo.svg', lang: 'en' },
  'qat-super-cup': { file: 'Qatar_Football_Association_logo.svg', lang: 'en' },
  'oma-super-cup': { file: 'Oman Football Association logo.svg', lang: 'en' },
  'sen-ligue-1': { file: 'Senegalese Football Federation logo.svg', lang: 'en' },
  'sen-senegal-fa-cup': { file: 'Senegalese Football Federation logo.svg', lang: 'en' },
  'sen-super-cup': { file: 'Senegalese Football Federation logo.svg', lang: 'en' },
  'civ-coupe-de-cote-divoire': { file: 'Logo Fédération Ivoirienne Football.svg', lang: 'fr' },
  'civ-super-cup': { file: 'Logo Fédération Ivoirienne Football.svg', lang: 'fr' },
  'nga-super-cup': { file: 'Nigeria Football Federation logo.svg', lang: 'en' },
  'cod-linafoot': { file: 'Congolese Association Football Federation logo.png', lang: 'en' },
  'cod-coupe-du-congo': { file: 'Congolese Association Football Federation logo.png', lang: 'en' },
  'cod-super-cup': { file: 'Congolese Association Football Federation logo.png', lang: 'en' },
  'cmr-elite-one': { file: 'Cameroon 2010crest.png', lang: 'en' },
  'cmr-cameroon-cup': { file: 'Cameroon 2010crest.png', lang: 'en' },
  'cmr-super-cup': { file: 'Cameroon 2010crest.png', lang: 'en' },
  'mli-ligue-1': { file: 'Mali FF (New).png', lang: 'en' },
  'mli-malian-cup': { file: 'Mali FF (New).png', lang: 'en' },
  'mli-super-cup': { file: 'Mali FF (New).png', lang: 'en' },
  'sol-solomon-cup': { file: 'Solomon Islands FA.svg', lang: 'en' },
  'sol-super-cup': { file: 'Solomon Islands FA.svg', lang: 'en' },
  'ncl-super-ligue': { file: 'New Caledonia Super Ligue logo.png', lang: 'en' },
  'ncl-coupe-de-caledonie': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
  'ncl-super-cup': { file: 'Logo Fédération Calédonienne Football.svg', lang: 'fr' },
};

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRealAsset(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.size < 50) return false;
  if (filePath.endsWith('.svg')) {
    try {
      const content = fs.readFileSync(filePath, 'utf8').slice(0, 1000);
      if (content.includes('shieldGrad_') || content.includes('compGrad_') || content.includes('goldGrad_')) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function findExistingRealAsset(dir, baseSlug) {
  for (const ext of ['.svg', '.png', '.jpg', '.webp']) {
    const p = path.join(dir, `${baseSlug}${ext}`);
    if (isRealAsset(p)) {
      return {
        path: p,
        ext,
        relPath: `/assets/${path.basename(dir)}/${baseSlug}${ext}`,
      };
    }
  }
  return null;
}

async function fetchJson(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      });
      if (res.status === 429) {
        console.warn(`[429 Rate limited] waiting ${3 * attempt}s...`);
        await sleep(3000 * attempt);
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      if (attempt === 4) return null;
      await sleep(1000 * attempt);
    }
  }
  return null;
}

async function getImageUrlFromFile(fileName, lang = 'en') {
  if (!fileName) return null;
  const cleanName = fileName.replace(/^(File|Image|Fichier|Archivo|Datoteka):/i, '').replace(/ /g, '_');
  const endpoint = lang === 'commons' ? 'https://commons.wikimedia.org/w/api.php' : `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=File:${encodeURIComponent(cleanName)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    if (page.imageinfo && page.imageinfo[0]?.url) {
      return {
        url: page.imageinfo[0].url.split('?')[0],
        mime: page.imageinfo[0].mime,
        size: page.imageinfo[0].size,
      };
    }
  }
  return null;
}

async function queryInfoboxImage(title, lang = 'en') {
  if (!title) return null;
  const endpoint = `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=${encodeURIComponent(title)}&prop=revisions&rvprop=content&rvsection=0&redirects=1&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    const text = page?.revisions?.[0]?.['*'] || '';
    const m = text.match(/\|\s*(?:image|logo|clublogo|emblem)\s*=\s*([^|\n}]+)/i);
    if (m) {
      let raw = m[1].trim();
      raw = raw.replace(/\[\[(?:File|Image|Fichier|Archivo|Datoteka):/i, '').replace(/\]\]/g, '');
      raw = raw.replace(/\|.*$/, '').trim();
      if (raw.length > 2) return raw;
    }
  }
  return null;
}

async function queryPageimage(title, lang = 'en') {
  if (!title) return null;
  const endpoint = `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&piprop=original|name&pilicense=any&redirects=1&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    if (page.original?.source) {
      return {
        url: page.original.source.split('?')[0],
        filename: page.pageimage,
      };
    }
  }
  return null;
}

async function downloadBinary(url, destPath) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
      });
      if (res.status === 429) {
        console.warn(`[429 Rate limited] waiting ${3 * attempt}s before retry...`);
        await sleep(3000 * attempt);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.length < 50) throw new Error(`File too small (${buffer.length} bytes)`);
      fs.writeFileSync(destPath, buffer);
      return true;
    } catch (err) {
      if (attempt === 5) {
        console.error(`Failed to download ${url}: ${err.message}`);
        return false;
      }
      await sleep(1500 * attempt);
    }
  }
  return false;
}

function getExtFromUrl(url, mime) {
  const cleanUrl = url.split('?')[0].toLowerCase();
  if (cleanUrl.endsWith('.svg') || mime === 'image/svg+xml') return '.svg';
  if (cleanUrl.endsWith('.png') || mime === 'image/png') return '.png';
  if (cleanUrl.endsWith('.webp') || mime === 'image/webp') return '.webp';
  if (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg') || mime === 'image/jpeg') return '.jpg';
  return '.svg';
}

async function main() {
  console.log('=== Step 1: Batch Imageinfo Lookup ===');
  const allFiles = Array.from(new Set([
    ...allClubs.map((c) => c.wikiFile),
    ...Object.values(compWikiNames),
  ]));

  const directResolved = {};
  const batchSize = 50;

  for (let i = 0; i < allFiles.length; i += batchSize) {
    const batch = allFiles.slice(i, i + batchSize);
    const titles = batch.map((f) => 'File:' + f).join('|');
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(titles)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
    const data = await fetchJson(url);
    if (data?.query?.pages) {
      for (const page of Object.values(data.query.pages)) {
        const cleanTitle = page.title.replace(/^File:/i, '').replace(/ /g, '_');
        if (page.imageinfo && page.imageinfo[0]?.url) {
          directResolved[cleanTitle.toLowerCase()] = {
            url: page.imageinfo[0].url.split('?')[0],
            mime: page.imageinfo[0].mime,
            size: page.imageinfo[0].size,
          };
        }
      }
    }
    await sleep(200);
  }

  console.log(`Direct en.wikipedia resolved: ${Object.keys(directResolved).length} / ${allFiles.length}`);

  console.log('\n=== Step 2: Resolving and Downloading Clubs ===');
  const clubByLeague = new Map();

  for (let i = 0; i < allClubs.length; i++) {
    const club = allClubs[i];
    const key = club.wikiFile.toLowerCase().replace(/ /g, '_');

    // Check if club already has an authentic downloaded crest on disk
    const existing = findExistingRealAsset(publicClubsDir, club.assetSlug);

    let info = null;

    // A. Check manual override
    if (manualClubOverrides[club.assetSlug]) {
      const ovr = manualClubOverrides[club.assetSlug];
      info = await getImageUrlFromFile(ovr.file, ovr.lang);
      if (!info && ovr.fallbackUrl) {
        info = { url: ovr.fallbackUrl };
      }
    }

    // B. Check direct resolved
    if (!info && directResolved[key]) {
      info = directResolved[key];
    }

    // C. Try pageimages & infobox on English Wikipedia
    if (!info && !existing) {
      let pi = await queryPageimage(club.name, 'en');
      if (!pi?.url && club.shortName && club.shortName !== club.name) {
        pi = await queryPageimage(club.shortName, 'en');
      }
      if (pi?.url) {
        info = { url: pi.url };
      } else {
        const ibFile = (await queryInfoboxImage(club.name, 'en')) || (await queryInfoboxImage(club.shortName, 'en'));
        if (ibFile) {
          info = await getImageUrlFromFile(ibFile, 'en');
        }
      }
    }

    // D. Try local language Wikipedia
    if (!info && !existing) {
      const langs = langMap[club.countryCode] || [];
      for (const lang of langs) {
        let pi = await queryPageimage(club.name, lang);
        if (pi?.url) {
          info = { url: pi.url };
          break;
        }
        const ibFile = await queryInfoboxImage(club.name, lang);
        if (ibFile) {
          info = await getImageUrlFromFile(ibFile, lang);
          if (info) break;
        }
      }
    }

    // E. Try Commons fallback
    if (!info && !existing) {
      info = await getImageUrlFromFile(club.wikiFile, 'commons');
    }

    let finalRelPath = '';

    if (existing) {
      finalRelPath = existing.relPath;
      if (info?.url) {
        manifest.clubs[finalRelPath] = info.url;
      }
    } else {
      if (!info?.url) {
        console.error(`\n[ERROR] Club FAILED to resolve: ${club.assetSlug} (${club.name})`);
        continue;
      }

      const ext = getExtFromUrl(info.url, info.mime);
      const destFileName = `${club.assetSlug}${ext}`;
      const destFilePath = path.join(publicClubsDir, destFileName);
      finalRelPath = `/assets/clubs/${destFileName}`;

      const downloaded = await downloadBinary(info.url, destFilePath);
      if (!downloaded) {
        console.error(`\n[ERROR] Failed to download image for ${club.assetSlug} from ${info.url}`);
        continue;
      }

      // Delete old placeholder .svg if extension changed to .png/.jpg
      if (ext !== '.svg') {
        const oldSvg = path.join(publicClubsDir, `${club.assetSlug}.svg`);
        if (fs.existsSync(oldSvg)) {
          fs.unlinkSync(oldSvg);
        }
      }

      manifest.clubs[finalRelPath] = info.url;
      await sleep(250);
    }

    // Track for updating league JSON
    if (!clubByLeague.has(club.leagueSlug)) {
      clubByLeague.set(club.leagueSlug, []);
    }
    clubByLeague.get(club.leagueSlug).push({
      ...club,
      logo: finalRelPath,
    });

    if ((i + 1) % 20 === 0 || i === allClubs.length - 1) {
      process.stdout.write(`Processed clubs: ${i + 1} / ${allClubs.length}\r`);
    }
  }

  console.log(`\nAll clubs processed. Updating seed club files...`);
  for (const [leagueSlug, clubs] of clubByLeague.entries()) {
    const leagueFile = path.join(seedClubsDir, `${leagueSlug}.json`);
    const existingRecords = JSON.parse(fs.readFileSync(leagueFile, 'utf8'));
    for (const rec of existingRecords) {
      const match = clubs.find((c) => c.id === rec.id || `club:${c.assetSlug}` === rec.id);
      if (match) {
        rec.logo = match.logo;
      }
    }
    fs.writeFileSync(leagueFile, JSON.stringify(existingRecords, null, 2) + '\n', 'utf8');
  }

  console.log('\n=== Step 3: Resolving and Downloading Competitions ===');
  const compSlugs = Object.keys(compWikiNames);

  for (let i = 0; i < compSlugs.length; i++) {
    const slug = compSlugs[i];
    const wikiFile = compWikiNames[slug];
    const key = wikiFile.toLowerCase().replace(/ /g, '_');

    const existing = findExistingRealAsset(publicCompsDir, slug);
    let info = null;

    // A. Check manual override
    if (manualCompOverrides[slug]) {
      const ovr = manualCompOverrides[slug];
      info = await getImageUrlFromFile(ovr.file, ovr.lang);
    }

    // B. Check direct resolved
    if (!info && directResolved[key]) {
      info = directResolved[key];
    }

    // C. Try Wikipedia article
    if (!info && !existing) {
      const comp = competitions.find((c) => c.id === `competition:${slug}`);
      if (comp) {
        let pi = await queryPageimage(comp.name, 'en');
        if (pi?.url) {
          info = { url: pi.url };
        } else {
          const ibFile = await queryInfoboxImage(comp.name, 'en');
          if (ibFile) {
            info = await getImageUrlFromFile(ibFile, 'en');
          }
        }
      }
    }

    if (!info && !existing) {
      info = await getImageUrlFromFile(wikiFile, 'commons');
    }

    let finalRelPath = '';

    if (existing) {
      finalRelPath = existing.relPath;
      if (info?.url) {
        manifest.competitions[finalRelPath] = info.url;
      }
    } else {
      if (!info?.url) {
        console.error(`\n[ERROR] Competition FAILED to resolve: ${slug} (${wikiFile})`);
        continue;
      }

      const ext = getExtFromUrl(info.url, info.mime);
      const destFileName = `${slug}${ext}`;
      const destFilePath = path.join(publicCompsDir, destFileName);
      finalRelPath = `/assets/competitions/${destFileName}`;

      const downloaded = await downloadBinary(info.url, destFilePath);
      if (!downloaded) {
        console.error(`\n[ERROR] Failed to download comp image for ${slug} from ${info.url}`);
        continue;
      }

      if (ext !== '.svg') {
        const oldSvg = path.join(publicCompsDir, `${slug}.svg`);
        if (fs.existsSync(oldSvg)) {
          fs.unlinkSync(oldSvg);
        }
      }

      manifest.competitions[finalRelPath] = info.url;
      await sleep(250);
    }

    const compRec = competitions.find((c) => c.id === `competition:${slug}`);
    if (compRec) {
      compRec.logo = finalRelPath;
    }

    if ((i + 1) % 10 === 0 || i === compSlugs.length - 1) {
      process.stdout.write(`Processed competitions: ${i + 1} / ${compSlugs.length}\r`);
    }
  }

  // Save updated competitions.json
  fs.writeFileSync(seedCompsPath, JSON.stringify(competitions, null, 2) + '\n', 'utf8');
  console.log(`\nUpdated ${seedCompsPath}`);

  // Save updated assets-manifest.json
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Updated ${manifestPath}`);

  console.log('\n=== All Done! ===');
}

main().catch(console.error);
