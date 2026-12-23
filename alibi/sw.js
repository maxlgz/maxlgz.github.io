// Alibi — service worker limité à /alibi/.
// 1. Réseau en marche : ne jamais servir une version périmée. Chaque fichier du jeu est redemandé au
//    réseau en contournant le cache HTTP du navigateur (Safari garde volontiers les modules JS).
// 2. Hors ligne : tout le jeu est gardé sur l'appareil, d'après la liste precache.json
//    (tools/gen-precache.mjs). Une nouvelle version est rangée à part, puis prend la place de
//    l'ancienne d'un seul coup : jamais de mélange si la mise à jour est interrompue.

const SCOPE = self.registration.scope;
const LIST = 'precache.json';
const GAME = 'alibi-jeu-'; // + empreinte de la liste : une version complète du jeu (la liste y est écrite en dernier)
const RESCUE = 'alibi-secours-v1'; // fichiers vus au passage, tant qu'aucune version complète n'est là
const PATIENCE = 4000; // silence du réseau au-delà duquel on sert le fichier gardé
const FALLBACK = 30_000; // ensuite, on sert directement les fichiers gardés pendant ce temps
const DOWNLOAD_MAX = 60_000;
const WORKERS = 4;

const at = (path) => new URL(path, SCOPE).href;

self.addEventListener('install', () => {
  self.skipWaiting();
  update(); // sans attendre : la page ne doit pas patienter ; interrompu, il reprendra à la demande de la page
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('alibi-') && k !== RESCUE && !k.startsWith(GAME)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (req.method === 'POST') event.respondWith(relay(req));
    return;
  }
  if (req.method !== 'GET') return;
  event.respondWith(fresh(req, url, (job) => event.waitUntil(job)));
});

self.addEventListener('message', (event) => {
  if (event.data === 'alibi:cache') event.waitUntil(update());
  // La page n'a pas démarré. Si des fichiers gardés viennent d'être servis, ils étaient sans doute mêlés
  // à une version plus récente : on relance la page avec les seuls fichiers gardés, qui vont ensemble.
  if (event.data === 'alibi:panne' && performance.now() - fallbackAt < FALLBACK) {
    keepToCache();
    event.source.postMessage({ type: 'alibi:relance' });
  }
});

// Service en ligne (seul destinataire de POST vers un autre site). Le navigateur écrit une erreur dans la
// console de la page pour toute réponse 4xx/5xx ou panne réseau, même prévue (« pseudo déjà pris ») :
// on rend donc toujours un 200, avec le texte reçu ou vide. js/online.js ne lit que le corps.
async function relay(req) {
  let text = '';
  try {
    const init = { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: await req.text(), credentials: 'omit', cache: 'no-store', signal: req.signal };
    text = await (await fetch(req.url, init)).text();
  } catch { /* panne : réponse vide */ }
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

/* ---------- servir un fichier ---------- */
let cacheUntil = 0; // réseau inutilisable : fichiers gardés servis directement jusque-là
let answered = false; // … mais il a répondu depuis : on y revient au prochain chargement de page
let fallbackAt = -Infinity;
function keepToCache() { cacheUntil = performance.now() + FALLBACK; answered = false; }
function fallback(hit) { fallbackAt = performance.now(); return uncached(hit); }

async function fresh(req, url, keep = () => {}) {
  const address = url.origin + url.pathname + url.search;
  const home = [at('./'), at('index.html')].includes(url.origin + url.pathname);
  const key = home ? at('./') : address;
  const navigate = req.mode === 'navigate';

  // On ne change de source qu'entre deux chargements : une page ne mêle pas deux versions.
  if (navigate && performance.now() < cacheUntil) { if (answered) cacheUntil = 0; else keepToCache(); }
  if (performance.now() < cacheUntil) {
    const hit = await saved(key);
    if (hit) { keep(update()); return fallback(hit); }
  }

  const silence = watchSilence();
  const network = receive(address, { cache: 'no-store', credentials: 'same-origin' }, silence.heard);
  try {
    let result = await Promise.race([network, silence.over]);
    if (!result) {
      const hit = await saved(key);
      if (hit) {
        keepToCache();
        keep(network.then(() => { answered = true; }, () => {}));
        return fallback(hit);
      }
      result = await network;
    }
    const { resp, body } = result;
    // Une navigation ne peut pas recevoir une réponse déjà redirigée : on renvoie la redirection.
    if (resp.redirected && navigate) return Response.redirect(resp.url, 302);
    const whole = body ? new Response(body, { status: resp.status, statusText: resp.statusText, headers: resp.headers }) : resp;
    if (resp.ok && !listed(await snapshot(), key)) {
      try { await (await caches.open(RESCUE)).put(key, whole.clone()); } catch { /* plus de place */ }
    }
    return uncached(whole);
  } catch (err) {
    const hit = await saved(key) || (navigate && await saved(at('./')));
    if (hit) return fallback(hit);
    throw err;
  } finally { silence.stop(); }
}

/** Réponse reçue en entier : une coupure en plein fichier se rattrape alors comme une panne. */
async function receive(address, init, heard = () => {}) {
  const resp = await fetch(address, init);
  heard();
  if (!resp.body) return { resp, body: null };
  const reader = resp.body.getReader();
  const parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { resp, body: new Blob(parts) };
    heard();
    parts.push(value);
  }
}

/** `over` aboutit (sans valeur) après PATIENCE ms sans la moindre nouvelle du réseau. */
function watchSilence() {
  let timer;
  let heard;
  const over = new Promise((resolve) => {
    heard = () => { clearTimeout(timer); timer = setTimeout(resolve, PATIENCE); };
  });
  heard();
  return { over, heard, stop: () => clearTimeout(timer) };
}

// Le navigateur garde aussi en mémoire les réponses reçues, d'après leurs en-têtes (GitHub Pages
// annonce dix minutes). On les lui rend marquées « à ne pas conserver ».
function uncached(resp) {
  if ([101, 204, 205, 304].includes(resp.status)) return resp;
  const headers = new Headers(resp.headers);
  headers.set('Cache-Control', 'no-store');
  headers.delete('ETag');
  headers.delete('Last-Modified');
  headers.delete('Expires');
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });
}

/* ---------- tout le jeu sur l'appareil ---------- */
let game = null; // dernière version complète : { name, cache, files: { chemin: empreinte } }
async function snapshot() {
  if (game) return game;
  const names = (await caches.keys()).filter((k) => k.startsWith(GAME)).reverse(); // la plus récente d'abord
  for (const name of names) {
    const cache = await caches.open(name);
    const list = await cache.match(at(LIST));
    if (list) { game = { name, cache, files: (await list.json()).files }; return game; }
  }
  return null;
}
const listed = (version, key) => !!version && key.startsWith(SCOPE) && Object.hasOwn(version.files, key.slice(SCOPE.length) || './');

/** Fichier gardé sur l'appareil, s'il y en a un. */
async function saved(key) {
  for (let i = 0; i < 2; i++) {
    const version = await snapshot();
    const hit = await version?.cache.match(key);
    if (hit) return hit;
    if (!listed(version, key)) break;
    if (game === version) game = null; // version remplacée ou effacée entre-temps : on relit ce qu'il y a
  }
  return (await caches.open(RESCUE)).match(key);
}

async function digest(buffer) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return [...bytes.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** Télécharge un fichier du jeu ; refuse un contenu qui n'est pas celui de la liste (publication en cours). */
async function download(path, print = null) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), DOWNLOAD_MAX);
  try {
    const resp = await fetch(at(path), { cache: 'no-store', credentials: 'same-origin', priority: 'low', signal: ctl.signal });
    if (!resp.ok) throw new Error(`${path} : ${resp.status}`);
    const buffer = await resp.arrayBuffer();
    if (print && await digest(buffer) !== print) throw new Error(`${path} : contenu inattendu`);
    return new Response(buffer, { headers: { 'Content-Type': resp.headers.get('Content-Type') || 'application/octet-stream' } });
  } finally { clearTimeout(timer); }
}

async function tell(message) {
  for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) page.postMessage({ type: 'alibi:cache', ...message });
}

let updating = null;
/** Met la copie du jeu à jour (une seule fois à la fois) et dit aux pages où elle en est. */
function update() {
  updating ||= (async () => {
    let ok = true;
    try { await fill(); } catch { ok = false; }
    let ready = false;
    try { ready = !!await snapshot(); } catch { /* stockage refusé */ }
    updating = null;
    await tell({ ok, ready });
  })();
  return updating;
}

async function fill() {
  if (game && !await caches.has(game.name)) game = null; // stockage vidé par le navigateur ou par un autre jeu du site
  const current = await snapshot();
  const text = await (await download(LIST)).text();
  answered = true;
  const { files } = JSON.parse(text);
  const name = GAME + await digest(new TextEncoder().encode(text));
  const rescue = await caches.open(RESCUE);

  if (current?.name !== name) {
    // Une mise à jour interrompue reprend où elle en était : ce qui est déjà rangé a été vérifié.
    const cache = await caches.open(name);
    const here = new Set((await cache.keys()).map((r) => r.url));
    const todo = Object.keys(files).filter((path) => !here.has(at(path)));
    const total = todo.length;
    let done = 0;
    let failure = null;
    const same = async (resp, print) => resp && await digest(await resp.clone().arrayBuffer()) === print && resp;
    const worker = async () => {
      while (todo.length && !failure) {
        const path = todo.shift();
        const key = at(path);
        try {
          const resp = (current?.files[path] === files[path] && await current.cache.match(key))
            || await same(await rescue.match(key), files[path])
            || await download(path, files[path]);
          await cache.put(key, resp);
          done++;
          if (!current && done % 10 === 0) tell({ ready: false, progress: done / total });
        } catch (err) { failure = err; }
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
    if (failure) throw failure;
    await cache.put(at(LIST), new Response(text, { headers: { 'Content-Type': 'application/json' } }));
    game = { name, cache, files };
  }

  // Ménage : autres versions, et copies de passage devenues inutiles.
  await Promise.all((await caches.keys()).filter((k) => k.startsWith(GAME) && k !== name).map((k) => caches.delete(k)));
  await Promise.all((await rescue.keys()).filter((r) => listed(game, r.url)).map((r) => rescue.delete(r)));
}

/* ---------- rappel de l'enquête du jour ---------- */
// Le message reçu est vide : le titre du jour est lu dans l'index, à la date locale de l'appareil.
self.addEventListener('push', (event) => event.waitUntil(notifyDaily()));

async function notifyDaily() {
  const icon = new URL('icons/icon-192.png', self.registration.scope).href;
  const title = await Promise.race([dailyTitle(), new Promise((resolve) => { setTimeout(resolve, 5000, ''); })]);
  await self.registration.showNotification('Alibi · Nouvelle enquête du jour', {
    body: title ? `« ${title} » : à toi de démasquer le coupable.` : 'Un nouveau dossier t’attend.',
    icon, badge: icon, lang: 'fr', tag: 'alibi-jour',
  });
}
async function dailyTitle() {
  try {
    const url = new URL('daily/index.json', self.registration.scope);
    const { info } = await (await fresh(new Request(url), url)).json();
    const d = new Date();
    const pad = (x) => String(x).padStart(2, '0');
    const entry = info[`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`];
    return entry ? String(entry[0]) : '';
  } catch { return ''; }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const page = pages.find((c) => c.url.startsWith(self.registration.scope));
    if (page) {
      try { await page.focus(); page.postMessage('alibi:jour'); return; } catch { /* onglet qui refuse : on en ouvre un */ }
    }
    await self.clients.openWindow(new URL('./#/jour', self.registration.scope).href);
  })());
});
