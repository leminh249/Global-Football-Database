// node --expose-gc scripts/benchmark-names.mjs baseline|after
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const label = process.argv[2];
if (!['baseline', 'after'].includes(label)) throw new Error('Use baseline or after');
// Override only the two changed naming modules, keeping the rest of the working tree identical.
const baseline = label === 'baseline' ? new Map([
  '/src/sim/generation/names.ts', '/src/domain/personName.ts',
].map((file) => [file, execFileSync('git', ['show', `HEAD:${file.slice(1)}`], { encoding: 'utf8' })])) : new Map();
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
  plugins: [{ name: 'baseline-names', enforce: 'pre', transform(code, id) {
    for (const [file, source] of baseline) {
      if (id.replaceAll('\\', '/').endsWith(file)) return source;
    }
    return code;
  } }],
});
try {
  const { loadCountries, loadNamePools } = await server.ssrLoadModule('/src/data/seedData.ts');
  const { generatePersonName } = await server.ssrLoadModule('/src/sim/generation/names.ts');
  const { createRng } = await server.ssrLoadModule('/src/sim/rng.ts');
  const { createNewGame } = await server.ssrLoadModule('/src/sim/generation/world.ts');
  const countries = loadCountries();
  const pools = loadNamePools();
  const namesMs = [];
  const worldMs = [];
  let players = 0;
  const samples = {};
  for (let round = 0; round < 6; round += 1) {
    const rng = createRng('name-performance');
    global.gc?.();
    const start = performance.now();
    for (let i = 0; i < 200_000; i += 1) {
      const country = countries[i % countries.length];
      generatePersonName(country, pools[country.id], rng, { naturalized: i % 20 === 0 });
    }
    if (round > 0) namesMs.push(performance.now() - start);
  }
  for (let round = 0; round < 4; round += 1) {
    global.gc?.();
    const start = performance.now();
    const world = createNewGame('name-performance-world');
    if (round > 0) worldMs.push(performance.now() - start);
    players = Object.keys(world.players).length;
    console.log(`${label} world ${round}: ${Math.round(performance.now() - start)} ms`);
    if (label === 'after' && round === 0) {
      for (const collection of [world.players, world.staff, world.referees]) {
        for (const person of Object.values(collection)) {
          assert(person.fullName.split(/\s+/).length <= 4, person.fullName);
          assert(person.displayName.split(/\s+/).length <= 4, person.displayName);
        }
      }
      for (const id of ['country:bra', 'country:idn', 'country:vie', 'country:esp']) {
        const people = Object.values(world.players).filter((p) => p.birthCountryId === id && !p.naturalized);
        samples[id] = { total: people.length,
          mononyms: people.filter((p) => !p.displayName.includes(' ')).length,
          fourParts: people.filter((p) => p.displayName.split(' ').length === 4).length,
          examples: people.filter((p) => !p.displayName.includes(' ')
            || p.displayName.split(' ').length === 4).slice(0, 4).map((p) => p.displayName) };
      }
    }
  }
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const report = { label, namesPerRound: 200_000, players, namesMs, worldMs, samples,
    namesMedianMs: median(namesMs), worldMedianMs: median(worldMs) };
  await mkdir('artifacts/name-generation', { recursive: true });
  await writeFile(`artifacts/name-generation/${label}.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  await server.close();
}
