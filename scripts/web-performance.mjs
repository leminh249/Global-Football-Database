// Optional browser audit: install playwright outside the app, set PLAYWRIGHT_MODULE to its index.mjs.
// Run against `npm run preview`; AUDIT_OUTPUT selects the JSON report destination.
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();
page.setDefaultTimeout(20_000);
page.setDefaultNavigationTimeout(20_000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', message => {
  if (message.type() === 'error') console.error(message.text().slice(0, 300));
  if (message.text().startsWith('worldload:')) console.log(message.text());
});
await page.addInitScript(() => {
  window.auditTasks = [];
  window.auditIDBErrors = [];
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    try {
      const request = put.apply(this, args);
      request.addEventListener('error', () => window.auditIDBErrors.push(`${this.name}: ${request.error?.name}: ${request.error?.message}`));
      return request;
    } catch (error) {
      window.auditIDBErrors.push(`${this.name}: ${error.name}: ${error.message}`);
      throw error;
    }
  };
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) window.auditTasks.push({ start: e.startTime, duration: e.duration });
  }).observe({ type: 'longtask', buffered: true });
});
const measurements = [];
async function measure(label, action) {
  const start = await page.evaluate(() => ({ now: performance.now(), origin: performance.timeOrigin }));
  const wall = performance.now();
  await action();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const tasks = await page.evaluate(start => window.auditTasks.filter(t => performance.timeOrigin !== start.origin || t.start >= start.now), start);
  const row = { label, elapsedMs: Math.round(performance.now() - wall), maxLongTaskMs: Math.round(Math.max(0, ...tasks.map(t => t.duration))), blockingMs: Math.round(tasks.reduce((s, t) => s + Math.max(0, t.duration - 50), 0)) };
  measurements.push(row);
  console.log(JSON.stringify(row));
}
try {
  await measure('cold welcome', async () => {
    await page.goto(process.env.AUDIT_URL || 'http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '+ New Game', exact: true }).waitFor();
  });
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js')).map(r => ({ url: r.name.split('/').pop(), bytes: r.decodedBodySize })));
  await page.getByRole('button', { name: '+ New Game', exact: true }).click();
  await page.getByLabel(/^World name/).fill('Performance Audit');
  await page.getByLabel('World seed', { exact: true }).fill('web-performance-audit');
  await measure('create full world and save', async () => {
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL('**/dashboard');
    await page.locator('h1').waitFor();
  });
  console.log('Save diagnostics:', JSON.stringify(await page.evaluate(async () => {
    const alerts = [...document.querySelectorAll('[role="alert"]')].map(e => e.textContent);
    const dbs = await indexedDB.databases();
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('gfd'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const keys = {};
    for (const store of ['worlds', 'worldSummaries', 'active']) {
      keys[store] = await new Promise(resolve => { const r = db.transaction(store).objectStore(store).getAllKeys(); r.onsuccess = () => resolve(r.result); });
    }
    db.close();
    return { alerts, dbs, keys, errors: window.auditIDBErrors };
  })));
  const navigate = async (route) => {
    await page.locator(`a[href="/${route}"]`).first().click();
    await page.waitForURL(`**/${route}`);
    await page.locator('h1').waitFor();
    if (route === 'players') await page.waitForFunction(() => !document.querySelector('div[aria-busy="true"]'));
  };
  if (!process.env.AUDIT_MOBILE_ONLY) {
  const profileSession = await context.newCDPSession(page);
  for (const route of ['players', 'clubs', 'staff', 'competitions', 'fixtures', 'national-teams', 'dashboard']) {
    if (route === 'players' && process.env.AUDIT_PROFILE) {
      await profileSession.send('Profiler.enable');
      await profileSession.send('Profiler.start');
    }
    await measure(`navigate ${route}`, () => navigate(route));
    if (route === 'players' && process.env.AUDIT_PROFILE) {
      const { profile } = await profileSession.send('Profiler.stop');
      const counts = new Map();
      for (const node of profile.nodes) {
        const name = node.callFrame.functionName || node.callFrame.url.split('/').pop();
        counts.set(name, (counts.get(name) || 0) + (node.hitCount || 0));
      }
      console.log('Players CPU samples:', JSON.stringify([...counts].sort((a, b) => b[1] - a[1]).slice(0, 18)));
    }
  }
  await measure('simulate one week and autosave', async () => {
    await page.getByRole('button', { name: 'Simulate week', exact: true }).click();
    await page.getByRole('button', { name: 'Simulate week', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Simulate week', exact: true }).isEnabled().then(async enabled => {
      if (!enabled) await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Simulate week' && !b.disabled));
    });
  });
  await measure('reload saved world', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('h1').waitFor();
    await page.getByRole('button', { name: 'Simulate week', exact: true }).waitFor();
  });
  }
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.AUDIT_PROFILE) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.start');
  }
  // Measure interaction separately from restoring the entire world from disk.
  await measure('mobile 4x CPU navigate players', async () => {
    await page.locator('a[href="/players"]').first().evaluate(link => link.click());
    await page.locator('h1').filter({ hasText: /^Players$/ }).waitFor();
    await page.waitForFunction(() => !document.querySelector('div[aria-busy="true"]'));
    await page.locator('table tbody tr').first().waitFor({ timeout: 60_000 });
  });
  if (process.env.AUDIT_PROFILE) {
  const { profile: mobileProfile } = await cdp.send('Profiler.stop');
  const mobileCounts = new Map();
  for (const node of mobileProfile.nodes) {
    const name = `${node.callFrame.functionName || '(anonymous)'} @ ${node.callFrame.url.split('/').pop()}`;
    mobileCounts.set(name, (mobileCounts.get(name) || 0) + (node.hitCount || 0));
  }
  console.log('Mobile CPU samples:', JSON.stringify([...mobileCounts].sort((a, b) => b[1] - a[1]).slice(0, 20)));
  }
  const search = page.getByLabel('Search players', { exact: true });
  await search.waitFor();
  {
    await measure('mobile 4x CPU player search', async () => {
      await search.fill('Nguyen');
      await page.waitForTimeout(600);
      await page.waitForFunction(() => !document.querySelector('div[aria-busy="true"]'), {}, { timeout: 60_000 });
    });
  }
  await measure('4x CPU global search', async () => {
    await page.locator('#global-search').fill('Nguyen');
    await page.locator('#global-search').press('Enter');
    await page.locator('h1').filter({ hasText: /^Search$/ }).waitFor();
    await page.waitForFunction(() => !document.querySelector('div[aria-busy="true"]'), {}, { timeout: 60_000 });
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const output = process.env.AUDIT_OUTPUT || path.join(process.env.TEMP || '.', 'gfd-web-performance', 'report.json');
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ measurements, resources, errors, mobileOverflow: overflow }, null, 2));
  await page.screenshot({ path: output.replace(/\.json$/, '.png'), fullPage: true });
  console.log(`Report: ${output}; errors: ${errors.length}; mobile overflow: ${overflow}`);
  if (errors.length || overflow) throw new Error('Browser audit found JavaScript errors or horizontal page overflow.');
} catch (error) {
  console.error('Audit stopped:', error.message);
  console.error((await page.locator('body').innerText()).slice(-2200));
  throw error;
} finally {
  await browser.close();
}
