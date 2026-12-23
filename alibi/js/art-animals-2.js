// Alibi — les ANIMAUX, seconde série (ferme et maison, forêt et montagne, mer et banquise, lointains,
// et deux bêtes extraordinaires).
// Libellés, genres, rôles et tailles : OBJECTS et OBJECT_SIZES de engine.js. Planche : tools/animals.html.
// Module pur : aucun DOM. objectSVG(type, { w, h }) → <svg viewBox="0 0 w*100 h*100"> ; 100 unités par
// case. Autonome : les petits outils de dessin sont recopiés de art-animals.js (même vocabulaire).

import { INK, CREAM } from './palette.js';

// ------------------------------------------------------------------ teintes (aplat / ombre / rehaut)
const COR = '#FF6B5E', COR_D = '#D9493F', COR_L = '#FFB2AA';
const SUN = '#FFC83D', SUN_D = '#E0A01C', SUN_L = '#FFE7A6';
const MIN = '#4FCFA3', MIN_D = '#2FA27C', MIN_L = '#B6F0DA';
const SKY = '#57B8FF', SKY_D = '#2F86CC', SKY_L = '#B5DEFF';
const LIL = '#B58CFF', LIL_D = '#8F63E0', LIL_L = '#E0CFFF';
const ROS = '#FF8FC7', ROS_D = '#E0609F', ROS_L = '#FFD0E8';
const APP = '#A6D94A', APP_D = '#7BAF25';
const MAN = '#FF9F45', MAN_D = '#DB7A1F';
const LAG = '#35C6D9', LAG_L = '#A6EBF4';
const WD = '#F2A65A', WD_D = '#C97B32', WD_L = '#FFDDB0';
const BR = '#B06F3C', BR_D = '#8A5A2B';
const ST_D = '#CFC6B8';
const GR = '#B9B0CC', GR_D = '#968BB0', GR_L = '#DED8EA';
const DK = '#3B3F7A', DK_L = '#5A5F9E', DK_D = '#2A2D5C';
const WH = '#FFFFFF';

// ------------------------------------------------------------------ petits outils d'écriture SVG
const n = (v) => Math.round(v * 10) / 10;
const KEY = { sw: 'stroke-width', s: 'stroke', op: 'opacity', t: 'transform' };
function at(o) {
  let s = '';
  for (const k in o) {
    const v = o[k];
    if (v === undefined || v === null || v === false) continue;
    s += ` ${KEY[k] || k}="${typeof v === 'number' ? n(v) : v}"`;
  }
  return s;
}
const NS = { s: 'none' };
const rc = (x, y, w, h, r, f, o) => `<rect${at({ x, y, width: Math.max(0, w), height: Math.max(0, h), rx: r || null, fill: f, ...o })}/>`;
const ci = (cx, cy, r, f, o) => `<circle${at({ cx, cy, r, fill: f, ...o })}/>`;
const el = (cx, cy, rx, ry, f, o) => `<ellipse${at({ cx, cy, rx, ry, fill: f, ...o })}/>`;
const pa = (d, f, o) => `<path${at({ d, fill: f, ...o })}/>`;
const ln = (d, sw = 3, s) => `<path${at({ d, sw, s })}/>`;
const hl = (d, c, sw = 4.5) => ln(d, sw, c);
const tube = (d, w, c) => ln(d, w + 8, INK) + ln(d, w, c);           // tige cernée (bois, corde, métal)
const g = (t, inner) => `<g transform="${t}">${inner}</g>`;
const ground = (cx, cy, rx, ry) => el(cx, cy, rx, ry, INK, { s: 'none', op: 0.13 });
// ------------------------------------------------------------------ vocabulaire des animaux
// Forme ombrée : aplat, ombre découpée, contour. `s` est un ou plusieurs tracés contenus dans `d`.
const sh = (d, f, s, fd, o) => pa(d, f, NS) + pa(s, fd, NS) + pa(d, null, o);
// Ellipse ombrée sur sa droite.
const eb = (cx, cy, rx, ry, f, fd, k = 0.6, o) => el(cx, cy, rx, ry, f, NS) +
  pa(`M${n(cx)} ${n(cy - ry)} A${rx} ${ry} 0 0 1 ${n(cx)} ${n(cy + ry)} A${n(rx * k)} ${ry} 0 0 0 ${n(cx)} ${n(cy - ry)} Z`, fd, NS) + el(cx, cy, rx, ry, null, o);
const eye = (x, y, r = 3.4) => ci(x, y, r, INK, NS) + ci(x + r * 0.3, y - r * 0.35, r * 0.36, WH, NS);
const eyes = (x1, x2, y, r) => eye(x1, y, r) + eye(x2, y, r);
const smile = (x, y, w = 6, sw = 2.6) => ln(`M${x} ${y} Q${x - w * 0.5} ${y + w * 0.7} ${x - w} ${y + w * 0.1} M${x} ${y} Q${x + w * 0.5} ${y + w * 0.7} ${x + w} ${y + w * 0.1}`, sw);
const nose = (x, y, w = 5, f = INK) => pa(`M${x - w} ${y} Q${x} ${y - w * 0.7} ${x + w} ${y} Q${x + w * 0.4} ${y + w} ${x} ${y + w} Q${x - w * 0.4} ${y + w} ${x - w} ${y} Z`, f, f === INK ? NS : { sw: 2.4 });
const marks = (d, f = INK) => pa(d, f, NS);
const legs = (xs, y, w, y2, f, o) => xs.map((x) => rc(x, y, w, y2 - y, 4, f, o)).join('');
const hoofs = (xs, w, y, f = DK) => xs.map((x) => rc(x - 1, y, w + 2, 7, 2.5, f, { sw: 3 })).join('');
// Couronne festonnée (crinière, toison).
function frill(cx, cy, rx, ry, N, f, o) {
  let d = '';
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + i / N * Math.PI * 2, x = n(cx + rx * Math.cos(a)), y = n(cy + ry * Math.sin(a));
    const r = n((rx + ry) / 2 * Math.sin(Math.PI / N) * 1.12);
    d += i ? `A${r} ${r} 0 0 1 ${x} ${y} ` : `M${x} ${y} `;
  }
  return pa(d + 'Z', f, o);
}

// Moitié droite obtenue en miroir de la moitié gauche.
const both = (inner) => inner + g('translate(100 0) scale(-1 1)', inner);

// ------------------------------------------------------------------ les dessins
// k : 'fix' → dessin 100×100 ; 'free' → f(W, H) gère toute taille

const DRAW = {
  // ============================================================ ferme et maison
  // Âne : gris, très longues oreilles, museau clair, tapis de bât.
  donkey: { k: 'fix', f: () => {
    const b = 'M9 60 Q9 46 26 45 H52 Q60 41 64 30 L81 37 Q74 50 72 60 Q70 73 56 73 H26 Q10 73 9 60 Z';
    const hd = 'M63 34 Q64 22 76 23 Q87 26 94 42 Q96 52 87 53 Q79 53 74 45 L68 43 Z';
    return ground(46, 93, 40, 3) + tube('M11 52 Q3 58 6 70', 3, GR_D) + ci(6, 73, 4, INK, NS) +
      legs([24, 52], 66, 9, 90, GR_D) +
      sh(b, GR, 'M9 62 Q40 72 73 54 Q71 73 56 73 H26 Q11 73 9 62 Z', GR_D) + legs([14, 60], 66, 10, 91, GR) + hoofs([14, 60, 24, 52], 9, 86) +
      pa('M28 45 H49 L52 64 Q40 68 26 64 Z', SKY, { sw: 3.5 }) + ln('M27 58 Q40 62 51 58', 3, SUN) +
      pa('M65 27 Q55 30 55 42 L62 44 Q65 38 69 33 Z', DK, { sw: 3.5 }) +
      sh('M66 28 Q52 16 55 5 Q68 8 74 24 Z', GR, 'M66 24 Q58 16 58 10 Q66 14 71 23 Z', ROS_L) + sh('M75 25 Q72 10 80 5 Q89 13 83 27 Z', GR, 'M78 23 Q76 13 80 10 Q85 16 81 24 Z', ROS_L) +
      pa(hd, GR, NS) + pa('M85 38 L92 37 Q97 52 87 53 Q80 52 78 47 Z', CREAM, NS) + pa(hd) + eye(77, 33, 3.4) + ci(90, 45, 1.6, INK, NS);
  } },

  // Chèvre : cornes en arrière, barbiche, tache brune.
  goat: { k: 'fix', f: () => {
    const b = 'M10 56 Q9 42 26 41 H52 Q60 36 64 26 L80 32 Q74 46 72 58 Q70 71 56 71 H26 Q11 71 10 56 Z';
    const hd = 'M62 30 Q64 19 75 20 Q84 22 93 36 Q95 45 87 46 Q79 47 74 41 L67 40 Z';
    return ground(46, 93, 40, 3) + pa('M14 48 Q2 42 5 33 Q14 34 20 43 Z', WH) +
      legs([24, 52], 64, 9, 90, ST_D) +
      sh(b, WH, 'M10 60 Q40 69 73 52 Q71 71 56 71 H26 Q12 71 10 60 Z', ST_D) + marks('M22 42 Q34 37 44 42 Q46 56 34 57 Q22 56 22 42 Z', BR) + pa(b) +
      legs([14, 60], 64, 10, 91, WH) + hoofs([14, 60, 24, 52], 9, 86) +
      pa('M79 43 Q81 50 80 57 Q88 53 88 45 Z', ST_D, { sw: 3.5 }) +
      pa('M76 21 Q74 5 52 8 Q42 12 40 22 Q50 16 57 18 Q64 21 67 27 Z', SUN_L) + ln('M66 9 L63 19 M56 9 L54 17', 2.6, SUN_D) +
      pa(hd, WH) + pa('M67 28 Q54 28 51 38 Q61 42 70 35 Z', BR, { sw: 3.5 }) + eye(76, 30, 3.3) + ln('M91 42 L85 42', 2.4);
  } },

  // Poule : blanche, couchée sur son nid et ses œufs.
  hen: { k: 'fix', f: () => {
    const b = 'M12 58 Q4 38 10 22 Q22 36 38 40 Q54 40 57 28 Q60 13 73 13 Q87 14 86 30 Q90 62 70 74 Q50 82 28 76 Q16 70 12 58 Z';
    return ground(50, 93, 42, 3) +
      pa('M62 15 Q58 4 67 7 Q71 0 76 7 Q84 5 82 16 Z', COR, { sw: 3.5 }) + pa('M80 32 Q90 32 87 42 Q81 46 78 38 Z', COR, { sw: 3 }) + pa('M84 21 L97 28 L84 33 Z', SUN, { sw: 3.5 }) +
      sh(b, WH, 'M86 30 Q90 62 70 74 Q50 82 28 76 Q74 70 74 34 Z', ST_D) + eye(75, 25, 3.6) +
      sh('M22 48 Q34 60 58 50 Q62 68 44 70 Q26 70 22 48 Z', WH, 'M24 58 Q38 68 59 58 Q58 69 44 70 Q30 70 24 58 Z', ST_D) +
      el(30, 74, 8, 9, WD_L, { sw: 3.5 }) + el(66, 75, 8, 9, WD_L, { sw: 3.5 }) +
      sh('M6 72 Q28 82 50 80 Q74 82 94 72 Q92 91 74 91 H26 Q8 91 6 72 Z', WD, 'M8 82 Q50 90 92 82 Q88 91 74 91 H26 Q12 91 8 82 Z', WD_D) + ln('M18 80 l8 5 M36 87 l9 -3 M56 84 l9 3 M74 86 l8 -5', 3, BR_D);
  } },

  // Coq : grande queue en panache, crête, debout.
  rooster: { k: 'fix', f: () => {
    const pl = (d, c) => ln(d, 14.5) + ln(d, 6.5, c);
    return ground(46, 93, 28, 3) +
      pl('M34 56 Q24 40 8 46', MIN_D) + pl('M34 52 Q26 28 8 30', SKY_D) + pl('M36 50 Q34 18 16 15', MIN) + pl('M40 50 Q46 22 32 12', LIL_D) +
      ln('M42 74 V90 H50 M56 72 V90 H64', 8.5) + ln('M42 74 V90 H50 M56 72 V90 H64', 3.4, SUN) +
      sh('M26 56 Q36 54 48 50 L56 26 H76 Q80 44 76 58 Q70 78 50 78 Q30 78 26 56 Z', COR, 'M77 54 Q72 78 50 78 Q34 78 28 64 Q56 74 77 54 Z', COR_D) +
      pa('M54 30 L46 52 L54 49 L58 57 L64 50 L70 57 L75 49 L81 51 L78 28 Z', SUN, { sw: 4 }) +
      pa('M58 20 Q50 8 60 9 Q62 1 69 6 Q77 1 79 9 Q86 10 80 20 Z', COR_D, { sw: 4 }) + pa('M74 34 Q86 34 82 47 Q75 51 72 40 Z', COR_D, { sw: 3.5 }) +
      pa('M82 21 L96 28 L81 33 Z', SUN_L, { sw: 3.5 }) + ci(69, 25, 14, SUN) + eye(73, 23, 3.6) +
      pa('M34 58 Q46 66 60 58 Q58 71 46 71 Q36 70 34 58 Z', MAN, { sw: 3.5 });
  } },

  // Canard colvert : tête verte, sur l'eau.
  duck: { k: 'fix', f: () => {
    const b = 'M5 46 Q18 54 32 50 H60 Q78 52 76 68 Q70 86 42 86 Q12 84 5 46 Z';
    return el(48, 86, 43, 7.5, LAG) +
      pa(b, GR_L, NS) + pa('M58 48 Q79 50 76 68 Q71 84 52 86 Q64 68 58 48 Z', BR, NS) + pa('M8 60 Q26 84 52 78 L50 86 H42 Q16 86 8 60 Z', GR, NS) + pa(b) +
      sh('M20 58 Q38 48 58 60 Q52 76 34 74 Q24 70 20 58 Z', GR, 'M26 68 Q40 74 54 68 Q46 76 34 74 Z', SKY_D) +
      pa('M56 32 V54 Q66 60 77 53 V32 Z', MIN_D) + ln('M57 51 Q66 57 76 50', 9) + ln('M57 51 Q66 57 76 50', 4, WH) +
      pa('M78 24 Q86 32 97 32 Q98 42 80 41 Z', SUN) + eb(67, 28, 16.5, 16, MIN_D, '#1F7D5F', 0.6) + rc(58.5, 34, 16, 9, 3, MIN_D, NS) + hl('M57 23 Q60 17 65 16', MIN, 3.8) + eye(73, 25, 3.6) +
      ln('M12 88 q5 -4 10 0 M70 90 q5 -4 10 0', 3, LAG_L);
  } },

  // Oie : blanche, long cou dressé, pattes orange.
  goose: { k: 'fix', f: () => {
    const nk = 'M62 60 Q72 46 63 34 Q58 24 66 18';
    return ground(46, 94, 30, 3) +
      ln('M38 72 V88 M54 72 V88', 9) + ln('M38 72 V88 M54 72 V88', 3.4, MAN) + pa('M34 91 L42 84 L50 91 Z M50 91 L58 84 L66 91 Z', MAN, { sw: 3.5 }) +
      sh('M5 42 Q20 48 38 44 Q68 40 73 58 Q70 79 44 79 Q14 76 5 42 Z', WH, 'M8 52 Q36 74 73 58 Q70 79 44 79 Q16 76 8 52 Z', GR_L) +
      ln(nk, 20) + ln(nk, 11.5, WH) + pa('M78 14 Q86 18 95 20 Q95 28 78 28 Z', MAN, { sw: 4 }) + ln('M80 23 H91', 2.2) +
      ci(68, 18, 12.5, WH) + rc(59, 24, 11, 10, 4, WH, NS) + eye(72, 16, 3.5) +
      sh('M18 52 Q38 46 56 56 Q50 71 34 69 Q22 65 18 52 Z', WH, 'M22 61 Q38 69 54 60 Q48 71 34 69 Q26 67 22 61 Z', GR_L);
  } },

  // Lapin : longues oreilles, carotte.
  rabbit: { k: 'fix', f: () =>
    ground(50, 93, 30, 3) + ci(26, 78, 8, WH) +
    eb(49, 74, 22, 17, WD_L, WD, 0.7) + el(47, 78, 11, 11, WH, NS) +
    g('rotate(-12 38 24)', el(38, 22, 8.5, 18, WD_L) + el(38, 24, 3.8, 11, ROS, NS)) + g('rotate(14 60 24)', el(60, 22, 8.5, 18, WD_L) + el(60, 24, 3.8, 11, ROS, NS)) +
    eb(49, 48, 24, 19, WD_L, WD, 0.8) + el(49, 56, 11, 8, WH, NS) + rc(45.5, 57, 7, 8, 1.5, WH, { sw: 2.6 }) + eyes(39, 59, 45, 3.7) + nose(49, 51.5, 4.5, ROS) + smile(49, 56, 6) +
    ci(33, 54, 3.6, ROS_L, NS) + ci(65, 54, 3.6, ROS_L, NS) +
    pa('M78 62 Q74 50 80 48 Q83 52 84 56 Q90 50 94 54 Q92 60 86 64 Z', APP, { sw: 3.5 }) + sh('M86 62 Q92 70 84 76 L58 89 Q54 88 56 84 L74 63 Q80 57 86 62 Z', MAN, 'M88 66 Q91 71 84 76 L58 89 L57 87 Z', MAN_D) + ln('M74 68 l5 4 M66 76 l5 4', 2.6, MAN_D) +
    el(62, 74, 6.5, 5, WD_L, { sw: 3.5 }) + el(34, 88, 12, 6, WD_L) + el(62, 90, 11, 5, WD_L) },

  // Chien : oreilles tombantes, collier rouge, langue.
  dog: { k: 'fix', f: () =>
    ground(48, 93, 34, 3) +
    tube('M68 82 Q88 82 88 62', 6, WD_L) +
    sh('M27 91 Q22 66 36 58 H60 Q74 66 69 91 Z', WD_L, 'M60 58 Q74 66 69 91 H58 Z', WD) + el(47, 78, 9, 12, WH, NS) +
    rc(25, 81, 19, 11, 5.5, WD_L) + rc(51, 81, 19, 11, 5.5, WD_L) +
    ln('M32 61 Q48 70 64 61', 11) + ln('M32 61 Q48 70 64 61', 4.6, COR) + ci(48, 71, 5.5, SUN, { sw: 3 }) +
    eb(48, 34, 27, 24, WD_L, WD, 0.84) + pa('M52 11 Q71 12 73 32 Q70 42 60 42 Q50 38 52 11 Z', BR, NS) + el(48, 34, 27, 24) +
    pa('M30 14 Q6 10 7 38 Q10 56 21 52 Q28 42 33 20 Z', BR) + pa('M66 14 Q90 10 89 38 Q86 56 75 52 Q68 42 63 20 Z', BR_D) +
    pa('M43 48 H53 V56 Q53 61 48 61 Q43 61 43 56 Z', ROS, { sw: 3 }) + el(48, 45, 14, 8, WH, NS) + eyes(37, 59, 31, 3.8) + nose(48, 38.5, 6.5) + smile(48, 46, 7) },

  // Chat noir : yeux jaunes en fente, queue dressée, grelot.
  cat: { k: 'fix', f: () => {
    const hd = 'M17 36 L18 8 L35 19 Q45 16 55 19 L72 8 L73 36 Q73 57 45 57 Q17 57 17 36 Z';
    return ground(48, 93, 32, 3) +
      tube('M62 85 Q86 86 82 64 Q78 48 90 44', 6, DK_L) +
      sh('M24 91 Q20 64 34 56 H56 Q70 64 66 91 Z', DK_L, 'M56 56 Q70 64 66 91 H56 Z', DK) + rc(23, 82, 18, 10, 5, WH) + rc(49, 82, 18, 10, 5, WH) +
      sh(hd, DK_L, 'M55 19 L72 8 L73 36 Q73 57 45 57 Q66 48 55 19 Z', DK) + pa('M22 16 L31 21 L23 28 Z M68 16 L59 21 L67 28 Z', ROS, NS) +
      el(33, 34, 7.5, 8, SUN, { sw: 2.6 }) + el(57, 34, 7.5, 8, SUN, { sw: 2.6 }) + el(33.5, 34, 2.2, 6.2, INK, NS) + el(56.5, 34, 2.2, 6.2, INK, NS) +
      el(45, 47, 10, 6.5, WH, NS) + nose(45, 42.5, 4, ROS) + smile(45, 47, 5) + ln('M24 44 L10 41 M24 49 L11 51 M66 44 L80 41 M66 49 L79 51', 2.6) +
      ln('M32 59 Q45 66 58 59', 9.5) + ln('M32 59 Q45 66 58 59', 3.8, COR) + ci(45, 67, 4.8, SUN, { sw: 3 });
  } },

  // ============================================================ forêt et montagne
  // Cerf de profil, dos tacheté, ramure levée.
  deer: { k: 'fix', f: () => {
    const b = 'M10 60 Q9 47 26 46 H50 Q58 44 60 32 L76 37 Q72 52 70 62 Q68 73 55 73 H26 Q11 73 10 60 Z';
    const hd = 'M59 35 Q60 25 71 25 Q80 26 91 38 Q93 45 86 47 Q77 48 72 43 L65 43 Z';
    const an = 'M67 26 Q54 24 50 9 M56 20 L44 22 M75 26 Q86 22 87 8 M82 19 L94 19';
    return ground(44, 93, 38, 3) + pa('M14 52 Q3 50 5 40 Q14 42 19 48 Z', WH) +
      legs([25, 51], 66, 7, 90, BR) + sh(b, WD_D, 'M10 63 Q40 72 72 54 Q69 73 55 73 H26 Q12 73 10 63 Z', BR) +
      [[22, 53], [31, 51], [27, 60], [40, 53], [36, 60], [48, 57]].map(([x, y]) => ci(x, y, 2.4, CREAM, NS)).join('') +
      legs([15, 60], 66, 8, 91, WD_D) + hoofs([15, 60, 25, 51], 7, 86) + pa('M61 46 Q68 50 72 46 Q71 60 65 66 Q58 58 61 46 Z', CREAM, NS) +
      ln(an, 9.5) + ln(an, 3.6, WD_L) + pa('M64 32 Q50 26 48 34 Q54 42 65 39 Z', WD_D, { sw: 3.5 }) +
      pa(hd, WD_D) + eye(74, 34, 3.4) + el(89, 41, 4, 3.4, INK, NS);
  } },

  // Sanglier : crinière hérissée, groin, défenses.
  boar: { k: 'fix', f: () => {
    const b = 'M8 58 Q8 34 34 32 Q58 30 70 42 L90 56 Q95 60 94 67 Q92 73 84 73 Q74 79 62 77 H24 Q9 76 8 58 Z';
    return ground(48, 93, 42, 3) + tube('M9 52 Q2 56 5 66', 2.5, BR_D) +
      legs([24, 52], 70, 11, 91, DK) + pa('M12 46 L10 32 L20 36 L22 23 L32 31 L37 18 L45 29 L54 19 L58 32 L70 28 L70 46 Z', DK) +
      sh(b, BR_D, 'M9 64 Q36 76 66 66 Q80 72 94 67 Q92 73 84 73 Q74 79 62 77 H24 Q11 76 9 64 Z', '#6E4520') + hl('M16 50 Q22 41 34 40', BR, 4.5) +
      legs([13, 59], 70, 12, 92, BR_D) + ln('M17 91 v-3 M21 91 v-3 M63 91 v-3 M67 91 v-3', 2.6) +
      pa('M56 42 Q48 28 58 24 Q69 32 68 43 Z', BR, { sw: 4 }) + eye(75, 51, 3.6) + ln('M70 45 L79 46', 3) +
      el(91.5, 63, 5, 7.5, COR_L, { sw: 3.5 }) + el(91, 61, 1.3, 1.8, INK, NS) + el(91, 66, 1.3, 1.8, INK, NS) + pa('M76 74 Q75 63 82 57 Q88 66 84 74 Z', WH, { sw: 3 });
  } },

  // Hérisson : dôme de piquants, museau clair.
  hedgehog: { k: 'fix', f: () => {
    let d = 'M72 78 ', q = '';
    for (let i = 0; i <= 20; i++) { const a = -0.42 - i * 0.157, R = i % 2 ? 40 : 31; d += `L${n(44 + R * 1.02 * Math.cos(a))} ${n(68 + R * 1.18 * Math.sin(a))} `; }
    for (const [x, y] of [[20, 62], [31, 50], [45, 43], [30, 70], [43, 62]]) q += `M${x} ${y} l-3 -8`;
    return ground(50, 92, 42, 3) +
      pa(`${d}L10 80 Z`, BR_D) + ln(q, 4, WD) +
      sh('M58 50 Q74 50 92 70 Q94 77 85 80 Q80 86 68 86 H22 Q12 86 12 78 Q50 80 54 64 Q54 54 58 50 Z', WD_L, 'M12 78 Q46 82 58 74 Q70 82 85 80 Q80 86 68 86 H22 Q12 86 12 78 Z', WD) +
      ci(59, 53, 6.5, WD_L, { sw: 3.5 }) + ci(59, 53, 2.6, ROS, NS) + eye(74, 64, 4) + ci(91, 71, 4.8, INK, NS) + ln('M84 76 Q79 78 76 75', 2.6) + ci(70, 73, 3.4, COR_L, NS) +
      rc(24, 82, 14, 9, 4, WD_L) + rc(58, 82, 14, 9, 4, WD_L);
  } },

  // Écureuil : immense queue enroulée, gland.
  squirrel: { k: 'fix', f: () =>
    ground(50, 93, 36, 3) +
    sh('M42 90 Q4 90 6 50 Q8 14 34 12 Q54 14 52 32 Q49 42 40 38 Q34 44 48 62 Z', MAN_D, 'M42 90 Q6 90 6 50 Q7 30 16 20 Q12 66 46 76 Z', '#B4601A') + hl('M20 38 Q24 24 34 22', MAN, 5) +
    sh('M36 91 Q32 64 48 54 H66 Q78 68 70 91 Z', MAN_D, 'M54 58 H67 Q77 70 70 91 H58 Q50 74 54 58 Z', CREAM) +
    pa('M49 26 L47 8 L61 18 Z M66 18 L77 8 L77 26 Z', MAN_D, { sw: 4 }) + eb(63, 36, 19, 17, MAN_D, '#B4601A', 0.85) + el(66, 43, 11, 8, CREAM, NS) + eyes(55, 73, 34, 3.8) + nose(65, 38.5, 3.8) + smile(65, 44, 5, 2.4) +
    pa('M74 62 H90 Q91 76 82 80 Q73 76 74 62 Z', WD_L, { sw: 3.5 }) + pa('M71 63 Q72 53 82 53 Q92 53 93 63 Z', BR, { sw: 3.5 }) + ln('M82 53 V49', 3.5) +
    tube('M54 66 Q64 74 73 69', 5, MAN_D) + el(60, 88, 16, 6, MAN_D) },

  // Hibou : grands yeux cerclés, aigrettes, plastron écaillé.
  owl: { k: 'fix', f: () => {
    const b = 'M20 34 L16 10 L36 18 Q50 14 64 18 L84 10 L80 34 Q86 82 50 84 Q14 82 20 34 Z';
    let sc = '';
    for (const [x, y] of [[36, 60], [46, 60], [56, 60], [41, 68], [51, 68]]) sc += `M${x - 1} ${y} q5 6 10 0`;
    return pa('M40 78 L36 97 H64 L60 78 Z', BR_D, { sw: 4 }) +
      sh(b, BR, 'M64 18 L84 10 L80 34 Q86 82 50 84 Q80 66 64 18 Z', BR_D) + pa('M50 48 Q68 48 67 64 Q64 80 50 80 Q36 80 33 64 Q32 48 50 48 Z', WD_L, NS) + ln(sc, 3, WD_D) +
      both(pa('M20 42 Q10 60 24 78 Q36 72 32 54 Q28 44 20 42 Z', BR_D, { sw: 4 }) + ci(35, 34, 14.5, WD_L, { sw: 3.5 }) + ci(36, 34, 9.5, SUN, { sw: 3 }) + ci(37, 34, 5, INK, NS) + ci(39, 31.5, 1.8, WH, NS)) +
      pa('M50 38 L56 46 L50 56 L44 46 Z', MAN, { sw: 3 }) +
      tube('M8 87 H92', 6, WD_D) + ln('M16 86 h12 M72 88 h10', 2.6, WD_L) + ln('M38 83 v7 M44 83 v7 M56 83 v7 M62 83 v7', 4.6, SUN);
  } },

  // Castor : dents, queue plate quadrillée, bûche.
  beaver: { k: 'fix', f: () =>
    ground(48, 93, 40, 3) +
    g('rotate(24 80 66)', el(80, 62, 12, 25, DK_L) + ln('M71 52 L89 66 M70 62 L87 76 M89 52 L71 66 M90 62 L73 76', 2.6)) +
    eb(43, 70, 26, 21, BR, BR_D, 0.75) + el(42, 74, 15, 15, WD_L, NS) +
    ci(23, 21, 7, BR, { sw: 4 }) + ci(63, 21, 7, BR_D, { sw: 4 }) + eb(43, 36, 26, 22, BR, BR_D, 0.82) + hl('M24 32 Q27 22 35 18', WD, 4) +
    rc(37, 49, 12, 13, 2, WH, { sw: 3 }) + ln('M43 50 V61', 2.4) + el(34, 46, 10, 7.5, WD_L, { sw: 3 }) + el(52, 46, 10, 7.5, WD_L, { sw: 3 }) + eyes(32, 54, 31, 3.7) + el(43, 38.5, 6.5, 4.8, INK, NS) +
    sh('M10 74 H68 V89 H10 Z', WD_D, 'M10 82 H68 V89 H10 Z', BR_D) + el(68, 81.5, 5, 7.7, WD_L, { sw: 3.5 }) + el(68, 81.5, 1.6, 3.2, WD_D, NS) + ln('M18 78 h10 M36 85 h9', 2.6, BR_D) + el(26, 74, 6.5, 5, BR, { sw: 3.5 }) + el(52, 74, 6.5, 5, BR, { sw: 3.5 }) },

  // Raton laveur : masque noir, queue annelée.
  raccoon: { k: 'fix', f: () => {
    const hd = 'M8 46 Q14 40 15 32 L17 11 L33 19 Q46 15 59 19 L75 11 L77 32 Q78 40 84 46 Q66 62 46 62 Q26 62 8 46 Z', t = 'M64 84 Q92 86 88 58 Q86 50 90 42';
    return ground(50, 93, 36, 3) +
      ln(t, 20) + ln(t, 12, GR_L) + `<path${at({ d: t, sw: 12, s: DK })} stroke-linecap="butt" stroke-dasharray="7 8"/>` +
      sh('M25 91 Q20 66 34 58 H58 Q72 66 67 91 Z', GR, 'M58 58 Q72 66 67 91 H57 Z', GR_D) + el(46, 78, 11, 11, GR_L, NS) + rc(24, 82, 18, 10, 5, DK) + rc(50, 82, 18, 10, 5, DK) +
      pa(hd, GR, NS) + pa('M10 46 Q20 54 32 50 Q40 48 46 40 Q52 48 60 50 Q72 54 82 46 Q66 62 46 62 Q26 62 10 46 Z', WH, NS) + pa('M46 30 Q34 26 20 34 Q14 44 22 50 Q36 52 43 42 Q46 38 49 42 Q56 52 70 50 Q78 44 72 34 Q58 26 46 30 Z', DK, NS) + ln('M20 32 Q30 24 40 28 M72 32 Q62 24 52 28', 4, WH) + pa(hd) +
      pa('M20 17 L29 21 L20 28 Z M72 17 L63 21 L72 28 Z', DK, NS) + ci(33, 39, 4.6, WH, NS) + ci(59, 39, 4.6, WH, NS) + ci(33.6, 39, 2.8, INK, NS) + ci(58.4, 39, 2.8, INK, NS) + el(46, 48, 5.5, 4.2, INK, NS) + smile(46, 53, 5);
  } },

  // Aigle : ailes grandes ouvertes, tête blanche, bec crochu.
  eagle: { k: 'fix', f: () =>
    ground(50, 94, 26, 3) +
    both(sh('M44 42 Q30 16 4 14 Q3 24 10 29 Q5 34 13 41 Q10 47 19 52 Q19 59 29 61 Q32 68 44 66 Z', BR, 'M10 29 Q24 32 34 44 Q38 54 44 56 V66 Q32 68 29 61 Q19 59 19 52 Q10 47 13 41 Q5 34 10 29 Z', BR_D) + ln('M16 41 Q24 42 30 48 M22 52 Q30 53 35 58', 3)) +
    pa('M40 68 L34 88 L42 85 L50 91 L58 85 L66 88 L60 68 Z', WH) +
    sh('M36 44 H64 Q68 66 50 80 Q32 66 36 44 Z', BR, 'M58 44 H64 Q68 66 50 80 Q62 62 58 44 Z', BR_D) + ln('M44 58 l4 4 l4 -4 M50 67 l3 3 l3 -3', 2.8, WD) +
    ln('M42 78 v7 M46 79 v7 M54 79 v7 M58 78 v7', 5.5, SUN) +
    pa('M58 20 Q80 18 77 37 Q74 42 71 35 Q66 32 58 34 Z', SUN) + pa('M34 28 Q34 9 50 9 Q66 9 65 27 L66 48 L60 44 L55 52 L50 46 L45 52 L40 44 L34 48 Z', WH) + ln('M53 20 L63 23', 4) + eye(58, 26, 3.4) },

  // Renne de face : larges bois, collerette blanche, harnais à grelots.
  reindeer: { k: 'fix', f: () => {
    const an = 'M43 32 Q22 34 15 12 M20 24 L7 25 M27 30 Q31 20 27 11';
    return ground(50, 94, 28, 3) +
      legs([31, 58], 74, 11, 92, BR_D) + hoofs([31, 58], 11, 86) + eb(50, 70, 25, 17, BR, BR_D, 0.7) +
      frill(50, 64, 19, 15, 10, CREAM) +
      both(ln(an, 10.5) + ln(an, 4.4, WD_L) + pa('M36 40 Q22 36 18 44 Q25 51 38 47 Z', BR, { sw: 3.5 })) +
      sh('M34 42 Q34 28 50 28 Q66 28 66 42 L62 60 Q60 70 50 70 Q40 70 38 60 Z', BR, 'M58 29 Q66 32 66 42 L62 60 Q60 70 50 70 Q62 56 58 29 Z', BR_D) +
      el(50, 61, 11, 8, WD_L, NS) + eyes(41.5, 58.5, 45, 3.6) + el(50, 57, 6, 4.4, INK, NS) + ln('M45 65 Q50 68 55 65', 2.6) +
      ln('M27 76 Q50 90 73 76', 11) + ln('M27 76 Q50 90 73 76', 4.8, COR) + ci(37, 82, 3.6, SUN, { sw: 2.6 }) + ci(50, 85, 3.6, SUN, { sw: 2.6 }) + ci(63, 82, 3.6, SUN, { sw: 2.6 });
  } },

  // ============================================================ mer et banquise
  // Requin : gueule ouverte, aileron, ouïes.
  shark: { k: 'free', f: (W, H) => {
    if (W === 200 && H === 100) {
      const b = 'M22 54 Q70 22 122 26 Q164 28 193 48 Q186 56 162 56 L182 66 Q160 80 116 78 Q64 78 22 60 Z';
      return ground(104, 91, 78, 4) + pa('M84 32 Q84 12 104 5 Q106 20 118 32 Z', DK_L) + pa('M60 68 Q56 82 46 86 Q42 76 46 66 Z', DK) +
        pa('M30 57 Q22 34 6 22 Q8 44 14 57 Q8 72 8 86 Q24 78 32 58 Z', DK_L) + pa('M160 52 L190 50 L180 67 Z', COR_D, NS) +
        sh(b, DK_L, 'M22 58 Q80 64 130 58 Q150 54 162 56 L182 66 Q160 80 116 78 Q64 78 22 60 Z', GR_L) + pa('M165 56 l4 8 l5 -8 l4 7 l5 -9 Z', WH, { sw: 2.4 }) +
        pa('M112 66 Q108 84 88 90 Q84 76 94 64 Z', DK) + ln('M124 44 Q120 52 124 60 M132 44 Q128 52 132 60 M140 44 Q136 52 140 60', 3.4) + eye(156, 42, 4.2) + ln('M148 35 L162 38', 3.6) + hl('M66 44 Q88 34 108 34', '#8E93CC', 4.5);
    }
    return cells(W, H, () => {
      const b = 'M18 58 Q36 24 68 27 Q87 30 96 45 Q88 53 73 54 L87 66 Q76 81 52 78 Q30 76 18 64 Z';
      return ground(52, 92, 36, 3) + pa('M38 38 Q38 16 54 7 Q56 20 66 32 Z', DK_L) + pa('M24 60 Q18 42 4 32 Q5 48 10 60 Q4 72 6 84 Q20 80 27 64 Z', DK_L) + pa('M71 50 L95 47 L85 67 Z', COR_D, NS) +
        sh(b, DK_L, 'M18 62 Q46 64 60 56 Q68 52 73 54 L87 66 Q76 81 52 78 Q30 76 18 64 Z', GR_L) + pa('M76 54 l3.5 7 l4 -8 l3.5 5 l3 -8 Z', WH, { sw: 2.4 }) +
        pa('M54 66 Q52 82 36 88 Q32 76 40 64 Z', DK) + ln('M48 46 Q45 52 48 58 M55 45 Q52 51 55 57', 3.2) + eye(72, 40, 3.8) + ln('M65 34 L77 36', 3.4) + hl('M32 47 Q40 36 52 33', '#8E93CC', 4.2);
    });
  } },

  // Baleine : grosse tête ronde, ventre strié, souffle.
  whale: { k: 'free', f: (W, H) => {
    const spout = (x, y) => { const d = `M${x} ${y} V${y - 10} Q${x - 3} ${y - 19} ${x - 12} ${y - 14} M${x} ${y - 10} Q${x + 3} ${y - 19} ${x + 12} ${y - 14}`; return ln(d, 9.5) + ln(d, 3.8, SKY_L); };
    if (W === 200 && H === 100) {
      const b = 'M16 46 Q40 62 76 44 Q104 26 146 26 Q192 28 193 58 Q190 88 130 88 Q44 90 16 46 Z';
      return ground(108, 93, 78, 3) + spout(142, 24) + pa('M24 54 Q26 36 14 30 Q18 22 6 16 Q2 30 6 38 Q8 50 20 56 Z', SKY_D) + pa('M20 52 Q28 34 44 34 Q46 46 28 56 Z', SKY_D) +
        sh(b, SKY_D, 'M36 66 Q90 84 128 64 Q160 58 193 62 Q188 88 130 88 Q64 90 36 66 Z', WH) + ln('M112 72 Q100 80 88 80 M132 68 Q120 80 106 84 M152 66 Q142 80 126 84 M172 66 Q164 80 148 84', 3, GR_D) +
        ln('M192 60 Q168 54 142 62', 3.6) + eye(152, 50, 4.6) + hl('M100 42 Q120 34 142 34', SKY_L, 5) + pa('M112 66 Q108 84 90 92 Q82 78 94 62 Z', '#25689F');
    }
    const b = 'M10 44 Q22 58 36 46 Q48 32 68 32 Q95 33 95 60 Q92 88 56 88 Q16 88 10 44 Z';
    return cells(W, H, () => ground(54, 93, 38, 3) + spout(66, 31) + pa('M14 50 Q18 36 8 31 Q10 24 3 21 Q1 40 10 52 Z', SKY_D) + pa('M12 50 Q16 32 32 32 Q34 44 20 54 Z', SKY_D) +
      sh(b, SKY_D, 'M16 62 Q38 80 60 66 Q78 62 95 64 Q90 88 56 88 Q26 88 16 62 Z', WH) + ln('M56 72 Q50 80 42 81 M68 68 Q62 80 54 84 M80 68 Q76 80 68 84', 3, GR_D) +
      ln('M94 63 Q80 58 64 65', 3.4) + eye(72, 53, 4.2) + hl('M48 46 Q56 40 66 40', SKY_L, 4.5) + pa('M50 66 Q48 80 36 86 Q30 74 38 62 Z', '#25689F', { sw: 4 }));
  } },

  // Pieuvre : tête ronde, bras à ventouses.
  octopus: { k: 'free', f: (W, H) => {
    const wide = W === 200 && H === 100;
    if (!wide && !(W === 100 && H === 100)) return cells(W, H, () => DRAW.octopus.f(100, 100));
    const half = (wide
      ? ['M86 60 Q70 74 46 60 Q22 44 12 58 Q8 68 18 70', 'M88 66 Q72 90 44 80 Q28 74 24 86', 'M94 70 Q88 90 66 90']
      : ['M36 54 Q24 66 13 58 Q4 48 11 41', 'M38 60 Q30 80 13 78 Q5 74 9 67', 'M44 64 Q42 90 24 90']), C = W / 2;
    const L = half.map((d) => ln(d, 17) + ln(d, 9, LIL)).join('') + `<path${at({ d: half.join(' '), sw: 3.6, s: LIL_L })} stroke-dasharray="0.1 9"/>`;
    const hd = `M${C - 27} 36 Q${C - 27} 8 ${C} 8 Q${C + 27} 8 ${C + 27} 36 Q${C + 27} 46 ${C + 20} 54 Q${C + 18} 72 ${C} 72 Q${C - 18} 72 ${C - 20} 54 Q${C - 27} 46 ${C - 27} 36 Z`;
    return ground(C, 94, W * 0.36, 3) + L + g(`translate(${W} 0) scale(-1 1)`, L) +
      sh(hd, LIL, `M${C + 10} 9.5 Q${C + 27} 14 ${C + 27} 36 Q${C + 27} 46 ${C + 20} 54 Q${C + 18} 72 ${C} 72 Q${C + 24} 50 ${C + 10} 9.5 Z`, LIL_D) +
      hl(`M${C - 19} 30 Q${C - 17} 19 ${C - 8} 15`, LIL_L, 4.5) + ci(C - 10, 42, 7, WH, { sw: 3 }) + ci(C + 10, 42, 7, WH, { sw: 3 }) + ci(C - 9, 42.5, 3.8, INK, NS) + ci(C + 9, 42.5, 3.8, INK, NS) + ln(`M${C - 6} 56 Q${C} 61 ${C + 6} 56`, 3) + ci(C - 18, 52, 3, ROS, NS) + ci(C + 18, 52, 3, ROS, NS);
  } },

  // Méduse : ombrelle rose, filaments ondulés.
  jellyfish: { k: 'fix', f: () => {
    const t = 'M24 50 Q16 62 24 72 Q30 80 22 90 M76 50 Q84 62 76 72 Q70 80 78 90', m = 'M42 52 Q34 64 42 74 Q48 82 40 93 M58 52 Q66 64 58 74 Q52 82 60 93';
    const d = 'M11 48 Q10 9 50 9 Q90 9 89 48 Q83 58 76 50 Q70 60 63 51 Q57 61 50 52 Q43 61 37 51 Q30 60 24 50 Q17 58 11 48 Z';
    return tube(t, 3.5, ROS_L) + tube(m, 6.5, ROS) +
      sh(d, ROS, 'M64 11 Q90 18 89 48 Q83 58 76 50 Q72 57 66 54 Q78 34 64 11 Z', ROS_D) + hl('M21 38 Q22 23 36 17', ROS_L, 5) + ci(46, 19, 3, ROS_L, NS) + ci(60, 21, 3.6, ROS_L, NS) + ci(74, 28, 2.6, ROS_L, NS) +
      eyes(39, 61, 36, 4) + ln('M45 42 Q50 47 55 42', 3) + ci(30, 42, 3.6, COR_L, NS) + ci(70, 42, 3.6, COR_L, NS);
  } },

  // Crabe : pinces levées, yeux sur tiges.
  crab: { k: 'fix', f: () => {
    const lg = 'M26 66 L10 66 L5 76 M28 74 L14 78 L11 88 M34 80 L24 87 L24 92';
    return ground(50, 93, 36, 3) +
      both(ln(lg, 9) + ln(lg, 3.4, COR) +
        tube('M30 54 Q16 54 17 42', 6, COR) + pa('M16 44 Q3 38 6 24 Q9 12 21 12 L18 26 L30 17 Q36 28 30 38 Q25 45 16 44 Z', COR) + hl('M12 30 Q12 24 15 20', COR_L, 3.5) + tube('M41 48 L39 34', 3.4, COR) + ci(38, 30, 6.5, WH, { sw: 3.5 }) + ci(39.5, 30, 3.4, INK, NS)) +
      eb(50, 64, 29, 20, COR, COR_D, 0.82) + hl('M28 60 Q31 52 40 49', COR_L, 4.5) + ln('M41 66 Q50 74 59 66', 3.2) + ci(35, 67, 3.6, COR_L, NS) + ci(65, 67, 3.6, COR_L, NS);
  } },

  // Raie vue de dessus : losange, longue queue.
  ray: { k: 'fix', f: () => {
    const b = 'M50 10 Q61 11 66 22 Q78 38 96 42 Q82 62 62 68 Q56 76 50 76 Q44 76 38 68 Q18 62 4 42 Q22 38 34 22 Q39 11 50 10 Z';
    return ground(52, 82, 34, 5) + tube('M50 72 Q50 88 64 87 Q74 85 80 92', 3.5, SKY_D) + both(pa('M42 70 Q34 76 34 84 Q44 84 48 74 Z', SKY_D, { sw: 4 })) +
      sh(b, SKY, 'M66 22 Q78 38 96 42 Q82 62 62 68 Q56 76 50 76 Q68 52 66 22 Z', SKY_D) + hl('M16 44 Q28 40 36 30', SKY_L, 4.5) + ln('M50 40 V64', 3, SKY_D) +
      [[30, 50], [38, 58], [62, 58], [70, 50], [40, 46], [60, 46]].map(([x, y]) => ci(x, y, 2.8, SKY_L, NS)).join('') +
      ci(41, 24, 5.5, WH, { sw: 3 }) + ci(59, 24, 5.5, WH, { sw: 3 }) + ci(41.5, 23.5, 2.9, INK, NS) + ci(58.5, 23.5, 2.9, INK, NS) + ln('M46 32 Q50 35.5 54 32', 2.8);
  } },

  // Hippocampe : museau tube, crête, queue en crosse.
  seahorse: { k: 'fix', f: () => {
    const t = 'M46 68 Q38 90 56 90 Q70 88 66 76 Q58 72 57 80';
    return ln(t, 17) + ln(t, 8.5, SUN) +
      pa('M36 40 Q16 38 15 54 Q18 64 32 62 Z', MAN) + ln('M32 46 L22 48 M32 54 L22 56', 2.8, MAN_D) +
      pa('M40 40 L30 34 L38 28 L31 18 L41 17 L42 7 L52 11 L60 5 L62 17 Z', MAN) +
      sh('M38 40 Q34 28 40 19 Q50 10 63 14 Q70 18 72 24 L90 25 Q94 30 90 35 L72 38 Q66 42 67 50 Q70 68 52 76 Q38 78 34 62 Q32 50 38 40 Z', SUN, 'M34 58 Q50 66 66 46 Q72 68 52 76 Q38 78 34 62 Z', SUN_D) +
      ln('M48 48 Q58 52 66 48 M46 57 Q58 62 67 57 M46 66 Q55 70 62 67', 3, SUN_D) + hl('M44 28 Q46 21 53 20', SUN_L, 4) + eye(60, 25, 4.2) + ci(56, 35, 3.2, COR_L, NS);
  } },

  // Tortue de mer : vue de dessus, nageoires déployées.
  seaturtle: { k: 'fix', f: () =>
    ground(50, 88, 32, 4) + g('rotate(32 50 50)',
      both(pa('M36 34 Q14 22 2 46 Q0 54 4 56 Q18 46 34 50 Z', LAG) + pa('M36 72 Q24 78 24 91 Q36 92 44 78 Z', LAG)) + pa('M46 80 L50 92 L54 80 Z', LAG, { sw: 3.5 }) +
      rc(43, 18, 14, 14, 4, LAG) + el(50, 14, 11, 11.5, LAG) + eyes(45, 55, 12, 3) + ln('M47 5.5 Q50 8 53 5.5', 2.4) +
      eb(50, 54, 23, 28, MIN, MIN_D, 0.7) + pa('M50 38 L61 45 V60 L50 68 L39 60 V45 Z', APP, { sw: 3.5 }) + ln('M50 38 V27 M61 45 L70 39 M61 60 L70 67 M50 68 V81 M39 60 L30 67 M39 45 L30 39', 3.4) + hl('M44 48 L50 44', '#DDF3A8', 3.5)) },

  // Morse : grandes défenses, moustache, sur la glace.
  walrus: { k: 'fix', f: () =>
    pa('M4 80 L14 72 H86 L96 80 L90 97 H10 Z', SKY_L) + ln('M16 92 H60', 3, WH) +
    both(pa('M22 62 Q4 70 6 84 Q18 90 32 78 Z', BR)) +
    sh('M16 78 Q12 46 32 36 H68 Q88 46 84 78 Q68 86 50 85 Q32 86 16 78 Z', WD_D, 'M68 36 Q88 46 84 78 Q72 84 60 85 Q78 60 68 36 Z', BR) +
    eb(50, 31, 28, 23, WD_D, BR, 0.84) + hl('M29 26 Q32 16 41 13', WD, 4.5) +
    pa('M36 50 H47 L45 80 Q43 85 40 80 Z M64 50 H53 L55 80 Q57 85 60 80 Z', WH, { sw: 4 }) +
    ci(37, 45, 12.5, WD_L) + ci(63, 45, 12.5, WD_L) + el(50, 36, 7.5, 5.5, INK, NS) + eyes(35, 65, 27, 3.8) + ln('M29 44 h.1 M35 49 h.1 M37 42 h.1 M71 44 h.1 M65 49 h.1 M63 42 h.1', 3.6) },

  // Ours polaire : blanc, à quatre pattes, de profil.
  polarbear: { k: 'fix', f: () => {
    const b = 'M7 60 Q7 34 34 32 Q48 32 58 28 Q66 18 77 20 Q86 23 94 36 Q97 45 88 48 L77 50 Q74 58 72 66 V91 H55 V76 Q44 80 32 76 V91 H12 Q15 78 9 70 Z';
    return ground(46, 93, 40, 3) + pa('M10 48 Q1 48 4 56 Q7 60 12 58 Z', WH) + legs([26, 48], 70, 15, 90, GR) +
      ci(66, 20, 6.5, WH) + ci(66, 20, 2.4, GR, NS) + sh(b, WH, 'M8 64 Q40 76 73 54 L72 66 V91 H55 V76 Q44 80 32 76 V91 H12 Q15 78 8 64 Z', GR_L) + hl('M54 40 Q58 46 56 54', GR, 3) +
      eye(78, 32, 3.6) + el(92, 38, 5, 4.4, INK, NS) + ln('M87 45 Q82 45 79 42', 2.8) + ln('M18 90 v-4 M24 90 v-4 M61 90 v-4 M67 90 v-4', 2.6);
  } },

  // ============================================================ lointains
  // Koala agrippé à son tronc.
  koala: { k: 'fix', f: () =>
    ground(56, 94, 34, 3) + sh('M66 7 H84 L86 92 H64 Z', WD_D, 'M76 7 H84 L86 92 H76 Z', BR_D) + pa('M83 18 Q92 8 97 18 Q95 29 83 28 Z', APP, { sw: 3.5 }) +
    eb(44, 70, 24, 20, GR, GR_D, 0.8) + el(39, 74, 13, 13, WH, NS) + el(58, 86, 15, 7, GR) + tube('M52 62 Q68 60 78 66', 8, GR) +
    frill(16, 28, 11, 12, 8, GR) + frill(68, 28, 11, 12, 8, GR_D) + el(17, 29, 5, 6, ROS_L, NS) + el(67, 29, 5, 6, ROS_L, NS) +
    eb(42, 38, 25, 22, GR, GR_D, 0.84) + hl('M24 34 Q26 25 33 21', GR_L, 4) + eyes(30, 54, 34, 3.8) + el(42, 40, 6.5, 9, INK, NS) + hl('M40 35 V38', DK_L, 3) + ln('M37 52 Q42 55 47 52', 2.8) },

  // Paresseux suspendu à sa branche, sourire tranquille.
  sloth: { k: 'fix', f: () =>
    ground(50, 95, 20, 2.5) + tube('M7 21 Q50 15 93 21', 7, WD_D) + pa('M84 24 Q94 28 90 40 Q80 36 84 24 Z', APP, { sw: 3.5 }) +
    both(tube('M34 60 Q14 46 23 22', 11, '#B5AB9C') + ln('M18 17 v10 M23.5 16 v11 M29 16 v10', 4.4, CREAM) + tube('M40 80 Q34 92 26 88', 9, '#B5AB9C')) +
    eb(50, 70, 22, 19, ST_D, '#B5AB9C', 0.7) + eb(50, 47, 25, 20, ST_D, '#B5AB9C', 0.84) +
    pa('M50 35 Q70 33 69 48 Q66 62 50 62 Q34 62 31 48 Q30 33 50 35 Z', CREAM, NS) + both(pa('M33 42 Q42 38 46 45 Q44 51 36 52 Q28 54 33 42 Z', BR, NS)) + ci(41, 46, 3.4, INK, NS) + ci(59, 46, 3.4, INK, NS) + ci(42, 45, 1.2, WH, NS) + ci(60, 45, 1.2, WH, NS) +
    nose(50, 49, 4.5) + ln('M41 54 Q50 61 59 54', 3) },

  // Lama : cou laineux, tapis rayé.
  llama: { k: 'fix', f: () =>
    ground(46, 93, 38, 3) + legs([24, 52], 68, 9, 91, WD_L) + legs([15, 60], 68, 10, 92, CREAM) + hoofs([15, 60, 24, 52], 9, 87) +
    pa('M14 52 Q2 46 6 38 Q14 38 20 46 Z', CREAM) + frill(42, 58, 31, 16, 10, CREAM) +
    sh('M57 58 Q54 48 58 42 Q54 34 59 28 L61 20 H76 Q80 28 76 34 Q80 42 76 48 Q79 58 72 64 Z', CREAM, 'M76 22 Q80 28 76 34 Q80 42 76 48 Q79 58 72 64 L66 63 Q74 42 70 24 Z', WD_L) +
    pa('M27 43 Q38 40 50 43 L54 66 Q40 72 24 66 Z', COR, { sw: 4 }) + ln('M26 52 Q39 56 52 52', 4, SUN) + ln('M25 60 Q39 65 53 60', 4, LAG) +
    pa('M61 18 Q56 6 62 5 Q69 9 69 17 Z M71 16 Q70 5 76 5 Q81 10 77 18 Z', CREAM, { sw: 3.5 }) +
    pa('M57 24 Q57 14 69 14 Q78 14 82 20 Q93 20 92 28 Q90 34 79 33 Q57 35 57 24 Z', CREAM) + pa('M84 20 Q93 20 92 28 Q90 33 82 33 Q79 26 84 20 Z', WD_L, NS) + frill(67, 16, 7, 5, 6, WD_L, { sw: 3 }) + eye(74, 23, 3.4) + ci(89, 25, 1.5, INK, NS) + ln('M90 30 L84 29', 2.4) },

  // Toucan : bec immense, plastron blanc, sur sa branche.
  toucan: { k: 'fix', f: () => {
    const b = 'M12 42 Q12 10 36 10 Q56 11 56 34 Q58 72 34 80 Q12 74 12 42 Z', bk = 'M50 16 Q92 10 96 40 Q96 54 90 58 Q86 44 52 42 Q47 28 50 16 Z';
    return pa('M22 66 L14 95 H26 L36 74 Z', DK, { sw: 4 }) +
      sh(b, DK, 'M44 40 Q58 72 34 80 Q14 76 12 50 Q24 72 44 40 Z', DK_D) +
      pa('M30 24 Q44 16 55 26 Q58 52 44 58 Q28 50 30 24 Z', WH, NS) + pa(b) +
      pa('M14 46 Q32 48 34 70 Q22 74 15 62 Z', DK_L, { sw: 3.5 }) +
      pa(bk, SUN, NS) + pa('M52 34 Q82 32 91 56 L90 58 Q86 44 52 42 Z', MAN, NS) + pa('M86 22 Q96 28 96 40 Q96 54 90 58 Q88 46 82 44 Q88 34 86 22 Z', DK, NS) + pa(bk) + ln('M52 32 Q74 29 86 38', 3) +
      ci(40, 26, 7.5, SKY, { sw: 3 }) + eye(41, 26, 4) +
      tube('M6 85 H94', 6, WD_D) + ln('M62 84 h12 M12 86 h8', 2.6, WD_L) + ln('M32 81 v8 M38 81 v8 M44 81 v8', 4.6, SKY);
  } },

  // Caméléon : œil en tourelle, queue en spirale, rayures.
  chameleon: { k: 'fix', f: () => {
    const b = 'M18 60 Q22 32 50 34 L64 18 Q74 24 84 32 Q96 40 95 50 Q90 60 76 58 Q66 74 44 73 Q26 74 18 60 Z', t = 'M22 60 Q5 60 6 76 Q8 89 19 87 Q28 83 23 76 Q17 74 16 79';
    return ln(t, 13) + ln(t, 5.5, MIN) +
      sh(b, MIN, 'M19 62 Q46 72 70 54 Q84 56 95 50 Q90 60 76 58 Q66 74 44 73 Q27 74 19 62 Z', MIN_D) + marks('M30 40 L39 36 L38 58 Z M44 35 L53 33 L50 60 Z M24 50 L28 44 L30 60 Z', SUN) + pa(b) +
      ci(74, 38, 10.5, APP) + ci(76, 38, 5.5, SUN_L, { sw: 2.6 }) + ci(77.5, 38, 2.8, INK, NS) + ln('M94 50 Q86 53 79 50', 3) +
      tube('M36 68 L30 80 M60 66 L66 80', 7, MIN) + tube('M12 88 Q50 80 95 87', 6.5, BR) + ln('M46 85 h12 M76 85 h8', 2.6, WD) + ln('M26 82 v7 M32 81 v7 M63 81 v7 M69 81 v7', 5, MIN_L);
  } },

  // Grenouille : yeux perchés, large sourire, nénuphar.
  frog: { k: 'fix', f: () =>
    pa('M50 74 Q96 72 95 84 Q92 94 50 94 Q8 94 5 84 Q4 74 50 74 Z', MIN_D) +
    both(pa('M30 62 Q6 58 8 78 Q14 86 32 82 Z', APP) + ln('M14 85 H30', 9.5) + ln('M14 85 H30', 4, APP)) +
    eb(50, 68, 24, 19, APP, APP_D, 0.72) + el(50, 72, 14, 13, CREAM, NS) +
    both(ln('M36 72 V86 M30 88 H42', 9.5) + ln('M36 72 V86 M30 88 H42', 4, APP) + ci(29, 24, 12, APP)) +
    sh('M14 44 Q14 24 50 24 Q86 24 86 44 Q86 64 50 64 Q14 64 14 44 Z', APP, 'M74 28 Q86 33 86 44 Q86 64 50 64 Q80 56 74 28 Z', APP_D) + both(ci(29, 24, 7, WH, { sw: 3 }) + ci(30.5, 24, 4, INK, NS)) +
    ln('M24 45 Q50 63 76 45', 3.6) + ci(46, 38, 1.7, INK, NS) + ci(54, 38, 1.7, INK, NS) + ci(23, 51, 3.8, COR_L, NS) + ci(77, 51, 3.8, COR_L, NS) },

  // Suricate : sentinelle debout, yeux cernés.
  meerkat: { k: 'fix', f: () =>
    pa('M10 92 Q18 80 40 82 Q66 78 80 84 Q90 87 92 92 Z', SUN_D) +
    tube('M36 82 Q18 82 14 64', 4.5, WD_D) +
    sh('M36 88 Q28 60 38 42 H62 Q72 60 64 88 Z', WD, 'M56 42 H62 Q72 60 64 88 H54 Q64 62 56 42 Z', WD_D) + el(50, 66, 10, 17, CREAM, NS) +
    tube('M36 52 Q34 66 46 66 M64 52 Q66 66 54 66', 5, WD) + el(41, 88, 10, 5, WD) + el(60, 88, 10, 5, WD) +
    ci(31, 26, 6, BR_D, { sw: 4 }) + ci(69, 26, 6, BR_D, { sw: 4 }) + eb(50, 27, 21, 19, WD, WD_D, 0.8) + el(50, 37, 10, 8, CREAM, NS) +
    g('rotate(-20 40 26)', el(40, 26, 7.5, 6, BR_D, NS)) + g('rotate(20 60 26)', el(60, 26, 7.5, 6, BR_D, NS)) + ci(41, 26, 3.8, INK, NS) + ci(59, 26, 3.8, INK, NS) + ci(42, 24.5, 1.4, WH, NS) + ci(60, 24.5, 1.4, WH, NS) + nose(50, 33, 5) + smile(50, 38.5, 5) },

  // Guépard : assis, taches rondes, larmes noires.
  cheetah: { k: 'fix', f: () => {
    const t = 'M28 86 Q6 88 9 66 Q12 56 6 48', sp = (a, w) => ln(a.map(([x, y]) => `M${x} ${y}h.1`).join(''), w);
    return ground(48, 93, 36, 3) + ln(t, 14.5) + ln(t, 6.5, SUN) + sp([[12, 60], [9, 71], [12, 81]], 5.5) + ci(6.5, 48, 5, INK, NS) +
      sh('M22 91 Q14 62 38 52 H66 Q78 64 73 91 Z', SUN, 'M64 52 Q78 64 73 91 H62 Q72 70 64 52 Z', SUN_D) + el(57, 75, 8, 13, CREAM, NS) + ln('M48 90 Q50 72 38 68', 3.4) +
      sp([[26, 72], [33, 62], [31, 80], [39, 76], [42, 60]], 6) + rc(26, 83, 22, 9, 4.5, SUN) + rc(53, 83, 21, 9, 4.5, SUN) +
      ci(34, 14, 7.5, SUN, { sw: 4 }) + ci(80, 14, 7.5, SUN, { sw: 4 }) + ci(34, 14, 3, INK, NS) + ci(80, 14, 3, INK, NS) +
      eb(57, 34, 27, 24, SUN, SUN_D, 0.84) + el(57, 45, 14, 10, CREAM, NS) + sp([[57, 14.5], [48, 18], [66, 18], [53, 23], [61, 23], [36, 27], [78, 27], [35, 38], [79, 38], [40, 46], [74, 46]], 5) +
      ln('M43 35 Q43 43 47 48 M71 35 Q71 43 67 48', 3.6) + eyes(44, 70, 32, 4) + nose(57, 39.5, 6) + smile(57, 46, 6);
  } },

  // ============================================================ bêtes extraordinaires
  // Dinosaure : grand herbivore à long cou, plaques orange sur le dos.
  dinosaur: { k: 'free', f: (W, H) => {
    if (W === 200 && H === 100) {
      const b = 'M5 72 Q32 70 48 50 Q66 28 98 30 Q124 32 138 44 Q148 40 149 24 Q152 9 170 10 Q184 12 194 24 Q196 34 184 36 L170 37 Q168 62 146 72 L142 78 V91 H124 V80 Q104 86 84 80 V91 H66 L62 78 Q34 88 5 72 Z';
      return ground(104, 93, 72, 3) + legs([84, 108], 72, 15, 90, '#1A9DB0') +
        pa('M50 50 L48 34 L62 38 L66 22 L80 31 L90 14 L102 30 L116 18 L122 34 L136 28 L138 46 Z', MAN) +
        sh(b, LAG, 'M5 72 Q50 82 90 72 Q140 72 158 38 L170 37 Q168 62 146 72 L142 78 V91 H124 V80 Q104 86 84 80 V91 H66 L62 78 Q34 88 5 72 Z', '#1A9DB0') +
        hl('M66 46 Q78 38 94 38', LAG_L, 5) + ci(80, 56, 5, LAG_L, NS) + ci(97, 50, 4, LAG_L, NS) + ci(111, 60, 5, LAG_L, NS) + ci(62, 64, 3.5, LAG_L, NS) +
        eye(171, 21, 4.4) + ci(189, 23, 1.7, INK, NS) + ln('M191 30 Q182 32 176 28', 3) + ci(168, 30, 3.2, COR_L, NS) + ln('M72 90 v-3 M78 90 v-3 M130 90 v-3 M136 90 v-3', 3);
    }
    return cells(W, H, () => {
      const b = 'M5 80 Q14 72 16 60 Q22 42 42 44 Q56 46 60 36 Q60 12 76 11 Q88 12 95 23 Q97 33 86 35 L77 36 Q80 58 70 70 V91 H54 V80 Q42 82 34 80 V91 H18 V80 Q12 84 5 80 Z';
      return ground(46, 93, 38, 3) + legs([32, 46], 72, 12, 89, '#1A9DB0') +
        pa('M12 64 L6 52 L18 52 L18 38 L30 44 L36 29 L46 43 L56 30 L64 44 Z', MAN) +
        sh(b, LAG, 'M5 80 Q14 72 16 66 Q48 76 66 38 L77 36 Q80 58 70 70 V91 H54 V80 Q42 82 34 80 V91 H18 V80 Q12 84 5 80 Z', '#1A9DB0') +
        hl('M24 56 Q30 50 40 51', LAG_L, 4.5) + ci(34, 63, 3.6, LAG_L, NS) + ci(47, 57, 3, LAG_L, NS) + eye(76, 21, 4) + ci(90, 22, 1.6, INK, NS) + ln('M92 29 Q85 31 80 27', 2.8) + ln('M23 90 v-3 M28 90 v-3 M59 90 v-3 M64 90 v-3', 2.6);
    });
  } },

  // Licorne : robe blanche, corne dorée, crinière et queue lilas et rose, sabots dorés.
  unicorn: { k: 'fix', f: () => {
    const b = 'M12 60 Q11 46 28 45 H52 Q60 41 63 30 L80 37 Q74 50 73 60 Q71 73 57 73 H28 Q13 73 12 60 Z';
    const hd = 'M62 33 Q63 21 75 21 Q86 24 93 40 Q95 49 87 51 Q79 51 74 43 L67 42 Z';
    return ground(46, 93, 40, 3) +
      pa('M18 48 Q4 42 4 60 Q9 66 4 76 Q8 86 18 82 Q24 72 19 62 Z', LIL) + ln('M14 54 Q12 64 14 74', 4, ROS) +
      legs([26, 52], 66, 9, 90, LIL_L) +
      sh(b, WH, 'M12 62 Q42 72 73 54 Q72 73 57 73 H28 Q14 73 12 62 Z', LIL_L) + legs([16, 61], 66, 10, 91, WH) + hoofs([16, 61, 26, 52], 9, 86, SUN) +
      pa('M73 23 L94 3 L87 29 Z', SUN, { sw: 4 }) + ln('M83 17 L87 20', 3, SUN_D) +
      pa('M63 24 L61 9 L73 20 Z', WH, { sw: 4 }) + pa(hd, WH) + eye(77, 32, 3.7) + ci(89.5, 43, 1.6, INK, NS) + ci(80, 41, 3.2, ROS_L, NS) +
      pa('M77 20 Q66 12 57 20 Q46 24 50 34 Q42 40 46 50 Q50 58 60 53 Q58 46 63 42 Q61 36 67 32 Q70 24 77 20 Z', LIL) + ln('M66 22 Q56 26 57 34 Q51 40 53 48', 4, ROS);
  } },
};

// Cadrage fin : tout reste à 3 unités au moins du bord (clé suivie de 2 : version 2×1).
const FIT = {
  donkey: 'translate(3.9 3.6) scale(0.96)',
  goat: 'translate(1.2 0.0) scale(1)',
  hen: 'translate(-0.1 1.8) scale(0.98)',
  rooster: 'translate(2.8 3.6) scale(0.96)',
  duck: 'translate(0.6 2.7) scale(0.97)',
  rabbit: 'translate(-4.5 1.7) scale(0.98)',
  deer: 'translate(1.0 2.7) scale(0.97)',
  boar: 'translate(4.6 5.4) scale(0.94)',
  hedgehog: 'translate(2.2 0.9) scale(0.99)',
  owl: 'translate(2.6 3.0) scale(0.95)',
  beaver: 'translate(-1.9 0.0) scale(1)',
  raccoon: 'translate(-2.2 0.9) scale(0.99)',
  eagle: 'translate(2.1 3.6) scale(0.96)',
  reindeer: 'translate(1.6 2.7) scale(0.97)',
  shark: 'translate(1.6 2.7) scale(0.97)',
  whale: 'translate(3.3 3.6) scale(0.96)',
  whale2: 'translate(1.4 0.0) scale(1)',
  octopus: 'translate(4.6 7.4) scale(0.91)',
  octopus2: 'translate(1.1 -0.4) scale(0.99)',
  jellyfish: 'translate(0.0 -3.2) scale(1)',
  crab: 'translate(3.1 5.4) scale(0.94)',
  ray: 'translate(1.6 2.2) scale(0.97)',
  seahorse: 'translate(-2.3 0.6) scale(0.98)',
  seaturtle: 'translate(1.5 -1.7) scale(0.98)',
  walrus: 'translate(1.6 0.8) scale(0.97)',
  polarbear: 'translate(2.6 2.7) scale(0.97)',
  koala: 'translate(2.2 3.6) scale(0.96)',
  sloth: 'translate(4.1 7.2) scale(0.92)',
  toucan: 'translate(4.6 8.1) scale(0.91)',
  chameleon: 'translate(3.8 8.1) scale(0.91)',
  cheetah: 'translate(4.5 0.0) scale(1)',
  unicorn: 'translate(1.7 2.2) scale(0.99)',
};

function unknown(W, H) {
  const s = Math.min(W, H) / 100, cx = W / 2, cy = H / 2;
  return rc(8, 8, W - 16, H - 16, 12, CREAM, { sw: 3, 'stroke-dasharray': '7 6' }) +
    g(`translate(${cx} ${cy}) scale(${n(s)})`,
      ci(0, 0, 24, SUN) +
      ln('M-8 -6 Q-8 -15 0 -15 Q9 -15 9 -7 Q9 -1 0 2 V7', 6) + ci(0, 15, 3.6, INK, NS));
}

function cells(W, H, f) {
  let s = '';
  for (let y = 0; y < H; y += 100) for (let x = 0; x < W; x += 100) s += x || y ? g(`translate(${x} ${y})`, f()) : f();
  return s;
}

function render(def, W, H) {
  switch (def.k) {
    case 'fix':
      if (W === H) return W === 100 ? def.f() : g(`scale(${W / 100})`, def.f());
      return cells(W, H, def.f);
    case 'free':
      return def.f(W, H);
    case 'rot': {
      const rot = (def.o === 'h' && H > W) || (def.o === 'v' && W > H);
      return rot ? g(`translate(${W} 0) rotate(90)`, def.f(H, W)) : def.f(W, H);
    }
    default:
      return unknown(W, H);
  }
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

export const OBJECT_TYPES = Object.keys(DRAW);

export function objectSVG(type, { w = 1, h = 1 } = {}) {
  w = Math.max(1, Math.round(Number(w) || 1));
  h = Math.max(1, Math.round(Number(h) || 1));
  const W = w * 100, H = h * 100;
  const def = Object.prototype.hasOwnProperty.call(DRAW, type) ? DRAW[type] : null;
  let body;
  try {
    body = def ? render(def, W, H) : unknown(W, H);
    const fit = h === 1 && w <= 2 && FIT[w === 2 ? `${type}2` : type];
    if (fit) body = g(fit, body);
  } catch (e) {
    body = unknown(W, H);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="alibi-obj" data-type="${esc(type)}"><g fill="none" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}
