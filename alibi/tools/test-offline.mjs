#!/usr/bin/env node
// Jouer sans réseau : copie du jeu sur l'appareil, mises à jour, réseau qui ne répond pas, installation.
// Usage : node alibi/tools/test-offline.mjs [--only <nom[,nom]>] [--shots <dossier>]
//   liste · horsligne · maj · interrompue · muet · melange · efface · installation
import http from 'node:http';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LEVELS } from '../js/levels.js';
import { prepare, solve, murdererOf } from '../js/engine.js';
import { startServer, API_TABLES } from '../n8n/run-local.mjs';
import { FakeNocodb } from '../n8n/fake-nocodb.mjs';
import { chromium, phoneContext, touch, cellSel } from './common.mjs';
import { createStaticServer } from './serve.mjs';
import { GAME_DIR, listFiles, precacheProblems, writePrecache } from './gen-precache.mjs';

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

/* ---------------- serveurs ---------------- */
// Service en ligne : l'émulateur local, jamais la production.
const service = await startServer({ port: 0, fake: new FakeNocodb(API_TABLES()), config: { allowLocalhost: true, maxSignupsPerHour: 1000 } });
const API = `http://127.0.0.1:${service.address().port}/webhook/alibi-api`;

const closers = [];
/** Site local qui note les demandes ; `hold(chemin)` rend le nombre de ms pendant lesquelles retenir la réponse. */
async function site(root) {
  const inner = createStaticServer(root);
  const s = { log: [], hold: () => 0 };
  const server = http.createServer((req, res) => {
    const path = req.url.replace(/^\/alibi\//, '') || './';
    s.log.push(path);
    const ms = s.hold(path);
    if (ms === Infinity) req.socket.destroy();
    else if (ms) setTimeout(() => inner.emit('request', req, res), ms).unref();
    else inner.emit('request', req, res);
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
  s.base = `http://localhost:${server.address().port}/alibi/`;
  s.count = (path) => s.log.filter((p) => p === path).length;
  closers.push(() => { server.closeAllConnections(); server.close(); });
  return s;
}
/** Copie temporaire du jeu, qu'on peut modifier et « publier ». */
async function copySite() {
  const root = mkdtempSync(join(tmpdir(), 'alibi-hors-ligne-'));
  const dir = join(root, 'alibi');
  cpSync(GAME_DIR, dir, { recursive: true, filter: (f) => !/[\\/]alibi[\\/](tools|n8n)([\\/]|$)/.test(f) });
  closers.push(() => rmSync(root, { recursive: true, force: true }));
  const s = await site(root);
  s.dir = dir;
  s.edit = (file, change) => writeFileSync(join(dir, file), change(readFileSync(join(dir, file), 'utf8')));
  return s;
}

/* ---------------- pilotage ---------------- */
const browser = await chromium.launch();
const open = [];
async function visit(s, { api = '', init = null, hash = '', ...options } = {}) {
  const context = await phoneContext(browser, { api, ...options });
  if (init) await context.addInitScript(init);
  open.push(context);
  const page = await context.newPage();
  page.errors = [];
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.setDefaultTimeout(20000);
  await page.goto(`${s.base}${hash}`);
  await home(page);
  return page;
}
const home = (page) => page.locator('.home').waitFor();
const reload = async (page) => { await page.reload(); await home(page); };
const until = async (fn, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => { setTimeout(r, 60); }); } return false; };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const ready = (page) => page.locator('[data-copy="ready"]').waitFor().then(() => true, () => false);
const clean = (page, label) => check(!page.errors.length, `${label} : aucune erreur dans la console`, page.errors.join(' | '));
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);
const shot = async (page, name) => { if (shots) { await wait(400); await page.screenshot({ path: join(shots, `${name}.png`) }); } };
/** Version complète gardée sur l'appareil : { nom du cache: nombre de fichiers }. */
const copies = (page) => page.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys())
  .filter((k) => k.startsWith('alibi-jeu-')).map(async (k) => [k, (await (await caches.open(k)).keys()).length]))));
/** Attend que la copie corresponde à la liste publiée (et que l'ancienne soit effacée). */
const upToDate = (page) => until(() => page.evaluate(async () => {
  const names = (await caches.keys()).filter((k) => k.startsWith('alibi-jeu-'));
  const kept = names.length === 1 && await (await caches.open(names[0])).match('precache.json');
  return !!kept && await kept.text() === await (await fetch('precache.json')).text();
}));
const noScrollX = async (page, label) => {
  const extra = await page.evaluate(() => Math.max(...[document.documentElement, ...document.querySelectorAll('dialog[open]')].map((e) => e.scrollWidth - e.clientWidth)));
  check(extra <= 0, `${label} : aucun défilement horizontal`, `${extra}px`);
};
const fontsReady = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')));
  return ['Fredoka', 'Nunito'].every((f) => loaded.has(f) && document.fonts.check(`600 16px ${f}`, 'Évidemment'));
});
async function playLevel(page, raw) {
  const level = prepare(raw);
  const solution = solve(level, { max: 1 })[0];
  await page.locator('.screen.game').waitFor();
  const intro = page.locator('dialog [data-go]');
  if (await intro.count()) { await intro.click(); await intro.waitFor({ state: 'detached' }); }
  for (const [id, pos] of Object.entries(solution)) {
    await page.locator(`[data-pick="${id}"]`).tap();
    await touch(page, cellSel(pos), 600);
    await page.locator(`[data-pick="${id}"].placed`).waitFor();
  }
  await page.locator('[data-tool="validate"]').tap();
  await page.locator(`dialog [data-s="${murdererOf(level, solution)}"]`).tap();
  await page.locator('dialog [data-w="home"]').waitFor();
  return page.evaluate((id) => !!JSON.parse(localStorage.getItem('alibi:progress') || '{}')[id]?.done, raw.id);
}

const dates = JSON.parse(readFileSync(join(GAME_DIR, 'daily/index.json'), 'utf8')).dates;
const titleOf = (date) => JSON.parse(readFileSync(join(GAME_DIR, `daily/${date}.json`), 'utf8')).title;
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = dates.includes(dayKey(new Date())) ? dayKey(new Date()) : dates[0];
const later = dates.at(-1);
const unseen = dates.filter((d) => d !== today).at(-2); // enquête que la page ne demande jamais d'elle-même

/* ---------------- scénarios ---------------- */
const tests = {
  async liste() {
    check(!precacheProblems().length, 'precache.json à jour', precacheProblems().join(' ; '));
    const files = Object.keys(listFiles());
    check(['./', 'js/main.js', 'js/editor.js', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'fonts/nunito-latin.woff2', `daily/${later}.json`].every((f) => files.includes(f))
      && !files.some((f) => /^(tools|n8n)\/|^sw\.js$/.test(f)), `la liste couvre tout le jeu (${files.length} fichiers), sans les outils`);
    const s = await copySite();
    s.edit('js/palette.js', (t) => `${t}\n`);
    check(/js\/palette\.js : a changé/.test(precacheProblems(s.dir).join()), 'un fichier modifié sans régénérer la liste est signalé');
  },

  async horsligne() {
    for (const dark of [false, true]) {
      const name = dark ? 'sombre' : 'clair';
      const s = await site();
      const page = await visit(s, { api: API, dark });
      check(await ready(page), `${name} : la première visite suffit, « prêt à jouer sans réseau »`);
      check(Object.values(await copies(page))[0] === Object.keys(listFiles()).length + 1, `${name} : tous les fichiers sont sur l’appareil`, await copies(page));
      if (dark) check(s.count('js/editor.js') === 1, `${name} : l’éditeur n’a été demandé que par la copie`, s.count('js/editor.js'));
      await page.context().setOffline(true);
      s.hold = () => Infinity; // et le serveur ne répond plus à personne
      const asked = s.log.length;
      if (today !== dayKey(new Date())) await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
      await reload(page);
      check(true, `${name} : hors ligne, l’accueil s’affiche après rechargement`);
      check(await fontsReady(page), `${name} : Fredoka et Nunito chargées`);
      check(await until(async () => (await page.locator('.daily-card h2').textContent()) === titleOf(today)), `${name} : carte de l’enquête du jour`);
      check(await ready(page), `${name} : l’accueil confirme que le jeu est prêt sans réseau`);
      await noScrollX(page, `${name}, accueil hors ligne`);
      await shot(page, `accueil-hors-ligne-${name}`);
      await page.locator('[data-copy="ready"]').scrollIntoViewIfNeeded();
      await shot(page, `accueil-hors-ligne-pied-${name}`);
      await go(page, `#/jour/${today}`);
      await page.locator('.topbar h1', { hasText: titleOf(today) }).waitFor();
      check(true, `${name} : enquête du jour (${today})`);
      await go(page, '#/editeur');
      await page.locator('[data-f="title"]').waitFor();
      check(true, `${name} : l’éditeur s’ouvre alors qu’il ne l’avait jamais été`);
      if (!dark) {
        const raw = LEVELS.find((l) => !l.twist && l.people.length === 5);
        await go(page, `#/jouer/${raw.id}`);
        check(await playLevel(page, raw), `${name} : un niveau joué jusqu’à la victoire`);
        await go(page, '#/');
        await home(page);
      }
      await page.clock.setFixedTime(new Date(`${later}T12:00:00`));
      await page.goto('about:blank');
      await page.goto(`${s.base}#/jour`);
      await page.locator('.topbar h1', { hasText: titleOf(later) }).waitFor();
      check(true, `${name} : enquête d’une date future, le ${later}`);
      // (la vérification de sw.js par le navigateur lui-même échappe à la coupure simulée ; elle échoue sur le serveur)
      const leaked = s.log.slice(asked).filter((p) => p !== 'sw.js');
      check(!leaked.length, `${name} : aucun fichier n’est venu du serveur`, leaked);
      clean(page, `${name}, hors ligne`);
    }
  },

  async maj() {
    const s = await copySite();
    const page = await visit(s);
    await ready(page);
    s.edit('js/main.js', (t) => t.replace('faite main.', 'faite main, version deux.'));
    s.edit(`daily/${unseen}.json`, (t) => t.replace(titleOf(unseen), 'Titre corrigé'));
    writePrecache(s.dir);
    s.log.length = 0;
    await reload(page);
    check(/version deux/.test(await page.locator('.home-foot').textContent()), 'mise à jour : le nouveau contenu est servi tout de suite');
    check(await until(() => s.count(`daily/${unseen}.json`) === 1) && await upToDate(page), 'mise à jour : la copie passe à la nouvelle version, l’ancienne est effacée', await copies(page));
    const idle = Object.keys(listFiles()).filter((f) => (f.startsWith('daily/') && ![`daily/${unseen}.json`, `daily/${today}.json`, 'daily/index.json'].includes(f)) || f === 'js/editor.js' || f === 'icons/icon-512.png');
    check(idle.length > 100 && idle.every((f) => !s.count(f)), `mise à jour : les ${idle.length} fichiers inchangés que la page n’utilise pas ne sont pas redemandés`, idle.filter((f) => s.count(f)));
    check(s.count('js/main.js') === 2 && s.count('js/game.js') === 1, 'mise à jour : fichier changé demandé par la page et par la copie, fichier inchangé par la page seule', { main: s.count('js/main.js'), game: s.count('js/game.js') });
    s.log.length = 0;
    await reload(page);
    await until(() => s.count('precache.json') === 1);
    await wait(500);
    check(s.count('js/main.js') === 1 && !s.count(`daily/${unseen}.json`), 'lancement suivant : rien à retélécharger');
    await page.context().setOffline(true);
    await reload(page);
    check(/version deux/.test(await page.locator('.home-foot').textContent()), 'hors ligne : c’est la nouvelle version');
    check(await page.evaluate(async (d) => (await (await fetch(`daily/${d}.json`)).json()).title, unseen) === 'Titre corrigé', 'hors ligne : enquête corrigée');
    clean(page, 'mise à jour');
  },

  async interrompue() {
    const s = await copySite();
    const page = await visit(s);
    await ready(page);
    const before = Object.keys(await copies(page))[0];
    s.edit('js/main.js', (t) => t.replace('faite main.', 'faite main, version deux.'));
    s.edit(`daily/${unseen}.json`, (t) => t.replace(titleOf(unseen), 'Titre corrigé')); // reçue avant l'éditeur
    s.edit('js/editor.js', (t) => `${t}\n// deux`);
    writePrecache(s.dir);
    s.hold = (p) => (p === 'js/editor.js' ? Infinity : 0); // la copie échoue en route
    s.log.length = 0;
    await reload(page);
    check(await until(() => s.count('js/editor.js') > 0 && s.count(`daily/${unseen}.json`) === 1), 'mise à jour interrompue en route');
    await wait(500);
    await page.context().setOffline(true);
    await reload(page);
    check(!/version deux/.test(await page.locator('.home-foot').textContent()), 'mise à jour interrompue : hors ligne, l’ancienne version est servie entière');
    check(await ready(page), 'mise à jour interrompue : le jeu reste prêt sans réseau');
    await page.context().setOffline(false);
    s.hold = () => 0;
    s.log.length = 0;
    await reload(page);
    check(await upToDate(page) && !Object.hasOwn(await copies(page), before), 'puis elle se termine');
    check(!s.count(`daily/${unseen}.json`), 'sans retélécharger ce qui était déjà reçu');

    // Publication en cours : la liste est neuve, un fichier ne l'est pas encore.
    s.edit('js/sound.js', (t) => `${t}\n// trois`);
    writePrecache(s.dir);
    s.edit('js/sound.js', (t) => t.replace('// trois', '// pas trois'));
    const kept = Object.keys(await copies(page));
    s.log.length = 0;
    await reload(page);
    await until(() => s.count('js/sound.js') === 2);
    await wait(500);
    await page.context().setOffline(true);
    await reload(page);
    check(await page.evaluate(async (k) => !!await (await caches.open(k)).match('precache.json'), kept[0]), 'fichier différent de la liste : l’ancienne copie est conservée');
  },

  async muet() {
    const s = await site();
    const page = await visit(s);
    await ready(page);
    s.hold = () => 15_000;
    s.log.length = 0;
    let t = Date.now();
    await reload(page);
    const first = Date.now() - t;
    check(first > 3500 && first < 8000, `réseau muet : l’accueil s’affiche depuis la copie en ${(first / 1000).toFixed(1)} s`);
    check(await until(async () => (await page.locator('.daily-card h2').textContent()) === titleOf(today) || today !== dayKey(new Date())), 'réseau muet : enquête du jour affichée');
    check(s.log.filter((p) => p.startsWith('js/')).length === 0 && s.count('precache.json') > 0, 'réseau muet : les modules n’attendent pas, la copie se rafraîchit en arrière-plan', s.log);
    t = Date.now();
    await reload(page);
    const second = Date.now() - t;
    check(second < 2500, `rechargement suivant : servi directement, en ${(second / 1000).toFixed(1)} s`);
    clean(page, 'réseau muet');
    s.hold = () => 0;
    s.log.length = 0;
    // Le réseau revient : une réponse retenue finit par arriver, le chargement suivant repart sur le réseau.
    await wait(13_000);
    await reload(page);
    check(s.count('js/main.js') === 1 && s.count('./') === 1, 'réseau revenu : tout est de nouveau demandé au réseau', { main: s.count('js/main.js'), page: s.count('./') });

    // Réseau lent mais vivant : on attend, sans jamais servir l'ancienne version.
    s.hold = () => 2000;
    s.log.length = 0;
    await reload(page);
    check(s.count('js/main.js') === 1 && s.count('js/levels.js') === 1, 'réseau lent (2 s par fichier) : toujours le réseau');
  },

  // Une nouvelle version vient d'être publiée et le réseau lâche en plein chargement.
  async melange() {
    const s = await copySite();
    const page = await visit(s);
    await ready(page);
    s.edit('js/palette.js', (t) => `${t}\nexport const NOUVEAU = 1;\n`);
    s.edit('js/main.js', (t) => `import { NOUVEAU } from './palette.js';\n${t}\nwindow.__nouveau = NOUVEAU;\n`);
    writePrecache(s.dir);
    s.hold = (p) => (['./', 'js/main.js'].includes(p) || p.endsWith('.css') ? 0 : 15_000);
    await page.reload();
    await home(page);
    check(await page.evaluate(() => window.__nouveau) === undefined, 'réseau perdu entre deux versions : la page se relance avec l’ancienne, entière');
    check(await page.evaluate(() => sessionStorage.getItem('alibi:relance')) === null, 'relance unique, prête à resservir');
  },

  // Le navigateur, ou l'autre jeu du site, a vidé le stockage.
  async efface() {
    const s = await site();
    const page = await visit(s);
    await ready(page);
    await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
    await reload(page);
    check(await ready(page), 'stockage vidé : la copie se refait au lancement suivant');
    await page.context().setOffline(true);
    await reload(page);
    check(true, 'puis le jeu s’ouvre hors ligne');
    clean(page, 'stockage vidé');
  },

  async installation() {
    const s = await site();
    const invite = `(() => { const send = () => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__asked = true; }; e.userChoice = Promise.resolve({ outcome: window.__answer || 'dismissed' }); window.dispatchEvent(e); window.__blocked = e.defaultPrevented; }; window.__invite = send; addEventListener('DOMContentLoaded', send); })()`;
    const small = async (page) => page.locator('.install button, dialog[open] button, .home-copy button').evaluateAll((els) => els.filter((e) => e.offsetHeight < 44 || e.offsetWidth < 44).map((e) => e.textContent.trim() || e.ariaLabel));
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

    const plain = await visit(s);
    check(await plain.locator('.install').count() === 0, 'navigateur sans invitation : rien n’est proposé');

    for (const dark of [false, true]) {
      const name = dark ? 'sombre' : 'clair';
      const page = await visit(s, { init: invite, dark });
      await page.locator('.install').waitFor();
      check(await page.evaluate(() => window.__blocked), `${name} : l’invitation du navigateur est retenue, le bandeau la remplace`);
      check(!(await small(page)).length, `${name} : boutons du bandeau d’au moins 44 px`, await small(page));
      await noScrollX(page, `${name}, bandeau`);
      await page.locator('.install').scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector('.install').scrollIntoView({ block: 'center' }));
      await shot(page, `bandeau-${name}`);
      await page.setViewportSize({ width: 320, height: 640 });
      await noScrollX(page, `${name}, bandeau sur 320 px`);

      const ios = await visit(s, { userAgent: iphone, dark, api: API });
      await ios.locator('.install [data-install="go"]').tap();
      await ios.locator('.modal--ios').waitFor();
      check(/Partager.*Sur l’écran d’accueil/s.test(await ios.locator('.modal--ios').innerText()), `${name}, iPhone : marche à suivre`);
      check(!(await small(ios)).length, `${name}, iPhone : boutons d’au moins 44 px`, await small(ios));
      await noScrollX(ios, `${name}, fenêtre iPhone`);
      await shot(ios, `iphone-${name}`);
      await ios.setViewportSize({ width: 320, height: 568 });
      check(await ios.locator('.modal--ios').evaluate((d) => d.getBoundingClientRect().bottom <= 568), `${name}, iPhone : la fenêtre tient sur 320×568`);
      await ios.locator('.modal--ios [data-close]').tap();
      check(await ios.locator('dialog').count() === 0, `${name}, iPhone : fenêtre refermée`);
      clean(ios, `${name}, iPhone`);
    }

    const page = await visit(s, { init: invite });
    await page.locator('.install [data-install="go"]').tap();
    check(await until(() => page.evaluate(() => window.__asked === true)), '« Installer Alibi » ouvre l’invitation du navigateur');
    await page.evaluate(() => { window.__answer = 'accepted'; window.__invite(); });
    check(await page.locator('.install').count() === 0 && await page.locator('.home-copy [data-install]').count() === 1, 'invitation refusée : plus de bandeau, un simple lien en bas de page');
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    check(await page.locator('[data-install]').count() === 0, 'jeu installé : plus rien à proposer');

    const closed = await visit(s, { init: invite });
    await closed.locator('[data-install="close"]').tap();
    await reload(closed);
    await closed.locator('.home-copy [data-install]').waitFor();
    check(await closed.locator('.install').count() === 0, 'bandeau refermé : le choix est retenu');
    await closed.locator('.home-copy [data-install]').scrollIntoViewIfNeeded();
    check(!(await small(closed)).length, 'lien du bas de page d’au moins 44 px', await small(closed));
    await shot(closed, 'pied-lien-installer');

    const app = await visit(s, { userAgent: iphone, init: 'Object.defineProperty(navigator, "standalone", { get: () => true });' });
    check(await app.locator('[data-install]').count() === 0, 'déjà ouvert comme application : rien n’est proposé');
    clean(page, 'installation');
  },
};

for (const [name, run] of Object.entries(tests)) {
  if (only && !only.includes(name)) continue;
  console.log(`\n— ${name}`);
  try { await run(); } catch (err) {
    check(false, `${name} interrompu`, err.message.split('\n').slice(0, 3).join(' '));
    const page = open.at(-1)?.pages().at(-1);
    if (page?.errors?.length) console.log(`      console : ${page.errors.join(' | ')}`);
  }
  while (open.length) await open.pop().close();
  while (closers.length) closers.pop()();
}
await browser.close();
service.closeAllConnections();
service.close();
console.log(`\n${passed} contrôles OK, ${failed} en échec`);
process.exit(failed ? 1 : 0);
