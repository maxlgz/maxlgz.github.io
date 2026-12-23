// Alibi — service worker limité à /alibi/.
// But : ne jamais servir une version périmée. Chaque fichier du jeu est redemandé au réseau en
// contournant le cache HTTP du navigateur (Safari garde volontiers les modules JS), puis copié
// dans un cache de secours qui ne sert que hors ligne.

const CACHE = 'alibi-secours-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('alibi-') && k !== CACHE).map((k) => caches.delete(k)));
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
  event.respondWith(fresh(req, url));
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

async function fresh(req, url) {
  const key = url.origin + url.pathname + url.search;
  try {
    const resp = await fetch(key, { cache: 'no-store', credentials: 'same-origin' });
    // Une navigation ne peut pas recevoir une réponse déjà redirigée : on renvoie la redirection.
    if (resp.redirected && req.mode === 'navigate') return Response.redirect(resp.url, 302);
    if (resp.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(key, resp.clone());
    }
    return uncached(resp);
  } catch (err) {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    if (hit) return uncached(hit);
    if (req.mode === 'navigate') {
      const shell = await cache.match(new URL('./', self.registration.scope).href);
      if (shell) return uncached(shell);
    }
    throw err;
  }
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
