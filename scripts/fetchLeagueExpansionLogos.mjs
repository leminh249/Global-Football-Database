import fs from 'node:fs';
import path from 'node:path';
import { afc1Expansion } from './expansion/afc1.mjs';
import { afc2Expansion } from './expansion/afc2.mjs';
import { uefaExpansion } from './expansion/uefa.mjs';
import { cafConcacafExpansion } from './expansion/cafConcacaf.mjs';

const expansions = [...afc1Expansion, ...afc2Expansion, ...uefaExpansion, ...cafConcacafExpansion];

const USER_AGENT =
  'GlobalFootballDatabase/3.0 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';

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

const countryFallbackFederationTitle = {
  tha: 'Football Association of Thailand',
  chn: 'Chinese Football Association',
  idn: 'Football Association of Indonesia',
  mas: 'Football Association of Malaysia',
  ind: 'All India Football Federation',
  uzb: 'Uzbekistan Football Association',
  uae: 'UAE Football Association',
  qat: 'Qatar Football Association',
  jor: 'Jordan Football Association',
  gre: 'Hellenic Football Federation',
  cze: 'Football Association of the Czech Republic',
  rou: 'Romanian Football Federation',
  srb: 'Football Association of Serbia',
  gha: 'Ghana Football Association',
  ken: 'Football Kenya Federation',
  can: 'Canada Soccer',
};

const langMap = {
  tha: ['th'],
  chn: ['zh'],
  idn: ['id'],
  mas: ['ms'],
  ind: ['hi', 'bn'],
  uzb: ['uz', 'ru'],
  uae: ['ar'],
  qat: ['ar'],
  jor: ['ar'],
  gre: ['el'],
  cze: ['cs'],
  rou: ['ro'],
  srb: ['sr'],
  gha: ['en'],
  ken: ['sw'],
  can: ['en', 'fr'],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRealAsset(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.size < 100) return false;
  if (filePath.endsWith('.svg')) {
    try {
      const content = fs.readFileSync(filePath, 'utf8').slice(0, 1000);
      if (
        content.includes('shieldGrad_') ||
        content.includes('compGrad_') ||
        content.includes('goldGrad_')
      ) {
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
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 429) {
        console.warn(`[429] waiting ${3 * attempt}s...`);
        await sleep(3000 * attempt);
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt === 5) return null;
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
    lower.includes('kit_shorts')
  ) {
    return false;
  }
  if (mime && !mime.startsWith('image/')) return false;
  return true;
}

const directFileCache = new Map();
const directTitleCache = new Map();

async function prewarmBatches() {
  const allFiles = new Set();
  const allTitles = new Set();

  for (const league of expansions) {
    for (const c of league.clubs) {
      if (c.wikiFile) allFiles.add(decodeURIComponent(c.wikiFile).replace(/ /g, '_'));
      if (c.wikiTitle) allTitles.add(c.wikiTitle);
      if (c.name) allTitles.add(c.name);
    }
  }
  for (const fed of Object.values(countryFallbackFederationTitle)) allTitles.add(fed);

  const fileList = [...allFiles];
  for (const endpoint of ['https://en.wikipedia.org/w/api.php', 'https://commons.wikimedia.org/w/api.php']) {
    for (let i = 0; i < fileList.length; i += 50) {
      const batch = fileList.slice(i, i + 50).map((f) => `File:${f}`).join('|');
      const url = `${endpoint}?action=query&titles=${encodeURIComponent(batch)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
      const data = await fetchJson(url);
      if (data?.query?.pages) {
        for (const page of Object.values(data.query.pages)) {
          const cleanTitle = (page.title || '').replace(/^File:/i, '').replace(/ /g, '_').toLowerCase();
          const ii = page.imageinfo?.[0];
          if (cleanTitle && ii?.url && isValidImageUrl(ii.url.split('?')[0], ii.mime)) {
            directFileCache.set(cleanTitle, {
              url: ii.url.split('?')[0],
              mime: ii.mime,
              size: ii.size,
            });
          }
        }
      }
      await sleep(800);
    }
  }

  const titleList = [...allTitles];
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
    await sleep(800);
  }
  console.log(`Prewarmed ${directFileCache.size} direct files and ${directTitleCache.size} pageimages.`);
}

async function getImageUrlFromFile(fileName, lang = 'en') {
  if (!fileName) return null;
  let cleanName = decodeURIComponent(fileName)
    .replace(/^(File|Image|Fichier|Archivo|Datoteka|Plik|Soubor|Fișier|Файл|Αρχείο|Dosya|Berkas|Hình):/i, '')
    .trim()
    .replace(/ /g, '_');
  if (!cleanName) return null;
  const endpoint =
    lang === 'commons'
      ? 'https://commons.wikimedia.org/w/api.php'
      : `https://${lang}.wikipedia.org/w/api.php`;
  const url = `${endpoint}?action=query&titles=File:${encodeURIComponent(cleanName)}&prop=imageinfo&iiprop=url|mime|size&format=json`;
  const data = await fetchJson(url);
  if (!data?.query?.pages) return null;
  for (const page of Object.values(data.query.pages)) {
    const ii = page.imageinfo?.[0];
    if (ii?.url && isValidImageUrl(ii.url.split('?')[0], ii.mime)) {
      return { url: ii.url.split('?')[0], mime: ii.mime, size: ii.size };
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
  for (const page of Object.values(data.query?.pages || {})) {
    const text = page?.revisions?.[0]?.['*'] || '';
    const regexes = [
      /\|\s*(?:logo|clublogo|emblem|crest|badge|image_logo|imagen|logotipo|escudo)\s*=\s*([^|\n}]+)/i,
      /\|\s*image\s*=\s*([^|\n}]+)/i,
    ];
    for (const rx of regexes) {
      const m = text.match(rx);
      if (m) {
        let raw = m[1].trim();
        raw = raw
          .replace(/\[\[(?:File|Image|Fichier|Archivo|Datoteka|Plik|Soubor|Fișier|Файл|Αρχείο|Dosya|Berkas|Hình):/i, '')
          .replace(/\]\]/g, '');
        raw = raw.replace(/\|.*$/, '').replace(/<!--.*?-->/g, '').trim();
        if (raw.length > 3 && /\.(svg|png|jpg|jpeg|webp)$/i.test(raw)) return raw;
      }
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
    const src = page.original?.source?.split('?')[0];
    if (src && isValidImageUrl(src)) return { url: src, filename: page.pageimage };
  }
  return null;
}

async function searchWikipediaLogo(queryText, lang = 'en') {
  if (!queryText) return null;
  const endpoint = `https://${lang}.wikipedia.org/w/api.php`;
  const searchUrl = `${endpoint}?action=query&list=search&srsearch=${encodeURIComponent(queryText)}&srlimit=4&format=json`;
  const data = await fetchJson(searchUrl);
  for (const item of data?.query?.search || []) {
    const pi = await queryPageimage(item.title, lang);
    if (pi?.url) return pi;
    const ib = await queryInfoboxImage(item.title, lang);
    if (ib) {
      const info = (await getImageUrlFromFile(ib, lang)) || (await getImageUrlFromFile(ib, 'commons'));
      if (info?.url) return info;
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
    info = await queryPageimage(fedTitle, 'en');
    if (!info?.url) {
      const ib = await queryInfoboxImage(fedTitle, 'en');
      if (ib) info = await getImageUrlFromFile(ib, 'en');
    }
    if (!info?.url) info = await searchWikipediaLogo(fedTitle + ' logo', 'en');
  }
  if (!info?.url) {
    for (const [assetKey, url] of Object.entries(manifest.competitions)) {
      if (assetKey.includes(`/${countryCode}-`) && isValidImageUrl(url)) {
        info = { url };
        break;
      }
    }
  }
  federationLogoCache.set(countryCode, info);
  return info;
}

async function resolveLogo({ wikiFile, wikiTitle, name, shortName, countryCode, kind }) {
  if (wikiFile) {
    const cleanKey = decodeURIComponent(wikiFile).replace(/ /g, '_').toLowerCase();
    if (directFileCache.has(cleanKey)) return directFileCache.get(cleanKey);
  }
  const titles = Array.from(new Set([wikiTitle, name, shortName].filter(Boolean)));
  for (const t of titles) {
    if (directTitleCache.has(t.toLowerCase())) return directTitleCache.get(t.toLowerCase());
  }

  if (wikiFile) {
    let info = await getImageUrlFromFile(wikiFile, 'en');
    if (info?.url) return info;
    info = await getImageUrlFromFile(wikiFile, 'commons');
    if (info?.url) return info;
  }

  for (const t of titles) {
    const pi = await queryPageimage(t, 'en');
    if (pi?.url) return pi;
    const ib = await queryInfoboxImage(t, 'en');
    if (ib) {
      const info = (await getImageUrlFromFile(ib, 'en')) || (await getImageUrlFromFile(ib, 'commons'));
      if (info?.url) return info;
    }
  }

  const langs = langMap[countryCode] || [];
  for (const lang of langs) {
    if (wikiFile) {
      const info = await getImageUrlFromFile(wikiFile, lang);
      if (info?.url) return info;
    }
    for (const t of titles) {
      const pi = await queryPageimage(t, lang);
      if (pi?.url) return pi;
      const ib = await queryInfoboxImage(t, lang);
      if (ib) {
        const info = (await getImageUrlFromFile(ib, lang)) || (await getImageUrlFromFile(ib, 'commons'));
        if (info?.url) return info;
      }
    }
  }

  const suffix = kind === 'competition' ? ' logo' : ' football club';
  const searched = await searchWikipediaLogo(`${wikiTitle || name}${suffix}`, 'en');
  if (searched?.url) return searched;
  for (const lang of langs) {
    const localSearched = await searchWikipediaLogo(wikiTitle || name, lang);
    if (localSearched?.url) return localSearched;
  }

  return getFederationFallback(countryCode);
}

function getExtFromUrl(url, mime) {
  const cleanUrl = url.split('?')[0].toLowerCase();
  if (cleanUrl.endsWith('.svg') || mime === 'image/svg+xml') return '.svg';
  if (cleanUrl.endsWith('.png') || mime === 'image/png') return '.png';
  if (cleanUrl.endsWith('.webp') || mime === 'image/webp') return '.webp';
  if (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg') || mime === 'image/jpeg') return '.jpg';
  return '.png';
}

async function downloadBinary(url, destPath) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (res.status === 429) {
        console.warn(`[429 download] waiting ${4 * attempt}s...`);
        await sleep(4000 * attempt);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length < 100) throw new Error(`File too small (${buffer.length} bytes)`);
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

const downloadedBufferCache = new Map();

async function ensureDownloaded(url, mime, dir, baseSlug) {
  const ext = getExtFromUrl(url, mime);
  const fileName = `${baseSlug}${ext}`;
  const destPath = path.join(dir, fileName);
  const relPath = `/assets/${path.basename(dir)}/${fileName}`;

  if (downloadedBufferCache.has(url)) {
    fs.writeFileSync(destPath, downloadedBufferCache.get(url));
    return relPath;
  }

  const ok = await downloadBinary(url, destPath);
  if (!ok) return null;
  downloadedBufferCache.set(url, fs.readFileSync(destPath));
  await sleep(350);
  return relPath;
}

async function expandLeagueClubs({ competitionId, countryId, clubs }) {
  const countryCode = countryId.replace('country:', '');
  const comp = competitions.find((c) => c.id === competitionId);
  if (!comp) throw new Error(`Unknown competition ${competitionId}`);
  const leagueFile = path.join(seedClubsDir, `${comp.id.replace('competition:', '')}.json`);
  const existingRecords = JSON.parse(fs.readFileSync(leagueFile, 'utf8'));
  const existingIds = new Set(existingRecords.map((club) => club.id));
  const added = [];

  for (const club of clubs) {
    const assetSlug = `${countryCode}-${club.slug}`;
    const clubId = `club:${assetSlug}`;
    if (existingIds.has(clubId)) {
      console.log(`  [SKIP] ${clubId} already present`);
      continue;
    }

    const existing = findExistingRealAsset(publicClubsDir, assetSlug);
    let finalRelPath = existing?.relPath || null;
    let finalUrl = finalRelPath ? manifest.clubs[finalRelPath] : null;

    if (!finalRelPath || !finalUrl) {
      const info = await resolveLogo({
        wikiFile: club.wikiFile,
        wikiTitle: club.wikiTitle,
        name: club.name,
        shortName: club.shortName,
        countryCode,
        kind: 'club',
      });
      if (!info?.url) throw new Error(`Could not resolve logo for club ${assetSlug} (${club.name})`);

      if (!finalRelPath) {
        finalRelPath = await ensureDownloaded(info.url, info.mime, publicClubsDir, assetSlug);
        if (!finalRelPath) {
          const fb = await getFederationFallback(countryCode);
          if (!fb?.url) throw new Error(`Download failed and no fallback for ${assetSlug}`);
          finalRelPath = await ensureDownloaded(fb.url, fb.mime, publicClubsDir, assetSlug);
          finalUrl = fb.url;
        } else {
          finalUrl = info.url;
        }
      } else {
        finalUrl = info.url;
      }
    }

    manifest.clubs[finalRelPath] = finalUrl;
    added.push({
      id: clubId,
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
      competitionId,
      tier: comp.tier,
      promotionHistory: [],
    });
  }

  fs.writeFileSync(leagueFile, JSON.stringify([...existingRecords, ...added], null, 2) + '\n', 'utf8');
  comp.teamCount = existingRecords.length + added.length;
  console.log(`[Expand] ${competitionId}: ${existingRecords.length} + ${added.length} = ${comp.teamCount} clubs`);
}

async function processCompetitionRecord({
  id,
  slug,
  name,
  shortName,
  type,
  countryId,
  tier,
  teamCount,
  format,
  wikiTitle,
  wikiFile,
}) {
  const countryCode = countryId.replace('country:', '');
  const existing = findExistingRealAsset(publicCompsDir, slug);
  let finalRelPath = existing?.relPath || null;
  let finalUrl = finalRelPath ? manifest.competitions[finalRelPath] : null;

  if (!finalRelPath || !finalUrl) {
    let info = await resolveLogo({
      wikiFile,
      wikiTitle,
      name,
      shortName,
      countryCode,
      kind: 'competition',
    });

    if (!info?.url) info = await getFederationFallback(countryCode);
    if (!info?.url) throw new Error(`Could not resolve logo for competition ${slug} (${name})`);

    if (!finalRelPath) {
      finalRelPath = await ensureDownloaded(info.url, info.mime, publicCompsDir, slug);
      if (!finalRelPath) {
        const fb = await getFederationFallback(countryCode);
        if (!fb?.url) throw new Error(`Download failed and no fallback for competition ${slug}`);
        finalRelPath = await ensureDownloaded(fb.url, fb.mime, publicCompsDir, slug);
        finalUrl = fb.url;
      } else {
        finalUrl = info.url;
      }
    } else {
      finalUrl = info.url;
    }
  }

  manifest.competitions[finalRelPath] = finalUrl;

  const compRecord = {
    id,
    name,
    shortName,
    type,
    countryId,
    tier,
    logo: finalRelPath,
    teamCount,
    format,
  };

  const idx = competitions.findIndex((c) => c.id === id);
  if (idx >= 0) competitions[idx] = compRecord;
  else competitions.push(compRecord);
}

async function main() {
  console.log('=== Popular league expansion: real logo fetch & seed update ===');
  await prewarmBatches();

  for (let i = 0; i < expansions.length; i++) {
    const league = expansions[i];
    console.log(`\n[${i + 1}/${expansions.length}] ${league.competitionId} (+${league.clubs.length})...`);
    await expandLeagueClubs(league);
  }

  fs.writeFileSync(seedCompsPath, JSON.stringify(competitions, null, 2) + '\n', 'utf8');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log('\n=== Done ===');
}

main().catch((err) => {
  console.error('Fatal error in fetchLeagueExpansionLogos:', err);
  process.exit(1);
});
