import fs from 'node:fs';
import path from 'node:path';

const USER_AGENT = 'GlobalFootballDatabase/1.0 (https://github.com/admin/global-football-database; contact: admin@local.test)';
const outDir = path.resolve('public/assets/competitions');

const RETRY = [
  { slug: 'conmebol-copa-america', page: '2024_Copa_América' },
  { slug: 'ofc-nations-cup', page: "2024_OFC_Men's_Nations_Cup" },
  { slug: 'uefa-euro', page: 'UEFA_Euro_2024' },
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

for (const { slug, page } of RETRY) {
  const parseUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(page)}&format=json`;
  const data = await fetchJson(parseUrl);
  const wikitext = Object.values(data.query?.pages ?? {})[0]?.revisions?.[0]?.slots?.main?.['*'] ?? '';
  const m = /\|\s*(?:logo|image|image_file)\s*=\s*(?:\[\[File:|\[\[Image:|File:|Image:)?([^|\n\]}]+?\.(?:svg|png|jpg|jpeg|webp))/i.exec(wikitext);
  if (!m?.[1]) {
    console.warn(`[MISS] ${slug}`);
    continue;
  }
  const fileName = m[1].trim().replace(/^(?:File|Image):/i, '');
  const infoUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(`File:${fileName}`)}&prop=imageinfo&iiprop=url&format=json`;
  const info = await fetchJson(infoUrl);
  const imgUrl = Object.values(info.query?.pages ?? {})[0]?.imageinfo?.[0]?.url;
  if (!imgUrl) {
    console.warn(`[NO URL] ${slug}: ${fileName}`);
    continue;
  }
  const ext = (/\.([a-zA-Z0-9]+)(?:\?|$)/.exec(imgUrl)?.[1] ?? 'png').toLowerCase().replace('jpeg', 'jpg');
  const res = await fetch(imgUrl, { headers: { 'User-Agent': USER_AGENT } });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(path.join(outDir, `${slug}.${ext}`), buf);
  console.log(`[OK] ${slug} -> /assets/competitions/${slug}.${ext} (${buf.length} bytes)`);
}
