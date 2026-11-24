import fs from 'node:fs';
import path from 'node:path';
import { wave6NewNations } from './expansionWave6Data.mjs';

const USER_AGENT =
  'GlobalFootballDatabase/6.0 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';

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

const countryFallbackFederationTitle = {
  // UEFA
  and: 'Andorran Football Federation',
  gib: 'Gibraltar Football Association',
  lie: 'Liechtenstein Football Association',
  // OFC
  cok: 'Cook Islands Football Association',
  asa: 'Football Federation American Samoa',
  tga: 'Tonga Football Association',
  // CONCACAF
  lca: 'Saint Lucia Football Association',
  vin: 'Saint Vincent and the Grenadines Football Federation',
  msr: 'Montserrat Football Association',
  aru: 'Arubaanse Voetbal Bond',
  dma: 'Dominica Football Association',
  cay: 'Cayman Islands Football Association',
  tca: 'Turks and Caicos Islands Football Association',
  vir: 'U.S. Virgin Islands Soccer Federation',
  bah: 'Bahamas Football Association',
  vgb: 'British Virgin Islands Football Association',
  aia: 'Anguilla Football Association',
  // AFC
  yem: 'Yemen Football Association',
  tpe: 'Chinese Taipei Football Association',
  cam: 'Football Federation of Cambodia',
  sri: 'Football Sri Lanka',
  lao: 'Lao Football Federation',
  mng: 'Mongolian Football Federation',
  bhu: 'Bhutan Football Federation',
  mac: 'Macau Football Association',
  bru: 'Football Association of Brunei Darussalam',
  pak: 'Pakistan Football Federation',
  tls: 'Football Federation of Timor-Leste',
  gum: 'Guam Football Association',
  // CAF
  sdn: 'Sudan Football Association',
  tog: 'Togolese Football Federation',
  gnb: 'Football Federation of Guinea-Bissau',
  sle: 'Sierra Leone Football Association',
  bdi: 'Football Federation of Burundi',
  cta: 'Central African Football Federation',
  lbr: 'Liberia Football Association',
  les: 'Lesotho Football Association',
  swz: 'Eswatini Football Association',
  mri: 'Mauritius Football Association',
  cha: 'Chadian Football Federation',
  eri: 'Eritrean National Football Federation',
  stp: 'Santomean Football Federation',
  dji: 'Djiboutian Football Federation',
  som: 'Somali Football Federation',
  sey: 'Seychelles Football Federation',
};

const confedFallbackAsset = {
  UEFA: '/assets/competitions/uefa-euro.svg',
  OFC: '/assets/competitions/ofc-nations-cup.png',
  CONCACAF: '/assets/competitions/concacaf-gold-cup.png',
  AFC: '/assets/competitions/afc-asian-cup.png',
  CAF: '/assets/competitions/caf-champions-league.png',
  CONMEBOL: '/assets/competitions/conmebol-copa-america.png',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRealAsset(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.size < 100) return false;
  if (filePath.endsWith('.svg')) {
    try {
      const content = fs.readFileSync(filePath, 'utf8').slice(0, 1000);
      if (content.includes('shieldGrad_') || content.includes('compGrad_') || content.includes('goldGrad_')) {
        return false;
      }
      if (!content.includes('<svg')) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function findExistingRealAsset(dir, baseSlug) {
  for (const ext of ['.svg', '.png', '.jpg', '.jpeg', '.webp']) {
    const p = path.join(dir, `${baseSlug}${ext}`);
    if (isRealAsset(p)) {
      return { path: p, ext, relPath: `/assets/${path.basename(dir)}/${baseSlug}${ext}` };
    }
  }
  return null;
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

function isValidImageUrl(url, mime) {
  if (!url) return false;
  if (!url.startsWith('https://upload.wikimedia.org/')) return false;
  const lower = url.toLowerCase();
  if (lower.endsWith('.ogg') || lower.endsWith('.ogv') || lower.endsWith('.webm') || lower.endsWith('.pdf')) {
    return false;
  }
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
    lower.includes('locator_map')
  ) {
    return false;
  }
  if (mime && !mime.startsWith('image/')) return false;
  return true;
}

const directTitleCache = new Map();
const downloadedUrlCache = new Map();

async function prewarmBatches() {
  const allTitles = new Set();
  for (const n of wave6NewNations) {
    for (const c of [n.league, n.cup, ...n.clubs]) {
      if (c.wikiTitle) allTitles.add(c.wikiTitle);
      if (c.name) allTitles.add(c.name);
    }
  }
  for (const fed of Object.values(countryFallbackFederationTitle)) allTitles.add(fed);

  const titleList = [...allTitles];
  console.log(`Prewarming ${titleList.length} Wikipedia titles in batches of 50...`);
  for (let i = 0; i < titleList.length; i += 50) {
    const batch = titleList.slice(i, i + 50).join('|');
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(batch)}&prop=pageimages&piprop=original|name&pilicense=any&redirects=1&format=json`;
    const data = await fetchJson(url);
    if (data?.query?.pages) {
      const redirectMap = new Map();
      for (const r of data.query.redirects || []) redirectMap.set(r.to, r.from);
      for (const page of Object.values(data.query.pages)) {
        const src = page.original?.source?.split('?')[0];
        if (src && isValidImageUrl(src)) {
          directTitleCache.set((page.title || '').toLowerCase(), { url: src });
          const from = redirectMap.get(page.title);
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
  const cleanName = decodeURIComponent(fileName)
    .replace(/^(File|Image|Fichier|Archivo):/i, '')
    .trim()
    .replace(/ /g, '_');
  if (!cleanName) return null;
  const endpoint =
    lang === 'commons' ? 'https://commons.wikimedia.org/w/api.php' : `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=File:${encodeURIComponent(cleanName)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    const ii = page.imageinfo?.[0];
    if (ii?.url && isValidImageUrl(ii.url.split('?')[0], ii.mime)) {
      return { url: ii.url.split('?')[0], mime: ii.mime };
    }
  }
  return null;
}

async function queryInfoboxImage(title) {
  if (!title) return null;
  const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=revisions&rvprop=content&rvsection=0&redirects=1&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    const text = page?.revisions?.[0]?.['*'] || '';
    const regexes = [
      /\|\s*(?:logo|clublogo|emblem|crest|badge|image_logo|imagen|logotipo|escudo)\s*=\s*([^|\n}]+)/i,
      /\|\s*image\s*=\s*([^|\n}]+)/i,
    ];
    for (const rx of regexes) {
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

const federationLogoCache = new Map();

async function getFederationFallback(countryCode) {
  if (federationLogoCache.has(countryCode)) return federationLogoCache.get(countryCode);
  const fedTitle = countryFallbackFederationTitle[countryCode];
  let info = null;
  if (fedTitle) {
    if (directTitleCache.has(fedTitle.toLowerCase())) {
      info = directTitleCache.get(fedTitle.toLowerCase());
    }
    if (!info?.url) {
      const ib = await queryInfoboxImage(fedTitle);
      if (ib) info = (await getImageUrlFromFile(ib, 'en')) || (await getImageUrlFromFile(ib, 'commons'));
    }
  }
  if (!info?.url) {
    // Fallback to existing national team / confederation competition crest if federation Wikipedia page has no crest
    const country = countriesById[`country:${countryCode}`];
    const confedAsset = confedFallbackAsset[country?.confederation] || '/assets/competitions/fifa-world-cup.svg';
    const confedUrl = manifest.competitions[confedAsset];
    const localFile = path.resolve('public', confedAsset.replace(/^\//, ''));
    if (fs.existsSync(localFile) && confedUrl) {
      info = { url: confedUrl, localCopy: localFile };
    }
  }
  federationLogoCache.set(countryCode, info);
  return info;
}

function detectExtFromBuffer(buf, url, mime) {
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
      const ext = detectExtFromBuffer(buf, url, mime);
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
    const outPath = path.join(targetDir, `${baseSlug}${ext}`);
    fs.copyFileSync(info.localCopy, outPath);
    return `/assets/${path.basename(targetDir)}/${baseSlug}${ext}`;
  }
  const fetched = await fetchImageBuffer(info.url);
  if (!fetched) return null;
  const outPath = path.join(targetDir, `${baseSlug}${fetched.ext}`);
  fs.writeFileSync(outPath, fetched.buf);
  return `/assets/${path.basename(targetDir)}/${baseSlug}${fetched.ext}`;
}

async function resolveLogo(wikiTitle, name, countryCode) {
  const titles = Array.from(new Set([wikiTitle, name].filter(Boolean)));
  for (const t of titles) {
    if (directTitleCache.has(t.toLowerCase())) {
      return directTitleCache.get(t.toLowerCase());
    }
  }
  // Try infobox image for primary wikiTitle if not in prewarmed pageimages
  if (wikiTitle) {
    const ib = await queryInfoboxImage(wikiTitle);
    if (ib) {
      const info = (await getImageUrlFromFile(ib, 'en')) || (await getImageUrlFromFile(ib, 'commons'));
      if (info?.url) return info;
    }
  }
  return getFederationFallback(countryCode);
}

async function processCompetition({ id, slug, name, shortName, type, countryId, tier, teamCount, format, wikiTitle }) {
  const countryCode = countryId.replace('country:', '');
  const existing = findExistingRealAsset(publicCompsDir, slug);
  let finalRelPath = existing?.relPath || null;
  let finalUrl = finalRelPath ? manifest.competitions[finalRelPath] : null;

  if (!finalRelPath || !finalUrl) {
    let info = await resolveLogo(wikiTitle, name, countryCode);
    if (!info?.url) info = await getFederationFallback(countryCode);
    if (!info?.url) throw new Error(`No logo or fallback for competition ${slug}`);
    if (!finalRelPath) {
      finalRelPath = await saveAsset(info, publicCompsDir, slug);
      if (!finalRelPath) {
        const fb = await getFederationFallback(countryCode);
        finalRelPath = await saveAsset(fb, publicCompsDir, slug);
        finalUrl = fb.url;
      } else {
        finalUrl = info.url;
      }
    } else {
      finalUrl = info.url;
    }
  }

  manifest.competitions[finalRelPath] = finalUrl;
  const record = { id, name, shortName, type, countryId, tier, logo: finalRelPath, teamCount, format };
  const idx = competitions.findIndex((c) => c.id === id);
  if (idx >= 0) competitions[idx] = record;
  else competitions.push(record);
}

async function processClubs({ countryId, league, clubs }) {
  const countryCode = countryId.replace('country:', '');
  const records = [];

  for (const club of clubs) {
    const assetSlug = `${countryCode}-${club.slug}`;
    const existing = findExistingRealAsset(publicClubsDir, assetSlug);
    let finalRelPath = existing?.relPath || null;
    let finalUrl = finalRelPath ? manifest.clubs[finalRelPath] : null;

    if (!finalRelPath || !finalUrl) {
      let info = await resolveLogo(club.wikiTitle, club.name, countryCode);
      if (!info?.url) info = await getFederationFallback(countryCode);
      if (!info?.url) throw new Error(`No logo or fallback for club ${assetSlug}`);
      if (!finalRelPath) {
        finalRelPath = await saveAsset(info, publicClubsDir, assetSlug);
        if (!finalRelPath) {
          const fb = await getFederationFallback(countryCode);
          finalRelPath = await saveAsset(fb, publicClubsDir, assetSlug);
          finalUrl = fb.url;
        } else {
          finalUrl = info.url;
        }
      } else {
        finalUrl = info.url;
      }
    }

    manifest.clubs[finalRelPath] = finalUrl;
    records.push({
      id: `club:${assetSlug}`,
      name: club.name,
      shortName: club.shortName,
      countryId,
      city: club.city,
      stadium: club.stadium,
      capacity: club.capacity,
      founded: club.founded,
      colors: { primary: club.colors.primary, secondary: club.colors.secondary },
      logo: finalRelPath,
      reputation: club.reputation,
      transferBudget: club.transferBudget,
      wageBudget: club.wageBudget,
      competitionId: league.id,
      tier: league.tier,
      promotionHistory: [],
    });
  }

  const outPath = path.join(seedClubsDir, `${league.slug}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
  console.log(`  Wrote ${records.length} clubs -> ${league.slug}.json`);
}

async function main() {
  console.log('=== Wave 6: 45 nations real logo fetch & seed generation ===');
  await prewarmBatches();

  for (let i = 0; i < wave6NewNations.length; i++) {
    const nation = wave6NewNations[i];
    console.log(`[${i + 1}/${wave6NewNations.length}] ${nation.countryId} (${nation.league.name})`);

    await processCompetition({
      ...nation.league,
      type: 'league',
      countryId: nation.countryId,
      format: 'double_round_robin',
    });
    await processCompetition({
      ...nation.cup,
      type: 'cup',
      countryId: nation.countryId,
      tier: null,
      format: 'single_elimination',
    });
    await processClubs({
      countryId: nation.countryId,
      league: nation.league,
      clubs: nation.clubs,
    });

    // Checkpoint after each nation so progress is never lost
    fs.writeFileSync(seedCompsPath, `${JSON.stringify(competitions, null, 2)}\n`, 'utf8');
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  console.log(`=== Done! Total competitions: ${competitions.length} ===`);
}

main().catch((err) => {
  console.error('Fatal error in fetchWave6Logos:', err);
  process.exit(1);
});
