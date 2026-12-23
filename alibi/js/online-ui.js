// Alibi — fenêtres des fonctions en ligne : nom de joueur, compte, classement, rappel quotidien.
// Les textes venus du service (pseudos, messages) sont toujours échappés ou posés par textContent.
import { openModal, esc, formatTime, ICONS } from './game.js';
import { play } from './sound.js';
import * as online from './online.js';

const WAIT_MS = 2000; // attente maximale de la première réponse du service avant de laisser jouer
const RANK_WAIT_MS = 10_000;
const DOWN_TEXT = 'Le service ne répond pas pour l’instant. Réessaie un peu plus tard.';
const BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17.5c0-2.5-3-3.8-3-7.5a6 6 0 0112 0c0 3.7-3 5-3 7.5z"/><path d="M9.8 21h4.4"/></svg>';

// Fenêtres ouvertes ici : refermées quand on change d'écran.
const dialogs = new Set();
function dialog(build, options) {
  const m = openModal(build, options);
  dialogs.add(m);
  return m;
}
export function closeOnlineDialogs() {
  for (const m of dialogs) if (!m.closed) m.close(true);
  dialogs.clear();
}

/* ---------------- éléments communs ---------------- */
const PSEUDO_FIELD = `<label class="on-field"><span>Pseudo</span>
  <input class="on-input" name="pseudo" type="text" minlength="3" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="go"></label>`;
const CODE_FIELD = `<label class="on-field"><span>Code secret</span>
  <input class="on-input on-input--code" name="code" type="text" maxlength="12" placeholder="XXXX-XXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go"></label>`;
const ERROR = '<p class="on-error" role="alert"></p>';

function errorText(r) {
  if (!r.message) return DOWN_TEXT;
  const min = Math.ceil(Number(r.retryAfter) / 60);
  return min > 0 ? `${r.message} (Encore ${min} min.)` : r.message;
}
function showError(form, text) {
  form.querySelector('.on-error').textContent = text;
  form.querySelectorAll('.on-input').forEach((i) => { if (text) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
}
/** Envoie un formulaire : bouton en attente, message du service sous le champ, puis `done(réponse)`. */
function onForm(form, send, done) {
  form.addEventListener('input', () => showError(form, ''));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.dataset.busy) return;
    const field = (name) => (form.elements[name] ? form.elements[name].value.trim() : undefined);
    const empty = [...form.querySelectorAll('.on-input')].find((i) => !i.value.trim());
    if (empty) {
      showError(form, empty.name === 'code' ? 'Entre ton code secret (8 caractères).' : 'Entre un pseudo de 3 à 16 caractères.');
      empty.focus();
      return;
    }
    showError(form, '');
    form.dataset.busy = '1';
    const submit = form.querySelector('[type="submit"]');
    submit.setAttribute('aria-busy', 'true');
    const r = await send(field('pseudo'), field('code'));
    delete form.dataset.busy;
    submit.removeAttribute('aria-busy');
    if (!form.isConnected) return; // fenêtre fermée entre-temps
    if (r.ok) { done(r); return; }
    play('refuse');
    showError(form, errorText(r));
    form.querySelector('.on-input').focus();
  });
}
/** Titre au lieu du champ sur écran tactile : le clavier ne recouvre pas les autres choix. */
function focusFirst(body) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const el = (!touch && body.querySelector('.on-input')) || body.querySelector('h2');
  if (!el) return;
  if (el.tagName === 'H2') el.tabIndex = -1;
  el.focus({ preventScroll: true });
}
async function copy(text, button) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.className = 'sr-only';
    button.after(area); // dans la fenêtre : le reste de la page est inerte
    area.select();
    try { ok = document.execCommand('copy'); } catch { /* rien */ }
    area.remove();
    button.focus();
  }
  play('tap');
  button.textContent = ok ? 'Copié' : 'Copie impossible';
  setTimeout(() => { button.textContent = 'Copier'; }, 2000);
}
const settledWithin = (r, ms) => Promise.race([r.settled, new Promise((res) => { setTimeout(res, ms); })]);

function drawCode(body, r, onDone, label) {
  body.innerHTML = `<div class="modal-kicker">Compte créé</div>
    <h2>Bienvenue, ${esc(r.player.pseudo)} !</h2>
    <p class="on-secret">Ton code secret : <b class="on-code">${esc(r.code)}</b></p>
    <p>Note-le : avec ton pseudo, il te permet de retrouver ta progression sur un autre appareil.</p>
    <div class="modal-actions on-pair">
      <button type="button" class="btn" data-on="copy">Copier</button>
      <button type="button" class="btn btn--accent" data-on="done">${label}</button>
    </div>`;
  body.querySelector('[data-on="copy"]').addEventListener('click', (e) => copy(r.code, e.currentTarget));
  body.querySelector('[data-on="done"]').addEventListener('click', onDone);
  focusFirst(body);
}
function drawLogin(body, { kicker, back, done }) {
  const p = online.player();
  const leaving = p && online.hasAccount();
  body.innerHTML = `<div class="modal-kicker">${kicker}</div>
    <h2>${leaving ? 'Utiliser un autre compte' : 'J’ai déjà un compte'}</h2>
    <p>Entre ton pseudo et le code secret reçu à la création du compte. Rien ne sera perdu sur cet appareil.</p>
    ${leaving ? `<p class="on-note">Pour revenir plus tard au compte « ${esc(p.pseudo)} », note d’abord son code secret.</p>` : ''}
    <form class="on-form" novalidate>${PSEUDO_FIELD}${CODE_FIELD}${ERROR}
      <div class="modal-actions on-pair">
        <button type="button" class="btn btn--ghost" data-on="back">Retour</button>
        <button type="submit" class="btn btn--accent">Connexion</button>
      </div></form>`;
  body.querySelector('[data-on="back"]').addEventListener('click', () => { play('tap'); back(); });
  onForm(body.querySelector('form'), async (pseudo, code) => {
    const r = await online.login(pseudo, code);
    if (r.ok) await settledWithin(r, 6000); // la progression retrouvée doit être là avant de jouer
    return r;
  }, done);
  focusFirst(body);
}

/* ---------------- avant la première partie ---------------- */
/**
 * À appeler avant d'ouvrir un niveau classable. Rend null s'il n'y a rien à demander ; sinon
 * { ready, cancel } : `ready` se résout quand le joueur a répondu (ou que le service se tait).
 */
export function accountGate() {
  if (!online.enabled() || online.hasAccount() || online.known() === false) return null;
  if (online.wantsAnonymous() && !online.player()) { online.createAccount(); return null; }
  let cancelled = false;
  let modal = null;
  const ready = (online.known() ? Promise.resolve(true) : online.checkWithin(WAIT_MS)).then((up) => {
    if (cancelled || !up || online.hasAccount()) return undefined;
    return new Promise((resolve) => { modal = askPseudo(resolve); });
  });
  return { ready, cancel() { cancelled = true; if (modal && !modal.closed) modal.close(true); } };
}

function askPseudo(resolve) {
  let step = 'ask';
  const anonymous = () => { if (step === 'ask') online.createAccount(); resolve(); };
  return dialog((body, close) => {
    const go = () => { close(); resolve(); };
    const draw = () => {
      body.innerHTML = `<div class="modal-kicker">Avant de commencer</div>
        <h2>Ton nom de joueur</h2>
        <p>Il apparaîtra dans le classement de chaque enquête, avec ton temps.</p>
        <form class="on-form" novalidate>${PSEUDO_FIELD}${ERROR}
          <button type="submit" class="btn btn--accent">C’est parti</button>
          <button type="button" class="btn btn--ghost" data-on="anon">Rester anonyme</button>
        </form>
        <button type="button" class="on-link" data-on="login">J’ai déjà un compte</button>`;
      const form = body.querySelector('form');
      onForm(form, (pseudo) => { step = 'busy'; return online.createAccount(pseudo).then((r) => { step = 'ask'; return r; }); },
        (r) => { step = 'done'; if (r.existing) go(); else { play('ready'); drawCode(body, r, go, 'Jouer'); } });
      body.querySelector('[data-on="anon"]').addEventListener('click', () => { if (step !== 'ask') return; close(); anonymous(); });
      body.querySelector('[data-on="login"]').addEventListener('click', () => {
        if (step !== 'ask') return;
        play('tap');
        drawLogin(body, { kicker: 'Avant de commencer', back: draw, done: () => { step = 'done'; go(); } });
      });
      focusFirst(body);
    };
    draw();
  }, { label: 'Ton nom de joueur', className: 'modal--online', onCancel: anonymous });
}

/* ---------------- classement ---------------- */
const ordinal = (n) => (n === 1 ? '1er' : `${n}e`);
function rowHTML(r) {
  const hints = r.hints > 0 ? `<span class="rk-hint" title="Avec indice">${BULB}<span class="sr-only">avec indice</span></span>` : '';
  return `<li class="rk${r.me ? ' is-me' : ''}"${r.me ? ' aria-current="true"' : ''}><span class="rk-n">${Number(r.rank) || 0}</span><span class="rk-name">${esc(r.pseudo)}</span>${hints}<span class="rk-time">${formatTime(r.seconds)}</span></li>`;
}
/** Les `max` premiers, puis la ligne du joueur s'il est plus loin. */
function listHTML({ top, me }, max) {
  const rows = top.slice(0, max);
  const far = me && !rows.some((r) => r.me) ? { ...me, pseudo: online.player()?.pseudo ?? '' } : null;
  return `<ol class="rk-list">${rows.map(rowHTML).join('')}${far ? `${far.rank > max + 1 ? '<li class="rk-gap" aria-hidden="true">···</li>' : ''}${rowHTML(far)}` : ''}</ol>`;
}

export function openRanking(level, title) {
  const back = document.activeElement;
  const shut = (close) => { close(); if (back?.isConnected) back.focus({ preventScroll: true }); };
  const m = dialog((body, close) => {
    body.innerHTML = `<button type="button" class="modal-x" data-close aria-label="Fermer le classement">✕</button>
      <div class="modal-kicker">Classement</div>
      <h2>${esc(title)}</h2>
      <div class="rk-full" aria-live="polite"></div>
      <div class="modal-actions"><button type="button" class="btn btn--primary" data-close>Fermer</button></div>`;
    const box = body.querySelector('.rk-full');
    const load = async () => {
      box.innerHTML = '<p class="rk-wait">Ouverture du classement…</p>';
      const r = await online.ranking(level, 20);
      if (!r.ok) {
        box.innerHTML = '<p class="rk-wait">Classement indisponible pour l’instant.</p><button type="button" class="btn btn--small" data-retry>Réessayer</button>';
      } else if (!r.total) {
        box.innerHTML = '<p class="rk-wait">Personne n’est encore classé sur cette enquête. La première place est à prendre !</p>';
      } else {
        box.innerHTML = `<p class="rk-rule">${Number(r.total) || 0} joueur${Number(r.total) > 1 ? 's' : ''}. Les parties sans indice passent devant, puis c’est le temps qui compte.</p>${listHTML(r, 20)}`;
      }
    };
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) shut(close); else if (e.target.closest('[data-retry]')) { play('tap'); load(); }
    });
    load();
  }, { label: 'Classement', className: 'modal--online modal--ranking' });
  // Toucher le fond (hors de la fenêtre) la ferme aussi.
  m.el.addEventListener('click', (e) => { if (e.target === m.el) shut(m.close); });
}

/** Tout ce que l'écran de jeu doit savoir du classement d'un niveau (null : niveau non classable). */
export function rankFor(level, title) {
  if (!online.enabled() || !online.isRankable(level)) return null;
  let submitted = null; // envoi en cours, ou null si cette partie ne compte pas
  const open = () => openRanking(level, title);
  return {
    open,
    visible: online.visible,
    closed: () => online.isClosed(level),
    time: () => online.rankedScore(level)?.seconds ?? null,
    /** Victoire, avant l'enregistrement local : seule la première compte. */
    finish(total) {
      if (online.isClosed(level)) online.syncSoon(); else submitted = online.submitResult(level, total);
    },
    /** Bloc « Classement » de la fenêtre de victoire. */
    mountWin(el) {
      const first = !!submitted;
      const head = (html) => `<div class="rk-head"><p class="rk-me" role="status">${html}</p>
        <button type="button" class="btn btn--small" data-rank-full>Classement complet</button></div>`;
      const unranked = '<b>Partie non classée</b> : seule ta première résolution compte.';
      const down = () => {
        el.dataset.state = 'down';
        el.innerHTML = `<p class="rk-wait" role="status">Classement indisponible pour l’instant.${first ? ' Ton temps est gardé : il sera envoyé plus tard.' : ''}</p>`;
      };
      const draw = async () => {
        const mine = first ? await submitted : null;
        const r = mine || online.known() !== false ? await online.ranking(level, 5) : { ok: false };
        done = true;
        if (!el.isConnected) return;
        if (!r.ok && !mine?.ok) { down(); return; }
        const me = r.me || (mine?.ok ? { rank: mine.rank } : null);
        const total = r.total || mine?.total;
        let text = me ? `Tu es <b>${ordinal(Number(me.rank))}</b> sur ${Number(total)}` : '';
        if (!first || (mine?.ok && !mine.counted)) text = `${unranked}${me ? ` Tu y es ${ordinal(Number(me.rank))} sur ${Number(total)}.` : ''}`;
        else if (!me) text = online.hasAccount() ? 'Ton temps n’a pas pu être classé.' : 'Ton temps est gardé : il sera classé dès que tu auras un nom de joueur.';
        el.dataset.state = 'ready';
        el.innerHTML = `${head(text)}${r.ok ? listHTML(r, 5) : ''}`;
      };
      let done = false;
      if (online.known() === false) down();
      else {
        el.dataset.state = 'loading';
        el.innerHTML = `${head(first ? 'Calcul de ton rang…' : unranked)}<ol class="rk-list" aria-hidden="true">${'<li class="rk rk--ghost"><i></i></li>'.repeat(5)}</ol>`;
      }
      el.addEventListener('click', (e) => { if (e.target.closest('[data-rank-full]')) { play('tap'); open(); } });
      setTimeout(() => { if (!done && el.isConnected) down(); }, RANK_WAIT_MS);
      draw();
    },
  };
}

/* ---------------- réglages : mon compte ---------------- */
function ago(t) {
  const min = Math.floor((Date.now() - t) / 60_000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.floor(h / 24)} j`;
}
function syncText() {
  if (online.known() === false) return 'Hors ligne';
  const t = online.syncedAt();
  return t ? `Synchronisé ${ago(t)}` : 'Synchronisation en cours…';
}
function accountSummary() {
  const p = online.player();
  if (online.hasAccount()) return `${p.pseudo} · ${syncText()}`;
  if (online.known() === false) return 'Service indisponible pour l’instant';
  return online.accountRefused() ? 'Compte à reconnecter' : 'Pas encore de compte';
}

function openAccount(back) {
  let view = 'main';
  let shown = false; // code secret affiché
  const redraw = () => { if (view === 'main') drawMain(); };
  let drawMain;
  const leave = () => { online.events.removeEventListener('change', redraw); back(); };
  dialog((body, close) => {
    const home = () => { view = 'main'; shown = false; drawMain(); focusFirst(body); };
    const drawName = (creating) => {
      view = 'form';
      body.innerHTML = `<div class="modal-kicker">Mon compte</div>
        <h2>${creating ? 'Ton nom de joueur' : 'Changer de pseudo'}</h2>
        <p>${creating ? 'Il apparaîtra dans le classement de chaque enquête, avec ton temps.' : 'Tes résultats déjà classés porteront le nouveau nom. Ton code secret ne change pas.'}</p>
        <form class="on-form" novalidate>${PSEUDO_FIELD}${ERROR}
          <div class="modal-actions on-pair">
            <button type="button" class="btn btn--ghost" data-on="back">Retour</button>
            <button type="submit" class="btn btn--accent">${creating ? 'Créer' : 'Valider'}</button>
          </div></form>`;
      body.querySelector('[data-on="back"]').addEventListener('click', () => { play('tap'); home(); });
      onForm(body.querySelector('form'), creating ? online.createAccount : online.rename, (r) => {
        play('ready');
        if (creating && !r.existing) drawCode(body, r, home, 'C’est noté'); else home();
      });
      focusFirst(body);
    };
    drawMain = () => {
      const p = online.player();
      const down = online.known() === false;
      const active = document.activeElement?.closest?.('.modal--account [data-on]')?.dataset.on;
      const identity = p ? `<p class="on-secret">Code secret : <b class="on-code">${shown ? esc(p.code) : '••••-••••'}</b></p>
          <div class="on-pair"><button type="button" class="btn btn--small" data-on="show" aria-pressed="${shown}">${shown ? 'Masquer' : 'Afficher'}</button>
          <button type="button" class="btn btn--small" data-on="copy">Copier</button></div>` : '';
      let html;
      if (online.hasAccount()) {
        html = `<div class="modal-kicker">Mon compte</div><h2>${esc(p.pseudo)}</h2>
          <p class="on-sync" data-state="${down ? 'off' : 'on'}" role="status">${syncText()}</p>
          ${identity}
          <p class="on-note">Avec ton pseudo, ce code te permet de retrouver ta progression sur un autre appareil. Ne le donne à personne.</p>
          <div class="on-stack"><button type="button" class="btn" data-on="rename">Changer de pseudo</button>
          <button type="button" class="btn btn--ghost" data-on="login">Utiliser un autre compte</button></div>`;
      } else {
        html = `<h2>Mon compte</h2>
          <p>${online.accountRefused() ? `Le compte « ${esc(p.pseudo)} » n’est plus reconnu. Reconnecte-toi, ou crée un nouveau compte : ta progression reste sur cet appareil.` : 'Un compte garde ta progression, t’inscrit au classement et te suit d’un appareil à l’autre.'}</p>
          ${identity}
          ${down ? `<p class="on-sync" data-state="off" role="status">${DOWN_TEXT}</p><div class="on-stack"><button type="button" class="btn" data-on="retry">Réessayer</button></div>`
          : `<div class="on-stack"><button type="button" class="btn btn--accent" data-on="create">Créer mon compte</button>
          <button type="button" class="btn" data-on="login">J’ai déjà un compte</button></div>`}`;
      }
      body.innerHTML = `${html}<div class="modal-actions"><button type="button" class="btn btn--primary" data-on="close">Fermer</button></div>`;
      if (active) body.querySelector(`[data-on="${active}"]`)?.focus({ preventScroll: true });
    };
    body.addEventListener('click', (e) => {
      const b = view === 'main' && e.target.closest('[data-on]');
      if (!b) return;
      const act = b.dataset.on;
      if (act === 'close') { close(); leave(); return; }
      if (act === 'copy') { copy(online.player().code, b); return; }
      play('tap');
      if (act === 'show') { shown = !shown; drawMain(); }
      else if (act === 'rename') drawName(false);
      else if (act === 'create') drawName(true);
      else if (act === 'retry') { b.setAttribute('aria-busy', 'true'); online.check({ force: true }).then(redraw); }
      else if (act === 'login') { view = 'form'; drawLogin(body, { kicker: 'Mon compte', back: home, done: () => { play('ready'); home(); } }); }
    });
    drawMain();
  }, { label: 'Mon compte', className: 'modal--online modal--account', onCancel: leave });
  online.events.addEventListener('change', redraw);
}

/* ---------------- réglages : rappel quotidien ---------------- */
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const PUSH_TITLE = 'Rappel de l’enquête du jour';
const PUSH_REFUSED = 'Notifications refusées : autorise-les dans les réglages du navigateur.';
const PUSH_FAILED = 'Activation impossible pour l’instant.';

const keyBytes = (key) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function enablePush(key) {
  // La permission se demande en premier : le navigateur l'exige dans la foulée du geste.
  if (await Notification.requestPermission() !== 'granted') return Notification.permission === 'denied' ? PUSH_REFUSED : 'Notifications non autorisées.';
  let sub = null;
  try {
    const { pushManager } = await navigator.serviceWorker.ready;
    const options = { userVisibleOnly: true, applicationServerKey: keyBytes(key) };
    try { sub = await pushManager.subscribe(options); } catch (err) {
      const old = await pushManager.getSubscription(); // abonnement fait avec une ancienne clé
      if (!old) throw err;
      await old.unsubscribe();
      sub = await pushManager.subscribe(options);
    }
    if ((await online.pushSubscribe(sub.endpoint)).ok) return '';
    await sub.unsubscribe();
  } catch { /* service de notifications du navigateur injoignable */ }
  return PUSH_FAILED;
}
async function disablePush() {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return;
    await Promise.all([online.pushUnsubscribe(sub.endpoint), sub.unsubscribe()]);
  } catch { /* rien */ }
}

/** Ajoute la ligne du rappel à la liste des réglages, si le navigateur et le service savent faire. */
async function addPushRow(list) {
  const needsInstall = isIOS() && !installed();
  if (!needsInstall && !canPush()) return;
  const key = await online.pushKey();
  if (!key || !list.isConnected) return;
  if (needsInstall) {
    list.insertAdjacentHTML('beforeend', `<div class="sw on-static" data-push-row="install"><span class="sw-text"><b>${PUSH_TITLE}</b><small>Ajoute d’abord Alibi à l’écran d’accueil : bouton Partager, puis « Sur l’écran d’accueil ».</small></span></div>`);
    return;
  }
  let on = false;
  try { on = Notification.permission === 'granted' && !!await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { /* rien */ }
  if (!list.isConnected) return;
  list.insertAdjacentHTML('beforeend', `<button type="button" class="sw" role="switch" data-push-row="switch"><span class="sw-text"><b>${PUSH_TITLE}</b><small role="status"></small></span>
    <span class="sw-ctl"><span class="sw-track" aria-hidden="true"><i></i></span><span class="sw-state"></span></span></button>`);
  const sw = list.lastElementChild;
  const paint = (text) => {
    sw.setAttribute('aria-checked', String(on));
    sw.querySelector('.sw-state').textContent = on ? 'Activé' : 'Désactivé';
    sw.querySelector('small').textContent = text || 'Une notification à 8 h, chaque matin.';
  };
  paint(Notification.permission === 'denied' ? PUSH_REFUSED : '');
  let busy = false;
  sw.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    play('toggle');
    let problem = '';
    if (on) { on = false; paint(); await disablePush(); } else {
      paint('Activation…');
      problem = await enablePush(key);
      on = !problem;
    }
    busy = false;
    paint(problem);
  });
}

/** Lignes en ligne des réglages de l'accueil : « Mon compte » en tête, le rappel quotidien à la fin. */
export function mountOnlineSettings(list) {
  if (!online.enabled()) return;
  list.insertAdjacentHTML('afterbegin', `<button type="button" class="sw on-account" data-account aria-haspopup="dialog"><span class="sw-text"><b>Mon compte</b><small></small></span>
    <span class="on-chevron" aria-hidden="true">${ICONS.back}</span></button>`);
  const row = list.firstElementChild;
  const paint = () => {
    if (!row.isConnected) { online.events.removeEventListener('change', paint); return; }
    row.querySelector('small').textContent = accountSummary();
  };
  row.addEventListener('click', () => { online.wake(); openAccount(() => { if (row.isConnected) row.focus(); }); });
  row.querySelector('small').textContent = accountSummary();
  online.events.addEventListener('change', paint);
  online.wake();
  addPushRow(list);
}
