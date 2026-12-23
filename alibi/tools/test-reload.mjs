#!/usr/bin/env node
// Rafraîchir la page ne doit rien faire perdre : scénarios de rechargement sur téléphone tactile.
// Usage : node alibi/tools/test-reload.mjs [--base <url>] [--only <a|b|c|d|e|f|g>]
//   a rechargement immédiat · b quelques secondes après · c fenêtre ouverte · d variantes
//   e niveau perso et #/test · f enquête guidée · g confirmation, défilement, éditeur
import { LEVELS } from '../js/levels.js';
import { prepare, solve, murdererOf, liarOf, weaponOf, canPlace } from '../js/engine.js';
import { GUIDE_LEVEL } from '../js/guide-level.js';
import { chromium, DEFAULT_BASE, ensureServer, phoneContext, touch, cellSel } from './common.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const base = (opt('--base') || DEFAULT_BASE).replace(/\/?$/, '/');
const only = opt('--only')?.split(',');

let passed = 0;
let failed = 0;
function check(ok, label, detail = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${label}${ok || !detail ? '' : ` — ${detail}`}`);
}
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), label, `avant ${JSON.stringify(a)} / après ${JSON.stringify(b)}`);

const byId = (id) => LEVELS.find((l) => l.id === id);
function facts(raw) {
  const level = prepare(raw);
  const sol = solve(level, { max: 1 })[0];
  const used = new Set(Object.values(sol).map((p) => p.join()));
  const free = [];
  for (let r = 0; r < level.roomMap.length; r++) {
    for (let c = 0; c < level.roomMap[r].length; c++) if (canPlace(level, r, c) && !used.has(`${r},${c}`)) free.push([r, c]);
  }
  return { level, sol, ids: Object.keys(sol), free };
}

/* ---------------- pilotage ---------------- */
async function open(context, hash) {
  const page = await context.newPage();
  page.dialogs = [];
  page.errors = [];
  page.on('dialog', (d) => { page.dialogs.push(d.type()); d.accept().catch(() => {}); });
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.setDefaultTimeout(8000);
  await page.goto(`${base}${hash}`);
  return page;
}
const gameReady = (page) => page.locator('.screen.game').waitFor({ timeout: 20000 });
async function closeIntro(page) {
  const go = page.locator('dialog [data-go]');
  if (await go.count()) { await go.click(); await go.waitFor({ state: 'detached' }); }
}
async function reload(page) {
  await page.reload();
  await gameReady(page);
}
const pick = (page, id) => page.locator(`[data-pick="${id}"]`).tap();
async function place(page, id, pos) {
  await pick(page, id);
  await touch(page, cellSel(pos), 600);
  await page.locator(`[data-pick="${id}"].placed`).waitFor();
}
async function solveBoard(page, sol) { for (const [id, pos] of Object.entries(sol)) await place(page, id, pos); }
async function cross(page, pos) {
  await page.locator('[data-tool="cross"]').tap();
  await touch(page, cellSel(pos));
  await page.locator('[data-tool="cross"]').tap();
}

/** Ce que le joueur voit : poses, notes, croix, chrono, indices, personnage sélectionné. */
const seen = (page) => page.evaluate(() => {
  const at = (el) => { const c = el.closest('.cell'); return `${c.dataset.r},${c.dataset.c}`; };
  return {
    poses: [...document.querySelectorAll('.card .placed-tag')].filter((e) => e.textContent).map((e) => `${e.closest('.card').dataset.card} ${e.textContent}`),
    notes: [...document.querySelectorAll('.board .note')].map((e) => `${at(e)}:${e.textContent}`),
    croix: [...document.querySelectorAll('.board .mark-x.manual')].map(at),
    indices: document.querySelector('[data-tool="hint"] .count').textContent,
    selection: document.querySelector('[data-pick][aria-pressed="true"]')?.dataset.pick || null,
    fautives: [...document.querySelectorAll('.card.wrong')].map((e) => e.dataset.card),
  };
});
const clock = async (page) => (await page.locator('.timer').textContent()).split(':').reduce((t, x) => t * 60 + Number(x), 0);
const stored = (page, key, session = false) => page.evaluate(([k, s]) => JSON.parse((s ? sessionStorage : localStorage).getItem(k) || 'null'), [key, session]);

/** Prépare une partie entamée : une pose, une note, une croix, un indice, un autre personnage choisi. */
async function begin(page, f) {
  const [p1, p2, p3] = f.ids;
  await place(page, p1, f.sol[p1]);
  await pick(page, p2);
  await touch(page, cellSel(f.free[0]));
  await cross(page, f.free[1]);
  await page.locator('[data-tool="hint"]').tap();
  await page.locator('.help-panel [data-help="close"]').tap();
  await pick(page, p3);
}

async function compareReload(page, label, { wait = 0 } = {}) {
  if (wait) await page.waitForTimeout(wait);
  const before = await seen(page);
  const t0 = await clock(page);
  const start = Date.now();
  await page.reload({ waitUntil: 'commit' });
  const delay = Date.now() - start;
  await gameReady(page);
  const after = await seen(page);
  const t1 = await clock(page);
  same(before, after, `${label} : poses, notes, croix, indices, sélection restaurés (rechargement parti en ${delay} ms)`);
  check(t1 >= t0 - 1 && t1 <= t0 + 2, `${label} : chrono repris à la seconde près`, `avant ${t0}s, après ${t1}s`);
  check(/Partie reprise/.test(await page.locator('.status').textContent()), `${label} : bulle « Partie reprise »`);
}

/* ---------------- scénarios ---------------- */
const peniche = facts(byId('peniche'));
const scenarios = {
  async a(context) {
    const page = await open(context, '#/jouer/peniche');
    await gameReady(page);
    await closeIntro(page);
    await begin(page, peniche);
    // Sans aucun évènement de fermeture (onglet tué par Android) : tout doit déjà être écrit.
    const s = await stored(page, 'alibi:save:peniche');
    check(s && Object.keys(s.placements).length === 1 && Object.keys(s.notes).length === 1 && Object.keys(s.crosses).length === 1 && s.hints === 1,
      'a. poses, notes, croix, indices écrits avant tout rechargement', JSON.stringify(s));
    check(s?.selected === peniche.ids[2], 'a. sélection écrite dès le changement de personnage', `enregistré « ${s?.selected} », choisi « ${peniche.ids[2]} »`);
    await compareReload(page, 'a. aussitôt');
    // Les pistes déjà vues restent connues : le bouton « Indice » passe à la suivante, sans repartir de la première.
    const seenHints = (await stored(page, 'alibi:save:peniche')).hintSeen;
    await reload(page);
    await page.locator('[data-tool="hint"]').tap();
    same(`Piste ${seenHints.length + 1}`, await page.locator('.help-kicker').textContent(), 'a. la série de pistes reprend où elle en était');
    check(!page.errors.length, 'a. aucune erreur console', page.errors.join(' | '));
  },

  async b(context) {
    const page = await open(context, '#/jouer/peniche');
    await gameReady(page);
    await closeIntro(page);
    await begin(page, peniche);
    await compareReload(page, 'b. après 6 s', { wait: 6300 });
    // « Annuler » fonctionne toujours après la reprise.
    await page.locator('[data-tool="undo"]').tap();
    same([], (await seen(page)).croix, 'b. l’historique « Annuler » est repris');
  },

  async c(context) {
    const page = await open(context, '#/jouer/peniche');
    await gameReady(page);
    await closeIntro(page);
    // Fenêtre de légende ouverte.
    await begin(page, peniche);
    await page.locator('[data-act="legend"]').tap();
    await compareReload(page, 'c. légende ouverte');
    // Panneau d'aide ouvert.
    await page.locator('[data-tool="hint"]').tap();
    await compareReload(page, 'c. panneau d’aide ouvert');
    // Validation ratée : les fiches fautives et le compteur d'erreurs restent.
    const { ids, sol, free } = peniche;
    await solveBoard(page, sol);
    const elsewhere = free.find((p) => p[0] !== sol[ids[0]][0]);
    await place(page, ids[0], elsewhere);
    await page.locator('[data-tool="validate"]').tap();
    const errors = (await stored(page, 'alibi:save:peniche')).errors;
    await compareReload(page, 'c. après une validation ratée');
    same(errors, (await stored(page, 'alibi:save:peniche')).errors, `c. compteur d’erreurs conservé (${errors})`);
    // Fenêtre « Qui est le coupable ? » avec une mauvaise réponse.
    await place(page, ids[0], sol[ids[0]]);
    await page.locator('[data-tool="validate"]').tap();
    const murderer = murdererOf(peniche.level, sol);
    const bad = peniche.level.people.find((p) => !p.victim && p.id !== murderer).id;
    await page.locator(`dialog [data-s="${bad}"]`).tap();
    const t0 = await clock(page);
    const e0 = (await stored(page, 'alibi:save:peniche')).errors;
    await reload(page);
    check(await page.locator(`dialog [data-s="${murderer}"]`).count() === 1, 'c. accusation : la fenêtre du coupable revient');
    check(await page.locator(`dialog [data-s="${bad}"]:disabled`).count() === 1, 'c. accusation : la mauvaise réponse reste écartée');
    check((await stored(page, 'alibi:save:peniche'))?.errors === e0, 'c. accusation : erreurs conservées');
    check(Math.abs((await clock(page)) - t0) <= 1, 'c. accusation : chrono conservé');
    await page.locator('dialog [data-back]').tap();
    await reload(page);
    check(await page.locator('dialog').count() === 0, 'c. après « Revenir au plan », pas de fenêtre au rechargement');
    // Fenêtre de victoire : la partie est terminée, on repart d'un dossier neuf, progression gardée.
    await page.locator('[data-tool="validate"]').tap();
    await page.locator(`dialog [data-s="${murderer}"]`).tap();
    await page.locator('dialog [data-w="home"]').waitFor();
    const n = page.dialogs.length;
    await reload(page);
    check(page.dialogs.length === n, 'c. pas de confirmation sur l’écran de victoire');
    check((await stored(page, 'alibi:progress'))?.peniche?.done === true && (await stored(page, 'alibi:save:peniche'))?.placements?.[ids[0]] === undefined,
      'c. après victoire : progression gardée, plus de partie en cours');
    check(!page.errors.length, 'c. aucune erreur console', page.errors.join(' | '));
  },

  async d(context) {
    // Témoin menteur.
    const saloon = facts(byId('saloon'));
    let page = await open(context, '#/jouer/saloon');
    await gameReady(page);
    await closeIntro(page);
    await begin(page, saloon);
    await compareReload(page, 'd. témoin menteur');
    await closeIntro(page);
    await solveBoard(page, saloon.sol);
    await page.locator('[data-tool="validate"]').tap();
    await page.locator(`dialog [data-s="${murdererOf(saloon.level, saloon.sol)}"]`).tap();
    await reload(page);
    const liar = liarOf(saloon.level, saloon.sol);
    check(await page.locator(`dialog [data-l="${liar}"]`).count() === 1, 'd. « Et qui mentait ? » revient après rechargement');
    await page.locator(`dialog [data-l="${liar}"]`).tap();
    await page.locator('dialog [data-w="home"]').waitFor();
    check(!page.errors.length, 'd. saloon : aucune erreur console', page.errors.join(' | '));
    await page.close();

    // Arme du crime.
    const cuisine = facts(byId('cuisine'));
    page = await open(context, '#/jouer/cuisine');
    await gameReady(page);
    await closeIntro(page);
    await solveBoard(page, cuisine.sol);
    await page.locator('[data-tool="validate"]').tap();
    await page.locator(`dialog [data-s="${murdererOf(cuisine.level, cuisine.sol)}"]`).tap();
    await page.locator('[data-help="skip"]').waitFor();
    await reload(page);
    check(await page.locator('[data-help="skip"]').count() === 1, 'd. l’étape de l’arme revient après rechargement');
    const answer = weaponOf(cuisine.level, cuisine.sol);
    const wrongObj = cuisine.level.objects.find((o, i) => i !== answer);
    await touch(page, cellSel([wrongObj.r, wrongObj.c]));
    await page.locator('.help-panel[data-kind="weapon-miss"]').waitFor();
    await reload(page);
    check(await page.locator('.help-panel[data-kind="weapon-miss"]').count() === 1, 'd. réponse à l’arme conservée (pas de second essai)');
    await page.locator('[data-help="finish"]').tap();
    await page.locator('dialog [data-w="home"]').waitFor();
    check(!page.errors.length, 'd. cuisine : aucune erreur console', page.errors.join(' | '));
  },

  async e(context) {
    const custom = { ...byId('peniche'), id: 'perso-essai', title: 'Essai perso' };
    let page = await open(context, '#/');
    await page.locator('.home').waitFor({ timeout: 20000 });
    await page.evaluate((l) => { localStorage.setItem('alibi:custom', JSON.stringify([l])); location.hash = '#/jouer/perso-essai'; }, custom);
    await gameReady(page);
    await closeIntro(page);
    await begin(page, peniche);
    await compareReload(page, 'e. niveau perso');

    await page.evaluate((l) => { sessionStorage.setItem('alibi:test', JSON.stringify(l)); location.hash = '#/test'; }, custom);
    await page.locator('[data-act="exit"][aria-label="Retour à l’éditeur"]').waitFor();
    await closeIntro(page);
    same([], (await seen(page)).poses, 'e. #/test ne reprend pas la partie du niveau perso');
    await begin(page, peniche);
    await compareReload(page, 'e. #/test');

    // Un nouveau « Tester » depuis l'éditeur repart d'un plan vide.
    await page.locator('[data-act="exit"]').tap();
    await page.locator('[data-top="test"]').tap();
    await gameReady(page);
    await closeIntro(page);
    same([], (await seen(page)).poses, 'e. nouveau « Tester » : plan vide');
    check(!page.errors.length, 'e. aucune erreur console', page.errors.join(' | '));
  },

  async f(context) {
    const page = await open(context, '#/guide');
    await gameReady(page);
    const F = solve(prepare(GUIDE_LEVEL), { max: 1 })[0].F;
    await page.getByRole('button', { name: 'C’est parti !' }).tap();
    await page.locator('[data-card="F"]').tap(); // la bulle du guide peut masquer le jeton
    await page.getByRole('button', { name: 'Je le vois' }).tap();
    await touch(page, cellSel(F), 600);
    await page.locator('[data-pick="F"].placed').waitFor();
    const n = page.dialogs.length;
    await reload(page);
    check(page.dialogs.length === n + 1 && page.dialogs.at(-1) === 'beforeunload', 'f. enquête guidée : confirmation demandée avant de recharger');
    console.log(`      (info) après rechargement confirmé, le guide repart du début : ${(await seen(page)).poses.length} pose conservée (voulu : la leçon n’est pas sauvegardée)`);
    check(!page.errors.length, 'f. aucune erreur console', page.errors.join(' | '));
  },

  async g(context) {
    let page = await open(context, '#/jouer/peniche');
    await gameReady(page);
    await closeIntro(page);
    const css = await page.evaluate(() => [getComputedStyle(document.documentElement).overscrollBehaviorY, getComputedStyle(document.body).overflowX]);
    same(['contain', 'clip'], css, 'g. overscroll-behavior-y: contain sur la racine, overflow-x: clip conservé');

    const reloadAsks = async () => { const n = page.dialogs.length; await reload(page); await closeIntro(page); return page.dialogs.length > n && page.dialogs.at(-1) === 'beforeunload'; };
    await pick(page, peniche.ids[0]); // un geste, mais plan vide
    check(!(await reloadAsks()), 'g. plan vide : pas de confirmation');
    await pick(page, peniche.ids[0]);
    await touch(page, cellSel(peniche.free[0]));
    check(await reloadAsks(), 'g. une note : confirmation au rechargement');
    await touch(page, cellSel(peniche.free[0]));
    check(!(await reloadAsks()), 'g. note retirée : plus de confirmation');
    await cross(page, peniche.free[1]);
    check(await reloadAsks(), 'g. une croix : confirmation au rechargement');
    await place(page, peniche.ids[0], peniche.sol[peniche.ids[0]]);

    // Fermeture de l'onglet avec beforeunload.
    let n = page.dialogs.length;
    const closed = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    await closed;
    check(page.dialogs.length === n + 1 && page.dialogs.at(-1) === 'beforeunload', 'g. partie en cours : confirmation à la fermeture');

    // Navigation interne : jamais de confirmation.
    page = await open(context, '#/jouer/peniche');
    await gameReady(page);
    await pick(page, peniche.ids[1]);
    await touch(page, cellSel(peniche.free[0]));
    await page.locator('[data-act="exit"]').tap();
    await page.locator('.home').waitFor();
    await page.goBack();
    await gameReady(page);
    await page.evaluate(() => { location.hash = '#/jouer/refuge'; });
    await page.locator('.topbar h1', { hasText: 'Le refuge' }).waitFor();
    check(page.dialogs.length === 0, 'g. navigation interne (accueil, retour, autre niveau) : aucune confirmation');
    await page.evaluate(() => { location.hash = '#/'; });
    await page.locator('.home').waitFor();
    await page.reload();
    await page.locator('.home').waitFor({ timeout: 20000 });
    check(page.dialogs.length === 0, 'g. accueil : pas de confirmation au rechargement');

    // Éditeur.
    await page.evaluate(() => { location.hash = '#/editeur'; });
    await page.locator('[data-f="title"]').waitFor();
    await page.locator('.ed-h1').tap();
    await page.reload();
    await page.locator('[data-f="title"]').waitFor({ timeout: 20000 });
    check(page.dialogs.length === 0, 'g. éditeur sans modification : pas de confirmation');
    await page.locator('[data-f="title"]').tap();
    await page.locator('[data-f="title"]').fill('Brouillon');
    await page.reload();
    await page.locator('[data-f="title"]').waitFor({ timeout: 20000 });
    check(page.dialogs.length === 1 && page.dialogs[0] === 'beforeunload', 'g. éditeur modifié : confirmation au rechargement', `${page.dialogs}`);
    await page.locator('[data-f="title"]').fill('Brouillon 2');
    await page.locator('[data-top="save"]').tap();
    const anyway = page.locator('.ed-dialog button[value="yes"]');
    if (await anyway.count()) await anyway.tap();
    await page.locator('.ed-toast', { hasText: 'enregistré' }).waitFor();
    n = page.dialogs.length;
    await page.reload();
    await page.locator('[data-f="title"]').waitFor({ timeout: 20000 });
    check(page.dialogs.length === n, 'g. éditeur enregistré : pas de confirmation');
    check(!page.errors.length, 'g. aucune erreur console', page.errors.join(' | '));
  },
};

const stop = await ensureServer(base);
const browser = await chromium.launch();
for (const [name, run] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) continue;
  const context = await phoneContext(browser);
  try { await run(context); }
  catch (err) { check(false, `${name}. scénario interrompu`, err.message.split('\n').slice(0, 12).join(' ')); }
  await context.close();
}
await browser.close();
stop();
console.log(`\n${passed} contrôles OK, ${failed} en échec — ${base}`);
process.exit(failed ? 1 : 0);
