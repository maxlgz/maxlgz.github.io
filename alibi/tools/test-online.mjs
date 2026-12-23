#!/usr/bin/env node
// Fonctions en ligne de bout en bout : compte, synchronisation, classement, pannes, notifications.
// Le service est l'émulateur n8n en mémoire, derrière un relais qui note les appels et simule les pannes.
// Usage : node alibi/tools/test-online.mjs [--only <nom[,nom]>] [--shots <dossier>]
import http from 'node:http';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { LEVELS } from '../js/levels.js';
import { prepare, solve, murdererOf } from '../js/engine.js';
import { startServer, API_TABLES } from '../n8n/run-local.mjs';
import { FakeNocodb } from '../n8n/fake-nocodb.mjs';
import { chromium, phoneContext, touch, cellSel } from './common.mjs';
import { createStaticServer } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const only = opt('--only')?.split(',');
const shots = opt('--shots');
if (shots) await mkdir(shots, { recursive: true });

let passed = 0;
let failed = 0;
function check(ok, label, detail = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${label}${ok || detail === '' ? '' : ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}
const listen = (server) => new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', () => res(server.address().port)); });

/* ---------------- service : émulateur + relais ---------------- */
const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const VAPID = Buffer.from(await webcrypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
const tables = API_TABLES();
const fake = new FakeNocodb(tables);
const rows = (table) => [...fake.tables.get(tables[table]).values()];
const service = await startServer({ port: 0, fake, config: { allowLocalhost: true, vapidPublicKey: VAPID, maxSignupsPerHour: 1000 } });
const serviceUrl = `http://127.0.0.1:${service.address().port}/webhook/alibi-api`;

let mode = 'ok'; // ok | 500 | html | started | hang | dead | nopush
let calls = [];
const relay = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (d) => chunks.push(d)).on('end', async () => {
    const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*' };
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* vide */ }
    calls.push({ ...body, url: req.url, type: req.headers['content-type'] });
    if (mode === 'hang') return;
    if (mode === 'dead') { req.socket.destroy(); return; }
    if (mode === '500') { res.writeHead(500, cors).end('{"code":0,"message":"Error in workflow"}'); return; }
    if (mode === 'html') { res.writeHead(200, { ...cors, 'Content-Type': 'text/html' }).end('<h1>502 Bad Gateway</h1>'); return; }
    if (mode === 'started') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end('{"message":"Workflow was started"}'); return; }
    if (mode === 'nopush' && body.action === 'push.key') { res.writeHead(200, cors).end('{"ok":true,"publicKey":null,"status":200}'); return; }
    const r = await fetch(serviceUrl, { method: 'POST', headers: { Origin: 'http://localhost:1', 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
    res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' }).end(await r.text());
  });
});
const API = `http://127.0.0.1:${await listen(relay)}/api`;
const site = createStaticServer();
const base = `http://localhost:${await listen(site)}/alibi/`;

const api = async (action, params = {}) => (await fetch(serviceUrl, {
  method: 'POST', headers: { Origin: 'http://localhost:1', 'Content-Type': 'text/plain' }, body: JSON.stringify({ action, ...params }),
})).json();
/** Joueur créé directement dans le service, avec ses scores { niveau: [secondes, indices] }. */
async function rival(pseudo, scores = {}) {
  const r = await api('players.create', { pseudo });
  if (!r.ok) throw new Error(`${pseudo} : ${r.message}`);
  const auth = `${r.player.id}:${r.code}`;
  for (const [level, [seconds, hints = 0]] of Object.entries(scores)) await api('scores.submit', { auth, level, seconds, hints, errors: 0 });
  return { ...r.player, code: r.code, auth };
}
const actions = () => calls.map((c) => c.action);
const count = (name) => actions().filter((a) => a === name).length;

/* ---------------- niveaux ---------------- */
const plain = LEVELS.filter((l) => !l.twist && l.people.length === 5);
const solutionOf = (raw) => { const level = prepare(raw); const sol = solve(level, { max: 1 })[0]; return { sol, murderer: murdererOf(level, sol) }; };
const signature = (raw) => `${raw.size ?? `${raw.rows}x${raw.cols}`}|${raw.roomMap.join('/')}|${raw.people.map((p) => p.id).join('')}|${(raw.objects || []).length}`;
const [A, B, C, D, E] = plain;
const dailyIndex = JSON.parse(readFileSync(new URL('../daily/index.json', import.meta.url), 'utf8'));
const pad = (x) => String(x).padStart(2, '0');
const now = new Date();
const realToday = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const today = dailyIndex.dates.includes(realToday) ? realToday : dailyIndex.dates.at(-1);
const daily = JSON.parse(readFileSync(new URL(`../daily/${today}.json`, import.meta.url), 'utf8'));

/* ---------------- pilotage ---------------- */
const browser = await chromium.launch();
const open = [];
async function device({ url = API, seed = {}, dark = false, wide = false, init = null, small = false, from = browser, options = {} } = {}) {
  const ctx = wide
    ? await phoneContext(from, { api: url, dark, viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, ...options })
    : await phoneContext(from, { api: url, dark, ...(small && { viewport: { width: 360, height: 640 } }), ...options });
  if (init) await ctx.addInitScript(init);
  open.push(ctx);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.setDefaultTimeout(9000);
  if (today !== realToday) await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.goto(`${base}manifest.webmanifest`); // même origine, sans lancer le jeu
  await page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
  page.click1 = (sel) => (wide ? page.locator(sel).first().click() : page.locator(sel).first().tap());
  await go(page, '');
  await page.waitForFunction(() => navigator.serviceWorker.controller); // les échecs d'appel passent alors par sw.js
  return page;
}
async function go(page, hash) {
  await page.goto(`${base}${hash}`);
  await page.locator('.home, .screen.game, dialog, .daily-page').first().waitFor({ timeout: 20000 });
}
const reload = async (page) => { await page.reload(); await page.locator('.home, .screen.game').first().waitFor({ timeout: 20000 }); };
const get = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const text = (page, sel) => page.locator(sel).first().innerText();
const has = (page, sel) => page.locator(sel).count().then((n) => n > 0);
const until = async (fn, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => { setTimeout(r, 60); }); } return false; };
const asksPseudo = (page) => page.locator('dialog h2', { hasText: 'Ton nom de joueur' }).waitFor().then(() => true, () => false);
const gameOpen = (page) => page.locator('.screen.game').waitFor({ timeout: 6000 }).then(() => true, () => false);
async function shot(page, name) { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${name}.png`) }); } }
async function noScrollX(page, label) {
  const extra = await page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ...[...document.querySelectorAll('dialog[open]')].map((d) => d.scrollWidth - d.clientWidth),
  ));
  check(extra <= 0, `${label} : aucun défilement horizontal`, `${extra}px`);
}
const clean = (page, label) => check(page.errors.length === 0, `${label} : aucune erreur dans la console`, page.errors.join(' | '));
const hrefOf = (raw) => (raw.date ? `#/jour/${raw.date}` : `#/jouer/${raw.id}`);
async function begin(page, raw) {
  await go(page, hrefOf(raw));
  await page.locator('.screen.game').waitFor();
  await startIntro(page);
}
async function startIntro(page) {
  const b = page.locator('dialog [data-go]');
  if (await b.count()) { await b.click(); await b.waitFor({ state: 'detached' }); }
}
/** Plan déjà rempli, avec un chrono et des compteurs choisis : il ne reste qu'à valider. */
const filled = (raw, { seconds = 100, hints = 0, errors = 0, ...more } = {}) => ({
  [`alibi:save:${raw.id}`]: { sig: signature(raw), placements: solutionOf(raw).sol, notes: {}, crosses: {}, seconds, hints, errors, ...more },
});
const setLocal = (page, data) => page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, data);
async function accuse(page, raw) {
  await page.click1('[data-tool="validate"]');
  await page.click1(`dialog [data-s="${solutionOf(raw).murderer}"]`);
  await page.locator('dialog [data-w="home"]').waitFor();
}
/** Gagne un niveau depuis l'accueil, avec le temps voulu. */
async function win(page, raw, stats) {
  await go(page, '#/');
  await page.locator('.home').waitFor();
  await setLocal(page, filled(raw, stats));
  await begin(page, raw);
  await accuse(page, raw);
}
const rankState = (page, state) => page.locator(`.win-rank[data-state="${state}"]`).waitFor({ timeout: 12000 }).then(() => true, () => false);
const boardRows = (page, scope = 'dialog .rk-list') => page.locator(`${scope} .rk:not(.rk--ghost)`).evaluateAll((els) => els.map((e) => ({
  rank: e.querySelector('.rk-n').textContent, name: e.querySelector('.rk-name').textContent, time: e.querySelector('.rk-time').textContent,
  hint: !!e.querySelector('.rk-hint'), me: e.classList.contains('is-me'),
})));
const signedIn = (p) => ({ 'alibi:player': { id: p.id, pseudo: p.pseudo, anonymous: p.anonymous, code: p.code }, 'alibi:online': { ready: true } });
const leave = async (page) => { await page.click1('dialog [data-w="home"]'); await page.locator('.home').waitFor(); };

/* ---------------- scénarios ---------------- */
const tests = {
  async pseudo() {
    const page = await device();
    check(await until(() => count('health') === 1), 'accueil : une seule vérification du service');
    check(!await has(page, 'dialog'), 'accueil : aucune fenêtre avant la première partie');
    await page.click1(`a.level-card[href="#/jouer/${A.id}"]`);
    check(await asksPseudo(page), 'première partie : la fenêtre du nom s’ouvre');
    check(!await has(page, '.screen.game'), 'le niveau attend la réponse');
    await noScrollX(page, 'fenêtre du nom');
    await shot(page, 'pseudo');
    await rival('Camille');
    await page.fill('dialog [name="pseudo"]', 'camille');
    await page.click1('dialog [type="submit"]');
    check(await until(async () => (await text(page, '.on-error')) === 'Ce pseudo est déjà pris.'), 'pseudo pris : message du service');
    await shot(page, 'pseudo-pris');
    await page.fill('dialog [name="pseudo"]', 'a?');
    check(await text(page, '.on-error') === '', 'le message s’efface dès qu’on corrige');
    await page.click1('dialog [type="submit"]');
    check(await until(async () => /3 à 16 caractères/.test(await text(page, '.on-error'))), 'pseudo invalide : message du service');
    await page.fill('dialog [name="pseudo"]', '  ');
    await page.click1('dialog [type="submit"]');
    check(/Entre un pseudo/.test(await text(page, '.on-error')) && !rows('users').some((u) => u.Anonymous), 'champ vide : refusé sans créer de compte anonyme');
    await page.fill('dialog [name="pseudo"]', 'Léa D.');
    await page.click1('dialog [type="submit"]');
    await page.locator('.on-code').waitFor();
    const p = await get(page, 'alibi:player');
    check(await text(page, '.on-code') === p.code && /^[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(p.code), 'code secret affiché');
    check(p.pseudo === 'Léa D.' && !p.anonymous && rows('users').some((u) => u.PlayerId === p.id && u.Pseudo === 'Léa D.'), 'compte créé dans le service et sur l’appareil');
    await noScrollX(page, 'fenêtre du code');
    await shot(page, 'code');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click1('dialog [data-on="copy"]');
    check(await until(async () => await page.evaluate(() => navigator.clipboard.readText()) === p.code), 'bouton Copier');
    await page.click1('dialog [data-on="done"]');
    check(await gameOpen(page), 'puis le niveau s’ouvre');
    await startIntro(page);
    await begin(page, B);
    check(!await has(page, 'dialog h2:has-text("nom de joueur")'), 'niveau suivant : plus de question');
    check(calls.every((c) => c.type === 'text/plain' && !c.url.includes(p.code) && c.url === '/api'), 'POST en text/plain, code jamais dans l’adresse');
    clean(page, 'nouveau joueur');
  },

  async anonyme() {
    const page = await device({ dark: true });
    await go(page, `#/jouer/${A.id}`);
    check(await asksPseudo(page), 'lien direct vers un niveau : la fenêtre s’ouvre');
    await shot(page, 'pseudo-sombre');
    await page.click1('dialog [data-on="anon"]');
    check(await gameOpen(page), '« Rester anonyme » : le niveau s’ouvre aussitôt');
    check(await until(async () => /^Anonyme\d{4,5}$/.test((await get(page, 'alibi:player'))?.pseudo || '')), 'compte anonyme créé');
    check((await get(page, 'alibi:player')).anonymous === true, 'compte marqué anonyme');
    clean(page, 'anonyme');

    const other = await device();
    await go(other, `#/jouer/${A.id}`);
    await asksPseudo(other);
    await other.keyboard.press('Escape');
    check(await gameOpen(other), 'fermer la fenêtre : le niveau s’ouvre');
    check(await until(async () => (await get(other, 'alibi:player'))?.anonymous === true), 'fermer la fenêtre = rester anonyme');
    clean(other, 'fermeture');

    const back = await device();
    await back.click1(`a.level-card[href="#/jouer/${A.id}"]`);
    await asksPseudo(back);
    await back.evaluate(() => history.back());
    check(await until(async () => !await has(back, 'dialog')) && await has(back, '.home'), 'retour en arrière : la fenêtre se ferme');
    check(await get(back, 'alibi:player') === null, 'retour en arrière : aucun compte créé');

    const perso = { ...structuredClone(A), id: 'perso-abc', title: 'Le mien' };
    const custom = await device({ seed: { 'alibi:custom': [perso] } });
    await begin(custom, perso);
    check(!await has(custom, 'dialog'), 'niveau personnel : pas de question');
    await go(custom, '#/guide');
    check(await gameOpen(custom) && !await has(custom, '[name="pseudo"]'), 'enquête guidée : pas de question');
    clean(custom, 'niveau personnel');
  },

  async progression() {
    const progress = { [A.id]: { done: true, best: 61, bonus: true }, [B.id]: { done: true, best: 200 }, 'perso-xyz': { done: true, best: 30 } };
    const dailyStore = { done: { [today]: { seconds: 77, at: Date.now(), onTime: true, bonus: true } }, bestStreak: 4 };
    const page = await device({ seed: { 'alibi:progress': progress, 'alibi:daily': dailyStore } });
    await go(page, `#/jouer/${C.id}`);
    await asksPseudo(page);
    await page.fill('dialog [name="pseudo"]', 'Ancien');
    await page.click1('dialog [type="submit"]');
    await page.click1('dialog [data-on="done"]');
    check(await until(async () => (await get(page, 'alibi:online')).ready === true), 'ancien joueur : versement terminé');
    const p = await get(page, 'alibi:player');
    const stored = JSON.parse(rows('users').find((u) => u.PlayerId === p.id).Progress);
    check(stored.progress[A.id].best === 61 && stored.progress[A.id].bonus && stored.progress[B.id].best === 200 && stored.daily.done[today].seconds === 77 && stored.daily.bestStreak === 4, 'le service a toute la progression', stored);
    check(!stored.progress['perso-xyz'], 'les niveaux personnels restent sur l’appareil');
    const scores = Object.fromEntries(rows('scores').filter((s) => s.PlayerId === p.id).map((s) => [s.Level, s.Seconds]));
    check(JSON.stringify(Object.entries(scores).sort()) === JSON.stringify(Object.entries({ [A.id]: 61, [B.id]: 200, [`jour-${today}`]: 77 }).sort()), 'le service a tous les temps', scores);
    check(JSON.stringify([await get(page, 'alibi:progress'), await get(page, 'alibi:daily')]) === JSON.stringify([progress, dailyStore]), 'rien n’a changé sur l’appareil');
    check(Object.keys(await get(page, 'alibi:ranked')).length === 3 && (await get(page, 'alibi:outbox')).length === 0, 'liste des niveaux classés à jour');
    clean(page, 'ancien joueur');
  },

  async victoire() {
    await rival('Rapide', { [A.id]: [50] });
    await rival('Aidée', { [A.id]: [20, 2] });
    await rival('Lente', { [A.id]: [900] });
    const me = await rival('Moi');
    const page = await device({ seed: signedIn(me) });
    await begin(page, A);
    calls = [];
    for (const [id, pos] of Object.entries(solutionOf(A).sol)) {
      await page.locator(`[data-pick="${id}"]`).tap();
      await touch(page, cellSel(pos), 600);
      await page.locator(`[data-pick="${id}"].placed`).waitFor();
    }
    await accuse(page, A);
    check(await rankState(page, 'ready'), 'victoire : le classement s’affiche');
    const mine = rows('scores').find((s) => s.PlayerId === me.id && s.Level === A.id);
    const submit = calls.find((c) => c.action === 'scores.submit');
    check(!!mine && submit.seconds === mine.Seconds && mine.Hints === 0 && mine.Seconds >= 3 && mine.Seconds < 50, 'score envoyé avec le temps joué', submit);
    check(await text(page, '.rk-me') === 'Tu es 1er sur 4', '« Tu es 1er sur 4 »', await text(page, '.rk-me'));
    const list = await boardRows(page);
    check(list.map((r) => r.name).join() === 'Moi,Rapide,Lente,Aidée', 'ordre : sans indice d’abord, puis le temps', list);
    check(list[0].me && list.filter((r) => r.me).length === 1 && list[3].hint && !list[0].hint, 'ligne du joueur en évidence, ampoule sur la partie avec indice');
    check(await until(() => count('sync') >= 1), 'synchronisation après la victoire');
    await noScrollX(page, 'fenêtre de victoire');
    await shot(page, 'victoire');
    const boxes = await page.locator('.win-actions .btn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    check(boxes.every((h) => h >= 44), 'boutons de fin : cibles d’au moins 44 px');
    await page.click1('[data-rank-full]');
    await page.locator('.rk-full .rk').first().waitFor();
    check((await boardRows(page, '.rk-full')).length === 4, 'classement complet');
    await page.click1('.modal--ranking [data-close]');
    clean(page, 'victoire');
  },

  async rang() {
    for (let i = 1; i <= 24; i++) await rival(`Joueur ${pad(i)}`, { [B.id]: [30 + i * 4, i > 20 ? 1 : 0] });
    const page = await device({ seed: signedIn(await rival('Tortue')) });
    await win(page, B, { seconds: 400, hints: 3 });
    check(await rankState(page, 'ready'), 'hors du top : le classement s’affiche');
    check(await text(page, '.rk-me') === 'Tu es 25e sur 25', '« Tu es 25e sur 25 »', await text(page, '.rk-me'));
    const list = await boardRows(page);
    check(list.length === 6 && list[5].me && list[5].name === 'Tortue' && list[5].rank === '25' && list[5].hint, 'cinq premiers, puis la ligne du joueur', list);
    await shot(page, 'victoire-hors-top');
    await page.click1('[data-rank-full]');
    await page.locator('.rk-full .rk').first().waitFor();
    const full = await boardRows(page, '.rk-full');
    check(full.length === 21 && full[19].rank === '20' && full[20].me, 'classement complet : vingt premiers et le joueur', full.length);
    await noScrollX(page, 'classement complet');
    await shot(page, 'classement');
    clean(page, 'hors du top');
  },

  async rejouer() {
    const me = await rival('Bis', { [A.id]: [120] });
    const page = await device({ dark: true, seed: { ...signedIn(me), 'alibi:progress': { [A.id]: { done: true, best: 120 } }, 'alibi:ranked': { [A.id]: { seconds: 120, hints: 0 } } } });
    await go(page, `#/jouer/${A.id}`);
    await page.locator('.intro-replay').waitFor();
    const banner = await text(page, '.intro-replay');
    check(banner.includes('Tu as déjà résolu cette enquête.') && banner.includes('Cette partie ne sera pas ajoutée au classement.') && banner.includes('2:00'), 'niveau résolu : prévenu avant de jouer, avec le temps classé', banner);
    await noScrollX(page, 'avertissement');
    await shot(page, 'intro-rejouer-sombre');
    await page.click1('dialog [data-rank]');
    await page.locator('.rk-full .rk').first().waitFor();
    check(true, 'classement accessible depuis l’introduction');
    await shot(page, 'classement-sombre');
    await page.click1('.modal--ranking [data-close]');
    await startIntro(page);
    calls = [];
    await win(page, A, { seconds: 15 });
    check(await rankState(page, 'ready'), 'reprise terminée : le classement s’affiche');
    const line = await text(page, '.rk-me');
    check(/Partie non classée : seule ta première résolution compte/.test(line) && /\d+er? sur \d+/.test(line), '« Partie non classée », avec le rang de la première', line);
    await shot(page, 'victoire-non-classee-sombre');
    check(await until(() => count('sync') >= 1), 'la progression, elle, est synchronisée');
    check(count('scores.submit') === 0 && count('scores.batch') === 0, 'aucun score envoyé');
    check(rows('scores').find((s) => s.PlayerId === me.id).Seconds === 120 && (await get(page, 'alibi:progress'))[A.id].best === 15, 'classement inchangé, record personnel amélioré');
    await leave(page);
    // Commencée ici, résolue entre-temps sur un autre appareil : la reprise prévient aussi.
    await setLocal(page, { ...filled(B), 'alibi:progress': { [B.id]: { done: true, best: 90 } } });
    await go(page, `#/jouer/${B.id}`);
    await page.locator('.intro-replay').waitFor();
    await startIntro(page);
    await reload(page);
    await gameOpen(page);
    check(!await has(page, '.intro-replay'), 'une fois prévenu, un rechargement ne redemande rien');
    clean(page, 'rejouer');
  },

  async temps() {
    const me = await rival('Patient');
    const page = await device({ seed: { ...signedIn(me), ...filled(C, { seconds: 300, hints: 2, errors: 1 }) } });
    await begin(page, C);
    const clear = async () => { await page.click1('[data-act="settings"]'); await page.click1('[data-pop="clear"]'); };
    await clear();
    const msg = await text(page, 'dialog');
    check(/Pour le classement, le temps déjà passé/.test(msg), '« Tout effacer » explique le temps classé');
    await shot(page, 'effacer');
    await page.click1('dialog [data-v="1"]');
    check(await until(async () => /^0:0\d$/.test(await text(page, '.timer'))), 'le chrono affiché repart à zéro');
    await reload(page);
    await startIntro(page);
    await page.waitForTimeout(1200);
    await go(page, '#/');
    const save = await get(page, `alibi:save:${C.id}`);
    check(save.before.seconds >= 300 && save.seconds < 30, 'temps passé conservé après un rechargement', save.before);
    await setLocal(page, { [`alibi:save:${C.id}`]: { ...save, placements: solutionOf(C).sol, seconds: 40 } });
    await begin(page, C);
    await accuse(page, C);
    const shown = await text(page, '.win-stats div:first-child dd');
    await rankState(page, 'ready');
    const s = rows('scores').find((x) => x.PlayerId === me.id);
    check(/^0:4\d$/.test(shown) && s.Seconds >= 340 && s.Seconds < 360, 'classé : temps total ; affiché : dernière tentative', `${shown} / ${s.Seconds}`);
    check(s.Hints === 2 && s.Errors === 1, 'les indices utilisés avant d’effacer comptent aussi');
    await leave(page);
    await setLocal(page, filled(C));
    await go(page, `#/jouer/${C.id}`);
    await startIntro(page);
    await clear();
    check(!/Pour le classement/.test(await text(page, 'dialog')), 'niveau déjà classé : l’explication disparaît');
    clean(page, 'temps classé');
  },

  async appareil() {
    const mobile = await device({ seed: { 'alibi:progress': { [A.id]: { done: true, best: 80 }, [B.id]: { done: true, best: 90 } }, 'alibi:daily': { done: { [today]: { seconds: 70, at: Date.now(), onTime: true } }, bestStreak: 1 } } });
    await go(mobile, `#/jouer/${C.id}`);
    await asksPseudo(mobile);
    await mobile.fill('dialog [name="pseudo"]', 'Nomade');
    await mobile.click1('dialog [type="submit"]');
    const code = await text(mobile, '.on-code');
    await until(async () => (await get(mobile, 'alibi:online')).ready);

    const tablet = await device({ wide: true, seed: { 'alibi:progress': { [A.id]: { done: true, best: 55 }, [D.id]: { done: true, best: 33 } } } });
    await tablet.click1('[data-act="home-settings"]');
    await tablet.click1('[data-account]');
    check(await has(tablet, '[data-on="create"]') && await has(tablet, '[data-on="login"]'), 'réglages sans compte : créer ou se connecter');
    await shot(tablet, 'compte-vide-large');
    await tablet.click1('dialog [data-on="login"]');
    await shot(tablet, 'connexion-large');
    const tryLogin = async (c) => { await tablet.fill('[name="pseudo"]', 'nomade'); await tablet.fill('[name="code"]', c); await tablet.click1('dialog [type="submit"]'); };
    const error = (re) => until(async () => re.test(await text(tablet, '.on-error')));
    await tryLogin('AAAA-AAAA');
    check(await error(/Pseudo ou code incorrect/), 'mauvais code : message');
    await tryLogin(code.toLowerCase().replace('-', ''));
    check(await until(async () => await text(tablet, '.modal--account h2') === 'Nomade'), 'bon code, saisi sans tiret ni majuscules : connecté');
    const prog = await get(tablet, 'alibi:progress');
    check(prog[A.id].best === 55 && prog[B.id].best === 90 && prog[D.id].best === 33, 'progression des deux appareils réunie', prog);
    check((await get(tablet, 'alibi:daily')).done[today].seconds === 70, 'enquêtes du jour retrouvées');
    check(await until(() => tablet.locator(`a.level-card[href="#/jouer/${B.id}"] .stamp--ok`).count()), 'l’accueil s’est redessiné');
    await shot(tablet, 'compte-large');
    await until(async () => (await get(tablet, 'alibi:online')).ready);
    const mine = Object.fromEntries(rows('scores').filter((s) => s.Pseudo === 'Nomade').map((s) => [s.Level, s.Seconds]));
    check(mine[A.id] === 80 && mine[D.id] === 33, 'classement : le premier résultat reste, le nouveau niveau s’ajoute', mine);
    clean(tablet, 'second appareil');

    await mobile.evaluate(() => { const s = JSON.parse(localStorage['alibi:online']); s.syncTry = 0; localStorage['alibi:online'] = JSON.stringify(s); });
    await go(mobile, '#/');
    await reload(mobile);
    check(await until(async () => (await get(mobile, 'alibi:progress'))[D.id]?.done && (await get(mobile, 'alibi:progress'))[A.id].best === 55), 'le premier appareil reçoit ce qui vient du second');
    calls = [];
    await reload(mobile);
    await mobile.waitForTimeout(600);
    check(count('sync') === 0, 'pas plus d’une synchronisation par minute au chargement', actions());

    // Verrouillage
    const thief = await device();
    await go(thief, `#/jouer/${A.id}`);
    await asksPseudo(thief);
    await thief.click1('dialog [data-on="login"]');
    await shot(thief, 'connexion');
    for (let i = 0; i < 9; i++) {
      await thief.fill('[name="pseudo"]', 'Nomade');
      await thief.fill('[name="code"]', 'BBBB-BBBB');
      await thief.click1('dialog [type="submit"]');
      await until(async () => (await text(thief, '.on-error')) !== '');
    }
    check(/Trop d’essais ratés.*15 min/.test(await text(thief, '.on-error')), 'après huit codes faux : verrouillage annoncé avec le délai', await text(thief, '.on-error'));
    await shot(thief, 'verrou');
    await thief.click1('dialog [data-on="back"]');
    check(await has(thief, 'dialog [data-on="anon"]'), 'retour au choix du nom');
    clean(thief, 'mauvais code');
  },

  async compte() {
    const me = await rival('Avant', { [A.id]: [44] });
    const page = await device({ small: true, seed: { ...signedIn(me), 'alibi:progress': { [A.id]: { done: true, best: 44 } } } });
    await page.click1('[data-act="home-settings"]');
    check(await until(async () => /Avant · Synchronisé/.test(await text(page, '[data-account] small'))), 'réglages : pseudo et état de la synchronisation');
    await page.locator('[data-push-row]').waitFor();
    const fit = await page.locator('.modal--settings').evaluate((d) => ({ scroll: d.scrollHeight - d.clientHeight, bottom: d.getBoundingClientRect().bottom, small: [...d.querySelectorAll('button')].filter((b) => b.offsetHeight < 44).map((b) => `${b.textContent.trim()} ${b.offsetHeight}`) }));
    check(fit.scroll <= 0 && fit.bottom <= 640, 'réglages complets : tout tient sur 360×640', fit);
    check(!fit.small.length, 'réglages : cibles d’au moins 44 px', fit.small);
    await noScrollX(page, 'réglages');
    await shot(page, 'reglages-360');
    await page.click1('[data-account]');
    check(await text(page, '.on-code') === '••••-••••', 'code secret masqué');
    await shot(page, 'compte-360');
    await page.click1('dialog [data-on="show"]');
    check(await text(page, '.on-code') === me.code, 'bouton Afficher');
    await noScrollX(page, 'mon compte');
    await page.click1('dialog [data-on="rename"]');
    await rival('Camille');
    await page.fill('[name="pseudo"]', 'Camille');
    await page.click1('dialog [type="submit"]');
    check(await until(async () => /déjà pris/.test(await text(page, '.on-error'))), 'changement refusé si le pseudo est pris');
    await page.fill('[name="pseudo"]', 'Après');
    await page.click1('dialog [type="submit"]');
    check(await until(async () => await text(page, '.modal--account h2') === 'Après'), 'nouveau pseudo affiché');
    await page.click1('dialog [data-on="close"]');
    check(/^Après/.test(await text(page, '[data-account] small')), 'réglages à jour');
    await page.click1('.modal--settings [data-close]');
    check((await api('scores.list', { level: A.id })).top.some((r) => r.pseudo === 'Après'), 'nouveau pseudo visible dans le classement');
    clean(page, 'mon compte');

    // Passer d'un compte à l'autre : rien n'est perdu.
    const other = await rival('Autre');
    await page.click1('[data-act="home-settings"]');
    await page.click1('[data-account]');
    await page.click1('dialog [data-on="login"]');
    await page.fill('[name="pseudo"]', 'Autre');
    await page.fill('[name="code"]', other.code);
    await shot(page, 'autre-compte-360');
    await page.click1('dialog [type="submit"]');
    check(await until(async () => await text(page, '.modal--account h2') === 'Autre'), 'autre compte : connecté');
    check((await get(page, 'alibi:progress'))[A.id].best === 44 && rows('users').find((u) => u.Pseudo === 'Autre').Progress.includes(A.id), 'autre compte : la progression suit');
    clean(page, 'autre compte');

    const dark = await device({ dark: true, seed: signedIn(me) });
    await dark.click1('[data-act="home-settings"]');
    await dark.locator('[data-push-row]').waitFor();
    await shot(dark, 'reglages-sombre');
    await dark.click1('[data-account]');
    await shot(dark, 'compte-sombre');
    clean(dark, 'mon compte (sombre)');
  },

  async inconnu() {
    // Le service ne connaît plus ce compte (base remise à zéro).
    const page = await device({ seed: { 'alibi:player': { id: 'abcdefghijkl', pseudo: 'Fantôme', anonymous: false, code: 'AAAA-AAAA' }, 'alibi:progress': { [A.id]: { done: true, best: 70 } } } });
    check(await until(async () => (await get(page, 'alibi:online'))?.refused === true), 'compte inconnu du service : repéré');
    await go(page, `#/jouer/${B.id}`);
    check(await asksPseudo(page), 'compte inconnu : on propose d’en créer un');
    await page.fill('[name="pseudo"]', 'Revenant');
    await page.click1('dialog [type="submit"]');
    await page.click1('dialog [data-on="done"]');
    check(await until(() => rows('scores').some((s) => s.Pseudo === 'Revenant' && s.Level === A.id)), 'nouveau compte : la progression est reversée');
    clean(page, 'compte inconnu');
  },

  async jour() {
    const page = await device({ seed: { ...signedIn(await rival('Matinal')), ...filled(daily, { seconds: 88 }) }, small: true });
    await rival('Vesper', { [`jour-${today}`]: [66] });
    await page.locator('[data-daily-rank]:not([hidden])').waitFor();
    await noScrollX(page, 'accueil');
    await shot(page, 'accueil-360');
    await page.click1('[data-daily-rank]');
    await page.locator('.rk-full .rk').first().waitFor();
    check((await boardRows(page, '.rk-full'))[0].name === 'Vesper', 'carte de l’accueil : classement du jour');
    await page.click1('.modal--ranking [data-close]');
    await begin(page, daily);
    await accuse(page, daily).catch(() => {});
    if (daily.twist) { console.log('      (enquête du jour à variante : fin de partie non jouée)'); return; }
    check(await rankState(page, 'ready') && rows('scores').some((s) => s.Pseudo === 'Matinal' && s.Level === `jour-${today}`), 'enquête du jour : classée sous jour-AAAA-MM-JJ');
    check(await text(page, '.rk-me') === 'Tu es 2e sur 2', 'enquête du jour : rang');
    await noScrollX(page, 'victoire du jour');
    await shot(page, 'victoire-360');
    await leave(page);
    await page.click1('.daily-play');
    await page.locator('.intro-replay').waitFor();
    check(true, 'enquête du jour déjà résolue : prévenu avant de rejouer');
    await shot(page, 'intro-rejouer-360');
    await startIntro(page);
    await page.click1('[data-act="settings"]');
    await page.click1('[data-pop="rank"]');
    await page.locator('.rk-full .rk').first().waitFor();
    check(true, 'classement accessible depuis le menu de la partie');
    clean(page, 'enquête du jour');
    const compact = await device({ dark: true, small: true, seed: { ...signedIn(await rival('Serré')), 'alibi:settings': { tutoSeen: true, sound: false, ambience: false, homeView: 'compact' } } });
    await compact.locator('[data-daily-rank]:not([hidden])').waitFor();
    await noScrollX(compact, 'accueil compact');
    await shot(compact, 'accueil-compact-360');
  },

  async coupe() {
    const page = await device({ url: '', seed: filled(A) });
    await page.waitForTimeout(300);
    await begin(page, A);
    await page.click1('[data-act="settings"]');
    check(!await has(page, '[data-pop="rank"]'), 'coupé : pas de bouton Classement');
    await page.keyboard.press('Escape');
    await accuse(page, A);
    check(!await has(page, '.win-rank'), 'coupé : victoire comme avant');
    await leave(page);
    await go(page, `#/jouer/${A.id}`);
    await gameOpen(page);
    check(!await has(page, '.intro-replay'), 'coupé : pas d’avertissement');
    await startIntro(page);
    await go(page, '#/');
    await page.click1('[data-act="home-settings"]');
    check(!await has(page, '[data-account]') && !await has(page, '[data-push-row]') && !await has(page, '[data-daily-rank]:not([hidden])'), 'coupé : réglages et accueil comme avant');
    check(calls.length === 0 && !await page.evaluate(() => Object.keys(localStorage).some((k) => /player|outbox|online|ranked/.test(k))), 'coupé : aucun appel, rien d’enregistré');
    clean(page, 'coupé');
  },

  async panne() {
    for (const m of ['500', 'html', 'started', 'dead', 'hang']) {
      mode = m;
      calls = [];
      const page = await device({ seed: filled(A, { seconds: 100, hints: 1 }) });
      const t = Date.now();
      await go(page, `#/jouer/${A.id}`);
      check(await gameOpen(page) && Date.now() - t < 5000, `panne ${m} : le niveau s’ouvre`);
      check(!await has(page, '[name="pseudo"]') && !await has(page, '.intro-replay'), `panne ${m} : aucune fenêtre de pseudo`);
      await startIntro(page);
      await accuse(page, A);
      check(await rankState(page, 'down') && /indisponible/.test(await text(page, '.win-rank')), `panne ${m} : « Classement indisponible pour l’instant »`);
      if (m === '500') await shot(page, 'victoire-panne');
      const box = await get(page, 'alibi:outbox');
      check(box.length === 1 && box[0].level === A.id && box[0].hints === 1 && box[0].seconds >= 100, `panne ${m} : score mis en file`, box);
      check((await get(page, 'alibi:progress'))[A.id].done, `panne ${m} : progression locale enregistrée`);
      clean(page, `panne ${m}`);
      if (m === '500') {
        await leave(page);
        await page.click1('[data-act="home-settings"]');
        check(await text(page, '[data-account] small') === 'Service indisponible pour l’instant', 'panne : la ligne « Mon compte » l’indique');
        await page.click1('[data-account]');
        await shot(page, 'compte-panne');
        mode = 'ok';
        await page.click1('dialog [data-on="retry"]');
        await page.locator('dialog [data-on="create"]').waitFor();
        await page.click1('dialog [data-on="create"]');
        await page.fill('[name="pseudo"]', 'Tenace');
        await page.click1('dialog [type="submit"]');
        await page.click1('dialog [data-on="done"]');
        check(await until(() => rows('scores').some((s) => s.Pseudo === 'Tenace' && s.Hints === 1 && s.Assisted === 1)), 'retour du service : score envoyé avec ses indices');
        check(await until(async () => (await get(page, 'alibi:outbox')).length === 0), 'file vidée');
      }
    }

    // Joueur qui a déjà un compte : panne pendant la partie, envoi au chargement suivant.
    mode = 'started';
    const page = await device({ seed: signedIn(await rival('Fidèle')) });
    await win(page, D, { seconds: 64 });
    check(await rankState(page, 'down'), 'avec un compte, en panne : le jeu continue');
    check((await get(page, 'alibi:outbox')).length === 1, 'avec un compte : score en file');
    await leave(page);
    await go(page, `#/jouer/${D.id}`);
    await page.locator('.intro-replay').waitFor();
    check(true, 'score en attente : rejouer prévient quand même');
    await startIntro(page);
    await go(page, '#/');
    mode = 'ok';
    await reload(page);
    check(await until(() => rows('scores').some((s) => s.Pseudo === 'Fidèle' && s.Level === D.id && s.Seconds >= 64)), 'chargement suivant : score envoyé');

    // Hors connexion, puis retour du réseau.
    await win(page, E, { seconds: 10 }).catch(() => {});
    await leave(page);
    await setLocal(page, filled(C, { seconds: 75 }));
    await begin(page, C);
    await page.context().setOffline(true);
    await accuse(page, C);
    check(await rankState(page, 'down'), 'hors connexion : le jeu continue');
    await page.context().setOffline(false);
    check(await until(() => rows('scores').some((s) => s.Pseudo === 'Fidèle' && s.Level === C.id)), 'retour du réseau : score envoyé sans recharger');
    clean(page, 'panne puis retour');
  },

  async injection() {
    const html = '<img src=x onerror="window.__xss=1"><b>Pirate</b>';
    const bad = await rival('Pirate', { [A.id]: [5], [`jour-${today}`]: [5] });
    for (const t of ['users', 'scores']) for (const r of rows(t)) if (r.PlayerId === bad.id) r.Pseudo = html;
    const page = await device({ seed: signedIn(await rival('Prudent')) });
    await win(page, A, { seconds: 30 });
    await rankState(page, 'ready');
    check((await boardRows(page)).some((r) => r.name === html), 'pseudo en HTML : affiché tel quel après une victoire');
    await page.click1('[data-rank-full]');
    await page.locator('.rk-full .rk').first().waitFor();
    await page.waitForTimeout(300);
    check((await boardRows(page, '.rk-full')).some((r) => r.name === html), 'pseudo en HTML : affiché tel quel au classement complet');
    await noScrollX(page, 'pseudo très long');
    await go(page, '#/');
    await setLocal(page, { 'alibi:player': { ...(await get(page, 'alibi:player')), pseudo: html } });
    await page.click1('[data-act="home-settings"]');
    await page.click1('[data-account]');
    await page.waitForTimeout(300);
    check(!await page.evaluate(() => window.__xss || document.querySelector('dialog img')), 'rien n’est exécuté, aucune balise créée');
    clean(page, 'injection');
  },

  async notifications() {
    // PushManager simulé : le vrai demande un service de notifications joignable.
    const simulate = (permission) => `(() => {
      let perm = ${JSON.stringify(permission === 'denied' ? 'default' : permission)};
      const endpoint = 'https://fcm.googleapis.com/fcm/send/essai-' + Math.random().toString(36).slice(2);
      const make = () => ({ endpoint, unsubscribe: async () => { localStorage.removeItem('test:sub'); return true; } });
      Object.defineProperty(Notification, 'permission', { get: () => perm, configurable: true });
      Notification.requestPermission = async () => (perm = ${JSON.stringify(permission === 'denied' ? 'denied' : 'granted')});
      PushManager.prototype.subscribe = async (o) => { window.__key = o; localStorage.setItem('test:sub', '1'); return make(); };
      PushManager.prototype.getSubscription = async () => (localStorage.getItem('test:sub') ? make() : null);
    })()`;
    const settings = async (page) => { await page.click1('[data-act="home-settings"]'); await page.locator('[data-account]').waitFor(); };
    const page = await device({ init: simulate('default'), seed: signedIn(await rival('Réveil')) });
    await settings(page);
    const sw = page.locator('[data-push-row="switch"]');
    await sw.waitFor();
    check(await sw.getAttribute('aria-checked') === 'false', 'rappel : désactivé au départ');
    await sw.tap();
    check(await until(async () => await sw.getAttribute('aria-checked') === 'true'), 'rappel : activé');
    const row = rows('push')[0];
    check(!!row && /essai-/.test(row.Endpoint) && row.Tz === await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), 'abonnement enregistré avec le fuseau', row);
    check(await page.evaluate(() => window.__key.userVisibleOnly && window.__key.applicationServerKey.length === 65), 'clé du service transmise au navigateur');
    await shot(page, 'rappel-actif');
    await sw.tap();
    check(await until(() => rows('push').length === 0) && await page.evaluate(() => localStorage.getItem('test:sub')) === null, 'désactivation : abonnement retiré des deux côtés');
    check(await sw.getAttribute('aria-checked') === 'false', 'rappel : désactivé');
    clean(page, 'notifications');

    const denied = await device({ init: simulate('denied') });
    await settings(denied);
    await denied.click1('[data-push-row="switch"]');
    check(await until(async () => /refusées/.test(await text(denied, '[data-push-row] small'))) && await denied.locator('[data-push-row]').getAttribute('aria-checked') === 'false', 'permission refusée : expliqué, sans activer');
    await shot(denied, 'rappel-refuse');
    clean(denied, 'permission refusée');

    const none = await device({ init: 'delete window.PushManager;' });
    await settings(none);
    await none.waitForTimeout(500);
    check(!await has(none, '[data-push-row]'), 'navigateur sans PushManager : pas de ligne');
    const iphone = await device({ init: 'delete window.PushManager;', options: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' } });
    await settings(iphone);
    await iphone.locator('[data-push-row="install"]').waitFor();
    check(/écran d’accueil/.test(await text(iphone, '[data-push-row]')), 'iPhone dans Safari : il faut d’abord ajouter le jeu à l’écran d’accueil');
    await shot(iphone, 'rappel-iphone');
    mode = 'nopush';
    const nokey = await device({ init: simulate('default') });
    await settings(nokey);
    await until(() => count('push.key') > 0);
    await nokey.waitForTimeout(500);
    check(!await has(nokey, '[data-push-row]'), 'service sans clé : pas de ligne');
    mode = 'ok';
  },

  async push() {
    // Le Chromium sans fenêtre des autres scénarios refuse toute notification : on prend le navigateur complet.
    const full = await chromium.launch({ channel: 'chromium' });
    try { await pushScenario(await device({ from: full })); } finally { await full.close(); }
  },
};

async function pushScenario(page) {
  await page.context().grantPermissions(['notifications'], { origin: new URL(base).origin });
  const cdp = await page.context().newCDPSession(page);
  const reg = new Promise((res) => { cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { const r = registrations.find((x) => x.scopeURL === base); if (r) res(r); }); });
  await cdp.send('ServiceWorker.enable');
  const { registrationId } = await reg;
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, icon: n.icon })));
  const deliver = () => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(base).origin, registrationId, data: '' });
  await deliver();
  check(await until(async () => (await shown()).length === 1), 'message reçu : notification affichée');
  const [n] = await shown();
  const title = dailyIndex.info[realToday]?.[0];
  check(n?.title === 'Alibi · Nouvelle enquête du jour' && (!title || n.body.includes(title)) && n.icon.endsWith('icons/icon-192.png'), 'titre, enquête du jour et icône', n);
  await deliver();
  await page.waitForTimeout(500);
  check((await shown()).length === 1, 'deuxième message : la notification est remplacée, pas empilée');
  const worker = page.context().serviceWorkers().find((w) => w.url() === `${base}sw.js`);
  // Un vrai geste sur la notification n'est pas simulable : on lève l'interdiction de mettre au premier plan.
  const click = () => worker.evaluate(async () => {
    WindowClient.prototype.focus = async function focus() { return this; };
    const [notification] = await self.registration.getNotifications();
    self.dispatchEvent(new NotificationEvent('notificationclick', { notification }));
  });
  await click();
  check(await until(() => new URL(page.url()).hash === '#/jour'), 'notification touchée : l’onglet ouvert va à l’enquête du jour');
  check(await until(async () => (await shown()).length === 0), 'notification refermée');
  clean(page, 'message push');
}

for (const [name, run] of Object.entries(tests)) {
  if (only && !only.includes(name)) continue;
  console.log(`\n— ${name}`);
  mode = 'ok';
  calls = [];
  for (const t of fake.tables.values()) t.clear();
  try { await run(); } catch (err) {
    check(false, `${name} interrompu`, err.message.split('\n').slice(0, 3).join(' '));
    const page = open.at(-1)?.pages().at(-1);
    if (shots && page) await page.screenshot({ path: join(shots, `echec-${name}.png`) }).catch(() => {});
  }
  while (open.length) await open.pop().close();
}
await browser.close();
for (const s of [service, relay, site]) { s.closeAllConnections(); s.close(); }
console.log(`\n${passed} contrôles OK, ${failed} en échec`);
process.exit(failed ? 1 : 0);
