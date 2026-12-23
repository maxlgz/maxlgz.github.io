// Alibi — fonctions en ligne, sans interface : appels au service, compte, synchronisation, scores.
// Règle : rien ici ne lève d'exception ni n'empêche de jouer. Une panne = { ok: false, error: 'unavailable' }.
import { API_URL } from './config.js';
import { LEVELS } from './levels.js';

const TIMEOUT = 8000;
const UP_TTL = 5 * 60_000; // durée pendant laquelle on se fie à la dernière réponse…
const DOWN_TTL = 2 * 60_000; // … ou à la dernière panne
const SYNC_EVERY = 60_000;
const PUSH_EVERY = 7 * 86_400_000;
const PUSH_KEY_TTL = 60 * 60_000;
const BATCH = 100;
const MAX_SECONDS = 86_400; // au-delà, le service refuse le temps

const K = {
  player: 'alibi:player', //  { id, pseudo, anonymous, code }
  ranked: 'alibi:ranked', //  { niveau: { seconds, hints } } : premières parties déjà classées
  outbox: 'alibi:outbox', //  [{ level, seconds, hints, errors } | { level, seconds, old: true }]
  state: 'alibi:online', //   { up, at, refused, anon, ready, syncAt, syncTry, pushKey, pushKeyAt, push }
  progress: 'alibi:progress',
  daily: 'alibi:daily',
};

/* ---------------- stockage ---------------- */
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function read(key, valid, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return valid(v) ? v : fallback; } catch { return fallback; }
}
function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}
let storageOk = null;
function canStore() {
  if (storageOk === null) { storageOk = write('alibi:essai', 1); write('alibi:essai', null); }
  return storageOk;
}
const state = () => read(K.state, isObject, {});
const patchState = (patch) => write(K.state, { ...state(), ...patch });
const age = (t) => Math.abs(Date.now() - (Number(t) || 0)); // une horloge remise à l'heure ne bloque rien

/** 'change' : compte, disponibilité ou classement ; 'progress' : la progression locale a été complétée. */
export const events = new EventTarget();
const emit = (type) => events.dispatchEvent(new Event(type));

/* ---------------- appels ---------------- */
const apiUrl = () => (typeof globalThis.__ALIBI_API__ === 'string' ? globalThis.__ALIBI_API__ : API_URL);
/** Faux si les fonctions en ligne sont coupées (ou si l'appareil ne peut rien mémoriser). */
export const enabled = () => !!apiUrl() && canStore();
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Le service répond-il ? true / false d'après le dernier appel, null si on ne sait pas (ou plus). */
export function known() {
  if (offline()) return false;
  const { up, at } = state();
  return typeof up === 'boolean' && age(at) < (up ? UP_TTL : DOWN_TTL) ? up : null;
}
function note(up) {
  const before = known();
  patchState({ up, at: Date.now() });
  if (before !== up) emit('change');
}

const NEEDS_AUTH = new Set(['me.get', 'me.rename', 'sync', 'scores.submit', 'scores.batch', 'scores.mine']);
const MAY_AUTH = new Set(['scores.list', 'push.subscribe']);
const DOWN = () => ({ ok: false, error: 'unavailable' });

/** Appelle le service. Toujours une réponse { ok, … } ; le compte local est joint quand l'action s'en sert. */
export async function call(action, params = {}) {
  if (!enabled() || offline()) return DOWN();
  const me = NEEDS_AUTH.has(action) || MAY_AUTH.has(action) ? player() : null;
  const body = JSON.stringify({ action, ...params, ...(me && { auth: `${me.id}:${me.code}` }) });
  const ctl = new AbortController();
  let timer;
  const limit = new Promise((resolve) => { timer = setTimeout(() => { resolve(null); ctl.abort(); }, TIMEOUT); });
  const request = (async () => {
    try {
      const resp = await fetch(apiUrl(), {
        method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, credentials: 'omit', cache: 'no-store', signal: ctl.signal,
      });
      return JSON.parse(await resp.text());
    } catch { return null; }
  })();
  const answer = await Promise.race([request, limit]);
  clearTimeout(timer);
  const valid = isObject(answer) && typeof answer.ok === 'boolean';
  note(valid && answer.error !== 'unavailable');
  if (!valid) return DOWN();
  if (NEEDS_AUTH.has(action) && me) {
    const refused = answer.error === 'unauthorized';
    if ((answer.ok || refused) && refused !== !!state().refused) { patchState({ refused }); emit('change'); }
  }
  return answer;
}

let checking = null;
let checkStart = 0;
/** Vérifie que le service répond (réponse mémorisée quelques minutes). */
export function check({ force = false } = {}) {
  if (!enabled()) return Promise.resolve(false);
  if (!force && known() !== null) return Promise.resolve(known());
  if (!checking) {
    checkStart = Date.now();
    checking = call('health').then((r) => { checking = null; return r.ok; });
  }
  return checking;
}
/** Comme `check`, mais « non » si la réponse n'est pas là `ms` après le début de la vérification. */
export function checkWithin(ms) {
  const answer = check();
  const left = checking ? ms - (Date.now() - checkStart) : ms;
  if (left <= 0) return Promise.resolve(false);
  return Promise.race([answer, new Promise((resolve) => { setTimeout(resolve, left, false); })]);
}

/* ---------------- état local ---------------- */
export const player = () => read(K.player, (p) => isObject(p) && !!p.id && !!p.code && !!p.pseudo, null);
/** Un compte utilisable : présent et reconnu par le service. */
export const hasAccount = () => !!player() && !state().refused;
export const accountRefused = () => !!player() && !!state().refused;
/** Le joueur a déjà choisi l'anonymat, mais son compte n'a pas encore pu être créé. */
export const wantsAnonymous = () => !!state().anon;
/** Montrer ce qui touche au classement ? Pas à un joueur sans compte dont le service ne répond pas. */
export const visible = () => enabled() && (hasAccount() || known() === true);

const getProgress = () => read(K.progress, isObject, {});
const getDaily = () => {
  const d = read(K.daily, isObject, {});
  return { ...d, done: isObject(d.done) ? d.done : {} };
};
const getRanked = () => read(K.ranked, isObject, {});
const getOutbox = () => read(K.outbox, Array.isArray, []).filter((e) => isObject(e) && typeof e.level === 'string');

const officialIds = new Set((Array.isArray(LEVELS) ? LEVELS : []).map((l) => l.id));
const dayOf = (level) => (/^jour-(\d{4}-\d{2}-\d{2})$/.exec(level) || [])[1];
export const isRankable = (level) => typeof level === 'string' && (officialIds.has(level) || !!dayOf(level));
function isSolved(level) {
  const day = dayOf(level);
  return day ? !!getDaily().done[day] : !!getProgress()[level]?.done;
}
/** Une nouvelle partie sur ce niveau ne comptera pas : déjà résolu, classé, ou en attente d'envoi. */
export const isClosed = (level) => isSolved(level) || !!getRanked()[level] || getOutbox().some((e) => e.level === level);
/** Premier résultat classé, { seconds, hints }, s'il est connu. */
export const rankedScore = (level) => { const r = getRanked()[level]; return r && r.seconds > 0 ? r : null; };
export const syncedAt = () => Number(state().syncAt) || 0;

const cleanScore = (s) => ({ seconds: Number(s?.seconds) || 0, hints: Number(s?.hints) || 0 });
function markRanked(level, score) {
  write(K.ranked, { ...getRanked(), [level]: cleanScore(score) });
}

/* ---------------- file d'attente des scores ---------------- */
// Les travaux qui touchent au compte passent l'un après l'autre : jamais deux envois croisés,
// jamais un résultat reçu pour un compte et rangé sous un autre.
let chain = Promise.resolve();
function serial(job) {
  const p = chain.then(job);
  chain = p.catch(() => {});
  return p;
}

const HOPELESS = new Set(['level_invalid', 'score_invalid', 'too_many_scores']); // réessayer n'y changerait rien
const sent = new Map(); // niveau -> réponse de scores.submit, pour l'écran de victoire
const dropFromOutbox = (levels) => write(K.outbox, getOutbox().filter((e) => !levels.includes(e.level)));
function enqueue(entries) {
  const box = getOutbox();
  for (const e of entries) if (!box.some((x) => x.level === e.level)) box.push(e); // la première partie reste
  write(K.outbox, box);
}

/** Envoie les scores en attente (ou seulement celui du niveau `only`). À la première panne, le reste attendra. */
async function flush(only = null) {
  if (!hasAccount()) return;
  const singles = getOutbox().filter((e) => !e.old && (!only || e.level === only));
  for (const { level, seconds, hints, errors } of singles) {
    const r = await call('scores.submit', { level, seconds, hints, errors });
    if (!r.ok && !HOPELESS.has(r.error)) return;
    if (r.ok) markRanked(level, r.score);
    dropFromOutbox([level]);
    sent.set(level, r);
    emit('change');
  }
  while (!only) {
    const old = getOutbox().filter((e) => e.old).slice(0, BATCH);
    if (!old.length) return;
    const r = await call('scores.batch', { scores: old.map(({ level, seconds }) => ({ level, seconds })) });
    if (!r.ok && !HOPELESS.has(r.error)) return;
    const counted = new Set(Array.isArray(r.counted) ? r.counted : []);
    for (const e of old) if (counted.has(e.level)) markRanked(e.level, { seconds: e.seconds, hints: 0 });
    dropFromOutbox(old.map((e) => e.level));
    emit('change');
  }
}

/**
 * Première victoire sur un niveau : le score est d'abord mis en file (il survit à une fermeture de
 * la page), puis envoyé. Rend la réponse du service, ou null s'il attendra.
 */
export function submitResult(level, { seconds, hints, errors }) {
  enqueue([{ level, seconds: Math.min(MAX_SECONDS, seconds), hints: Math.min(999, hints), errors: Math.min(999, errors) }]);
  const done = serial(() => flush(level)).then(() => sent.get(level) || null);
  serial(async () => { await flush(); await sync(); });
  return done;
}
/** Synchronise dès que possible (après une victoire non classée). */
export const syncSoon = () => { serial(sync); };

/* ---------------- synchronisation ---------------- */
const minOf = (a, b) => (!(a > 0) ? b : !(b > 0) ? a : Math.min(a, b));
const time = (at) => (typeof at === 'number' ? at : Date.parse(at));

/** Complète l'état local avec celui du service, sans jamais rien retirer. Rend true si quelque chose a changé. */
function mergeLocal({ progress, daily }) {
  let changed = false;
  const set = (entry, key, value) => { if (value !== undefined && entry[key] !== value) { entry[key] = value; changed = true; } };
  const entryOf = (all, key) => { if (!Object.hasOwn(all, key)) { all[key] = {}; changed = true; } return all[key]; };

  const prog = getProgress();
  for (const [id, theirs] of Object.entries(isObject(progress) ? progress : {})) {
    if (!/^[a-z0-9-]{1,40}$/.test(id) || !isObject(theirs)) continue;
    const mine = entryOf(prog, id);
    if (theirs.done === true) set(mine, 'done', true);
    if (theirs.bonus === true) set(mine, 'bonus', true);
    if (theirs.best > 0) set(mine, 'best', minOf(mine.best, theirs.best));
  }
  if (changed) write(K.progress, prog);

  const progressChanged = changed;
  changed = false;
  const store = getDaily();
  const days = isObject(daily) && isObject(daily.done) ? daily.done : {};
  for (const [day, theirs] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isObject(theirs)) continue;
    const mine = entryOf(store.done, day);
    if (theirs.seconds > 0) set(mine, 'seconds', minOf(mine.seconds, theirs.seconds));
    if (time(theirs.at) > 0 && !(time(mine.at) <= time(theirs.at))) set(mine, 'at', theirs.at);
    set(mine, 'onTime', mine.onTime === true || theirs.onTime === true);
  }
  if (daily?.bestStreak > (store.bestStreak || 0)) set(store, 'bestStreak', daily.bestStreak);
  if (changed) write(K.daily, store);
  return changed || progressChanged;
}

async function sync() {
  if (!hasAccount()) return false;
  patchState({ syncTry: Date.now() });
  const daily = getDaily();
  const r = await call('sync', {
    // Les niveaux personnels n'existent que sur cet appareil.
    progress: Object.fromEntries(Object.entries(getProgress()).filter(([id]) => !id.startsWith('perso-'))),
    daily: { done: daily.done, bestStreak: daily.bestStreak || 0 },
  });
  if (!r.ok) return false;
  patchState({ syncAt: Date.now() });
  if (mergeLocal(r)) emit('progress');
  emit('change');
  return true;
}

/* ---------------- compte ---------------- */
/** Verse sur le compte ce que l'appareil sait, puis récupère la liste des niveaux classés. */
async function settle() {
  if (!hasAccount() || !await sync()) return;
  await flush();
  const r = await call('scores.mine');
  if (!r.ok || !isObject(r.levels)) return;
  write(K.ranked, Object.fromEntries(Object.entries(r.levels).map(([level, s]) => [level, cleanScore(s)])));
  patchState({ ready: true });
  emit('change');
}

/** Résultats déjà obtenus sur cet appareil, à classer sous le nouveau compte. */
function pastResults() {
  const ranked = getRanked();
  const best = [
    ...Object.entries(getProgress()).filter(([id, p]) => officialIds.has(id) && p?.done).map(([id, p]) => [id, p.best]),
    ...Object.entries(getDaily().done).map(([day, d]) => [`jour-${day}`, d?.seconds]),
  ];
  return best.map(([level, seconds]) => {
    // Déjà classé sous un autre compte : c'est ce premier résultat qui compte, pas le record d'une reprise.
    const first = ranked[level];
    if (first?.seconds > 0) return first.hints > 0 ? { level, seconds: first.seconds, hints: first.hints, errors: 0 } : { level, seconds: first.seconds, old: true };
    return { level, seconds, old: true };
  }).filter((e) => e.seconds > 0);
}

function adopt({ player: p, code }) {
  enqueue(pastResults());
  write(K.player, { id: p.id, pseudo: String(p.pseudo), anonymous: !!p.anonymous, code: String(code) });
  write(K.ranked, null);
  patchState({ refused: false, anon: false, ready: false, syncAt: 0 });
  emit('change');
}
const isAccount = (r) => r.ok && isObject(r.player) && !!r.player.id && !!r.player.pseudo && !!r.code;

async function connect(action, params) {
  const r = await call(action, params);
  if (!r.ok) return r;
  if (!isAccount(r)) return DOWN();
  adopt(r);
  return r;
}
/** Crée le compte (sans pseudo : anonyme). `r.settled` : fin du versement de la progression. */
export async function createAccount(pseudo = null) {
  if (!pseudo) patchState({ anon: true });
  const r = await serial(() => (hasAccount() ? { ok: true, existing: true } : connect('players.create', pseudo ? { pseudo } : {})));
  return r.ok ? { ...r, settled: serial(settle) } : r;
}
export async function login(pseudo, code) {
  const r = await serial(() => connect('login', { pseudo, code }));
  return r.ok ? { ...r, settled: serial(settle) } : r;
}
export function rename(pseudo) {
  return serial(async () => {
    const r = await call('me.rename', { pseudo });
    if (r.ok && isObject(r.player)) {
      write(K.player, { ...player(), pseudo: String(r.player.pseudo), anonymous: !!r.player.anonymous });
      emit('change');
    }
    return r;
  });
}

/* ---------------- classement ---------------- */
/** { ok, total, top: [{ rank, pseudo, seconds, hints, me }], me: { rank, seconds, hints } | null } */
export async function ranking(level, limit = 20) {
  const r = await call('scores.list', { level, limit });
  if (!r.ok) return r;
  if (!Array.isArray(r.top)) return DOWN();
  const row = (x) => ({ rank: Number(x.rank) || 0, pseudo: String(x.pseudo ?? ''), ...cleanScore(x), me: !!x.me });
  return { ok: true, total: Number(r.total) || 0, top: r.top.filter(isObject).map(row), me: isObject(r.me) ? row({ ...r.me, me: true }) : null };
}

/* ---------------- notifications ---------------- */
export const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };
/** Clé publique du service, ou null si les notifications ne sont pas en place. */
export async function pushKey() {
  const s = state();
  if (s.pushKey !== undefined && age(s.pushKeyAt) < PUSH_KEY_TTL) return s.pushKey;
  const r = await call('push.key');
  if (!r.ok) return null;
  const pushKey = typeof r.publicKey === 'string' && r.publicKey ? r.publicKey : null;
  patchState({ pushKey, pushKeyAt: Date.now() });
  return pushKey;
}
export async function pushSubscribe(endpoint) {
  const tz = timeZone();
  const r = await call('push.subscribe', { subscription: { endpoint }, tz });
  if (r.ok) patchState({ push: { endpoint, tz, at: Date.now() } });
  return r;
}
export async function pushUnsubscribe(endpoint) {
  patchState({ push: null });
  return call('push.unsubscribe', { endpoint });
}
/** Abonnement actif : redonné au service s'il a changé d'adresse ou de fuseau, sinon une fois par semaine. */
async function refreshPush() {
  const { push } = state();
  if (!push) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) { patchState({ push: null }); return; }
    if (sub.endpoint !== push.endpoint || timeZone() !== push.tz || age(push.at) > PUSH_EVERY) await pushSubscribe(sub.endpoint);
  } catch { /* navigateur sans notifications */ }
}

/* ---------------- vie de la page ---------------- */
/** Fait ce qui attend : compte anonyme, scores en file, synchronisation (au plus une fois par minute). */
export function wake({ load = false } = {}) {
  if (!enabled() || offline()) return;
  const down = known() === false;
  if (!hasAccount()) {
    if (down) return;
    if (wantsAnonymous() && !player()) createAccount(); else check();
    return;
  }
  const waiting = () => getOutbox().length > 0 || !state().ready;
  // Service en panne il y a peu : on n'insiste qu'au chargement, et seulement si quelque chose attend.
  if (down && !(load && waiting())) return;
  serial(async () => {
    if (!state().ready) { await settle(); return; }
    if (getOutbox().length) await flush();
    if (known() !== false && age(state().syncTry) > SYNC_EVERY) await sync();
  });
}

// Le navigateur annonce le retour du réseau avant qu'il soit vraiment utilisable : le premier envoi
// peut échouer. Tant que des scores attendent, on réessaie quelques fois, de plus en plus tard.
const RETRY_AFTER = [2500, 8000, 20000];
let retryTimer = 0;
function retryLater(n = 0) {
  clearTimeout(retryTimer);
  if (n >= RETRY_AFTER.length) return;
  retryTimer = setTimeout(() => {
    if (offline() || !hasAccount() || !getOutbox().length) return;
    wake({ load: true });
    retryLater(n + 1);
  }, RETRY_AFTER[n]);
}

export function start() {
  if (!enabled()) return;
  window.addEventListener('online', () => { patchState({ up: null }); emit('change'); wake({ load: true }); retryLater(); });
  window.addEventListener('offline', () => emit('change'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  wake({ load: true });
  if (known() !== false) refreshPush();
}
