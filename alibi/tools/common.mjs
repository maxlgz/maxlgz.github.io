// Fonctions partagées par les tests navigateur (e2e.mjs, test-reload.mjs).
// Playwright n'est pas une dépendance du dépôt : il doit être installé sur la machine
// (en local au besoin via NODE_PATH ou `npm i -g playwright`).
import { createRequire } from 'node:module';
import { createStaticServer } from './serve.mjs';

export const { chromium } = createRequire(import.meta.url)('playwright');
export const DEFAULT_BASE = 'http://localhost:8911/alibi/';

/** Démarre le serveur local si l'URL par défaut ne répond pas ; renvoie de quoi l'arrêter. */
export async function ensureServer(base) {
  if (base !== DEFAULT_BASE) return () => {};
  try { if ((await fetch(base)).ok) return () => {}; } catch { /* pas lancé */ }
  const server = createStaticServer();
  await new Promise((res, rej) => { server.once('error', rej); server.listen(Number(new URL(base).port), res); });
  return () => { server.closeAllConnections(); server.close(); };
}

/**
 * Contexte « téléphone tactile » neuf. Les réglages déjà présents ne sont pas écrasés.
 * `api` : adresse du service en ligne ; vide par défaut, pour que les tests n'appellent jamais la production.
 */
export async function phoneContext(browser, { dark = false, api = '', ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...options });
  await context.addInitScript((url) => { globalThis.__ALIBI_API__ = url; }, api);
  await context.addInitScript((theme) => {
    try {
      const s = JSON.parse(localStorage.getItem('alibi:settings') || '{}');
      const defaults = { tutoSeen: true, sound: false, ambience: false, ...(theme ? { theme } : {}) };
      localStorage.setItem('alibi:settings', JSON.stringify({ ...defaults, ...s }));
    } catch { /* rien */ }
  }, dark ? 'dark' : null);
  return context;
}

/** Appui tactile réel (CDP) au centre d'un élément : bref, ou long si `hold` ≥ 450 ms. */
export async function touch(page, selector, hold = 40) {
  const el = page.locator(selector).first();
  await el.waitFor();
  await el.evaluate((n) => n.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
  const box = await el.boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = (page.__cdp ||= await page.context().newCDPSession(page));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await page.waitForTimeout(hold);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
export const cellSel = ([r, c]) => `.board .cell[data-r="${r}"][data-c="${c}"]`;
