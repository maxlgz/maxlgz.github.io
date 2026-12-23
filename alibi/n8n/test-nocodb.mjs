// Parcours principaux contre la VRAIE base NocoDB, à travers l'émulateur de n8n (ou un vrai n8n avec API_URL).
//   NOCODB_TOKEN=… node test-nocodb.mjs            (ajouter NODE_USE_ENV_PROXY=1 derrière un proxy)
// Tout ce qui est créé porte « zz-test- » et est supprimé à la fin, même en cas d'échec.
import assert from 'node:assert/strict';
import { API_TABLES, startServer } from './run-local.mjs';

const token = process.env.NOCODB_TOKEN;
if (!token) { console.error('NOCODB_TOKEN manquant.'); process.exit(1); }
const NOCODB = 'https://nocodb.hwsagency.com';
const TABLES = API_TABLES();

const db = async (method, table, query = {}, body = undefined, path = '') => {
  const res = await fetch(`${NOCODB}/api/v2/tables/${TABLES[table]}/records${path}?${new URLSearchParams(query)}`, {
    method, headers: { 'xc-token': token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${method} ${table} : HTTP ${res.status}`);
  return res.json();
};

const server = process.env.API_URL ? null : await startServer({ port: 0, token });
const api = process.env.API_URL || `http://127.0.0.1:${server.address().port}/webhook/alibi-api`;
const players = [];
const call = async (action, params = {}, player = null) => {
  const res = await fetch(api, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8', Origin: 'https://maxlgz.github.io' },
    body: JSON.stringify({ action, ...params, ...(player && { auth: `${player.player.id}:${player.code}` }) }),
  });
  const json = await res.json();
  if (action === 'players.create' && json.ok) players.push(json.player.id);
  return json;
};

/** Lignes de test : préfixe zz-test-, ou joueur créé par ce lancement. */
async function testRows() {
  const found = { users: new Set(), scores: new Set(), push: new Set() };
  const collect = async (table, where) => { for (const r of (await db('GET', table, { where, limit: 1000, fields: 'Id' })).list) found[table].add(r.Id); };
  await collect('users', '(Pseudo,like,zz-test-%)');
  await collect('scores', '(Pseudo,like,zz-test-%)~or(Level,like,zz-test-%)');
  await collect('push', '(Endpoint,like,%zz-test-%)');
  for (const id of players) for (const table of Object.keys(found)) await collect(table, `(PlayerId,eq,${id})`);
  return found;
}

let cases = 0;
const check = async (name, run) => { await run(); cases++; console.log(`ok  ${name}`); };
const tag = Date.now().toString(36).slice(-6);
const level = `zz-test-${tag}`;
let failure = null;
try {
  const p = await call('players.create', { pseudo: `zz-test-${tag}É` });
  const anon = await call('players.create');
  await check('création, avec et sans pseudo', () => {
    assert.deepEqual([p.status, p.player.anonymous], [201, false]);
    assert.match(anon.player.pseudo, /^Anonyme\d{4,5}$/);
  });
  await check('doublon insensible aux accents et à la casse', async () => assert.equal((await call('players.create', { pseudo: `ZZ-TEST-${tag}e` })).error, 'pseudo_taken'));
  await check('créations simultanées', async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => call('players.create', { pseudo: `zz-test-${tag}s` })));
    assert.equal(all.filter((r) => r.ok).length, 1);
    assert.ok(all.every((r) => r.ok || r.error === 'pseudo_taken'), JSON.stringify(all));
  });
  await check('renommage d’un anonyme, copie du pseudo dans ses scores', async () => {
    assert.equal((await call('scores.submit', { level, seconds: 90, hints: 1, errors: 0 }, anon)).counted, true);
    const r = await call('me.rename', { pseudo: `zz-test-${tag}r` }, anon);
    assert.deepEqual(r.player, { id: anon.player.id, pseudo: `zz-test-${tag}r`, anonymous: false });
    assert.equal((await call('scores.list', { level })).top[0].pseudo, `zz-test-${tag}r`);
    assert.deepEqual((await call('me.get', {}, anon)).player, r.player);
  });
  await check('connexion, mauvais code, compteur d’échecs, verrou', async () => {
    const pseudo = p.player.pseudo;
    assert.equal((await call('login', { pseudo: pseudo.toUpperCase(), code: p.code })).player.id, p.player.id);
    for (let i = 0; i < 8; i++) assert.equal((await call('login', { pseudo, code: '2222-2222' })).error, 'bad_login');
    assert.equal((await call('login', { pseudo, code: p.code })).error, 'locked');
    assert.equal((await call('me.get', {}, { ...p, code: '2222-2222' })).error, 'unauthorized');
  });
  await check('synchronisation, fusion et relecture', async () => {
    await call('sync', { progress: { phare: { done: true, best: 90 }, constructor: { done: true } }, daily: { done: { '2026-12-01': { seconds: 80, at: 1764576000000, onTime: true } }, bestStreak: 2 } }, p);
    const r = await call('sync', { progress: { phare: { done: true, best: 60, bonus: true } }, daily: { done: {}, bestStreak: 1 } }, p);
    assert.deepEqual([r.progress, r.daily], [{ phare: { done: true, best: 60, bonus: true }, constructor: { done: true } }, { done: { '2026-12-01': { seconds: 80, at: 1764576000000, onTime: true } }, bestStreak: 2 }]);
  });
  await check('grosse progression (1 500 entrées)', async () => {
    const progress = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`niveau-numero-${i}`, { done: true, best: 100 + i }]));
    const parts = Object.entries(progress);
    await call('sync', { progress: Object.fromEntries(parts.slice(0, 800)) }, p);
    assert.equal(Object.keys((await call('sync', { progress: Object.fromEntries(parts.slice(800)) }, p)).progress).length, 1502);
  });
  await check('première partie seule classée, rang, total', async () => {
    const first = await call('scores.submit', { level, seconds: 100, hints: 0, errors: 2 }, p);
    assert.deepEqual([first.counted, first.rank, first.total], [true, 1, 2]);
    const again = await call('scores.submit', { level, seconds: 10, hints: 0, errors: 0 }, p);
    assert.deepEqual([again.counted, again.score, again.rank], [false, first.score, 1]);
    assert.deepEqual([(await call('scores.submit', { level, seconds: 5, hints: 0, errors: 0 }, anon)).rank], [2], 'avec indice : derrière');
  });
  await check('envois simultanés : une seule ligne', async () => {
    const other = `${level}-b`;
    const all = await Promise.all([21, 22, 23, 24].map((seconds) => call('scores.submit', { level: other, seconds, hints: 0, errors: 0 }, p)));
    assert.ok(all.every((r) => r.ok), JSON.stringify(all));
    assert.equal(all.filter((r) => r.counted).length, 1);
    assert.equal((await call('scores.list', { level: other })).total, 1);
  });
  await check('versement par lot, scores.mine, classement', async () => {
    const r = await call('scores.batch', { scores: [{ level, seconds: 3 }, { level: `${level}-c`, seconds: 33 }] }, p);
    assert.deepEqual([r.counted, r.skipped], [[`${level}-c`], [level]]);
    assert.deepEqual(Object.keys((await call('scores.mine', {}, p)).levels).sort(), [level, `${level}-b`, `${level}-c`]);
    const board = await call('scores.list', { level, limit: 1 }, anon);
    assert.deepEqual([board.top.length, board.total, board.me], [1, 2, { rank: 2, seconds: 90, hints: 1 }]);
  });
  await check('abonnement : création, mise à jour, suppression', async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/zz-test-${tag}`;
    const sub = (tz, player) => call('push.subscribe', { subscription: { endpoint }, tz }, player);
    assert.ok((await sub('Pacific/Kiritimati')).ok && (await sub('Europe/Paris', p)).ok);
    const { list } = await db('GET', 'push', { where: '(Endpoint,like,%zz-test-%)' });
    assert.deepEqual(list.map((r) => [r.Tz, r.PlayerId]), [['Europe/Paris', p.player.id]]);
    assert.equal((await call('push.unsubscribe', { endpoint })).removed, true);
  });
} catch (e) {
  failure = e;
} finally {
  for (const [table, ids] of Object.entries(await testRows())) {
    const rows = [...ids].map((Id) => ({ Id }));
    if (rows.length) await db('DELETE', table, {}, rows);
    console.log(`nettoyage ${table} : ${rows.length} ligne(s) supprimée(s)`);
  }
  const left = Object.values(await testRows()).reduce((n, ids) => n + ids.size, 0);
  for (const table of Object.keys(TABLES)) console.log(`${table} : ${(await db('GET', table, {}, undefined, '/count')).count} ligne(s) au total`);
  console.log(`lignes de test restantes : ${left}`);
  if (left) process.exitCode = 1;
  server?.close();
}
if (failure) { console.error(failure); process.exitCode = 1; } else console.log(`${cases} parcours réussis`);
