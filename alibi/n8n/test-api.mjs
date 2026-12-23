// Contrat du service, en mémoire, à travers l'émulateur de n8n et un vrai port HTTP.
//   node --test test-api.mjs
//   API_URL=http://localhost:5678/webhook/alibi-api node --test test-api.mjs     contre un n8n déjà lancé
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { FILES, LOGIC } from './build-workflow.mjs';
import { FakeNocodb } from './fake-nocodb.mjs';
import { buildWhere, checkPseudo, cleanDaily, cleanProgress, localTime, mergeDaily, mergeProgress, pseudoKey, pushOrigin, randomString, sha256, step } from './logic.mjs';
import { API_TABLES, createEngine, loadWorkflow, startServer } from './run-local.mjs';

const SITE = 'https://maxlgz.github.io';
const REMOTE = process.env.API_URL;

/* ---------------- outillage ---------------- */
let api = REMOTE;
let server;
let clock = 0; // décalage de l'horloge de l'émulateur
const fake = new FakeNocodb(API_TABLES());
before(async () => {
  if (REMOTE) return;
  server = await startServer({ port: 0, fake, now: () => Date.now() + clock, config: { maxSignupsPerHour: 100_000 } });
  api = `http://127.0.0.1:${server.address().port}/webhook/alibi-api`;
});
after(() => server?.close());

async function send(body, { origin = SITE, type = 'text/plain;charset=UTF-8', url = api } = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': type, ...(origin && { Origin: origin }) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const json = await res.json();
  assert.equal(json.ok, res.ok, JSON.stringify(json));
  assert.equal(json.status, res.status, 'statut répété dans le corps');
  if (!json.ok) assert.ok(json.message.length > 5, 'phrase pour le joueur');
  return { headers: res.headers, ...json };
}
const authOf = (p) => (p ? { auth: `${p.player.id}:${p.code}` } : {});
const call = (action, params = {}, player = null) => send({ action, ...params, ...authOf(player) });
const fails = (res, status, error) => assert.deepEqual([res.status, res.error], [status, error]);

const stamp = Date.now().toString(36).slice(-5);
let serial = 0;
const freshPseudo = () => `zz-t-${stamp}${(serial++).toString(36)}`;
const freshLevel = () => `zz-n-${stamp}${(serial++).toString(36)}`;
const create = async (pseudo = freshPseudo()) => {
  const res = await call('players.create', { pseudo });
  assert.equal(res.status, 201, JSON.stringify(res));
  return res;
};
const submit = (player, level, seconds, hints = 0, errors = 0) => call('scores.submit', { level, seconds, hints, errors }, player);
const list = (level, player, limit) => call('scores.list', { level, ...(limit !== undefined && { limit }) }, player);

/* ---------------- protocole ---------------- */
test('health, action inconnue, corps illisibles', async () => {
  const h = await send({ action: 'health' }, { origin: null });
  assert.ok(h.ok && h.version);
  for (const action of ['rien', 'constructor', '__proto__', '', null, 3]) fails(await call(action), 404, 'unknown_action');
  for (const body of ['{', '[]', 'null', '"x"', 'health']) fails(await send(body), 400, 'invalid_json');
  assert.ok(['invalid_json', 'unknown_action'].includes((await send('')).error)); // n8n change un corps vide en {}
  assert.ok((await send({ action: 'health' }, { type: 'application/json' })).ok, 'corps déjà analysé par n8n');
});

test('origines', async () => {
  const ok = await call('health');
  assert.equal(ok.headers.get('access-control-allow-origin'), SITE);
  assert.match(ok.headers.get('content-type'), /application\/json/);
  for (const origin of ['https://mechant.example', 'https://maxlgz.github.io.mechant.example', 'http://maxlgz.github.io', 'null', 'http://localhost:8000']) {
    const bad = await send({ action: 'health' }, { origin });
    fails(bad, 403, 'origin_refused');
    assert.notEqual(bad.headers.get('access-control-allow-origin'), origin);
  }
  fails(await send({ action: 'players.create' }, { origin: null }), 403, 'origin_refused');
  const err = await call('me.get');
  fails(err, 401, 'unauthorized');
  assert.equal(err.headers.get('access-control-allow-origin'), SITE, 'les erreurs restent lisibles par le jeu');
});

test('origine locale admise seulement sur réglage', () => {
  const config = { allowedOrigins: [SITE], allowLocalhost: true, pushHosts: [] };
  const ask = (origin, c = config) => step({ input: { body: { action: 'health' }, origin, config: c } }).respond;
  assert.deepEqual([ask('http://localhost:8000').status, ask('http://localhost:8000').origin], [200, 'http://localhost:8000']);
  assert.equal(ask('http://127.0.0.1:1').status, 200);
  assert.equal(ask('http://localhost.evil.fr').status, 403);
  assert.equal(ask('http://localhost:8000', { ...config, allowLocalhost: false }).status, 403);
});

test('corps trop gros', async () => {
  fails(await call('players.create', { pseudo: 'x'.repeat(70_000) }), 413, 'body_too_large');
  fails(await call('players.create', { pseudo: 'é'.repeat(40_000) }), 413, 'body_too_large');
});

/* ---------------- comptes ---------------- */
test('création avec pseudo, puis me.get', async () => {
  const pseudo = freshPseudo();
  const p = await create(`  ${pseudo} `);
  assert.match(p.player.id, /^[a-z0-9]{12}$/);
  assert.deepEqual(p.player, { id: p.player.id, pseudo, anonymous: false });
  assert.match(p.code, /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  assert.deepEqual((await call('me.get', {}, p)).player, p.player);
  assert.deepEqual((await call('me.get', {}, { ...p, code: p.code.toLowerCase().replace('-', '') })).player, p.player);
  fails(await call('me.get', {}, { ...p, code: 'AAAA-AAAA' }), 401, 'unauthorized');
  for (const auth of ['', 'x', 'a)~or(Id,gt,0:AAAA-AAAA', { id: 1 }, null]) fails(await call('me.get', { auth }), 401, 'unauthorized');
});

test('création anonyme', async () => {
  const a = await call('players.create');
  const b = await call('players.create', { pseudo: '' });
  for (const p of [a, b]) {
    assert.equal(p.status, 201);
    assert.match(p.player.pseudo, /^Anonyme[1-9]\d{3,4}$/);
    assert.equal(p.player.anonymous, true);
  }
  assert.notEqual(a.player.pseudo, b.player.pseudo);
  assert.notEqual(a.code, b.code);
  assert.equal((await call('login', { pseudo: a.player.pseudo, code: a.code })).player.id, a.player.id);
});

test('pseudos refusés', async () => {
  const bad = ['ab', 'x'.repeat(17), 'a,b,c', 'a(b)c', 'x~or', 'a"bc', '<b>x</b>', 'été\n1', '...', 'Иван', 'а1b', 42, ['abc'], '😀😀😀',
    'Anonyme12', 'anonyme', 'ANÔNYME', 'an0nyme7', 'A.nonyme', 'admin', 'Âdmin', 'alibi', 'Modérateur', 'admin42', '4dmin',
    'connard', 'C0nn4rd', 'gros con', 'Enculé', 'FUCK you', 'f.u.c.k', 'pute', 'p-u-t-e', 'pute69'];
  for (const pseudo of bad) fails(await call('players.create', { pseudo }), 400, 'pseudo_invalid');
  for (const ok of ['Député', 'Hercule', 'Constance', 'Habite', 'Conan', 'Éloïse', 'Jean-Luc 2', 'Mr. X_1', 'Bjørn', 'Zoé']) checkPseudo(ok); // pas d'excès de zèle
});

test('toute lettre latine acceptée donne une clé utilisable dans un filtre', () => {
  for (let cp = 0; cp < 0x30000; cp++) {
    if (cp >= 0xd800 && cp < 0xe000) continue;
    let r;
    try { r = checkPseudo(`zz${String.fromCodePoint(cp)}zz`); } catch { continue; }
    buildWhere([['PseudoKey', 'eq', r.key]]);
  }
});

test('doublons insensibles à la casse et aux accents', async () => {
  const s = freshPseudo();
  await create(`${s}éa`);
  for (const pseudo of [`${s}éa`, `${s}EA`, `${s}ÊÀ`.toUpperCase(), `${s}e\u0301a`]) fails(await call('players.create', { pseudo }), 409, 'pseudo_taken');
  assert.equal(pseudoKey('Éa  Œuf'), 'ea oeuf');
});

test('créations simultanées du même pseudo : un seul gagnant', async () => {
  const pseudo = freshPseudo();
  const all = await Promise.all(Array.from({ length: 8 }, () => call('players.create', { pseudo })));
  assert.deepEqual(all.map((r) => r.status).sort(), [201, ...Array(7).fill(409)]);
});

test('renommage', async () => {
  const p = await call('players.create');
  const other = await create();
  const level = freshLevel();
  await submit(p, level, 50);
  fails(await call('me.rename', { pseudo: other.player.pseudo.toUpperCase() }, p), 409, 'pseudo_taken');
  fails(await call('me.rename', { pseudo: 'admin' }, p), 400, 'pseudo_invalid');
  fails(await call('me.rename', {}, p), 400, 'pseudo_invalid');
  fails(await call('me.rename', { pseudo: 'abc' }), 401, 'unauthorized');
  const pseudo = freshPseudo();
  assert.deepEqual((await call('me.rename', { pseudo }, p)).player, { id: p.player.id, pseudo, anonymous: false });
  assert.equal((await list(level, p)).top[0].pseudo, pseudo);
  assert.equal((await call('me.rename', { pseudo: pseudo.toUpperCase() }, p)).status, 200, 'changer sa propre casse');
  assert.equal((await call('me.get', {}, p)).player.pseudo, pseudo.toUpperCase());
});

test('connexion sur un autre appareil', async () => {
  const p = await create();
  for (const code of [p.code, p.code.replace('-', ''), p.code.toLowerCase()]) {
    const r = await call('login', { pseudo: p.player.pseudo.toUpperCase(), code });
    assert.deepEqual([r.status, r.player, r.code], [200, p.player, p.code]);
  }
  const wrong = await call('login', { pseudo: p.player.pseudo, code: '2222-2222' });
  const unknown = await call('login', { pseudo: 'zz-inconnu', code: '2222-2222' });
  const injected = await call('login', { pseudo: 'a)~or(Id,gt,0', code: '2222-2222' });
  for (const r of [wrong, unknown, injected, await call('login')]) fails(r, 401, 'bad_login');
  assert.equal(wrong.message, unknown.message);
});

test('verrouillage après 8 échecs, puis expiration', async () => {
  const p = await create();
  const attempt = (code) => call('login', { pseudo: p.player.pseudo, code });
  for (let i = 0; i < 7; i++) fails(await attempt('2222-2222'), 401, 'bad_login');
  assert.equal((await attempt(p.code)).status, 200, 'un succès avant le huitième échec');
  for (let i = 0; i < 8; i++) fails(await attempt(i ? '2222-2222' : 'x'), 401, 'bad_login'); // compteur reparti de zéro
  const locked = await attempt(p.code);
  fails(locked, 423, 'locked');
  assert.ok(locked.retryAfter > 850 && locked.retryAfter <= 900);
  assert.equal((await call('me.get', {}, p)).status, 200, 'un appareil déjà connecté n’est pas gêné');
  if (REMOTE) return;
  clock = 14 * 60_000;
  fails(await attempt(p.code), 423, 'locked');
  clock = 15 * 60_000 + 1000;
  assert.equal((await attempt(p.code)).status, 200);
  clock = 0;
});

test('plafond général de créations par heure', async () => {
  const base = new FakeNocodb(API_TABLES());
  let shift = 0;
  const small = await startServer({ port: 0, fake: base, now: () => Date.now() + shift, config: { maxSignupsPerHour: 3 } });
  const url = `http://127.0.0.1:${small.address().port}/webhook/alibi-api`;
  for (let i = 0; i < 3; i++) assert.equal((await send({ action: 'players.create' }, { url })).status, 201);
  const refused = await send({ action: 'players.create' }, { url });
  fails(refused, 429, 'rate_limited');
  assert.ok(refused.retryAfter > 3500 && refused.retryAfter <= 3600);
  shift = 3_601_000;
  assert.equal((await send({ action: 'players.create' }, { url })).status, 201);
  small.close();
});

test('sans aléa fourni par n8n : aucun compte créé', () => {
  const input = { body: { action: 'players.create' }, origin: SITE, now: 0, config: { allowedOrigins: [SITE], maxSignupsPerHour: 9 } };
  for (const entropy of [undefined, '', 'court']) assert.equal(step({ input: { ...input, entropy } }).respond.status, 502);
});

/* ---------------- progression ---------------- */
const A = {
  progress: { phare: { done: true, best: 90 }, dojo: { done: true, best: 40, bonus: true }, 'perso-abc1': { done: true, best: 12 } },
  daily: { done: { '2026-12-01': { seconds: 80, at: 1764576000000, onTime: true }, '2026-12-02': { seconds: 70, at: 1764700000000, onTime: false } }, bestStreak: 2 },
};
const B = {
  progress: { phare: { done: true, best: 60, bonus: true }, dojo: { done: true, best: 55 }, constructor: { done: true, best: 9 } },
  daily: { done: { '2026-12-01': { seconds: 60, at: 1764586000000, onTime: false }, '2026-12-03': { seconds: 30, at: '2026-12-03T10:00:00.000Z', onTime: true } }, bestStreak: 5 },
};
const MERGED = {
  progress: { phare: { done: true, best: 60, bonus: true }, dojo: { done: true, best: 40, bonus: true }, 'perso-abc1': { done: true, best: 12 }, constructor: { done: true, best: 9 } },
  daily: {
    done: {
      '2026-12-01': { seconds: 60, at: 1764576000000, onTime: true },
      '2026-12-02': { seconds: 70, at: 1764700000000, onTime: false },
      '2026-12-03': { seconds: 30, at: '2026-12-03T10:00:00.000Z', onTime: true },
    },
    bestStreak: 5,
  },
};
const pick = ({ progress, daily }) => ({ progress, daily });

test('synchronisation : rien de perdu, commutative, idempotente', async () => {
  const [p, q] = [await create(), await create()];
  assert.deepEqual(pick(await call('sync', A, p)), A);
  const r = await call('sync', B, p);
  assert.deepEqual(pick(r), MERGED);
  assert.ok(Math.abs(Date.parse(r.updatedAt) - Date.now()) < 60_000);
  await call('sync', B, q);
  assert.deepEqual(pick(await call('sync', A, q)), MERGED);
  assert.deepEqual(pick(await call('sync', MERGED, p)), MERGED);
  assert.deepEqual(pick(await call('sync', {}, p)), MERGED, 'un appareil vide n’efface rien');
  fails(await call('sync', A), 401, 'unauthorized');
});

test('synchronisation : entrées malformées', async () => {
  const p = await create();
  const r = await call('sync', {
    progress: { ok: { done: true, best: 12.4, autre: 'x' }, sans: { done: true, best: null }, 'MAJ~(': { done: true }, vide: {}, nul: null, txt: 'x', neg: { done: true, best: -5 }, inf: { done: 'oui', best: 1e99 } },
    daily: { done: { '2026-02-30': { seconds: 5 }, demain: { seconds: 5 }, '2026-02-28': { seconds: 'x', at: 'hier', onTime: 1 }, '2026-03-01': [] }, bestStreak: -4 },
  }, p);
  assert.deepEqual(pick(r), {
    progress: { ok: { done: true, best: 12 }, sans: { done: true }, neg: { done: true }, inf: { best: 10_000_000 } },
    daily: { done: { '2026-02-28': { onTime: false } }, bestStreak: 0 },
  });
  for (const body of [{ progress: [], daily: 'x' }, { progress: 3, daily: { done: [] } }]) assert.equal((await call('sync', body, p)).status, 200);
});

test('synchronisation : plafond d’entrées refusé sans perte', async () => {
  const many = (from, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${from + i}`, { done: true }]));
  const p = await create();
  assert.equal((await call('sync', { progress: many(1000, 1900) }, p)).status, 200);
  fails(await call('sync', { progress: many(5000, 200) }, p), 413, 'progress_too_large');
  assert.equal(Object.keys((await call('sync', {}, p)).progress).length, 1900);
});

test('fusion : propriétés sur 500 tirages', () => {
  let seed = 42;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  const maybe = (v) => (rnd(4) ? v : undefined);
  const make = () => ({
    p: cleanProgress(Object.fromEntries(Array.from({ length: rnd(6) }, () => [`n${rnd(6)}`, { done: maybe(true), best: maybe(1 + rnd(9)), bonus: maybe(true) }]))),
    d: cleanDaily({ bestStreak: rnd(9), done: Object.fromEntries(Array.from({ length: rnd(5) }, () => [`2026-01-0${1 + rnd(5)}`,
      { seconds: maybe(1 + rnd(9)), at: maybe(rnd(2) ? 1.767e12 + rnd(3) : new Date(1.767e12 + rnd(3)).toISOString()), onTime: !rnd(2) }])) }),
  });
  const merge = (x, y) => ({ p: mergeProgress(x.p, y.p), d: mergeDaily(x.d, y.d) });
  const norm = (x) => JSON.parse(JSON.stringify(x));
  for (let i = 0; i < 500; i++) {
    const [a, b, c] = [make(), make(), make()];
    const ab = merge(a, b);
    assert.deepEqual(norm(ab), norm(merge(b, a)));
    assert.deepEqual(norm(merge(ab, b)), norm(ab));
    assert.deepEqual(norm(merge(ab, c)), norm(merge(a, merge(b, c))));
    for (const x of [a, b]) {
      for (const [k, e] of Object.entries(x.p)) assert.ok((!e.done || ab.p[k].done) && (!e.bonus || ab.p[k].bonus) && (!e.best || ab.p[k].best <= e.best));
      for (const k of Object.keys(x.d.done)) assert.ok(ab.d.done[k]);
    }
  }
});

/* ---------------- classement ---------------- */
test('seule la première partie compte', async () => {
  const p = await create();
  const level = freshLevel();
  const first = await submit(p, level, 100, 2, 1);
  assert.deepEqual([first.status, first.counted, first.rank, first.total], [200, true, 1, 1]);
  assert.deepEqual({ ...first.score, at: 0 }, { seconds: 100, hints: 2, errors: 1, at: 0 });
  assert.ok(Date.parse(first.score.at));
  for (const [seconds, hints] of [[50, 2], [100, 0], [10, 0], [500, 9]]) { // plus rapide, sans indice, les deux, pire
    const again = await submit(p, level, seconds, hints);
    assert.deepEqual([again.status, again.counted, again.score, again.rank, again.total], [200, false, first.score, 1, 1]);
  }
  assert.ok(!('best' in first) && !('improved' in first));
});

test('envois simultanés : une seule ligne, un seul compté', async () => {
  const p = await create();
  const level = freshLevel();
  await submit(await create(), level, 5);
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => submit(p, level, 20 + i)));
  assert.equal(all.filter((r) => r.counted).length, 1);
  const kept = all.find((r) => r.counted);
  assert.deepEqual([kept.rank, kept.total], [2, 2], 'les doublons passagers ne faussent pas le rang');
  const board = await list(level, p);
  assert.equal(board.total, 2);
  assert.equal(board.me.seconds, kept.score.seconds);
});

test('scores : bornes et niveaux refusés', async () => {
  const p = await create();
  const level = freshLevel();
  for (const bad of ['perso-abc', 'test', 'Phare', 'a,b', 'x)~or(Id,gt,0', 'a~b', 'é', '', 'x'.repeat(41), null, 12, undefined]) {
    fails(await submit(p, bad, 50), 400, 'level_invalid');
    fails(await list(bad), 400, 'level_invalid');
  }
  for (const s of [2, 0, -5, 86_401, 5.5, '50', null]) fails(await submit(p, level, s), 400, 'score_invalid');
  for (const h of [-1, 1.5, 1000, '0', null]) {
    fails(await submit(p, level, 50, h), 400, 'score_invalid');
    fails(await submit(p, level, 50, 0, h), 400, 'score_invalid');
  }
  fails(await submit(null, level, 50), 401, 'unauthorized');
  fails(await submit({ ...p, code: '2222-2222' }, level, 50), 401, 'unauthorized');
  assert.equal((await submit(p, level, 3)).counted, true);
  assert.equal((await submit(p, freshLevel(), 86_400)).counted, true);
});

test('versement par lot et scores.mine', async () => {
  const p = await create();
  const [a, b, c] = [freshLevel(), freshLevel(), freshLevel()];
  await submit(p, a, 100, 1);
  const r = await call('scores.batch', { scores: [
    { level: a, seconds: 10 }, { level: b, seconds: 30 }, { level: b, seconds: 20 }, { level: c, seconds: 40 }, { level: 'perso-x', seconds: 40 }, { level: 'x', seconds: 1 }, null] }, p);
  assert.deepEqual([r.status, r.counted, r.skipped, r.rejected], [200, [b, c], [a], [4, 5, 6]]);
  const again = await call('scores.batch', { scores: [{ level: b, seconds: 5 }] }, p);
  assert.deepEqual([again.counted, again.skipped], [[], [b]]);
  const mine = await call('scores.mine', {}, p);
  assert.deepEqual(Object.fromEntries(Object.entries(mine.levels).map(([k, v]) => [k, [v.seconds, v.hints, Boolean(Date.parse(v.at))]])),
    { [a]: [100, 1, true], [b]: [20, 0, true], [c]: [40, 0, true] });
  assert.deepEqual((await call('scores.mine', {}, await create())).levels, {});
  fails(await call('scores.mine'), 401, 'unauthorized');
  fails(await call('scores.batch', { scores: Array(101).fill({ level: a, seconds: 10 }) }, p), 400, 'score_invalid');
  fails(await call('scores.batch', { scores: 'x' }, p), 400, 'score_invalid');
  fails(await call('scores.batch', { scores: [] }), 401, 'unauthorized');
  assert.deepEqual((await call('scores.batch', { scores: [] }, p)).counted, []);
  const level = freshLevel();
  const lots = await Promise.all(Array.from({ length: 4 }, () => call('scores.batch', { scores: [{ level, seconds: 9 }] }, p)));
  assert.equal(lots.flatMap((x) => x.counted).length, 1, 'lots simultanés');
  assert.equal((await list(level)).total, 1);
  const full = await call('scores.batch', { scores: Array.from({ length: 100 }, (_, i) => ({ level: `${level}-${i}`, seconds: 9 })) }, p);
  assert.equal(full.counted.length, 100);
});

test('classement : ordre, ex æquo, joueur hors du top, limit', async () => {
  const level = freshLevel();
  const names = {};
  const players = {};
  for (const [n, s, h] of [['lent', 300, 0], ['aide', 10, 1], ['tot', 50, 0], ['tard', 50, 0], ['vite', 20, 0], ['aide2', 9, 3]]) {
    players[n] = await create();
    names[players[n].player.pseudo] = n;
    assert.equal((await submit(players[n], level, s, h)).counted, true);
    await new Promise((r) => { setTimeout(r, 3); });
  }
  const order = ['vite', 'tot', 'tard', 'lent', 'aide2', 'aide'];
  const all = await list(level, players.tard, 50);
  assert.deepEqual(all.top.map((t) => names[t.pseudo]), order);
  assert.deepEqual(all.top.map((t) => t.rank), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(all.top.map((t) => t.me), order.map((n) => n === 'tard'));
  assert.deepEqual([all.level, all.total, all.me], [level, 6, { rank: 3, seconds: 50, hints: 0 }]);
  assert.deepEqual(Object.keys(all.top[0]).sort(), ['hints', 'me', 'pseudo', 'rank', 'seconds'], 'aucun identifiant de joueur exposé');
  for (const [i, n] of order.entries()) assert.equal((await submit(players[n], level, 5)).rank, i + 1, `rang de ${n}`);
  const top2 = await list(level, players.aide, 2);
  assert.deepEqual([top2.top.length, top2.total, top2.me], [2, 6, { rank: 6, seconds: 10, hints: 1 }]);
  const anon = await list(level);
  assert.equal(anon.me, null);
  assert.ok(anon.top.every((t) => t.me === false));
  const impostor = await list(level, { ...players.aide, code: '2222-2222' });
  assert.ok(impostor.me === null && impostor.top.every((t) => !t.me));
  assert.equal((await list(level, await create())).me, null);
  for (const [limit, n] of [[0, 1], [-3, 1], [999, 6], ['abc', 6], [1, 1]]) assert.equal((await list(level, null, limit)).top.length, n);
  const empty = await list(freshLevel());
  assert.deepEqual([empty.total, empty.top, empty.me], [0, [], null]);
});

test('classement : rang d’un joueur au-delà des 50 premiers', async () => {
  const level = freshLevel();
  const ps = [];
  for (let i = 0; i < 55; i++) ps.push(await create());
  for (const [i, p] of ps.entries()) await submit(p, level, 10 + i);
  const r = await list(level, ps[53], 50);
  assert.deepEqual([r.top.length, r.total, r.me], [50, 55, { rank: 54, seconds: 63, hints: 0 }]);
});

/* ---------------- logique pure ---------------- */
test('SHA-256 et tirages', () => {
  for (let i = 0; i < 300; i++) {
    const text = 'aé€😀'.repeat(i % 9) + 'x'.repeat(i);
    assert.equal(sha256(text), createHash('sha256').update(text).digest('hex'));
  }
  assert.equal(randomString('e', 'a', 'xyz', 40), randomString('e', 'a', 'xyz', 40));
  assert.notEqual(randomString('e', 'a', 'xyz', 40), randomString('e', 'b', 'xyz', 40));
  const seen = {};
  for (let i = 0; i < 4000; i++) for (const c of randomString(`e${i}`, 'code', '0123456789', 5)) seen[c] = (seen[c] || 0) + 1;
  for (const n of Object.values(seen)) assert.ok(n > 1800 && n < 2200, 'répartition régulière');
});

test('les filtres refusent toute valeur suspecte', () => {
  assert.equal(buildWhere([['Level', 'eq', 'phare'], ['Seconds', 'lt', 5]]), '(Level,eq,phare)~and(Seconds,lt,5)');
  for (const v of ['a,b', 'a)', '(a', 'a~or', 'a"b', "a'b", 'a\nb', '%', '', 'x'.repeat(65), null, undefined, {}, 1.5, NaN]) assert.throws(() => buildWhere([['Level', 'eq', v]]), /refusé/);
  assert.throws(() => buildWhere([['Level,eq,x)', 'eq', 'a']]), /refusé/);
  assert.throws(() => buildWhere([['Level', 'like', 'a']]), /refusé/);
});

test('NocoDB en panne, réponse inattendue ou filtre ignoré : erreur « unavailable »', () => {
  const input = { body: { action: 'scores.list', level: 'phare' }, origin: SITE, now: 0, config: { allowedOrigins: [SITE] } };
  const { state } = step({ input });
  for (const bad of [{ status: 0 }, { status: 500, body: {} }, { status: 401, body: {} }, { status: 200, body: 'x' }, { status: 200, body: { list: [{ Level: 'autre' }], pageInfo: {} } }, undefined]) {
    const { respond } = step(state, [bad]);
    assert.deepEqual([respond.status, respond.body.error], [502, 'unavailable']);
  }
});

/* ---------------- notifications ---------------- */
const FCM = 'https://fcm.googleapis.com/fcm/send/';
const subscribe = (endpoint, tz = 'Europe/Paris', player = null) => call('push.subscribe', { tz, subscription: { endpoint, keys: { p256dh: 'x', auth: 'y' } } }, player);
const pushRows = () => [...fake.tables.get(API_TABLES().push).values()];

test('abonnements : création, mise à jour, suppression, refus', async () => {
  assert.equal((await call('push.key')).publicKey, null);
  const p = await create();
  const endpoint = `${FCM}${stamp}`;
  assert.equal((await subscribe(endpoint)).status, 200);
  assert.equal((await subscribe(endpoint, 'Asia/Tokyo', p)).status, 200);
  assert.equal((await subscribe(endpoint, 'America/Lima')).status, 200);
  if (!REMOTE) {
    const [row, ...none] = pushRows();
    assert.deepEqual([row.Endpoint, row.Tz, row.PlayerId, none.length], [endpoint, 'America/Lima', p.player.id, 0]);
  }
  assert.equal((await call('push.unsubscribe', { endpoint })).removed, true);
  assert.equal((await call('push.unsubscribe', { endpoint })).removed, false);
  for (const bad of ['ftp://x.y/z', 'pas une url', 'http://fcm.googleapis.com/x', FCM + 'x'.repeat(1000), 'https://u:p@fcm.googleapis.com/x', 'https://exemple.test/x', '', null, 5]) fails(await subscribe(bad), 400, 'push_invalid');
  for (const subscription of [undefined, null, 'x']) fails(await call('push.subscribe', { subscription, tz: 'UTC' }), 400, 'push_invalid');
  for (const tz of ['Mars/Phobos', '', null, 'Europe/Paris)', '+02:00']) fails(await subscribe(endpoint, tz), 400, 'tz_invalid');
  fails(await call('push.unsubscribe'), 400, 'push_invalid');
});

test('adresses de push admises', () => {
  const { pushHosts } = new Function(loadWorkflow('./alibi-push.workflow.json').nodes.find((n) => n.name === 'Config').parameters.jsCode)()[0].json;
  const origin = (e) => pushOrigin({ pushHosts }, e);
  assert.equal(origin('https://FCM.googleapis.com/fcm/send/a:b'), 'https://fcm.googleapis.com');
  for (const ok of ['https://jmt17.google.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-par02p.notify.windows.com/w/?token=a%2b', 'https://web.push.apple.com/a']) assert.ok(origin(ok), ok);
  for (const ko of ['http://127.0.0.1:80/a', 'https://10.0.0.1/a', 'https://localhost/a', 'https://evilgoogle.com/a', 'https://google.com.evil.fr/a', 'https://fcm.googleapis.com:8443/a', 'https://evil.fr/\\@google.com/', 'https://google.com']) assert.equal(origin(ko), null, ko);
});

test('tâche horaire : signature VAPID, fuseaux, LastSent, 410, échecs répétés, plafond', async () => {
  const pushes = [];
  const pushServer = createServer((req, res) => {
    let size = 0;
    req.on('data', (d) => { size += d.length; }).on('end', () => {
      pushes.push({ path: req.url, headers: req.headers, size, method: req.method });
      res.writeHead(Number(/^\/(\d+)\//.exec(req.url)[1])).end();
    });
  });
  await new Promise((r) => { pushServer.listen(0, '127.0.0.1', r); });
  const origin = `http://127.0.0.1:${pushServer.address().port}`;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
  const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')}\n-----END PRIVATE KEY-----`;

  const base = new FakeNocodb(API_TABLES());
  const table = base.tables.get(API_TABLES().push);
  const add = (path, Tz) => base.handle({ method: 'POST', url: `/api/v2/tables/${API_TABLES().push}/records`, body: [{ Endpoint: origin + path, EndpointHash: path, Tz, LastSent: '', Fails: 0 }] });
  const row = (path) => [...table.values()].find((r) => r.Endpoint === origin + path);
  let now;
  const engine = (config) => createEngine(loadWorkflow('./alibi-push.workflow.json'), { fake: base, jwtKey: pem, now: () => now, config: { pushHosts: [origin], vapidPublicKey: publicKey, ...config } });
  const at = async (iso, execute = engine()) => {
    now = Date.parse(iso);
    const n = pushes.length;
    await execute('Toutes les heures', [{ json: {} }]);
    return pushes.slice(n).map((p) => p.path.slice(5)).sort();
  };

  assert.deepEqual(await at('2026-01-10T07:00:00Z'), [], 'aucun abonné');
  add('/201/paris', 'Europe/Paris');
  add('/201/tokyo', 'Asia/Tokyo');
  add('/500/ko', 'Europe/Paris');
  add('/403/cle', 'Europe/Paris');
  add('/410/parti', 'Europe/Paris');
  add('/404/parti2', 'Europe/Paris');
  assert.deepEqual(await at('2026-01-10T07:00:00Z', engine({ vapidPublicKey: '' })), [], 'pas de clé publique : rien n’est envoyé');
  assert.deepEqual(await at('2026-01-10T06:00:00Z'), []);
  assert.deepEqual(await at('2026-01-10T07:00:00Z'), ['cle', 'ko', 'paris', 'parti', 'parti2']); // hiver : UTC+1
  assert.ok(!row('/410/parti') && !row('/404/parti2'));
  assert.deepEqual([row('/201/paris').LastSent, row('/201/paris').Fails, row('/500/ko').Fails, row('/403/cle').Fails], ['2026-01-10', 0, 1, 0]);

  const { headers, size, method } = pushes.find((p) => p.path === '/201/paris');
  assert.deepEqual([method, size, headers['content-length'], headers.urgency, headers.ttl, headers['content-encoding']], ['POST', 0, '0', 'normal', '43200', undefined]);
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(headers.authorization);
  assert.equal(m[4], publicKey);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(m[3], 'base64url'), Buffer.from(`${m[1]}.${m[2]}`)), 'signature ES256');
  const claims = JSON.parse(Buffer.from(m[2], 'base64url'));
  assert.deepEqual([claims.aud, claims.sub, claims.exp], [origin, 'https://maxlgz.github.io/alibi/', now / 1000 + 43_200]);

  assert.deepEqual(await at('2026-01-10T07:59:00Z'), [], 'pas deux rappels le même jour');
  assert.deepEqual(await at('2026-01-10T23:00:00Z'), ['tokyo']);
  assert.equal(row('/201/tokyo').LastSent, '2026-01-11');
  for (const d of [10, 11, 12]) assert.deepEqual(await at(`2026-07-${d}T06:30:00Z`), ['cle', 'ko', 'paris']); // été : UTC+2
  assert.equal(row('/500/ko').Fails, 4);
  await at('2026-07-13T06:00:00Z');
  assert.ok(!row('/500/ko'), 'supprimé au cinquième échec');
  assert.ok(row('/403/cle'), 'clé VAPID refusée : abonnement gardé');
  assert.deepEqual(localTime(Date.parse('2026-01-10T00:30:00Z'), 'UTC'), { day: '2026-01-10', hour: 0 });

  table.clear();
  for (let i = 0; i < 5; i++) add(`/201/m${i}`, 'UTC');
  const sent = [];
  for (let i = 0; i < 4; i++) sent.push((await at('2026-01-10T08:00:00Z', engine({ maxPushPerRun: 2 }))).length);
  assert.deepEqual(sent, [2, 2, 1, 0]);
  pushServer.close();
});

/* ---------------- workflows générés ---------------- */
test('workflows : à jour, cohérents, sans secret', () => {
  for (const [file, build] of Object.entries(FILES)) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    const flow = JSON.parse(text);
    assert.deepEqual(flow, JSON.parse(JSON.stringify(build())), `${file} : relancer build-workflow.mjs`);
    const names = flow.nodes.map((n) => n.name);
    assert.equal(new Set(names).size, names.length);
    assert.equal(new Set(flow.nodes.map((n) => n.id)).size, names.length);
    const targets = new Set();
    for (const [from, { main }] of Object.entries(flow.connections)) {
      assert.ok(names.includes(from), from);
      for (const link of main.flat()) { assert.ok(names.includes(link.node), link.node); targets.add(link.node); }
    }
    for (const n of flow.nodes) {
      const root = /webhook$|scheduleTrigger|stickyNote/.test(n.type) && n.type !== 'n8n-nodes-base.respondToWebhook';
      assert.equal(targets.has(n.name), !root, `${n.name} relié`);
      assert.equal(n.credentials, undefined, 'aucun identifiant dans le fichier');
      for (const [, ref] of JSON.stringify(n.parameters).matchAll(/\$\('([^']+)'\)/g)) assert.ok(names.includes(ref), `${n.name} cite ${ref}`);
      if (n.parameters.jsCode && n.name !== 'Config') assert.ok(n.parameters.jsCode.startsWith(LOGIC), `${n.name} : copie exacte de logic.mjs`);
    }
    assert.equal(flow.settings.saveDataSuccessExecution, 'none');
    assert.doesNotMatch(text, /xc-token|proxy-injected|PRIVATE KEY|"password"/i);
  }
  assert.equal(LOGIC, readFileSync(new URL('./logic.mjs', import.meta.url), 'utf8').replace(/^export /gm, ''));
  assert.doesNotMatch(LOGIC.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''), /\b(require|process|fetch|crypto|Buffer|TextEncoder|structuredClone|import|globalThis|setTimeout|URL|atob|btoa)\b|Math\.random/);
});
