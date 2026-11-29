import fs from 'node:fs';
import path from 'node:path';
import { wave7Tier2Leagues } from './expansionWave7Data.mjs';

const USER_AGENT =
  'GlobalFootballDatabase/7.0 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';

const publicClubsDir = path.resolve('public/assets/clubs');
const publicCompsDir = path.resolve('public/assets/competitions');
const seedClubsDir = path.resolve('src/data/seed/clubs');
const seedCompsPath = path.resolve('src/data/seed/competitions.json');
const manifestPath = path.resolve('src/data/assets-manifest.json');

fs.mkdirSync(publicClubsDir, { recursive: true });
fs.mkdirSync(publicCompsDir, { recursive: true });
fs.mkdirSync(seedClubsDir, { recursive: true });

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const competitions = JSON.parse(fs.readFileSync(seedCompsPath, 'utf8'));
const countriesById = Object.fromEntries(
  JSON.parse(fs.readFileSync('src/data/seed/countries.json', 'utf8')).map((c) => [c.id, c]),
);

// Real federation Wikipedia article titles used only when a club/league has no crest of its own.
const federationTitle = {
  aut: 'Austrian Football Association',
  swe: 'Swedish Football Association',
  ecu: 'Ecuadorian Football Federation',
  per: 'Peruvian Football Federation',
  crc: 'Costa Rican Football Federation',
  hon: 'National Federation of Football of Honduras',
  chn: 'Chinese Football Association',
  irn: 'Football Federation Islamic Republic of Iran',
  rsa: 'South African Football Association',
  alg: 'Algerian Football Federation',
  tah: 'Tahiti Football Federation',
  fij: 'Fiji Football Association',
};

const confedFallbackAsset = {
  UEFA: '/assets/competitions/uefa-champions-league.svg',
  OFC: '/assets/competitions/ofc-champions-league.png',
  CONCACAF: '/assets/competitions/concacaf-champions-cup.svg',
  AFC: '/assets/competitions/afc-champions-league-elite.svg',
  CAF: '/assets/competitions/caf-champions-league.png',
  CONMEBOL: '/assets/competitions/conmebol-libertadores.svg',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isValidImageUrl(url, mime) {
  if (!url || !url.startsWith('https://upload.wikimedia.org/')) return false;
  const lower = url.toLowerCase();
  if (/\.(ogg|ogv|webm|pdf)$/.test(lower)) return false;
  if (
    lower.includes('flag_of_') ||
    lower.includes('soccerball') ||
    lower.includes('question_book') ||
    lower.includes('ambox_') ||
    lower.includes('commons-logo') ||
    lower.includes('disambig') ||
    lower.includes('kit_body') ||
    lower.includes('kit_left') ||
    lower.includes('kit_right') ||
    lower.includes('kit_shorts') ||
    lower.includes('location_map') ||
    lower.includes('locator_map') ||
    lower.includes('headquarter') ||
    lower.includes('_hq') ||
    lower.includes('hq,') ||
    lower.includes('stadium') ||
    lower.includes('arena') ||
    lower.includes('building') ||
    lower.includes('squad') ||
    lower.includes('trophy') ||
    lower.includes('celebration')
  ) {
    return false;
  }
  if (mime && !mime.startsWith('image/')) return false;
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

const directTitleCache = new Map();
const fileCache = new Map();
const downloadedUrlCache = new Map();
const federationLogoCache = new Map();

async function prewarmBatches() {
  const titles = new Set();
  for (const entry of wave7Tier2Leagues) {
    for (const item of [entry.league, ...entry.clubs]) {
      if (item.wikiTitle) titles.add(item.wikiTitle);
      if (item.name) titles.add(item.name);
    }
  }
  for (const title of Object.values(federationTitle)) titles.add(title);

  const list = [...titles];
  console.log(`Prewarming ${list.length} Wikipedia titles in batches of 50...`);
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50).join('|');
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(batch)}&prop=pageimages&piprop=original|name&pilicense=any&redirects=1&format=json`;
    const data = await fetchJson(url);
    if (data?.query?.pages) {
      const redirects = new Map();
      for (const r of data.query.redirects || []) redirects.set(r.to, r.from);
      for (const page of Object.values(data.query.pages)) {
        const src = page.original?.source?.split('?')[0];
        if (src && isValidImageUrl(src)) {
          directTitleCache.set((page.title || '').toLowerCase(), { url: src });
          const from = redirects.get(page.title);
          if (from) directTitleCache.set(from.toLowerCase(), { url: src });
        }
      }
    }
    await sleep(300);
  }
  console.log(`Prewarmed ${directTitleCache.size} pageimages.`);
}

async function getImageUrlFromFile(fileName, lang = 'en') {
  if (!fileName) return null;
  const key = `${lang}:${fileName}`;
  if (fileCache.has(key)) return fileCache.get(key);
  const clean = decodeURIComponent(fileName)
    .replace(/^(File|Image|Fichier|Archivo):/i, '')
    .trim()
    .replace(/ /g, '_');
  if (!clean) return null;
  const endpoint = lang === 'commons' ? 'https://commons.wikimedia.org/w/api.php' : `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=File:${encodeURIComponent(clean)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
  const data = await fetchJson(url);
  let info = null;
  if (data?.query?.pages) {
    for (const page of Object.values(data.query.pages)) {
      const ii = page.imageinfo?.[0];
      if (ii?.url && isValidImageUrl(ii.url.split('?')[0], ii.mime)) {
        info = { url: ii.url.split('?')[0], mime: ii.mime };
        break;
      }
    }
  }
  fileCache.set(key, info);
  return info;
}

async function queryInfoboxImage(title) {
  if (!title) return null;
  const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=revisions&rvprop=content&rvsection=0&redirects=1&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    const text = page?.revisions?.[0]?.['*'] || '';
    for (const rx of [
      /\|\s*(?:logo|clublogo|emblem|crest|badge|image_logo|imagen|logotipo|escudo)\s*=\s*([^|\n}]+)/i,
      /\|\s*image\s*=\s*([^|\n}]+)/i,
    ]) {
      const m = text.match(rx);
      if (m) {
        let raw = m[1].trim();
        raw = raw.replace(/\[\[(?:File|Image):/i, '').replace(/\]\]/g, '');
        raw = raw.replace(/\|.*$/, '').replace(/<!--.*?-->/g, '').trim();
        if (raw.length > 3 && /\.(svg|png|jpg|jpeg|webp)$/i.test(raw)) return raw;
      }
    }
  }
  return null;
}

async function getFederationFallback(countryCode) {
  if (federationLogoCache.has(countryCode)) return federationLogoCache.get(countryCode);
  let info = null;
  const title = federationTitle[countryCode];
  if (title) {
    info = directTitleCache.get(title.toLowerCase()) ?? null;
    if (!info?.url) {
      const ib = await queryInfoboxImage(title);
      if (ib) info = (await getImageUrlFromFile(ib, 'en')) || (await getImageUrlFromFile(ib, 'commons'));
    }
  }
  if (!info?.url) {
    const country = countriesById[`country:${countryCode}`];
    const asset = confedFallbackAsset[country?.confederation] || '/assets/competitions/fifa-world-cup.svg';
    const url = manifest.competitions[asset];
    const local = path.resolve('public', asset.replace(/^\//, ''));
    if (fs.existsSync(local) && url) info = { url, localCopy: local };
  }
  federationLogoCache.set(countryCode, info);
  return info;
}

function detectExt(buf, url, mime) {
  if (buf.length >= 8 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return '.png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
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

async function saveAsset(info, targetDir, baseSlug) {
  if (info.localCopy && fs.existsSync(info.localCopy)) {
    const ext = path.extname(info.localCopy);
    const out = path.join(targetDir, `${baseSlug}${ext}`);
    fs.copyFileSync(info.localCopy, out);
    return `/assets/${path.basename(targetDir)}/${baseSlug}${ext}`;
  }
  const fetched = await fetchImageBuffer(info.url);
  if (!fetched) return null;
  const out = path.join(targetDir, `${baseSlug}${fetched.ext}`);
  fs.writeFileSync(out, fetched.buf);
  return `/assets/${path.basename(targetDir)}/${baseSlug}${fetched.ext}`;
}

async function resolveLogo(item, countryCode) {
  // 1. Explicit Commons file name from research.
  if (item.wikiFile) {
    const info = (await getImageUrlFromFile(item.wikiFile, 'en')) || (await getImageUrlFromFile(item.wikiFile, 'commons'));
    if (info?.url) return info;
  }
  // 2. Wikipedia page image (title, then display name).
  for (const title of new Set([item.wikiTitle, item.name].filter(Boolean))) {
    const cached = directTitleCache.get(title.toLowerCase());
    if (cached) return cached;
  }
  // 3. Infobox crest.
  if (item.wikiTitle) {
    const ib = await queryInfoboxImage(item.wikiTitle);
    if (ib) {
      const info = (await getImageUrlFromFile(ib, 'en')) || (await getImageUrlFromFile(ib, 'commons'));
      if (info?.url) return info;
    }
  }
  // 4. Real national federation crest (or confederation crest) — never a generated placeholder.
  return getFederationFallback(countryCode);
}

function existingAsset(dir, slug, manifestSection) {
  for (const ext of ['.png', '.svg', '.jpg', '.jpeg', '.webp']) {
    const file = path.join(dir, `${slug}${ext}`);
    if (!fs.existsSync(file) || fs.statSync(file).size < 100) continue;
    const relPath = `/assets/${path.basename(dir)}/${slug}${ext}`;
    const url = manifestSection[relPath];
    if (url) return { relPath, url };
  }
  return null;
}

async function resolveAndSave(item, dir, slug, manifestSection, countryCode) {
  const existing = existingAsset(dir, slug, manifestSection);
  if (existing) return existing;

  let info = await resolveLogo(item, countryCode);
  if (!info?.url) info = await getFederationFallback(countryCode);
  let relPath = info?.url ? await saveAsset(info, dir, slug) : null;
  if (!relPath) {
    const fb = await getFederationFallback(countryCode);
    if (!fb?.url) throw new Error(`No logo or federation fallback for ${slug}`);
    info = fb;
    relPath = await saveAsset(fb, dir, slug);
  }
  if (!relPath) throw new Error(`Failed to save logo for ${slug}`);
  manifestSection[relPath] = info.url;
  return { relPath, url: info.url };
}

async function processLeague({ countryId, cupId, league, clubs }) {
  const countryCode = countryId.replace('country:', '');
  const isNew = !competitions.some((c) => c.id === league.id);

  const { relPath: logo } = await resolveAndSave(league, publicCompsDir, league.slug, manifest.competitions, countryCode);
  const competition = {
    id: league.id,
    name: league.name,
    shortName: league.shortName,
    type: 'league',
    countryId,
    tier: 2,
    logo,
    teamCount: 8,
    format: 'double_round_robin',
  };
  const idx = competitions.findIndex((c) => c.id === league.id);
  if (idx >= 0) competitions[idx] = competition;
  else competitions.push(competition);

  if (isNew) {
    const cupIdx = competitions.findIndex((c) => c.id === cupId);
    if (cupIdx < 0) throw new Error(`Missing domestic cup ${cupId}`);
    competitions[cupIdx].teamCount += 8;
  }

  const records = [];
  for (const club of clubs) {
    const slug = `${countryCode}-${club.slug}`;
    const { relPath: clubLogo } = await resolveAndSave(club, publicClubsDir, slug, manifest.clubs, countryCode);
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
      logo: clubLogo,
      reputation: club.reputation,
      transferBudget: club.transferBudget,
      wageBudget: club.wageBudget,
      competitionId: league.id,
      tier: 2,
      promotionHistory: [],
    });
  }
  fs.writeFileSync(path.join(seedClubsDir, `${league.slug}.json`), `${JSON.stringify(records, null, 2)}\n`, 'utf8');
  console.log(`  Wrote ${records.length} clubs -> ${league.slug}.json`);
}

async function main() {
  console.log('=== Wave 7: 12 second divisions, real Wikipedia logos ===');
  await prewarmBatches();
  for (let i = 0; i < wave7Tier2Leagues.length; i++) {
    const entry = wave7Tier2Leagues[i];
    console.log(`[${i + 1}/${wave7Tier2Leagues.length}] ${entry.countryId} (${entry.league.name})`);
    await processLeague(entry);
    fs.writeFileSync(seedCompsPath, `${JSON.stringify(competitions, null, 2)}\n`, 'utf8');
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }
  console.log(`=== Done! Total competitions: ${competitions.length} ===`);
}

main().catch((err) => {
  console.error('Fatal error in fetchWave7Logos:', err);
  process.exit(1);
});
