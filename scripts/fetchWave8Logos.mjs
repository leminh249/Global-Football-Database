import fs from 'node:fs';
import path from 'node:path';
import { wave8Tier2Leagues } from './expansionWave8Data.mjs';

const USER_AGENT =
  'GlobalFootballDatabase/8.0 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';

const publicClubsDir = path.resolve('public/assets/clubs');
const publicCompsDir = path.resolve('public/assets/competitions');
const seedClubsDir = path.resolve('src/data/seed/clubs');
const seedCompsPath = path.resolve('src/data/seed/competitions.json');
const manifestPath = path.resolve('src/data/assets-manifest.json');
const auditPath = path.resolve('scripts/wave8/logo-audit.json');

fs.mkdirSync(publicClubsDir, { recursive: true });
fs.mkdirSync(publicCompsDir, { recursive: true });
fs.mkdirSync(seedClubsDir, { recursive: true });

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const competitions = JSON.parse(fs.readFileSync(seedCompsPath, 'utf8'));

// Verified national football federation Wikipedia article titles for all 34 Wave 8 countries.
// Used strictly as fallback when a league or club has no verified crest on Wikipedia/Wikimedia.
const federationTitles = {
  cro: 'Croatian Football Federation',
  nor: 'Norwegian Football Federation',
  pol: 'Polish Football Association',
  ukr: 'Ukrainian Association of Football',
  gre: 'Hellenic Football Federation',
  srb: 'Football Association of Serbia',
  cze: 'Football Association of the Czech Republic',
  rou: 'Romanian Football Federation',
  par: 'Paraguayan Football Association',
  ven: 'Venezuelan Football Federation',
  bol: 'Bolivian Football Federation',
  can: 'Canadian Soccer Association',
  pan: 'Panamanian Football Federation',
  jam: 'Jamaica Football Federation',
  gua: 'National Football Federation of Guatemala',
  slv: 'Salvadoran Football Federation',
  aus: 'Football Australia',
  tha: 'Football Association of Thailand',
  idn: 'Football Association of Indonesia',
  uzb: 'Uzbekistan Football Association',
  qat: 'Qatar Football Association',
  uae: 'United Arab Emirates Football Association',
  irq: 'Iraq Football Association',
  ind: 'All India Football Federation',
  tun: 'Tunisian Football Federation',
  nga: 'Nigeria Football Federation',
  gha: 'Ghana Football Association',
  sen: 'Senegalese Football Federation',
  civ: 'Ivorian Football Federation',
  cmr: 'Cameroonian Football Federation',
  cod: 'Congolese Association Football Federation',
  sol: 'Solomon Islands Football Federation',
  ncl: 'Fédération Calédonienne de Football',
  png: 'Papua New Guinea Football Association',
};

// Native Wikipedia language fallbacks per country (used only for verified football infoboxes).
const nativeLangByCountry = {
  cro: 'hr',
  nor: 'no',
  pol: 'pl',
  ukr: 'uk',
  gre: 'el',
  srb: 'sr',
  cze: 'cs',
  rou: 'ro',
  par: 'es',
  ven: 'es',
  bol: 'es',
  can: 'fr',
  pan: 'es',
  gua: 'es',
  slv: 'es',
  tha: 'th',
  idn: 'id',
  uzb: 'uz',
  qat: 'ar',
  uae: 'ar',
  irq: 'ar',
  tun: 'fr',
  sen: 'fr',
  civ: 'fr',
  cmr: 'fr',
  cod: 'fr',
  ncl: 'fr',
};

// Strict blocklist to guarantee zero non-logo photos (hospitals, animals, buildings, stadiums, kits, maps, flags, etc.).
const REJECT_PATTERNS = [
  /flag_of_/i,
  /flag_/i,
  /soccerball/i,
  /football_pictogram/i,
  /question_book/i,
  /ambox_/i,
  /commons-logo/i,
  /disambig/i,
  /no_image/i,
  /placeholder/i,
  /kit_body/i,
  /kit_left/i,
  /kit_right/i,
  /kit_shorts/i,
  /kit_socks/i,
  /jersey/i,
  /shirt/i,
  /uniform/i,
  /location_map/i,
  /locator_map/i,
  /blank_map/i,
  /_map\./i,
  /map_of_/i,
  /headquarter/i,
  /_hq/i,
  /hq,/i,
  /stadium/i,
  /stadion/i,
  /estadio/i,
  /stade_/i,
  /arena/i,
  /ground/i,
  /pitch/i,
  /field_/i,
  /hospital/i,
  /clinic/i,
  /medical/i,
  /church/i,
  /cathedral/i,
  /mosque/i,
  /temple/i,
  /monastery/i,
  /palace/i,
  /castle/i,
  /building/i,
  /tower/i,
  /bridge/i,
  /street/i,
  /skyline/i,
  /aerial/i,
  /panorama/i,
  /view_of/i,
  /squad/i,
  /team_photo/i,
  /lineup/i,
  /trophy/i,
  /celebrat/i,
  /match_/i,
  /_match/i,
  /_vs_/i,
  /supporters/i,
  /ultras/i,
  /fans_/i,
  /crowd/i,
  /coach/i,
  /manager/i,
  /portrait/i,
  /animal/i,
  /bird/i,
  /wildlife/i,
  /horse/i,
  /dog_/i,
  /cat_/i,
  /fish_/i,
  /flower/i,
  /tree_/i,
  /forest/i,
  /mountain/i,
  /river/i,
  /beach/i,
  /ship/i,
  /boat/i,
  /train/i,
  /aircraft/i,
  /airplane/i,
  /img_\d/i,
  /dsc_\d/i,
  /dscn\d/i,
  /pxl_\d/i,
  /dcim/i,
  /wikimedia-logo/i,
  /wikipedia-logo/i,
  /edit-clear/i,
  /nuvola/i,
  /padlock/i,
  /red_pog/i,
  /blue_pog/i,
  /increase2/i,
  /decrease2/i,
  /steady2/i,
  /600px_/i,
  /strisce/i,
];

const FOOTBALL_INFOBOX_RX =
  /\{\{\s*(?:Infobox\s+(?:football|soccer|association\s+football|sports?\s+league|sporting\s+event|sports?\s+club|athletic|national\s+football|Club\s+de\s+football|Compétition\s+sportive|Fotballag|nogometni\s+klub|Echipă\s+de\s+fotbal|klub\s+sepak\s+bola|-\s*fotbalový\s+klub)|Ficha\s+de\s+(?:equipo\s+de\s+fútbol|competición\s+deportiva|asociación\s+de\s+fútbol)|Klub\s+piłkarski\s+infobox|Rozgrywki\s+piłkarskie\s+infobox|Футбольний\s+клуб|ФК\s*\||Инфокутија\s+фудбалски\s+клуб|กล่องข้อมูล\s+สโมสรฟุตบอล|صندوق\s+معلومات\s+نادي\s+كرة\s+قدم|صندوق\s+معلومات\s+دوري\s+كرة\s+قدم|صندوق\s+معلومات\s+اتحاد\s+كرة\s+قدم)/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isValidLogoUrl(url, mime) {
  if (!url || !url.startsWith('https://upload.wikimedia.org/')) return false;
  const decoded = decodeURIComponent(url);
  const lower = decoded.toLowerCase();
  if (!/\.(svg|png|jpg|jpeg|webp)$/i.test(lower)) return false;
  if (mime && !mime.startsWith('image/')) return false;
  for (const rx of REJECT_PATTERNS) {
    if (rx.test(decoded)) return false;
  }
  return true;
}

async function fetchJson(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 429) {
        await sleep(3000 * attempt);
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt === 4) return null;
      await sleep(1000 * attempt);
    }
  }
  return null;
}

const fileCache = new Map();
const downloadedUrlCache = new Map();
const federationLogoCache = new Map();

async function getImageUrlFromFile(fileName, lang = 'en') {
  if (!fileName) return null;
  const clean = decodeURIComponent(fileName)
    .replace(/^(?:File|Image|Fichier|Archivo|Plik|Файл|Slika|Soubor|Fișier|Berkas|ملف|ไฟล์|Εικόνα|Датотека):/i, '')
    .trim()
    .replace(/ /g, '_');
  if (!clean) return null;
  const key = `${lang}:${clean}`;
  if (fileCache.has(key)) return fileCache.get(key);

  const endpoint =
    lang === 'commons' ? 'https://commons.wikimedia.org/w/api.php' : `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=File:${encodeURIComponent(clean)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
  const data = await fetchJson(url);
  let info = null;
  if (data?.query?.pages) {
    for (const page of Object.values(data.query.pages)) {
      const ii = page.imageinfo?.[0];
      const rawUrl = ii?.url?.split('?')[0];
      if (rawUrl && isValidLogoUrl(rawUrl, ii.mime)) {
        info = {
          url: rawUrl,
          mime: ii.mime,
          width: ii.width ?? 0,
          height: ii.height ?? 0,
          fileName: clean,
        };
        break;
      }
    }
  }
  fileCache.set(key, info);
  return info;
}

function extractLogoFromWikitext(wikitext, allowAnyInfobox = false) {
  if (!wikitext) return null;
  if (!allowAnyInfobox && !FOOTBALL_INFOBOX_RX.test(wikitext)) {
    return null;
  }
  const fieldPatterns = [
    /\|\s*(?:logo|clublogo|emblem|crest|badge|image_logo|imagen|logotipo|escudo|herb|grb|логотип|емблема|الشعار|logo_image)\s*=\s*([^|\n}]+)/i,
    /\|\s*(?:image|img|slika|obrazek|imagine|gambar|ภาพ|صورة|εικόνα|датотека)\s*=\s*([^|\n}]+)/i,
  ];
  for (const rx of fieldPatterns) {
    const m = wikitext.match(rx);
    if (!m) continue;
    let raw = m[1].trim();
    raw = raw.replace(/<!--[\s\S]*?-->/g, '').trim();
    raw = raw
      .replace(/\[\[(?:File|Image|Fichier|Archivo|Plik|Файл|Slika|Soubor|Fișier|Berkas|ملف|ไฟล์|Εικόνα|Датотека):/i, '')
      .replace(/\]\]/g, '');
    raw = raw.replace(/\|.*$/, '').trim();
    if (raw.length > 3 && /\.(svg|png|jpg|jpeg|webp)$/i.test(raw)) {
      return raw;
    }
  }
  return null;
}

async function queryFootballInfoboxLogo(title, lang = 'en', allowAnyInfobox = false) {
  if (!title) return null;
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=revisions|langlinks&rvprop=content&rvsection=0&lllimit=50&redirects=1&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return { info: null, langlinks: {} };

  let langlinks = {};
  for (const page of Object.values(data.query.pages)) {
    if (page.missing !== undefined) continue;
    for (const ll of page.langlinks || []) {
      langlinks[ll.lang] = ll['*'];
    }
    const text = page?.revisions?.[0]?.['*'] || '';
    const rawFile = extractLogoFromWikitext(text, allowAnyInfobox);
    if (rawFile) {
      const info = (await getImageUrlFromFile(rawFile, lang)) || (await getImageUrlFromFile(rawFile, 'commons'));
      if (info?.url) return { info, langlinks };
    }
  }
  return { info: null, langlinks };
}

async function getFederationFallback(countryCode) {
  if (federationLogoCache.has(countryCode)) return federationLogoCache.get(countryCode);
  const title = federationTitles[countryCode];
  if (!title) throw new Error(`Missing federation title for ${countryCode}`);

  let { info, langlinks } = await queryFootballInfoboxLogo(title, 'en', true);
  if (!info?.url) {
    const nativeLang = nativeLangByCountry[countryCode];
    if (nativeLang && langlinks[nativeLang]) {
      const nativeRes = await queryFootballInfoboxLogo(langlinks[nativeLang], nativeLang, true);
      info = nativeRes.info;
    }
  }
  if (!info?.url && langlinks.fr) {
    const frRes = await queryFootballInfoboxLogo(langlinks.fr, 'fr', true);
    info = frRes.info;
  }
  if (!info?.url) {
    throw new Error(`Could not resolve federation crest for ${countryCode} (${title})`);
  }
  const tagged = { ...info, source: 'federation_fallback', federationTitle: title };
  federationLogoCache.set(countryCode, tagged);
  return tagged;
}

function detectExt(buf, url, mime) {
  if (buf.length >= 8 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return '.png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  if (buf.subarray(0, 512).toString('utf8').includes('<svg')) return '.svg';
  const m = (url || '').match(/\.(svg|png|jpg|jpeg|webp)(?:$|\?)/i);
  if (m) return m[1].toLowerCase() === 'jpeg' ? '.jpg' : `.${m[1].toLowerCase()}`;
  if (mime?.includes('svg')) return '.svg';
  if (mime?.includes('png')) return '.png';
  if (mime?.includes('jpeg')) return '.jpg';
  if (mime?.includes('webp')) return '.webp';
  return null;
}

async function fetchImageBuffer(url) {
  if (downloadedUrlCache.has(url)) return downloadedUrlCache.get(url);
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429) {
        await sleep(3000 * attempt);
        continue;
      }
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      const mime = res.headers.get('content-type') || '';
      const ext = detectExt(buf, url, mime);
      if (!ext || buf.length < 100) return null;
      const result = { buf, ext };
      downloadedUrlCache.set(url, result);
      return result;
    } catch {
      if (attempt === 4) return null;
      await sleep(1000 * attempt);
    }
  }
  return null;
}

async function resolveLogo(item, countryCode, kind) {
  // 1. Explicit Commons/Wiki file if manually pinned.
  if (item.wikiFile) {
    const info =
      (await getImageUrlFromFile(item.wikiFile, 'en')) || (await getImageUrlFromFile(item.wikiFile, 'commons'));
    if (info?.url) return { ...info, source: `${kind}_explicit` };
  }

  // 2. Verified football infobox on English Wikipedia (skip when wikiTitle explicitly empty).
  if (item.wikiTitle !== '') {
    const enTitle = item.wikiTitle || item.name;
    const { info: enInfo, langlinks } = await queryFootballInfoboxLogo(enTitle, 'en', false);
    if (enInfo?.url) return { ...enInfo, source: `${kind}_en_infobox` };

    // 3. Verified football infobox on native-language Wikipedia (linked via enwiki langlinks).
    const nativeLang = nativeLangByCountry[countryCode];
    if (nativeLang && langlinks[nativeLang]) {
      const { info: natInfo } = await queryFootballInfoboxLogo(langlinks[nativeLang], nativeLang, false);
      if (natInfo?.url) return { ...natInfo, source: `${kind}_${nativeLang}_infobox` };
    }
  }

  // 4. Verified national football federation crest — NEVER a random photo or generated SVG.
  return getFederationFallback(countryCode);
}

async function resolveAndSave(item, dir, slug, manifestSection, countryCode, kind) {
  let info = await resolveLogo(item, countryCode, kind);
  let fetched = info?.url ? await fetchImageBuffer(info.url) : null;
  if (!fetched) {
    info = await getFederationFallback(countryCode);
    fetched = await fetchImageBuffer(info.url);
  }
  if (!fetched) throw new Error(`Failed to download logo or federation fallback for ${slug}`);

  // Remove any stale asset with another extension for the same slug.
  for (const ext of ['.png', '.svg', '.jpg', '.jpeg', '.webp']) {
    const oldPath = path.join(dir, `${slug}${ext}`);
    const oldRel = `/assets/${path.basename(dir)}/${slug}${ext}`;
    if (ext !== fetched.ext && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
      delete manifestSection[oldRel];
    }
  }

  const out = path.join(dir, `${slug}${fetched.ext}`);
  fs.writeFileSync(out, fetched.buf);
  const relPath = `/assets/${path.basename(dir)}/${slug}${fetched.ext}`;
  manifestSection[relPath] = info.url;
  return {
    relPath,
    url: info.url,
    source: info.source,
    fileName: info.fileName || path.basename(info.url),
    bytes: fetched.buf.length,
    ext: fetched.ext,
  };
}

function countExistingCountryClubs(countryId, excludeCompId) {
  let count = 0;
  for (const file of fs.readdirSync(seedClubsDir)) {
    if (!file.endsWith('.json')) continue;
    const rows = JSON.parse(fs.readFileSync(path.join(seedClubsDir, file), 'utf8'));
    for (const row of rows) {
      if (row.countryId === countryId && row.competitionId !== excludeCompId) count++;
    }
  }
  return count;
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').filter(Boolean)) : null;
  const entries = onlySet
    ? wave8Tier2Leagues.filter((e) => onlySet.has(e.countryId.replace('country:', '')))
    : wave8Tier2Leagues;

  console.log(`=== Wave 8: ${entries.length} second divisions, strict Wikimedia + Federation logos ===`);

  // Step 1: Pre-verify national football federation crests first!
  console.log('\n--- Pre-verifying national football federation crests ---');
  for (const entry of entries) {
    const code = entry.countryId.replace('country:', '');
    const fb = await getFederationFallback(code);
    console.log(`  [FED ${code}] ${fb.fileName} -> ${fb.url}`);
    await sleep(150);
  }

  const prevAudit = onlySet && fs.existsSync(auditPath) ? JSON.parse(fs.readFileSync(auditPath, 'utf8')) : [];
  const audit = onlySet ? prevAudit.filter((a) => !onlySet.has(a.country)) : [];
  let clubOwnCount = 0;
  let clubFedCount = 0;
  let leagueOwnCount = 0;
  let leagueFedCount = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const { countryId, cupId, league, clubs } = entry;
    const countryCode = countryId.replace('country:', '');
    console.log(`\n[${i + 1}/${entries.length}] ${countryId} (${league.name})`);

    const leagueRes = await resolveAndSave(league, publicCompsDir, league.slug, manifest.competitions, countryCode, 'league');
    if (leagueRes.source === 'federation_fallback') leagueFedCount++;
    else leagueOwnCount++;
    audit.push({ kind: 'league', country: countryCode, slug: league.slug, name: league.name, ...leagueRes });
    console.log(`  LEAGUE ${league.slug}: [${leagueRes.source}] ${leagueRes.fileName} (${leagueRes.bytes}B)`);

    const competition = {
      id: league.id,
      name: league.name,
      shortName: league.shortName,
      type: 'league',
      countryId,
      tier: 2,
      logo: leagueRes.relPath,
      teamCount: clubs.length,
      format: 'double_round_robin',
    };
    const idx = competitions.findIndex((c) => c.id === league.id);
    if (idx >= 0) competitions[idx] = competition;
    else competitions.push(competition);

    // Sync domestic cup teamCount to exact total clubs in country (Tier 1 + Tier 2).
    const cupIdx = competitions.findIndex((c) => c.id === cupId);
    if (cupIdx < 0) throw new Error(`Missing domestic cup ${cupId}`);
    const existingOtherClubs = countExistingCountryClubs(countryId, league.id);
    competitions[cupIdx].teamCount = existingOtherClubs + clubs.length;

    const records = [];
    for (const club of clubs) {
      const slug = `${countryCode}-${club.slug}`;
      const clubRes = await resolveAndSave(club, publicClubsDir, slug, manifest.clubs, countryCode, 'club');
      if (clubRes.source === 'federation_fallback') clubFedCount++;
      else clubOwnCount++;
      audit.push({ kind: 'club', country: countryCode, slug, name: club.name, ...clubRes });
      console.log(`  CLUB   ${slug}: [${clubRes.source}] ${clubRes.fileName} (${clubRes.bytes}B)`);

      records.push({
        id: `club:${slug}`,
        name: club.name,
        shortName: club.shortName,
        countryId,
        city: club.city,
        stadium: club.stadium,
        capacity: club.capacity,
        founded: club.founded,
        colors: { primary: club.colors.primary, secondary: club.colors.secondary },
        logo: clubRes.relPath,
        reputation: club.reputation,
        transferBudget: club.transferBudget,
        wageBudget: club.wageBudget,
        competitionId: league.id,
        tier: 2,
        promotionHistory: [],
      });
      await sleep(120);
    }

    fs.writeFileSync(path.join(seedClubsDir, `${league.slug}.json`), `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    fs.writeFileSync(seedCompsPath, `${JSON.stringify(competitions, null, 2)}\n`, 'utf8');
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    fs.writeFileSync(auditPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
  }

  console.log(`\n=== Wave 8 Fetch Summary ===`);
  console.log(`Leagues: ${leagueOwnCount} own crests, ${leagueFedCount} federation fallbacks`);
  console.log(`Clubs:   ${clubOwnCount} own crests, ${clubFedCount} federation fallbacks`);
  console.log(`Total competitions: ${competitions.length}`);
}

main().catch((err) => {
  console.error('Fatal error in fetchWave8Logos:', err);
  process.exit(1);
});
