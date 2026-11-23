// Repairs wave 5 competition/club crests that resolved to an unrelated image
// by using the country's federation crest from Wikipedia.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'GlobalFootballDatabase/5.2 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';
const manifest = JSON.parse(fs.readFileSync('src/data/assets-manifest.json', 'utf8'));
const competitions = JSON.parse(fs.readFileSync('src/data/seed/competitions.json', 'utf8'));
const clubsDir = 'src/data/seed/clubs';

const federationTitles = {
  cgo: 'Fédération Congolaise de Football',
  mtn: 'Football Federation of the Islamic Republic of Mauritania',
  blz: 'Football Federation of Belize',
  grn: 'Grenada Football Association',
};

// [asset path without extension, bucket, country code]
const targets = [
  ['competitions/cgo-ligue-1', 'competitions', 'cgo'],
  ['competitions/cgo-cup', 'competitions', 'cgo'],
  ['competitions/mtn-super-d1', 'competitions', 'mtn'],
  ['competitions/blz-premier-league-of-belize', 'competitions', 'blz'],
  ['competitions/grn-gfa-premier-league', 'competitions', 'grn'],
  ['clubs/cgo-vita-club-mokanda', 'clubs', 'cgo'],
  ['clubs/mtn-asc-police', 'clubs', 'mtn'],
  ['clubs/blz-port-layola', 'clubs', 'blz'],
];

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

async function federationImage(country) {
  const title = federationTitles[country];
  if (!title) return null;
  const page = await api(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&piprop=original|name&pilicense=any&redirects=1&format=json`);
  for (const p of Object.values(page?.query?.pages || {})) {
    const src = p.original?.source?.split('?')[0];
    if (src?.startsWith('https://upload.wikimedia.org/') && /\.(svg|png|jpg|jpeg|webp)$/i.test(src)) return src;
  }
  return null;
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
      if (!buf.length || !ext) throw new Error('unrecognized image');
      return { buf, ext };
    } catch (err) {
      if (i === 3) { console.warn(`  failed ${url}: ${err.message}`); return null; }
      await sleep(1500 * (i + 1));
    }
  }
  return null;
}

async function main() {
  const cache = new Map();
  for (const [rel, bucket, country] of targets) {
    if (!cache.has(country)) cache.set(country, await federationImage(country));
    const url = cache.get(country);
    if (!url) { console.error(`  FAILED no federation image for ${country}`); continue; }
    const oldRel = Object.keys(manifest[bucket]).find((k) => k.startsWith(`/assets/${rel}.`));
    if (!oldRel) { console.error(`  FAILED no manifest entry for ${rel}`); continue; }
    const img = await download(url);
    if (!img) { console.error(`  FAILED download for ${rel}`); continue; }
    const oldFile = path.join('public', oldRel.replace(/^\//, ''));
    if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
    const newRel = `/assets/${rel}${img.ext}`;
    fs.writeFileSync(path.join('public', newRel.replace(/^\//, '')), img.buf);
    manifest[bucket][newRel] = url;
    if (bucket === 'competitions') {
      const comp = competitions.find((c) => c.logo?.startsWith(`/assets/${rel}.`));
      if (comp) comp.logo = newRel;
    } else {
      for (const file of fs.readdirSync(clubsDir)) {
        if (!file.endsWith('.json')) continue;
        const full = path.join(clubsDir, file);
        const rows = JSON.parse(fs.readFileSync(full, 'utf8'));
        let changed = false;
        for (const row of rows) {
          if (row.logo?.startsWith(`/assets/${rel}.`)) { row.logo = newRel; changed = true; }
        }
        if (changed) fs.writeFileSync(full, JSON.stringify(rows, null, 2) + '\n', 'utf8');
      }
    }
    console.log(`  FIXED ${rel} -> ${newRel}`);
    await sleep(400);
  }
  fs.writeFileSync('src/data/assets-manifest.json', JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync('src/data/seed/competitions.json', JSON.stringify(competitions, null, 2) + '\n', 'utf8');
  console.log('Done.');
}

main().catch((e) => { console.error(e); process.exit(1); });
