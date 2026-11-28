// Repairs assets whose source resolved to a non-logo image (stadium, skyline,
// portrait, painting, ship, landfill, trophy, etc.). Uses a verified wiki crest
// when one exists, otherwise a neutral placeholder until a real crest is found.
// Idempotent: already-fixed assets are skipped.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'GlobalFootballDatabase/4.2 (https://github.com/admin/global-football-database; contact: admin@local.test) node-fetch';
const dryRun = process.argv.includes('--dry-run');

const manifestPath = 'src/data/assets-manifest.json';
const compsPath = 'src/data/seed/competitions.json';
const clubsDir = 'src/data/seed/clubs';

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// Verified Commons crests for clubs/competitions that have one and were using a photo.
const crestFixes = [
  {
    bucket: 'clubs',
    slug: 'col-deportes-tolima',
    url: 'https://upload.wikimedia.org/wikipedia/commons/3/35/Escudo_Deportes_Tolima.png',
  },
  {
    bucket: 'competitions',
    slug: 'som-premier-league',
    url: 'https://upload.wikimedia.org/wikipedia/commons/b/b7/Somali_Premier_League_logo.jpg',
  },
];

// No crest exists on Wikipedia/Wikidata (Transfermarkt is WAF-blocked here).
const placeholderSlugs = [
  'afg-arman', 'afg-aino-mina',
  'aru-copa-betico-croes',
  'ben-avrankou-omnisport', 'ben-cup',
  'blz-belmopan', 'blz-placencia-assassins',
  'cgo-as-cheminots', 'cgo-cs-la-mancha', 'cgo-munisport',
  'com-fomboni',
  'eqg-deportivo-mongomo',
  'eth-dire-dawa-city', 'eth-premier-league',
  'gab-us-oyem', 'gab-cercle-mberi-sportif',
  'gam-brikama-united', 'gam-augustinians',
  'gib-football-league', 'guy-mayors-cup',
  'ken-nairobi-united',
  'lao-master-7-fc',
  'mad-usca-foot', 'mad-cffa',
  'moz-ferroviario-nacala', 'moz-incomati-xinavane',
  'mtn-asc-snim', 'mtn-chemal', 'mtn-adk-moderne-kaedi',
  'mwi-blue-eagles', 'mwi-mighty-tigers',
  'nam-fa-cup',
  'nep-shree-bhagwati',
  'nig-us-gn', 'nig-as-police-niamey', 'nig-akokana', 'nig-urana',
  'por-taca-de-portugal', 'prk-sonbong',
  'rwa-amagaju', 'rwa-as-muhanga', 'rwa-etincelles', 'rwa-gorilla', 'rwa-marines',
  'rwa-musanze', 'rwa-premier-league',
  'som-horseed-fc', 'som-elman-fc', 'som-badbaado-fc', 'som-raadsan-sc', 'som-midnimo-fc',
  'ssd-el-merriekh', 'ssd-holy-family', 'ssd-al-hilal-wau', 'ssd-young-stars',
  'ssd-lion-hunters', 'ssd-bentiu-city',
  'zim-dynamos',
];

const placeholderSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Club crest placeholder">
<rect width="64" height="64" rx="10" fill="#334155"/>
<circle cx="32" cy="32" r="19" fill="#f8fafc"/>
<path d="M32 21l7 5-2.7 8.4h-8.6L25 26z" fill="#334155"/>
<path d="M32 21v-6M39 26l6-3M36.3 34.4l6 4M27.7 34.4l-6 4M25 26l-6-3" stroke="#334155" stroke-width="2.5" stroke-linecap="round"/>
</svg>
`;

function detectExt(buf) {
  if (buf.length >= 8 && buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return '.jpg';
  if (buf.slice(0, 6).toString('ascii').startsWith('GIF8')) return '.gif';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return null;
}

function keysFor(bucket, slug) {
  return Object.keys(manifest[bucket]).filter((k) => k.includes(`/${bucket}/${slug}.`));
}

function removeVariants(bucket, slug, keepPath) {
  for (const key of keysFor(bucket, slug)) {
    if (key === keepPath) continue;
    const file = path.join('public', key.replace(/^\//, ''));
    if (fs.existsSync(file)) fs.unlinkSync(file);
    delete manifest[bucket][key];
  }
}

function updateRecords(bucket, oldPaths, newPath) {
  const targets = bucket === 'clubs'
    ? fs.readdirSync(clubsDir).filter((f) => f.endsWith('.json')).map((f) => path.join(clubsDir, f))
    : [compsPath];
  for (const file of targets) {
    const records = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    for (const r of records) {
      if (oldPaths.includes(r.logo)) { r.logo = newPath; changed = true; }
    }
    if (changed) fs.writeFileSync(file, JSON.stringify(records, null, 2) + '\n', 'utf8');
  }
}

async function applyCrestFix({ bucket, slug, url }) {
  const existing = keysFor(bucket, slug);
  if (existing.length === 1 && manifest[bucket][existing[0]] === url) {
    console.log(`SKIP crest ${slug} (already fixed)`);
    return;
  }
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${slug}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const ext = detectExt(buf);
  if (!ext || buf.length < 1000) throw new Error(`Invalid image for ${slug}`);
  const keepPath = existing[0] || `/assets/${bucket}/${slug}${ext}`;
  const newPath = keepPath.replace(/\.[^.]+$/, ext);
  if (dryRun) { console.log(`DRYRUN crest ${slug}: ${keepPath} -> ${newPath} <- ${url}`); return; }
  removeVariants(bucket, slug, newPath);
  fs.writeFileSync(path.join('public', newPath.replace(/^\//, '')), buf);
  manifest[bucket][newPath] = url;
  updateRecords(bucket, existing, newPath);
  console.log(`FIXED crest ${slug} -> ${newPath}`);
}

function applyPlaceholder(bucket, slug) {
  const existing = keysFor(bucket, slug);
  const query = encodeURIComponent(`${bucket === 'clubs' ? 'club' : 'competition'} ${slug.replace(/-/g, ' ')} crest`);
  const placeholderUrl = `https://commons.wikimedia.org/wiki/Special:MediaSearch?type=image&search=${query}`;
  if (existing.length === 1 && manifest[bucket][existing[0]] === placeholderUrl) {
    console.log(`SKIP placeholder ${slug} (already fixed)`);
    return;
  }
  const newPath = `/assets/${bucket}/${slug}.svg`;
  if (dryRun) { console.log(`DRYRUN placeholder ${slug}: ${existing.join(',')} -> ${newPath}`); return; }
  removeVariants(bucket, slug, newPath);
  fs.writeFileSync(path.join('public', newPath.replace(/^\//, '')), placeholderSvg);
  manifest[bucket][newPath] = placeholderUrl;
  updateRecords(bucket, existing, newPath);
  console.log(`FIXED placeholder ${slug} -> ${newPath}`);
}

async function main() {
  for (const fix of crestFixes) await applyCrestFix(fix);
  for (const slug of placeholderSlugs) {
    const bucket = keysFor('clubs', slug).length ? 'clubs'
      : keysFor('competitions', slug).length ? 'competitions' : null;
    if (!bucket) { console.log(`SKIP placeholder ${slug} (no asset found)`); continue; }
    applyPlaceholder(bucket, slug);
  }
  if (!dryRun) fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(dryRun ? 'Dry run complete (no files written).' : 'Done.');
}

main().catch((e) => { console.error(e); process.exit(1); });
