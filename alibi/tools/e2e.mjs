#!/usr/bin/env node
// Joue chaque niveau de bout en bout sur un écran de téléphone tactile.
// Usage : node alibi/tools/e2e.mjs [--base <url>] [--only <id[,id]>] [--dark] [--shots <dossier>]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { LEVELS } from '../js/levels.js';
import { prepare, solve, murdererOf, liarOf, weaponOf } from '../js/engine.js';
import { chromium, DEFAULT_BASE, ensureServer, phoneContext, touch, cellSel } from './common.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const base = (opt('--base') || DEFAULT_BASE).replace(/\/?$/, '/');
const only = opt('--only') ? opt('--only').split(',') : null;
const dark = args.includes('--dark');
const shots = opt('--shots');

const levels = LEVELS.filter((l) => !only || only.includes(l.id));
if (!levels.length || (only && levels.length !== only.length)) { console.error('Niveau inconnu dans --only.'); process.exit(2); }
if (shots) await mkdir(shots, { recursive: true });

async function play(context, raw) {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());

  const level = prepare(raw);
  const solution = solve(level, { max: 1 })[0];
  const noScrollX = async (when) => {
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (extra > 0) throw new Error(`défilement horizontal de ${extra}px (${when})`);
  };
  const shot = (name) => (shots ? page.screenshot({ path: join(shots, `${raw.id}-${name}${dark ? '-sombre' : ''}.png`) }) : null);

  await page.goto(`${base}#/jouer/${encodeURIComponent(raw.id)}`);
  await page.locator('.screen.game').waitFor({ timeout: 20000 });
  const intro = page.locator('dialog [data-go]');
  if (await intro.count()) { await intro.click(); await intro.waitFor({ state: 'detached' }); }
  await noScrollX('à l’ouverture');

  for (const [id, pos] of Object.entries(solution)) {
    await page.locator(`[data-pick="${id}"]`).tap();
    await touch(page, cellSel(pos), 600);
    await page.locator(`[data-pick="${id}"].placed`).waitFor({ timeout: 5000 });
  }
  await noScrollX('plan posé');
  await shot('pose');

  await page.locator('[data-tool="validate"]').tap();
  await page.locator(`dialog [data-s="${murdererOf(level, solution)}"]`).tap();
  if (raw.twist?.liar) await page.locator(`dialog [data-l="${liarOf(level, solution)}"]`).tap();
  if (raw.twist?.weapon) {
    const o = level.objects[weaponOf(level, solution)];
    await page.locator('[data-help="skip"]').waitFor();
    await touch(page, cellSel([o.r, o.c]));
    await page.locator('.help-panel[data-kind="weapon-ok"]').waitFor({ timeout: 5000 });
    await page.locator('[data-help="finish"]').tap();
  }
  await page.locator('dialog [data-w="home"]').waitFor({ timeout: 5000 });
  await noScrollX('victoire');
  await shot('victoire');
  const done = await page.evaluate((id) => JSON.parse(localStorage.getItem('alibi:progress') || '{}')[id]?.done, raw.id);
  if (!done) throw new Error('progression non enregistrée');
  if (errors.length) throw new Error(`erreurs console : ${errors.join(' | ')}`);
}

const stop = await ensureServer(base);
const browser = await chromium.launch();
let failed = 0;
for (const raw of levels) {
  const context = await phoneContext(browser, { dark });
  try {
    await play(context, raw);
    console.log(`OK    ${raw.id}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${raw.id} : ${err.message.split('\n')[0]}`);
  }
  await context.close();
}
await browser.close();
stop();
console.log(`\n${levels.length - failed}/${levels.length} niveaux OK${dark ? ' (thème sombre)' : ''} — ${base}`);
process.exit(failed ? 1 : 0);
