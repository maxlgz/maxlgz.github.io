// Alibi — application installée et jeu hors ligne : invitation à installer, état de la copie sur l'appareil.
// La copie elle-même est faite par sw.js, à la demande de cette page.
import { openModal, loadSettings, saveSettings, ICONS } from './game.js';
import { play } from './sound.js';
import { hasAccount, enabled as onlineEnabled } from './online.js';

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installed = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

const SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 14.5V3M8 6.5L12 2.8l4 3.7"/><path d="M8.5 10H6v11h12V10h-2.5"/></svg>';
const ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';

/* ---------------- copie du jeu sur l'appareil ---------------- */
const ASK_EVERY = 60 * 60_000;
const RETRY_AFTER = [10_000, 30_000, 90_000];
let copy = { ready: false, progress: null };
let askedAt = 0;
let retries = 0;
let retryTimer = 0;

/** Demande à sw.js de vérifier la copie du jeu ; il répond par des messages « alibi:cache ». */
function ask() {
  const worker = navigator.serviceWorker.controller;
  if (!worker) return;
  askedAt = Date.now();
  worker.postMessage('alibi:cache');
}
function onCopy({ ready, ok, progress = null }) {
  copy = { ready, progress };
  paint();
  clearTimeout(retryTimer);
  if (ready && installed()) navigator.storage?.persist?.().catch(() => {}); // demande au navigateur de ne pas effacer le jeu
  if (ok === false && !ready && navigator.onLine !== false && retries < RETRY_AFTER.length) retryTimer = setTimeout(ask, RETRY_AFTER[retries++]);
}

export function startPwa() {
  window.addEventListener('alibi:install', paint);
  window.addEventListener('appinstalled', () => { window.__alibiInstall = null; paint(); });
  const sw = navigator.serviceWorker;
  if (!sw) return;
  sw.addEventListener('message', (e) => { if (e.data?.type === 'alibi:cache') onCopy(e.data); });
  sw.addEventListener('controllerchange', ask);
  window.addEventListener('online', () => { retries = 0; ask(); });
  // Application rouverte sans être rechargée (iPhone) : la copie est quand même tenue à jour.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Math.abs(Date.now() - askedAt) > ASK_EVERY) ask(); });
  ask();
}

/* ---------------- accueil ---------------- */
/** Façon d'installer le jeu ici : 'prompt' (invitation du navigateur), 'ios' (à la main), null (rien à proposer). */
function installMode() {
  if (installed()) return null;
  if (window.__alibiInstall) return 'prompt';
  return isIOS() ? 'ios' : null;
}

/** Emplacements à poser dans l'accueil, remplis par `paint`. */
export const INSTALL_SLOT = '<div data-install-slot></div>';
export const COPY_SLOT = '<div class="home-copy" data-copy-slot></div>';

const bannerHTML = () => `<aside class="install" aria-label="Installer Alibi">
    <img src="icons/icon.svg" width="48" height="48" alt="">
    <p><b>Garde Alibi sous la main</b><small>Une vraie application, jouable même sans réseau.</small></p>
    <button type="button" class="install-x" data-install="close" aria-label="Ne plus proposer">${ICONS.cross}</button>
    <button type="button" class="btn btn--small btn--accent install-go" data-install="go">Installer Alibi</button>
  </aside>`;
function copyHTML(closed) {
  const state = copy.ready
    ? `<p class="copy-state" data-copy="ready">${ICONS.check}<span>Prêt à jouer sans réseau</span></p>`
    : copy.progress != null ? `<p class="copy-state" data-copy="busy">Préparation du jeu sans réseau… ${Math.round(copy.progress * 100)} %</p>` : '';
  return `${state}${closed && installMode() ? '<button type="button" class="on-link" data-install="go">Installer Alibi</button>' : ''}`;
}

/** Met à jour le bandeau et l'état de la copie, si l'accueil est affiché. */
export function paint() {
  const slots = { install: document.querySelector('[data-install-slot]'), copy: document.querySelector('[data-copy-slot]') };
  if (!slots.install) return;
  const closed = !!loadSettings().installClosed;
  const set = (el, html) => { if (el.__html !== html) { el.__html = html; el.innerHTML = html; } }; // pas de redessin inutile : le focus reste
  set(slots.install, installMode() && !closed ? bannerHTML() : '');
  set(slots.copy, copyHTML(closed));
}

/** Clic dans l'accueil : vrai si c'était un bouton d'installation. */
export function onInstallClick(target) {
  const b = target.closest('[data-install]');
  if (!b) return false;
  play('tap');
  if (b.dataset.install === 'close') closeBanner();
  else if (installMode() === 'prompt') promptInstall();
  else openIosHelp();
  return true;
}
function closeBanner() { saveSettings({ installClosed: true }); paint(); }

async function promptInstall() {
  const invite = window.__alibiInstall;
  window.__alibiInstall = null; // une invitation ne sert qu'une fois ; le navigateur en redonne une plus tard
  try {
    invite.prompt();
    if ((await invite.userChoice).outcome !== 'accepted') saveSettings({ installClosed: true });
  } catch { /* invitation périmée */ }
  paint();
}

/* ---------------- iPhone, iPad : pas d'invitation du système ---------------- */
function openIosHelp() {
  const step = (icon, html) => `<li><span class="ios-ico">${icon}</span><span>${html}</span></li>`;
  // Sur iPhone, l'application installée ne voit pas ce qui a été enregistré dans Safari.
  const progress = !onlineEnabled() ? ''
    : hasAccount() ? 'Pour y retrouver ta progression, connecte-toi avec ton pseudo et ton code secret (Réglages, Mon compte).'
      : 'Elle démarre avec une progression vide : pour garder la tienne, crée d’abord un compte ici (Réglages, Mon compte), puis connecte-toi dans l’application.';
  const modal = openModal((body, close) => {
    body.innerHTML = `<div class="modal-kicker">Installer Alibi</div>
      <h2>En deux gestes</h2>
      <ol class="ios-steps">
        ${step(SHARE, 'Touche <b>Partager</b> dans la barre du navigateur (ou dans son menu •••).')}
        ${step(ADD, 'Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.')}
      </ol>
      <p class="ios-note">Ouvre ensuite l’application une première fois avec du réseau : le jeu s’y enregistre pour marcher partout. ${progress}</p>
      <div class="modal-actions"><button type="button" class="btn btn--primary" data-close autofocus>Compris</button></div>`;
    body.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  }, { label: 'Installer Alibi', className: 'modal--ios' });
  window.addEventListener('hashchange', () => modal.close(true), { once: true });
}
