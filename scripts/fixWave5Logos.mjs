// Repairs wave 4 assets that resolved to a non-logo image or a truncated file.
// Tries the club/competition Wikipedia infobox and pageimage, then falls back
// to the country's federation crest already stored in the competition assets.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'GlobalFootballDatabase/4.1 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';
const manifestPath = 'src/data/assets-manifest.json';
const compsPath = 'src/data/seed/competitions.json';
const clubsDir = 'src/data/seed/clubs';

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const competitions = JSON.parse(fs.readFileSync(compsPath, 'utf8'));

// [asset slug, asset bucket, club wiki title or null, country code]
const targets = [
  ['afg-sarrafan', 'clubs', 'Sarrafan FC', 'afg'],
  ['ben-dadje', 'clubs', 'Dadje FC', 'ben'],
  ['cgo-etoile-du-congo', 'clubs', 'Étoile du Congo', 'cgo'],
  ['cgo-saint-michel-douenze', 'clubs', "Saint Michel d'Ouenzé", 'cgo'],
  ['eqg-akonangui', 'clubs', 'Akonangui FC', 'eqg'],
  ['mtn-asc-snim', 'clubs', 'ASC Snim', 'mtn'],
  ['moz-ferroviario-maputo', 'clubs', 'Clube Ferroviário de Maputo', 'moz'],
  ['moz-gd-maputo', 'clubs', 'GD Maputo', 'moz'],
  ['moz-ferroviario-nampula', 'clubs', 'Clube Ferroviário de Nampula', 'moz'],
  ['nig-as-sonidep', 'clubs', 'AS SONIDEP', 'nig'],
  ['ssd-koryom', 'clubs', 'Koryom FC', 'ssd'],
  ['ssd-wajuma', 'clubs', 'Wajuma SC', 'ssd'],
  ['atg-sap', 'clubs', 'SAP F.C.', 'atg'],
  ['blz-placencia-assassins', 'clubs', 'Placencia Assassins FC', 'blz'],
  ['ber-north-village-rams', 'clubs', 'North Village Rams', 'ber'],
];

const BAD = /stadium|ground|arena|map|flag_of|trophy|panorama|squad|team_photo/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url) {
  for (let i = 0; i < 3; i += 1) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (res.status === 429) { await sleep(3000 * (i + 1)); continue; }
      if (!res.ok) return null;
      return await res.json();
    } catch { await sleep(1000 * (i + 1)); }
  }
  return null;
}

function validUrl(url) {
  return Boolean(url && url.startsWith('https://upload.wikimedia.org/') && !BAD.test(url) && !/\.(ogg|ogv|webm|pdf)$/i.test(url));
}

async function wikiCandidates(title) {
  if (!title) return [];
  const out = [];
  const page = await api(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&piprop=original|name&pilicense=any&redirects=1&format=json`);
  for (const p of Object.values(page?.query?.pages || {})) {
    const src = p.original?.source?.split('?')[0];
    if (validUrl(src)) out.push(src);
  }
  const rev = await api(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=revisions&rvprop=content&rvsection=0&redirects=1&format=json`);
  for (const p of Object.values(rev?.query?.pages || {})) {
    const text = String(p?.revisions?.[0]?.['*'] || '');
    const m = text.match(/\|\s*(?:logo|clublogo|emblem|crest|badge|image)\s*=\s*([^|\n}]+)/i);
    if (!m) continue;
    let file = m[1].replace(/\[\[(?:File|Image):/i, '').replace(/\]\]/g, '').replace(/\|.*$/, '').trim().replace(/ /g, '_');
    if (!/\.(svg|png|jpg|jpeg|webp)$/i.test(file)) continue;
    const info = await api(`https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encodeURIComponent(file)}&prop=imageinfo&iiprop=url|mime&format=json`);
    for (const fp of Object.values(info?.query?.pages || {})) {
      const u = fp.imageinfo?.[0]?.url?.split('?')[0];
      if (validUrl(u)) out.push(u);
    }
  }
  return out;
}

function detectExt(buf) {
  if (buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return '.jpg';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return '.webp';
  if (buf.slice(0, 512).toString('utf8').includes('<svg')) return '.svg';
  return null;
}

async function download(url) {
  for (let i = 0; i < 4; i += 1) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (res.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = detectExt(buf);
      if (!buf.length || !ext) throw new Error('Unrecognized image');
      return { buf, ext };
    } catch (err) {
      if (i === 3) { console.warn(`  download failed ${url}: ${err.message}`); return null; }
      await sleep(1500 * (i + 1));
    }
  }
  return null;
}

function federationSource(countryCode) {
  for (const [rel, url] of Object.entries(manifest.competitions)) {
    if (rel.includes(`/competitions/${countryCode}-`) && validUrl(url)) {
      const file = path.join('public', rel.replace(/^\//, ''));
      if (fs.existsSync(file) && fs.statSync(file).size > 100) return { file, url, ext: path.extname(rel) };
    }
  }
  return null;
}

async function main() {
  for (const [slug, bucket, title, country] of targets) {
    const relOld = `/assets/${bucket}/${slug}`;
    let img = null;
    let sourceUrl = null;

    for (const url of await wikiCandidates(title)) {
      img = await download(url);
      if (img) { sourceUrl = url; break; }
    }

    if (!img) {
      const fed = federationSource(country);
      if (fed) {
        img = { buf: fs.readFileSync(fed.file), ext: fed.ext };
        sourceUrl = fed.url;
        console.log(`  federation fallback for ${slug}: ${fed.file}`);
      }
    }
    if (!img) { console.error(`  FAILED ${slug}`); continue; }

    const oldRel = Object.keys(manifest[bucket]).find((k) => k.startsWith(relOld + '.'));
    if (oldRel && oldRel !== relOld + img.ext) {
      const oldFile = path.join('public', oldRel.replace(/^\//, ''));
      if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
      delete manifest[bucket][oldRel];
    }
    const newRel = `${relOld}${img.ext}`;
    fs.writeFileSync(path.join('public', newRel.replace(/^\//, '')), img.buf);
    manifest[bucket][newRel] = sourceUrl;

    if (bucket === 'competitions') {
      const comp = competitions.find((c) => c.logo?.startsWith(relOld));
      if (comp) comp.logo = newRel;
    } else {
      for (const file of fs.readdirSync(clubsDir)) {
        if (!file.endsWith('.json')) continue;
        const full = path.join(clubsDir, file);
        const clubs = JSON.parse(fs.readFileSync(full, 'utf8'));
        let changed = false;
        for (const club of clubs) {
          if (club.logo?.startsWith(relOld)) { club.logo = newRel; changed = true; }
        }
        if (changed) fs.writeFileSync(full, JSON.stringify(clubs, null, 2) + '\n', 'utf8');
      }
    }
    console.log(`  FIXED ${slug} -> ${newRel} (${Math.round(img.buf.length / 1024)}KB)`);
    await sleep(400);
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(compsPath, JSON.stringify(competitions, null, 2) + '\n', 'utf8');
  console.log('Done.');
}

main().catch((e) => { console.error(e); process.exit(1); });
