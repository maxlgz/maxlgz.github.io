// Alibi — enquête du jour : dates, chargement, résultats et série, carte de l'accueil, enquêtes passées.
import { readJSON, writeJSON, formatTime, esc, ICONS, rankButton } from './game.js';

const STORE = 'alibi:daily';
const DIFF_LABEL = { 1: 'Facile', 2: 'Moyen', 3: 'Difficile' };
const ARCHIVE_MAX = 30;

/* ---------------- dates (toujours la date locale du joueur) ---------------- */
const pad = (x) => String(x).padStart(2, '0');
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = (key, days) => { const d = toDate(key); d.setDate(d.getDate() + days); return toKey(d); };
export const today = () => toKey(new Date());
export const isDateKey = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && toKey(toDate(s)) === s;
const fmt = (key, opts) => toDate(key).toLocaleDateString('fr-FR', opts);
const first = (s) => s.replace(/\b1 /, '1er ');
const longDate = (key) => first(fmt(key, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------------- résultats et série ---------------- */
function getStore() {
  const s = readJSON(STORE, {});
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  return { ...(obj(s) ? s : {}), done: obj(s) && obj(s.done) ? s.done : {}, bestStreak: obj(s) && Number(s.bestStreak) > 0 ? Number(s.bestStreak) : 0 };
}
/** Jours consécutifs résolus le jour même, jusqu'à aujourd'hui (ou hier tant que le jour n'est pas joué). */
export function streak(done = getStore().done, ref = today()) {
  const ok = (k) => !!(done[k] && done[k].onTime);
  let k = ok(ref) ? ref : shift(ref, -1);
  let n = 0;
  while (ok(k)) { n++; k = shift(k, -1); }
  return n;
}
/** Enregistre une réussite. Rejouer garde le meilleur temps et la date de la première réussite. */
export function recordDaily(date, { seconds, bonus }) {
  const s = getStore();
  const prev = s.done[date];
  const record = !!prev && seconds < prev.seconds;
  s.done[date] = prev
    ? { ...prev, seconds: Math.min(prev.seconds ?? seconds, seconds) }
    : { seconds, at: Date.now(), onTime: date === today() };
  if (bonus === true) s.done[date].bonus = true;
  s.bestStreak = Math.max(s.bestStreak, streak(s.done));
  writeJSON(STORE, s);
  return { record, best: s.done[date].seconds };
}
/** Partie commencée et non terminée : temps déjà passé, sinon null. */
function pending(date) {
  const s = readJSON(`alibi:save:jour-${date}`, null);
  if (!s || typeof s !== 'object') return null;
  const touched = ['placements', 'notes', 'crosses'].some((k) => s[k] && Object.keys(s[k]).length);
  return touched || s.seconds > 0 ? s.seconds || 0 : null;
}

/* ---------------- chargement ---------------- */
class DailyError extends Error { constructor(kind) { super(`enquête du jour : ${kind}`); this.kind = kind; } }
async function fetchJSON(url) {
  let resp;
  try { resp = await fetch(url); } catch { throw new DailyError('offline'); }
  if (resp.status === 404) throw new DailyError('missing');
  if (!resp.ok) throw new DailyError('offline');
  try { return await resp.json(); } catch { throw new DailyError('missing'); }
}
const levels = new Map(); // date -> niveau, pour la durée de la visite
export async function loadDaily(date) {
  if (!levels.has(date)) levels.set(date, await fetchJSON(`daily/${date}.json`));
  return levels.get(date);
}
let index = null;
let indexDay = '';
async function loadIndex() {
  if (!index || indexDay !== today()) {
    const data = await fetchJSON('daily/index.json');
    index = { dates: (Array.isArray(data.dates) ? data.dates : []).filter(isDateKey).sort(), info: data.info || {} };
    indexDay = today();
  }
  return index;
}
/** Dates jouables, de la plus récente à la plus ancienne : jamais un jour à venir. */
async function available() {
  const now = today();
  return (await loadIndex()).dates.filter((d) => d <= now).reverse();
}
export async function latestDate() { try { return (await available())[0] || null; } catch { return null; } }

/* ---------------- éléments communs ---------------- */
const hrefOf = (date) => `#/jour/${date}`;
const daysLabel = (n) => `${n} jour${n > 1 ? 's' : ''}`;
function countdown() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const min = Math.ceil((next - now) / 60000);
  const h = Math.floor(min / 60);
  return h ? `${h} h ${pad(min % 60)}` : `${min} min`;
}
const starHTML = (r) => (r && r.bonus ? '<span class="bonus-star" title="Bonus de l’arme obtenu" aria-hidden="true">★</span>' : '');

/* ---------------- carte de l'accueil ---------------- */
/** Remplit `root` et l'entretient (compte à rebours, changement de jour, retour du réseau). */
export function mountDailyCard(root, { thumbHTML, sizeLabel, twistBadges, showRank = () => false, onRank }) {
  let alive = true;
  let day = '';
  let state = ''; // 'loading' | 'ready' | 'missing' | 'offline'
  let timer = null;

  const frame = (html) => { root.innerHTML = html; };
  const footHTML = () => `<div class="daily-foot">
      <span class="daily-fact"><span>Série : </span><b data-daily-streak>${daysLabel(streak())}</b></span>
      <span class="daily-fact"><span>Prochaine <span class="daily-wide">enquête </span>dans </span><b data-daily-count>${countdown()}</b></span>
      <a class="daily-past" href="#/jours">Enquêtes passées</a>
    </div>`;
  const headHTML = () => `<p class="daily-kicker"><span class="daily-tab">Enquête du jour</span> <time datetime="${day}">${esc(cap(longDate(day)))}</time></p>`;

  function drawLevel(level) {
    state = 'ready';
    const res = getStore().done[day];
    const pend = pending(day);
    const stateHTML = res
      ? `<span class="stamp stamp--ok">Résolue</span> <span class="daily-time">${formatTime(res.seconds)}</span>${starHTML(res)}`
      : pend != null
        ? `<span class="stamp daily-doing">En cours</span> <span class="daily-time">${formatTime(pend)}</span>`
        : '<span class="stamp stamp--brass">À faire</span>';
    frame(`<div class="daily-card" data-state="${res ? 'done' : pend != null ? 'doing' : 'todo'}">
        ${headHTML()}
        <div class="daily-body">
          ${thumbHTML(level)}
          <div class="daily-text">
            <h2 id="h-daily">${esc(level.title)}</h2>
            <p class="daily-sub"><span class="size-pill">${sizeLabel(level)}</span> <span>${DIFF_LABEL[level.difficulty] || ''}</span> ${twistBadges(level)}</p>
            <p class="daily-state">${stateHTML}</p>
          </div>
          <div class="daily-actions">
            <a class="btn ${res ? '' : 'btn--accent'} daily-play" href="${hrefOf(day)}" aria-label="${res ? 'Rejouer' : 'Jouer'} l’enquête du jour : ${esc(level.title)}">${res ? 'Rejouer' : 'Jouer'}</a>
            ${rankButton(`data-daily-rank aria-label="Classement de l’enquête du jour"${showRank() ? '' : ' hidden'}`)}
          </div>
        </div>
        ${footHTML()}
      </div>`);
  }
  function drawMessage(kind, last) {
    state = kind;
    const info = last && index && index.info[last];
    const text = kind === 'offline'
      ? 'Vous êtes hors connexion : l’enquête d’aujourd’hui n’a pas encore été téléchargée sur cet appareil.'
      : last
        ? `Pas de nouvelle enquête aujourd’hui. La dernière en date${info ? ` : « ${esc(info[0])} »,` : ' est celle du'} ${esc(longDate(last))}.`
        : 'Pas de nouvelle enquête aujourd’hui. Revenez bientôt !';
    const action = kind === 'offline'
      ? '<button type="button" class="btn daily-play" data-daily-retry>Réessayer</button>'
      : last ? `<a class="btn btn--accent daily-play" href="${hrefOf(last)}">Jouer la dernière</a>` : '';
    frame(`<div class="daily-card" data-state="${kind}">
        ${headHTML()}
        <h2 id="h-daily" class="sr-only">Enquête du jour</h2>
        <div class="daily-body daily-body--msg"><p class="daily-msg" role="status">${text}</p>${action}</div>
        <div class="daily-foot"><span class="daily-fact"><span>Série : </span><b data-daily-streak>${daysLabel(streak())}</b></span><a class="daily-past" href="#/jours">Enquêtes passées</a></div>
      </div>`);
  }
  async function refresh() {
    day = today();
    const asked = day;
    const stale = () => !alive || asked !== day;
    if (levels.has(day)) { drawLevel(levels.get(day)); return; }
    state = 'loading';
    frame(`<div class="daily-card" data-state="loading">${headHTML()}<h2 id="h-daily" class="sr-only">Enquête du jour</h2><div class="daily-body daily-body--msg"><p class="daily-msg">Ouverture du dossier…</p></div>${footHTML()}</div>`);
    try {
      const level = await loadDaily(asked);
      if (!stale()) drawLevel(level);
    } catch (err) {
      if (stale()) return;
      if (err.kind !== 'missing') { drawMessage('offline'); return; }
      const last = await latestDate();
      if (!stale()) drawMessage('missing', last);
    }
  }
  // Une seule mise à jour par minute, calée sur l'horloge : seuls deux textes changent.
  function tick() {
    if (!alive) return;
    clearTimeout(timer);
    if (today() !== day) refresh();
    else {
      const c = root.querySelector('[data-daily-count]');
      if (c) c.textContent = countdown();
    }
    timer = setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
  }
  const onVisible = () => { if (!document.hidden) tick(); };
  const onOnline = () => { if (state === 'offline') refresh(); };
  const onClick = (e) => {
    if (e.target.closest('[data-daily-retry]')) refresh();
    else if (e.target.closest('[data-daily-rank]')) onRank(`jour-${day}`, levels.get(day).title);
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  root.addEventListener('click', onClick);
  refresh();
  tick();
  return {
    destroy() {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      root.removeEventListener('click', onClick);
    },
  };
}

/* ---------------- enquêtes passées ---------------- */
export function mountArchive(root) {
  let alive = true;
  const el = document.createElement('div');
  el.className = 'daily-page';
  const { done, bestStreak } = getStore();
  el.innerHTML = `<header class="daily-page-head">
      <a class="icon-btn" href="#/" aria-label="Accueil">${ICONS.back}</a>
      <div><h1>Enquêtes passées</h1><p>Série : <b>${daysLabel(streak(done))}</b> · Record : <b>${daysLabel(Math.max(bestStreak, streak(done)))}</b></p></div>
    </header>
    <p class="daily-note">Une enquête résolue après coup ne compte pas dans la série.</p>
    <div data-daily-list><p class="daily-msg" role="status">Ouverture des dossiers…</p></div>`;
  root.appendChild(el);
  const list = el.querySelector('[data-daily-list]');
  const row = (date, info) => {
    const [title, size, difficulty] = info || ['Enquête', '', 0];
    const res = done[date];
    const pend = res ? null : pending(date);
    const st = res ? `résolue en ${formatTime(res.seconds)}` : pend != null ? 'en cours' : 'à faire';
    return `<li><a class="daily-row" href="${hrefOf(date)}" data-state="${res ? 'done' : pend != null ? 'doing' : 'todo'}" aria-label="${esc(longDate(date))}, ${esc(title)}, ${size}, ${st}">
        <time datetime="${date}"><span>${esc(fmt(date, { weekday: 'long' }))}</span> <b>${esc(first(fmt(date, { day: 'numeric', month: 'short' })))}</b></time>
        <span class="daily-row-main"><b>${esc(title)}</b><small>${size}${DIFF_LABEL[difficulty] ? ` · ${DIFF_LABEL[difficulty]}` : ''}</small></span>
        <span class="daily-row-state">${res
      ? `<span class="stamp stamp--ok">Résolue</span><span class="daily-time">${formatTime(res.seconds)}${starHTML(res)}</span>`
      : pend != null ? '<span class="stamp daily-doing">En cours</span>' : '<span class="daily-todo">À faire</span>'}</span>
      </a></li>`;
  };
  async function draw() {
    let html;
    try {
      const now = today();
      const dates = (await available()).filter((d) => d < now).slice(0, ARCHIVE_MAX);
      html = dates.length
        ? `<ol class="daily-list">${dates.map((d) => row(d, index.info[d])).join('')}</ol>`
        : '<p class="daily-msg">Rien à classer pour l’instant : l’enquête d’aujourd’hui sera rangée ici dès demain.</p>';
    } catch {
      html = `<p class="daily-msg" role="status">La liste des enquêtes n’a pas pu être chargée. Vérifiez votre connexion.</p>
        <button type="button" class="btn" data-daily-retry>Réessayer</button>`;
    }
    if (alive) list.innerHTML = html;
  }
  list.addEventListener('click', (e) => { if (e.target.closest('[data-daily-retry]')) draw(); });
  draw();
  return { destroy() { alive = false; } };
}
