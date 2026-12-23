// Alibi — les ANIMAUX (et quelques accessoires de zoo et de ferme), style « Cartoon franc ».
// Lot PROPOSÉ, pas encore branché dans le jeu : seule la planche tools/animals.html l'importe.
// Module pur : aucun DOM. objectSVG(type, { w, h }) → <svg viewBox="0 0 w*100 h*100"> ; 100 unités par
// case, marge ≈ 6. Autonome : les petits outils de dessin sont recopiés de art-objects-c.js.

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
const ST = '#E9E2D6', ST_D = '#CFC6B8';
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

// ------------------------------------------------------------------ les dessins
// k : 'fix' → dessin 100×100 ; 'free' → f(W, H) gère toute taille ; 'rot' → pivoté si besoin

const DRAW = {
  // ============================================================ félins, ours, singes : de face
  lion: { k: 'fix', f: () =>
    ground(50, 93, 36, 3) +
    tube('M70 82 Q90 86 88 68', 4, SUN) + ci(88, 64, 6.5, BR) +
    sh('M29 90 Q26 62 40 58 H60 Q74 62 71 90 Z', SUN, 'M60 60 Q74 64 71 90 H60 Z', SUN_D) +
    rc(28, 81, 19, 11, 5.5, SUN) + rc(53, 81, 19, 11, 5.5, SUN) +
    frill(50, 40, 33, 31, 13, MAN_D) + frill(50, 40, 25, 24, 11, BR, NS) +
    ci(29, 21, 6.5, SUN, { sw: 3.5 }) + ci(71, 21, 6.5, SUN, { sw: 3.5 }) +
    eb(50, 41, 22, 21, SUN, SUN_D, 0.72, { sw: 3.5 }) + hl('M33 35 Q35 28 41 25', SUN_L, 3.5) +
    el(50, 51, 12, 8.5, CREAM, NS) + eyes(41, 59, 38, 3.6) + nose(50, 45.5, 5.5) + smile(50, 51, 6) },

  tiger: { k: 'fix', f: () => {
    const hd = 'M36 36 Q36 14 62 14 Q90 14 90 38 Q94 50 84 58 Q76 66 63 66 Q49 66 41 58 Q32 50 36 36 Z';
    return ground(48, 93, 40, 3) +
      tube('M14 58 Q2 40 12 24', 7, MAN) + ln('M6.5 40 H12 M5.5 50 L12 48', 3.5) + ci(12.5, 23, 4, INK, NS) +
      legs([14, 34], 66, 13, 91, MAN_D) + legs([24, 52], 68, 14, 92, MAN) +
      sh('M9 62 Q9 44 28 44 H60 Q72 46 70 62 Q68 80 52 79 H26 Q9 80 9 62 Z', MAN, 'M12 70 Q34 76 68 68 Q64 80 52 79 H26 Q15 79 12 70 Z', MAN_D) +
      marks('M16 46 L23 45 L22 60 Z M27 44 L34 44 L31 62 Z M12 66 L22 69 L13 73 Z M24 82 h9 l-9 4 Z M66 82 h-9 l9 4 Z') +
      ci(42, 18, 8, MAN) + ci(84, 18, 8, MAN) + ci(42, 18, 3, INK, NS) + ci(84, 18, 3, INK, NS) +
      sh(hd, MAN, 'M78 18 Q90 24 90 38 Q94 50 84 58 Q78 64 70 65 Q84 44 78 18 Z', MAN_D) +
      pa('M37 46 Q46 42 52 48 Q63 42 74 48 Q80 42 89 46 Q89 54 82 59 Q75 65 63 65 Q51 65 43 59 Q36 53 37 46 Z', CREAM, NS) + pa(hd) +
      marks('M59 15 H67 L63 30 Z M49 17 L55 15 L56 27 Z M77 17 L71 15 L70 27 Z M36 38 L46 41 L35 45 Z M90 38 L80 41 L92 45 Z M39 53 L47 53 L43 58 Z M87 53 L79 53 L83 58 Z') +
      eyes(52, 74, 40, 3.8) + nose(63, 48, 5.5, ROS) + smile(63, 54.5, 6);
  } },

  bear: { k: 'fix', f: () =>
    ground(50, 93, 36, 3) +
    eb(50, 70, 31, 22, BR, BR_D, 0.7) + el(50, 74, 17, 15, WD_L, NS) +
    el(22, 63, 8, 13, BR) + el(78, 63, 8, 13, BR_D) +
    el(30, 86, 12, 7.5, BR) + el(70, 86, 12, 7.5, BR) + el(30, 87, 5.5, 3.2, WD_L, NS) + el(70, 87, 5.5, 3.2, WD_L, NS) +
    ci(26, 17, 10.5, BR) + ci(74, 17, 10.5, BR) + ci(26, 17, 4.5, WD_L, NS) + ci(74, 17, 4.5, WD_L, NS) +
    eb(50, 34, 31, 25, BR, BR_D, 0.72) + hl('M26 30 Q28 20 37 15', WD, 4) +
    el(50, 43, 15, 11, WD_L, { sw: 3 }) + eyes(37, 63, 30, 3.6) + nose(50, 37.5, 6.5) + smile(50, 45, 6) },

  panda: { k: 'fix', f: () =>
    ground(50, 93, 36, 3) +
    eb(50, 71, 30, 21, WH, GR_L, 0.7) +
    el(29, 86, 13, 7.5, DK) + el(71, 86, 13, 7.5, DK) + el(28, 86.5, 5.5, 3, GR, NS) + el(72, 86.5, 5.5, 3, GR, NS) +
    tube('M86 90 L73 44', 4.5, APP) + ln('M83 78 l6 -2 M78 61 l6 -2', 3) + pa('M73 46 Q60 48 58 38 Q70 36 73 46 Z M75 44 Q76 32 90 34 Q88 46 75 44 Z', APP, { sw: 3 }) +
    pa('M21 58 Q14 74 28 78 Q38 76 38 66 Q32 58 28 55 Z', DK) + pa('M72 56 Q86 60 84 70 Q76 78 64 72 Q62 66 65 63 Z', DK) +
    ci(23, 15, 10.5, DK) + ci(74, 15, 10.5, DK) +
    eb(48, 34, 32, 25, WH, GR_L, 0.76) +
    g('rotate(28 35 33)', el(35, 33, 7.5, 10, DK, NS)) + g('rotate(-28 61 33)', el(61, 33, 7.5, 10, DK, NS)) +
    ci(37, 32, 3.4, WH, NS) + ci(59, 32, 3.4, WH, NS) + ci(37.6, 32.4, 1.8, INK, NS) + ci(58.4, 32.4, 1.8, INK, NS) +
    nose(48, 41, 5) + smile(48, 47, 5.5) },

  gorilla: { k: 'fix', f: () => {
    const b = 'M7 82 Q4 46 26 32 Q50 20 74 32 Q96 46 93 82 Q92 91 82 91 Q72 91 73 80 L70 68 Q50 78 30 68 L27 80 Q28 91 18 91 Q8 91 7 82 Z';
    return ground(50, 94, 44, 3) +
      rc(33, 66, 15, 25, 6, DK_D) + rc(52, 66, 15, 25, 6, DK_D) +
      sh(b, DK, 'M74 32 Q96 46 93 82 Q92 91 82 91 Q78 91 76 88 Q86 60 74 32 Z', DK_D) +
      hl('M14 66 Q15 52 24 44', DK_L, 4.5) + pa('M33 58 Q50 52 67 58 Q64 71 50 72 Q36 71 33 58 Z', GR_D, NS) + ln('M50 61 V69', 3) +
      ln('M13 88 V84 M20 88 V84 M80 88 V84 M87 88 V84', 2.6, DK_L) +
      ci(27, 31, 6, GR_D, { sw: 3.5 }) + ci(73, 31, 6, GR_D, { sw: 3.5 }) +
      pa('M28 34 Q28 5 50 5 Q72 5 72 34 Q72 55 50 55 Q28 55 28 34 Z', DK) + hl('M36 18 Q40 12 47 11', DK_L, 4) +
      pa('M50 27 Q43 20 36 26 Q32 32 36 38 Q32 52 50 52 Q68 52 64 38 Q68 32 64 26 Q57 20 50 27 Z', GR, { sw: 3 }) +
      ln('M36 27 L46 29 M64 27 L54 29', 3.4) + eyes(43, 57, 33, 3) + ci(47, 40, 1.9, INK, NS) + ci(53, 40, 1.9, INK, NS) + ln('M42 46 Q50 49 58 46', 2.8);
  } },

  monkey: { k: 'fix', f: () =>
    ground(48, 93, 32, 3) +
    tube('M64 84 Q92 88 90 64 Q88 50 78 54 Q72 60 80 65', 4.5, WD_D) +
    eb(46, 72, 21, 19, WD_D, BR, 0.7) + el(45, 75, 11, 13, WD_L, NS) +
    el(31, 87, 12, 5.5, WD_D) + el(61, 87, 12, 5.5, WD_D) +
    tube('M28 64 Q16 72 22 80', 6, WD_D) +
    ln('M64 64 Q74 66 73 50', 14) + ln('M64 64 Q74 66 73 50', 6, WD_D) +
    pa('M70 52 Q86 48 84 26 L88 23 L91 27 Q95 54 74 60 Z', SUN, { sw: 3.5 }) +
    ci(17, 36, 10.5, WD_D) + ci(17, 36, 5, ROS_L, NS) + ci(75, 36, 10.5, BR) + ci(75, 36, 5, ROS_L, NS) +
    pa('M42 12 Q40 4 48 4 M48 11 Q50 5 55 6', null, { sw: 4 }) +
    eb(46, 34, 26, 24, WD_D, BR, 0.78) +
    pa('M46 26 Q38 17 29 25 Q24 33 30 39 Q27 54 46 54 Q65 54 62 39 Q68 33 63 25 Q54 17 46 26 Z', WD_L, { sw: 3 }) +
    eyes(38, 54, 33, 3.6) + ci(44, 41, 1.5, INK, NS) + ci(48.5, 41, 1.5, INK, NS) + pa('M37 45 H55 Q52 51 46 51 Q40 51 37 45 Z', COR_D, { sw: 2.6 }) },

  // ============================================================ canidés
  // Loup assis, museau vers le ciel : la silhouette qui hurle le distingue du renard.
  wolf: { k: 'fix', f: () => {
    const b = 'M30 91 Q22 70 34 54 Q40 40 40 28 L36 12 L52 20 Q60 19 66 11 L78 3 Q90 3 88 13 L73 23 L83 26 Q86 33 77 36 L70 41 Q66 46 68 54 Q74 64 70 78 L71 91 Z';
    return ground(46, 94, 38, 3) +
      sh('M34 90 Q8 94 7 72 Q7 60 14 54 Q18 68 36 72 Z', GR_D, 'M7 72 Q7 60 14 54 Q15 60 19 64 Q12 68 8 78 Z', GR_L) +
      sh(b, GR_D, 'M73 23 L83 26 Q86 33 77 36 L70 41 Q66 46 68 54 Q74 64 70 78 L71 91 H56 Q62 76 56 62 Q48 42 58 33 Z', GR_L) +
      pa('M52 20 L57 5 Q50 8 40 26 Z', DK_L, { sw: 3.5 }) +
      el(83, 7.5, 5.5, 4.6, INK, NS) + ln('M56 25 Q61 27 63 21', 3.2) +
      sh('M27 91 Q22 68 38 64 Q56 64 52 91 Z', GR_D, 'M28 80 Q38 88 52 84 L52 91 H27 Z', '#7D7299') +
      rc(28, 84, 24, 8, 4, GR_L) + rc(56, 84, 19, 8, 4, GR_L) + hl('M33 74 Q35 70 40 70', GR_L, 3.5);
  } },

  fox: { k: 'fix', f: () => {
    const hd = 'M12 10 L32 18 Q44 13 56 18 L76 10 L74 34 Q82 42 84 46 Q66 50 44 66 Q22 50 4 46 Q6 42 14 34 Z';
    return ground(52, 93, 38, 3) +
      sh('M58 90 Q96 92 95 62 Q94 46 80 38 Q82 52 72 60 Q58 70 58 90 Z', MAN, 'M66 90 Q96 90 95 62 Q95 54 90 47 Q92 76 66 90 Z', MAN_D) +
      pa('M80 38 Q94 46 95 62 L88 60 L85 65 L79 59 L74 58 Q82 52 80 38 Z', CREAM, { sw: 3.5 }) +
      sh('M24 91 Q18 66 34 52 H54 Q70 66 64 91 Z', MAN, 'M54 56 Q70 66 64 91 H54 Z', MAN_D) + pa('M34 58 H54 Q55 72 44 80 Q33 72 34 58 Z', CREAM, NS) +
      rc(24, 82, 18, 10, 5, DK) + rc(46, 82, 18, 10, 5, DK) +
      sh(hd, MAN, 'M56 18 L76 10 L74 34 Q82 42 84 46 Q78 47 72 49 Q70 30 56 18 Z', MAN_D) +
      pa('M4 46 Q22 40 36 48 L44 56 L52 48 Q66 40 84 46 Q66 50 44 66 Q22 50 4 46 Z', CREAM, NS) + pa(hd) +
      pa('M16 15 L27 20 L18 28 Z M72 15 L61 20 L70 28 Z', DK, NS) + eyes(30, 58, 36, 3.8) + el(44, 61, 5.5, 4.5, INK, NS);
  } },

  // ============================================================ grands herbivores : de profil, tête à droite
  elephant: { k: 'free', f: (W, H) => {
    if (W === 200 && H === 100) return ground(92, 93, 78, 3) +
      tube('M16 46 Q6 54 9 68', 3.5, GR_D) + ci(9, 71, 3.5, INK, NS) +
      legs([28, 82], 62, 19, 90, GR_D) +
      sh('M14 52 Q16 14 62 14 H96 Q128 18 128 52 V90 H106 V74 Q80 80 50 74 V90 H26 Q28 78 18 68 Q14 60 14 52 Z', GR, 'M18 66 Q60 80 128 62 V90 H106 V74 Q80 80 50 74 V90 H26 Q28 78 18 66 Z', GR_D) +
      hl('M28 36 Q36 22 58 21', GR_L, 4.5) + ln('M31 90 v-3 M38 90 v-3 M112 90 v-3 M119 90 v-3', 3) +
      ln('M150 50 Q160 74 176 70 Q190 64 184 44', 22) + ln('M150 50 Q160 74 176 70 Q190 64 184 44', 13, GR) + ln('M160 69 l5 -8 M173 73 l-1 -9 M186 65 l-8 -5', 2.6, GR_D) +
      pa('M142 58 Q150 74 164 82 Q150 84 138 66 Z', WH, { sw: 3.5 }) +
      eb(138, 40, 26, 29, GR, GR_D, 0.8) + hl('M146 17 Q153 21 156 28', GR_L, 4) + eye(149, 38, 4) + ln('M144 29 Q149 27 153 30', 3) +
      sh('M124 18 Q92 8 88 40 Q88 66 110 72 Q126 66 130 46 Q132 28 124 18 Z', GR, 'M120 26 Q99 20 97 41 Q98 58 110 63 Q121 58 123 44 Q124 32 120 26 Z', ROS_L);
    const f = () => ground(48, 93, 42, 3) +
      tube('M10 50 Q3 58 6 68', 3, GR_D) + legs([19, 48], 66, 13, 90, GR_D) +
      sh('M8 56 Q8 28 34 26 H52 Q72 30 70 58 V90 H54 V76 Q42 80 28 76 V90 H12 Q14 76 9 66 Z', GR, 'M9 66 Q36 78 70 64 V90 H54 V76 Q42 80 28 76 V90 H12 Q14 76 9 66 Z', GR_D) +
      hl('M15 46 Q19 34 32 32', GR_L, 4) +
      ln('M80 44 Q88 62 84 76 Q83 84 92 80', 19) + ln('M80 44 Q88 62 84 76 Q83 84 92 80', 10.5, GR) + ln('M81 62 l9 -2 M80 71 l9 1', 2.4, GR_D) +
      pa('M70 56 Q72 68 80 74 Q68 74 64 60 Z', WH, { sw: 3 }) +
      eb(68, 38, 21, 23, GR, GR_D, 0.85) + eye(78, 37, 3.6) +
      sh('M58 18 Q30 6 27 36 Q27 58 46 64 Q60 58 62 42 Q64 26 58 18 Z', GR, 'M54 25 Q37 18 35 37 Q36 51 46 55 Q54 50 55 40 Q57 30 54 25 Z', ROS_L);
    return cells(W, H, f);
  } },

  giraffe: { k: 'free', f: (W, H) => {
    const tall = H > W, k = tall ? 1 : 0;
    const head = (x, y) => g(`translate(${x} ${y})`,
      ln('M-3 -9 L-5 -18 M6 -9 L6 -18', 4) + ci(-5, -19, 3.4, BR, { sw: 3 }) + ci(6, -19, 3.4, BR, { sw: 3 }) +
      pa('M-8 -5 Q-20 -13 -22 -4 Q-17 2 -8 1 Z', SUN, { sw: 3.5 }) +
      pa('M-10 -2 Q-8 -12 4 -11 Q13 -10 18 -2 Q24 2 22 8 Q18 13 8 11 Q-9 13 -10 -2 Z', SUN) + pa('M14 -2 Q23 1 22 8 Q19 12 13 11 Q10 4 14 -2 Z', WD_L, NS) +
      pa('M-10 -2 Q-8 -12 4 -11 Q13 -10 18 -2 Q24 2 22 8 Q18 13 8 11 Q-9 13 -10 -2 Z') + eye(4, -2, 3.2) + ci(18.5, 4, 1.4, INK, NS));
    if (tall) {
      const b = 'M16 126 Q16 106 36 106 Q46 104 48 90 L52 44 H69 Q70 84 78 112 Q80 138 64 142 H30 Q16 142 16 126 Z';
      return ground(48, 193, 40, 4) +
        tube('M17 118 Q7 130 10 144', 3.5, SUN) + ci(10, 148, 4.5, BR, { sw: 3.5 }) +
        legs([28, 56], 130, 10, 186, SUN_D) + hoofs([28, 56], 10, 183, BR_D) +
        sh(b, SUN, 'M16 128 Q46 138 79 122 Q78 140 64 142 H30 Q16 142 16 128 Z', SUN_D) +
        marks('M55 52 h8 l2 9 l-7 3 l-5 -4 Z M58 70 l8 -1 l2 10 l-9 2 Z M53 88 l9 0 l2 11 l-9 4 l-5 -6 Z M69 92 l3 9 l-4 3 l-2 -8 Z M24 113 l9 -2 l4 8 l-7 6 l-7 -4 Z M43 112 l11 -2 l3 10 l-9 5 l-6 -5 Z M64 112 l9 1 l1 9 l-9 2 Z M33 128 l9 0 l1 8 l-9 1 Z M54 128 l9 0 l1 8 l-10 0 Z M21 126 l6 3 l-2 6 l-4 -4 Z', BR) + pa(b) +
        ln('M51 50 L47 90 Q45 98 40 102', 5.5) + ln('M51 50 L47 90 Q45 98 40 102', 2, BR) +
        legs([18, 66], 130, 11, 190, SUN) + marks('M20 140 h7 v7 h-7 Z M68 138 h7 v8 h-7 Z M21 154 h5 v6 h-5 Z M69 153 h5 v6 h-5 Z', BR) + hoofs([18, 66], 11, 187, BR_D) + head(62, 34);
    }
    const f = () => {
      const b = 'M12 62 Q12 50 26 50 H38 Q46 48 50 38 L56 22 H72 L68 56 Q66 74 54 74 H24 Q12 74 12 62 Z';
      return ground(44, 93, 36, 3) + tube('M13 58 Q5 64 7 74', 2.5, SUN) + ci(7, 76, 3, BR, NS) +
        legs([24, 48], 66, 8, 89, SUN_D) + sh(b, SUN, 'M12 63 Q40 72 68 58 Q66 74 54 74 H24 Q12 74 12 63 Z', SUN_D) +
        marks('M58 29 h7 l1 8 h-8 Z M53 43 l9 -1 l1 10 l-9 2 l-4 -5 Z M37 55 l9 0 l1 9 l-10 1 Z M20 54 l9 0 l2 9 l-9 2 l-4 -6 Z M52 60 l9 -2 l-2 9 l-6 1 Z', BR) + pa(b) +
        legs([15, 57], 66, 9, 92, SUN) + hoofs([15, 57], 9, 87, BR_D) + g('translate(71 23)', g('scale(1.08)', head(0, 0)));
    };
    return cells(W, H, f);
  } },

  zebra: { k: 'fix', f: () => {
    const b = 'M10 54 Q9 39 26 38 H52 Q62 30 66 16 L82 22 Q74 38 72 54 Q70 68 56 68 H26 Q11 68 10 54 Z';
    const hd = 'M65 18 Q68 7 79 9 Q87 12 93 29 Q95 39 87 39 Q80 39 76 32 L69 29 Z';
    return ground(46, 93, 40, 3) + tube('M12 46 Q3 52 6 68', 3, WH) + ci(6, 71, 4, INK, NS) +
      legs([24, 52], 60, 9, 90, GR_L) + ln('M25 74 h7 M53 74 h7', 3.5) +
      sh(b, WH, 'M10 57 Q40 66 72 50 Q71 68 56 68 H26 Q12 68 10 57 Z', GR_L) +
      marks('M18 39 L24 38 L23 58 Z M29 38 H36 L34 60 Z M41 38 H48 L44 60 Z M53 37 L59 32 L56 56 Z M63 24 L74 34 L73 38 L61 31 Z M58 36 L73 46 L72 51 L62 45 Z M10 50 L18 56 L11 60 Z') + pa(b) +
      legs([14, 60], 60, 10, 91, WH) + ln('M15 71 h8 M15 79 h8 M61 71 h8 M61 79 h8', 3.6) + hoofs([14, 60, 24, 52], 9, 86) +
      pa('M69 11 L69 1 L77 8 Z', WH, { sw: 3.5 }) + pa(hd, WH) + pa('M83 27 L91 24 Q96 38 88 39 Q82 38 80 34 Z', DK, NS) + pa(hd) +
      marks('M71 26 L73 18 L78 29 Z') + eye(79, 18, 2.9) + ln('M83 13 L86 20', 2.6) +
      pa('M69 5 Q58 8 57 20 Q55 28 46 34 L56 37 Q64 30 67 18 Z', DK, { sw: 3.5 }) + hl('M62 14 L58 11 M60 24 L55 21', WH, 2.6);
  } },

  hippo: { k: 'fix', f: () =>
    ground(48, 93, 42, 3) +
    legs([12, 34], 68, 15, 91, LIL_D) +
    sh('M7 60 Q8 32 38 30 H60 Q80 34 78 62 Q76 82 56 82 H28 Q8 82 7 60 Z', LIL, 'M8 66 Q30 78 60 74 V82 H28 Q9 82 8 66 Z', LIL_D) + legs([22, 62], 72, 17, 92, LIL) + hl('M15 50 Q19 40 32 37', LIL_L, 4) +
    ci(47, 17, 6.5, LIL, { sw: 4 }) + ci(77, 17, 6.5, LIL, { sw: 4 }) + ci(47, 17, 2.4, ROS, NS) + ci(77, 17, 2.4, ROS, NS) +
    pa('M44 44 Q40 16 62 16 Q84 16 80 44 Z', LIL) + eyes(54, 70, 29, 3.8) +
    sh('M34 56 Q34 38 50 40 Q62 43 74 40 Q92 38 92 56 Q92 74 63 74 Q34 74 34 56 Z', LIL_L, 'M80 40 Q92 42 92 56 Q92 74 63 74 Q86 66 80 40 Z', '#C6AEF5') +
    el(52, 49, 3.6, 2.6, INK, NS) + el(74, 49, 3.6, 2.6, INK, NS) + ln('M42 60 Q63 69 84 60', 3) + rc(50, 63.5, 7, 8, 2, WH, { sw: 2.6 }) + rc(69, 63.5, 7, 8, 2, WH, { sw: 2.6 }) },

  rhino: { k: 'fix', f: () => {
    const b = 'M6 56 Q6 32 28 30 Q44 26 52 36 Q62 30 72 38 L84 52 Q94 56 93 66 Q92 76 80 76 Q68 76 62 70 V90 H48 V76 H26 V90 H11 Q13 76 8 68 Z';
    return ground(48, 93, 42, 3) + tube('M8 48 Q1 56 5 64', 2.5, ST_D) +
      legs([22, 54], 66, 13, 89, '#B5AB9C') +
      sh(b, ST_D, 'M8 66 Q34 76 60 62 Q74 72 92 70 Q89 76 80 76 Q68 76 62 70 V90 H48 V76 H26 V90 H11 Q13 76 8 66 Z', '#B5AB9C') +
      ln('M52 36 Q44 50 52 66 M28 31 Q22 46 27 62', 3.2) + hl('M12 46 Q15 38 22 37 M34 35 Q40 33 45 38', WH, 3.8) +
      pa('M80 50 Q92 40 91 18 Q100 42 92 58 Z', CREAM) + pa('M70 38 Q76 32 75 23 Q82 34 78 45 Z', CREAM, { sw: 3.5 }) +
      pa('M56 36 Q50 20 58 18 Q67 24 64 37 Z', ST_D, { sw: 4 }) + pa('M58.5 32 Q55 24 58.5 23 Q62 27 61.5 32 Z', ROS, NS) +
      eye(70, 51, 3.6) + ci(88, 64, 1.9, INK, NS) + ln('M80 71 Q86 72 90 69', 2.6) + ln('M15 90 v-3 M20 90 v-3 M52 90 v-3 M57 90 v-3', 2.6);
  } },

  camel: { k: 'fix', f: () => {
    const b = 'M9 60 Q9 46 18 44 Q20 20 30 20 Q39 20 41 38 Q44 20 53 20 Q62 21 64 46 Q72 48 72 34 L72 16 H85 V40 Q85 64 66 68 H20 Q9 68 9 60 Z';
    return ground(46, 93, 40, 3) + tube('M10 52 Q3 58 6 70', 2.5, WD_D) + ci(6, 71, 3, INK, NS) +
      legs([22, 50], 62, 8, 90, WD_D) +
      sh(b, WD, 'M9 60 Q40 66 62 58 Q80 54 85 36 V40 Q85 64 66 68 H20 Q9 68 9 60 Z', WD_D) +
      hl('M23 36 Q25 27 30 27 M47 34 Q49 27 53 27', WD_L, 4) + ln('M23 24 q3 4 6 1 q4 4 8 1 M47 24 q3 4 6 1 q3 3 6 1', 2.8, BR_D) +
      legs([12, 58], 62, 9, 91, WD) + hoofs([12, 58, 22, 50], 8, 86, BR_D) +
      ci(73, 9, 4, WD, { sw: 3.5 }) +
      pa('M69 17 Q69 8 79 8 Q87 8 91 14 Q97 16 95 23 Q92 28 83 27 Q69 28 69 17 Z', WD) + el(91.5, 20, 3.5, 4.5, WD_L, NS) + eye(80, 15, 3) + ln('M95 21 L88 22', 2.4) +
      pa('M37 40 Q41 48 45 40 L48 56 Q41 60 34 56 Z', COR, { sw: 3 });
  } },

  kangaroo: { k: 'fix', f: () => {
    const b = 'M36 86 Q22 78 28 58 Q34 40 52 36 Q56 28 60 24 L72 30 Q72 44 68 54 Q68 74 54 86 Z';
    return ground(48, 93, 42, 3) +
      ln('M32 74 Q20 88 6 86', 16) + ln('M32 74 Q20 88 6 86', 8, WD_D) +
      sh(b, WD_D, 'M72 30 Q72 44 68 54 Q68 74 54 86 H46 Q60 66 58 48 Q60 36 72 30 Z', WD_L) +
      tube('M54 38 Q66 47 80 42', 5, WD_D) +
      ci(57, 50, 4, MAN, { sw: 3 }) + ci(71, 50, 4, MAN, { sw: 3 }) + ci(64, 57, 8.5, MAN, { sw: 3.5 }) + ci(61, 56, 1.8, INK, NS) + ci(67, 56, 1.8, INK, NS) + el(64, 60, 2, 1.5, INK, NS) +
      pa('M50 63 Q62 69 73 62 Q73 79 60 80 Q49 78 50 63 Z', WD_L) +
      sh('M26 80 Q22 58 38 56 Q54 58 50 76 L48 84 H70 Q76 85 76 91 H34 Q27 90 26 80 Z', WD_D, 'M27 78 Q38 84 50 76 L48 84 H70 Q76 85 76 91 H34 Q27 90 27 78 Z', BR) +
      pa('M60 16 Q52 2 58 3 Q67 6 67 17 Z M69 14 Q67 1 73 2 Q79 7 76 17 Z', WD_D, { sw: 3.5 }) +
      pa('M57 24 Q57 13 69 12 Q78 12 84 20 Q92 22 90 29 Q87 34 78 33 Q58 37 57 24 Z', WD_D) + pa('M82 19 Q91 22 90 29 Q87 33 80 32 Q78 25 82 19 Z', WD_L, NS) + el(89, 23, 3.4, 3, INK, NS) + eye(74, 20, 3.2);
  } },

  // ============================================================ reptiles
  crocodile: { k: 'free', f: (W, H) => {
    if (W === 200 && H === 100) {
      const b = 'M5 38 Q18 48 36 50 Q64 38 100 42 Q116 38 122 40 Q132 40 138 50 L188 54 Q196 58 194 66 L130 72 Q116 82 92 82 H58 Q24 82 5 38 Z';
      return ground(100, 93, 84, 3) +
        rc(56, 70, 16, 19, 5, MIN_D) + rc(112, 70, 16, 19, 5, MIN_D) +
        pa('M124 70 L186 78 Q194 80 190 86 Q150 92 118 80 Z', MIN_D) +
        pa('M36 50 l6 -13 l8 9 l7 -13 l9 9 l8 -11 l8 10 l9 -10 l8 11 Z', APP) +
        sh(b, MIN, 'M10 44 Q36 70 90 70 Q120 70 136 62 L194 62 V66 L130 72 Q116 82 92 82 H58 Q26 82 10 44 Z', MIN_D) + hl('M52 53 Q74 47 96 50', MIN_L, 4) + ln('M60 62 q4 4 8 0 M78 60 q4 4 8 0 M96 62 q4 4 8 0', 3, MIN_D) +
        pa('M140 71 l4 10 l5 -10 Z M154 70 l4 10 l5 -10 Z M168 69 l4 10 l5 -10 Z M181 67.5 l3 9 l5 -9 Z', WH, { sw: 2.6 }) + ln('M130 72 L194 66', 4) +
        ci(126, 38, 10, MIN) + ci(127, 38, 5.5, SUN_L, { sw: 2.6 }) + rc(126, 34, 2.8, 8, 1, INK, NS) + pa('M176 54 Q178 46 184 47 Q190 48 190 56 Z', MIN, { sw: 3.5 }) + ci(184, 52, 1.6, INK, NS) +
        rc(40, 76, 22, 14, 6, MIN) + rc(96, 76, 22, 14, 6, MIN) + ln('M47 90 v-4 M54 90 v-4 M103 90 v-4 M110 90 v-4', 2.6);
    }
    const f = () => ground(50, 93, 44, 3) +
      rc(28, 70, 13, 20, 5, MIN_D) +
      pa('M22 38 l5 -12 l7 7 l6 -10 l8 13 Z', APP, { sw: 4 }) +
      pa('M50 58 L88 74 Q95 78 90 84 Q66 88 44 78 Z', MIN) + pa('M54 58 L86 72 L92 34 L56 48 Z', COR_D, NS) +
      sh('M20 10 Q17 24 27 34 Q38 32 46 36 L48 29 Q58 22 64 32 L86 18 Q96 16 95 26 Q94 34 86 38 L58 54 Q58 84 32 84 Q6 82 5 50 Q3 22 20 10 Z', MIN, 'M5 52 Q14 76 38 68 Q52 64 58 54 Q58 84 32 84 Q7 82 5 52 Z', MIN_D) +
      pa('M66 50 l5 8 l3 -13 Z M77 44 l5 8 l3 -13 Z M64 64 l5 -8 l4 11 Z M76 69 l5 -8 l4 11 Z', WH, { sw: 2.6 }) +
      hl('M13 48 Q22 40 34 43', MIN_L, 4) + ci(56, 31, 9, MIN, { sw: 4 }) + ci(57, 31, 5, SUN_L, { sw: 2.4 }) + rc(56, 27.5, 2.6, 7, 1, INK, NS) + ci(88, 24, 1.8, INK, NS) +
      rc(16, 78, 17, 13, 5, MIN) + rc(40, 78, 17, 13, 5, MIN) + ln('M22 91 v-4 M27 91 v-4 M46 91 v-4 M51 91 v-4', 2.6);
    return cells(W, H, f);
  } },

  snake: { k: 'free', f: (W, H) => {
    const head = (x, y) => g(`translate(${x} ${y})`, ln('M16 3 H25 M25 3 l5 -4 M25 3 l5 4', 3, COR_D) +
      sh('M-12 0 Q-12 -12 2 -12 Q18 -11 19 0 Q18 10 2 11 Q-12 11 -12 0 Z', APP, 'M-10 5 Q6 7 19 0 Q18 10 2 11 Q-8 11 -10 5 Z', APP_D) + eye(5, -4, 3.6) + ln('M9 4 Q14 4 18 1', 2.4));
    if (W === 200 && H === 100) {
      const d = 'M17 74 Q28 84 38 66 Q52 38 70 58 Q88 84 106 58 Q122 32 138 54 Q150 70 162 44';
      return ground(96, 90, 82, 4) + ln(d, 27) + ln(d, 18, APP) + ln('M18 79 Q30 88 42 70 Q54 46 68 64 Q88 92 110 63 Q122 42 134 59 Q150 76 164 50', 5, APP_D) +
        [[24, 74], [44, 56], [62, 52], [80, 68], [98, 66], [112, 50], [128, 46], [144, 58]].map(([x, y]) => pa(`M${x} ${y - 6} l6 6 l-6 6 l-6 -6 Z`, SUN, { sw: 2.6 })).join('') + head(164, 34);
    }
    const f = () => {
      const ring = (y, rx, ry) => el(48, y, rx, ry, APP, NS) + pa(`M${48 - rx} ${y} A${rx} ${ry} 0 0 0 ${48 + rx} ${y} Q48 ${y + ry * 1.05} ${48 - rx} ${y} Z`, APP_D, NS) + el(48, y, rx, ry);
      const dia = (x, y) => pa(`M${x} ${y - 5} l5.5 5 l-5.5 5 l-5.5 -5 Z`, SUN, { sw: 2.4 });
      return ground(50, 93, 42, 3) + tube('M80 84 Q92 86 94 74', 5, APP) +
        ring(78, 39, 13.5) + dia(22, 82) + dia(40, 87) + dia(59, 87) + dia(77, 82) + ring(64, 31, 11.5) + dia(28, 68) + dia(48, 71) + dia(68, 68) + ring(52, 23, 9) +
        ln('M44 54 Q30 40 44 26', 23) + ln('M44 54 Q30 40 44 26', 14.5, APP) + dia(37.5, 40) + g('translate(50 21) scale(1.28)', head(0, 0));
    };
    return cells(W, H, f);
  } },

  turtle: { k: 'fix', f: () =>
    ground(48, 91, 42, 3) +
    pa('M12 72 L3 80 L16 82 Z', APP) + rc(18, 72, 18, 17, 7, APP) + rc(52, 72, 18, 17, 7, APP) + ln('M23 89 v-4 M29 89 v-4 M57 89 v-4 M63 89 v-4', 2.4) +
    sh('M60 74 Q68 66 68 52 Q66 34 80 33 Q95 34 95 48 Q95 58 84 60 Q82 78 66 80 Z', APP, 'M95 48 Q95 58 84 60 Q82 78 66 80 L64 76 Q76 70 78 56 Q88 56 95 48 Z', APP_D) + eye(84, 45, 3.8) + ln('M85 54 Q90 54 93 51', 2.6) +
    sh('M7 68 Q8 24 41 23 Q73 24 74 68 Z', WD_D, 'M54 26 Q73 34 74 68 H60 Q66 44 54 26 Z', BR_D) +
    pa('M32 34 H50 L57 48 L50 61 H32 L25 48 Z', WD, { sw: 3.5 }) + ln('M32 34 L28 27 M50 34 L55 27 M57 48 L70 49 M25 48 L11 49 M32 61 L29 68 M50 61 L53 68', 3.5) + hl('M33 43 L36 39.5 H42', WD_L, 3.5) +
    rc(4, 65, 73, 10, 5, SUN) + hl('M12 69 H34', SUN_L, 2.8) },

  // ============================================================ oiseaux
  flamingo: { k: 'fix', f: () => {
    const nk = 'M54 50 Q76 48 72 34 Q58 26 60 14';
    return ground(44, 93, 26, 3) +
      ln('M42 66 V90 M42 90 h9', 4.5, ROS_D) + ln('M42 66 V90 H52', 7.5) + ln('M42 66 V90 H52', 3, ROS) + ln('M50 64 L62 74 L47 78', 7.5) + ln('M50 64 L62 74 L47 78', 3, ROS) +
      sh('M6 46 Q22 34 42 38 Q62 40 62 54 Q58 70 40 70 Q22 68 6 46 Z', ROS, 'M10 50 Q34 64 62 52 Q60 70 40 70 Q24 68 10 50 Z', ROS_D) + pa('M12 47 Q26 42 42 48 Q40 60 28 58 Q18 55 12 47 Z', ROS_L, { sw: 3 }) +
      ln(nk, 15) + ln('M66 18 Q74 6 62 8', 4) + ln(nk, 7.5, ROS) +
      pa('M78 13 Q92 14 90 27 Q88 33 84 32 Q84 25 74 24 Z', CREAM, { sw: 3.5 }) + pa('M89 21 Q91 32 84 32 Q84 27 81 25 Z', INK, NS) +
      ci(68, 16, 11, ROS) + eye(70, 14, 3.2);
  } },

  ostrich: { k: 'fix', f: () =>
    ground(44, 93, 30, 3) +
    ln('M36 64 L30 78 L36 90 H44 M50 64 L56 78 L52 90 H61', 8.5) + ln('M36 64 L30 78 L36 90 H44 M50 64 L56 78 L52 90 H61', 3.6, ROS_L) +
    pa('M16 48 Q2 46 4 34 Q12 36 15 32 Q20 36 24 42 Z', WH) +
    frill(39, 54, 27, 16, 11, DK) + pa('M20 54 Q30 44 48 48 Q54 56 46 64 Q42 60 38 65 Q34 60 29 63 Q27 58 20 54 Z', WH, { sw: 3.5 }) +
    ln('M60 52 Q74 48 70 34 Q68 26 72 18', 13.5) + ln('M60 52 Q74 48 70 34 Q68 26 72 18', 6, ROS_L) + ln('M57 54 Q66 53 69 47', 5, WH) +
    pa('M82 12 L97 17 Q96 23 82 22 Z', MAN, { sw: 3.5 }) + ln('M68 6 L65 1 M74 5 L74 0.5 M80 7 L83 3', 3) + eb(74, 15, 11.5, 9.5, ROS_L, ROS, 0.8) + ci(77, 13, 4.6, WH, NS) + eye(78, 13, 3.2) },

  parrot: { k: 'fix', f: () =>
    pa('M36 70 L30 96 H40 L46 74 Z', SKY, { sw: 4 }) + pa('M46 72 L42 97 H52 L54 70 Z', COR, { sw: 4 }) +
    sh('M24 34 Q24 6 50 6 Q74 6 74 32 Q78 78 48 80 Q22 76 24 34 Z', COR, 'M62 10 Q74 16 74 32 Q78 78 48 80 Q70 62 62 10 Z', COR_D) + hl('M31 30 Q32 18 40 13', COR_L, 4) +
    pa('M25 38 Q42 40 46 56 Q46 72 38 80 Q14 72 25 38 Z', SUN) + pa('M23 52 Q34 52 42 66 Q42 76 38 80 Q18 74 23 52 Z', SKY, { sw: 3.5 }) + ln('M26 62 Q34 64 37 72', 3, SKY_D) +
    pa('M50 24 Q56 12 70 17 Q76 28 70 38 Q54 42 50 24 Z', WH, NS) + eye(60, 25, 4.2) +
    pa('M68 16 Q92 16 88 42 Q86 48 82 46 Q80 38 68 38 Z', DK) + hl('M75 22 Q81 23 82 29', DK_L, 3.2) +
    tube('M8 84 H92', 6, WD_D) + ln('M20 82 h10 M66 85 h12', 2.6, WD_L) + ln('M52 80 v8 M58 80 v8 M64 80 v8', 4.5, SUN_D) },

  penguin: { k: 'fix', f: () =>
    ground(50, 93, 28, 3) +
    pa('M24 46 Q8 56 9 72 Q18 74 28 62 Z', DK) + pa('M76 46 Q92 56 91 72 Q82 74 72 62 Z', DK_D) +
    el(37, 88, 12, 5.5, MAN) + el(63, 88, 12, 5.5, MAN) +
    sh('M50 6 Q74 6 76 34 Q84 86 50 87 Q16 86 24 34 Q26 6 50 6 Z', DK, 'M62 9 Q74 14 76 34 Q84 86 50 87 Q80 66 62 9 Z', DK_D) +
    pa('M50 40 Q70 40 69 64 Q68 82 50 82 Q32 82 31 64 Q30 40 50 40 Z', WH, NS) + pa('M50 30 Q38 18 31 30 Q30 44 50 46 Q70 44 69 30 Q62 18 50 30 Z', WH, NS) + pa('M62 44 Q70 50 69 64 Q68 82 50 82 Q66 70 62 44 Z', GR_L, NS) +
    ci(31, 42, 4.5, SUN, NS) + ci(69, 42, 4.5, SUN, NS) + hl('M33 20 Q37 14 44 13', DK_L, 4) +
    eyes(40, 60, 31, 3.8) + pa('M42 37 Q50 32 58 37 Q54 46 50 46 Q46 46 42 37 Z', MAN, { sw: 3 }) },

  peacock: { k: 'fix', f: () => {
    let fe = '', ey = '';
    for (let i = 0; i < 9; i++) {
      const a = 182 + i * 22, t = a * Math.PI / 180;
      fe += `<path d="M58 54 Q74 41 91 47 Q97 54 91 61 Q74 67 58 54Z" fill="${i % 2 ? MIN : MIN_D}" transform="rotate(${a} 50 54)"/>`;
      ey += `M${n(50 + 34 * Math.cos(t))} ${n(54 + 34 * Math.sin(t))}h.1`;
    }
    fe = `<g stroke-width="3.5">${fe}</g>`;
    ey = ln(ey, 13.5) + ln(ey, 8.6, SUN) + ln(ey, 5, SKY_D);
    return ground(50, 93, 26, 3) + fe + pa('M20 56 Q22 28 50 28 Q78 28 80 56 L50 74 Z', APP, NS) + ey +
      ln('M44 80 V91 H37 M56 80 V91 H63', 4) +
      sh('M50 24 Q61 24 60 38 Q60 46 66 56 Q72 84 50 85 Q28 84 34 56 Q40 46 40 38 Q39 24 50 24 Z', SKY, 'M55 25 Q61 28 60 38 Q60 46 66 56 Q72 84 50 85 Q64 66 55 46 Z', SKY_D) + hl('M40 62 Q38 70 41 76', SKY_L, 4) +
      ln('M50 24 V13 M45 25 L40 15 M55 25 L60 15', 3) + ci(50, 11, 3, LAG, { sw: 2.4 }) + ci(39, 14, 3, LAG, { sw: 2.4 }) + ci(61, 14, 3, LAG, { sw: 2.4 }) +
      eyes(45.5, 54.5, 34, 2.8) + pa('M46 39 H54 L50 46 Z', SUN, { sw: 2.6 });
  } },

  // ============================================================ mer
  sealion: { k: 'fix', f: () => {
    const b = 'M6 80 Q28 76 34 58 Q38 40 50 32 Q58 20 72 22 Q82 22 90 30 Q92 38 82 41 Q74 42 70 48 Q74 66 66 82 Q58 90 40 88 Q24 88 6 80 Z';
    return ground(48, 93, 42, 3) +
      pa('M14 80 Q4 66 3 76 Q2 82 8 84 Q2 90 8 92 Q16 92 22 84 Z', BR_D) +
      sh(b, BR, 'M70 48 Q74 66 66 82 Q58 90 40 88 Q28 88 14 83 Q46 84 54 62 Q56 48 70 48 Z', BR_D) + hl('M43 48 Q48 38 55 34', WD, 4.5) +
      pa('M42 62 Q28 76 28 89 Q40 95 48 88 Q56 76 54 64 Z', BR) + pa('M64 72 Q80 80 88 90 Q74 95 60 86 Z', BR_D) +
      el(87, 33, 5.5, 5, WD_L, { sw: 3 }) + el(90, 30, 3.4, 2.8, INK, NS) + ln('M85 38 L80 45 M89 38 L89 45', 2.2) + eye(74, 30, 3.6) + ln('M60 32 Q58 38 62 40', 3.2) +
      ci(84, 14, 11, COR) + pa('M84 3 A11 11 0 0 1 95 14 L84 14 Z M84 25 A11 11 0 0 1 73 14 L84 14 Z', WH, NS) + ci(84, 14, 11);
  } },

  dolphin: { k: 'free', f: (W, H) => {
    const wide = W === 200 && H === 100;
    const f = () => {
      const b = 'M18 72 Q14 38 42 22 Q62 12 78 23 Q82 27 93 33 Q97 40 88 42 Q80 42 74 46 Q52 46 42 58 Q34 66 32 76 Z';
      return el(46, 87, 41, 8, LAG) + ln('M14 87 q5 -4 10 0 M62 89 q5 -4 10 0 M78 86 h4', 3, LAG_L) +
        pa('M40 24 Q36 8 24 8 Q26 20 27 34 Z', SKY_D) +
        sh(b, SKY, 'M93 35 Q95 41 88 42 Q80 42 74 46 Q52 46 42 58 Q34 66 32 76 L24 74 Q28 54 48 42 Q66 32 93 35 Z', WH) +
        pa('M27 68 Q10 64 6 78 Q18 76 24 80 Q34 88 44 80 Q38 70 27 68 Z', SKY_D) +
        pa('M56 42 Q54 58 42 64 Q38 52 46 41 Z', SKY_D, { sw: 4 }) + hl('M30 42 Q36 30 48 25', SKY_L, 4.5) + eye(73, 29, 3.6) + ln('M91 37 Q82 38 78 34', 2.6);
    };
    if (!wide) return cells(W, H, f);
    const b = 'M20 62 Q56 16 108 18 Q144 20 158 40 Q164 45 184 48 Q194 52 188 58 Q178 63 160 62 Q138 74 104 70 Q62 66 30 74 Z';
    return el(100, 86, 90, 8, LAG) + ln('M28 87 q5 -4 10 0 t10 0 M120 88 q5 -4 10 0 t10 0 M166 85 h8', 3, LAG_L) +
      pa('M86 24 Q82 4 62 5 Q68 18 66 34 Z', SKY_D) +
      sh(b, SKY, 'M186 58 Q178 63 160 62 Q138 74 104 70 Q62 66 30 74 L27 70 Q70 54 104 57 Q136 60 158 54 Z', WH) +
      pa('M30 68 Q24 48 8 46 Q12 60 11 66 Q6 76 9 84 Q26 86 34 70 Z', SKY_D) + pa('M116 60 Q114 78 96 86 Q88 74 96 58 Z', SKY_D) +
      hl('M66 40 Q86 27 108 27', SKY_L, 5) + eye(148, 43, 4.4) + ln('M186 54 Q170 57 160 51', 3) + ln('M134 34 q3 -4 7 -3', 3);
  } },

  // ============================================================ ferme
  cow: { k: 'fix', f: () => {
    const hd = 'M44 24 Q63 16 82 24 L80 46 H46 Z';
    return ground(46, 93, 40, 3) + tube('M11 48 Q3 58 6 72', 3, WH) + ci(6, 74, 4, INK, NS) +
      legs([20, 46], 66, 11, 90, GR_L) +
      sh('M8 56 Q8 40 24 40 H62 Q74 42 74 58 Q74 76 58 76 H24 Q8 76 8 56 Z', WH, 'M9 62 Q36 72 74 62 Q72 76 58 76 H24 Q10 76 9 62 Z', GR_L) +
      marks('M16 42 Q30 36 36 42 Q38 54 28 56 Q22 62 14 56 Q10 48 16 42 Z M34 64 Q44 60 48 68 Q46 76 38 75 Q32 72 34 64 Z', DK) + pa('M8 56 Q8 40 24 40 H62 Q74 42 74 58 Q74 76 58 76 H24 Q8 76 8 56 Z') +
      el(30, 78, 7, 4.5, ROS, { sw: 3 }) + legs([10, 58], 68, 12, 91, WH) + hoofs([10, 58, 21, 46], 11, 86) +
      pa('M47 24 Q36 20 38 8 Q44 16 54 17 Z M79 24 Q90 20 88 8 Q82 16 72 17 Z', SUN_L, { sw: 3.5 }) +
      pa('M46 28 Q32 22 30 32 Q36 40 47 37 Z M80 28 Q94 22 96 32 Q90 40 79 37 Z', DK, { sw: 3.5 }) +
      pa(hd, WH, NS) + pa('M66 20 Q76 20 82 24 L80 42 Q66 44 66 20 Z', DK, NS) + pa(hd) +
      eye(54, 34, 3.6) + ci(73, 34, 4.6, WH, NS) + eye(73, 34, 3.4) +
      sh('M42 54 Q42 43 63 43 Q84 43 84 54 Q84 66 63 66 Q42 66 42 54 Z', ROS_L, 'M76 45 Q84 47 84 54 Q84 66 63 66 Q80 60 76 45 Z', ROS) + ci(56, 52, 2.4, INK, NS) + ci(70, 52, 2.4, INK, NS) + ln('M56 59 Q63 62 70 59', 2.6);
  } },

  sheep: { k: 'fix', f: () =>
    ground(46, 93, 36, 3) +
    legs([20, 32, 48, 60], 70, 9, 91, DK) +
    frill(45, 52, 33, 24, 12, WH) + pa('M74 62 Q66 78 46 76 Q26 78 16 64 Q46 72 74 62 Z', GR_L, NS) +
    ln('M26 46 q4 -7 9 -1 M30 60 q5 -6 10 0 M44 42 q4 -7 9 -1', 3, GR) +
    pa('M62 36 Q50 32 50 42 Q56 48 64 44 Z M86 36 Q97 32 97 42 Q92 48 84 44 Z', DK, { sw: 3.5 }) +
    pa('M61 36 Q61 24 74 24 Q87 24 87 36 Q87 62 74 63 Q61 62 61 36 Z', DK) +
    frill(74, 26, 13, 8, 8, WH, { sw: 3.5 }) + ci(69, 43, 4.4, WH, NS) + ci(80, 43, 4.4, WH, NS) + ci(69.6, 43, 2.4, INK, NS) + ci(79.4, 43, 2.4, INK, NS) + ln('M71 53 L74 55 L77 53 M74 55 V58', 2.4, GR_L) },

  pig: { k: 'fix', f: () =>
    ground(48, 93, 40, 3) +
    ln('M12 52 Q3 50 5 43 Q10 39 11 46 Q9 53 3 55', 7) + ln('M12 52 Q3 50 5 43 Q10 39 11 46 Q9 53 3 55', 2.2, ROS_D) +
    legs([20, 46], 68, 12, 90, ROS_D) + eb(42, 58, 33, 24, ROS, ROS_D, 0.85) + hl('M16 50 Q20 40 32 38', ROS_L, 4.5) +
    legs([13, 56], 74, 13, 91, ROS) + hoofs([13, 56, 21, 46], 12, 86, DK) +
    pa('M44 28 Q38 10 46 11 Q58 15 61 24 Z M82 28 Q90 10 82 11 Q70 15 67 24 Z', ROS_D) +
    eb(64, 43, 26, 24, ROS, ROS_D, 0.82) + ci(48, 51, 4.5, COR_L, NS) + ci(80, 51, 4.5, COR_L, NS) + eyes(54, 74, 36, 3.8) +
    el(64, 48, 11.5, 8.5, ROS_L, { sw: 3.5 }) + el(60, 48, 2, 3, INK, NS) + el(68, 48, 2, 3, INK, NS) + ln('M57 60 Q64 64 71 60', 2.8) },

  // ============================================================ accessoires de zoo et de ferme
  // Enclos : sol de paille, barrière tout autour ; on s'y tient dedans.
  pen: { k: 'free', f: (W, H) => {
    let back = '', front = '', straw = '', side = '';
    const N = Math.max(2, Math.round((W - 20) / 44)), st = (W - 26) / N;
    const post = (x, y, h) => `M${n(x - 5)} ${y + h} V${y + 5} L${n(x)} ${y} L${n(x + 5)} ${y + 5} V${y + h} Z `;
    for (let i = 0; i <= N; i++) { back += post(13 + i * st, 5, 27); front += post(13 + i * st, H - 36, 29); }
    for (let y = 46, k = 0; y < H - 38; y += 14, k++) for (let x = 28 + (k % 2) * 15; x < W - 28; x += 30) straw += `M${x} ${y} l7 -4 M${x + 4} ${y + 3} l8 1`;
    for (let y = 44; y < H - 60; y += 34) side += post(13, y, 26) + post(W - 13, y, 26);
    const rail = (y) => rc(6, y, W - 12, 8, 4, WD_L, { sw: 4 });
    return ground(W / 2, H - 5, W / 2 - 8, 3) + rc(13, 20, W - 26, H - 36, 4, SUN_L) + ln(straw, 3, SUN_D) +
      tube(`M13 24 V${H - 24} M${W - 13} 24 V${H - 24}`, 4, WD_L) + rail(14) + pa(back + side, WD, { sw: 4 }) + rail(H - 25) + pa(front, WD, { sw: 4 });
  } },

  // Mangeoire : râtelier de bois en V débordant de foin.
  feeder: { k: 'fix', f: () =>
    ground(50, 94, 40, 3) +
    tube('M22 92 L34 60 M78 92 L66 60 M34 92 L22 60 M66 92 L78 60', 5, WD_D) +
    pa('M10 40 L4 30 L15 31 L14 18 L25 26 L29 12 L39 23 L48 7 L57 22 L68 11 L73 25 L86 17 L85 30 L96 30 L90 42 Z', SUN) + ln('M22 38 L19 29 M36 38 L33 24 M49 38 V20 M62 38 L66 23 M76 38 L79 28', 3, SUN_D) +
    sh('M6 38 H94 L76 72 H24 Z', WD, 'M72 38 H94 L76 72 H62 Z', WD_D) + pa('M23 46 H33 L37 64 H31 Z M42 46 H58 L56 64 H44 Z M67 46 H77 L69 64 H63 Z', SUN_L, { sw: 3.5 }) + ln('M29 49 l4 9 M47 48 l2 12 M53 50 l-1 9 M71 49 l-3 9', 2.6, SUN_D) +
    rc(3, 34, 94, 10, 4, WD_L) + ci(12, 39, 1.8, INK, NS) + ci(88, 39, 1.8, INK, NS) + rc(20, 68, 60, 8, 3, WD_L) },

  // Abreuvoir : auge de pierre pleine d'eau, pompe à bras.
  trough: { k: 'free', f: (W, H) => {
    const f = (L) => ground(L / 2, 93, L / 2 - 8, 3) +
      ln(`M${L - 28} 14 Q${L - 6} 8 ${L - 9} 32`, 9.5) + ln(`M${L - 28} 14 Q${L - 6} 8 ${L - 9} 32`, 3.5, GR) +
      rc(L - 38, 12, 16, 44, 4, COR) + rc(L - 28, 14, 5, 40, 2, COR_D, NS) + rc(L - 41, 7, 22, 9, 4, COR) + tube(`M${L - 38} 26 H${L - 50} V34`, 5, COR) + pa(`M${L - 50} 38 q6 9 0 12 q-6 -3 0 -12 Z`, SKY, { sw: 2.6 }) +
      sh(`M8 54 H${L - 8} L${L - 15} 90 H15 Z`, GR, `M10 74 L${L - 11} 74 L${L - 15} 90 H15 Z`, GR_D) + ln(`M${n(L * 0.3)} 74 V89 M${n(L * 0.55)} 62 V74 M${n(L * 0.76)} 74 V89 M12 74 H${L - 12}`, 3) +
      rc(5, 48, L - 10, 15, 7, GR_L) + rc(12, 51.5, L - 24, 7.5, 3.5, SKY, { sw: 3 }) + hl(`M18 55 H${n(L * 0.36)}`, SKY_L, 2.8);
    return H === 100 && W > 100 ? f(W) : cells(W, H, () => f(100));
  } },

  // Seau de poissons (la botte de foin existe déjà dans le jeu).
  bucket: { k: 'fix', f: () => {
    const fish = (x, y, a, f, fd) => g(`translate(${x} ${y}) rotate(${a})`, pa('M-9 12 Q-12 -12 0 -22 Q12 -12 9 12 Z', f) + pa('M2 -19 Q11 -10 9 12 H2 Z', fd, NS) + pa('M-9 12 Q-12 -12 0 -22 Q12 -12 9 12 Z') + eye(-3.5, -9, 2.6) + ln('M-6 1 Q0 5 6 1', 2.4));
    return ground(50, 94, 32, 3) +
      ln('M17 42 Q50 -20 83 42', 9) + ln('M17 42 Q50 -20 83 42', 3.2, GR_L) +
      fish(31, 34, -20, SKY, SKY_D) + fish(68, 34, 20, SKY, SKY_D) + fish(50, 30, 2, MAN, MAN_D) +
      sh('M14 44 H86 L78 86 Q77 91 72 91 H28 Q23 91 22 86 Z', MIN, 'M66 44 H86 L78 86 Q77 91 72 91 H58 Z', MIN_D) + hl('M25 57 L28 76', MIN_L, 4.5) +
      rc(9, 39, 82, 11, 5, MIN) + hl('M17 44 H36', MIN_L, 3) +
      pa('M36 70 Q48 58 60 70 L68 63 V79 L60 72 Q48 83 36 70 Z', CREAM, { sw: 3.5 }) + ci(43, 69, 1.8, INK, NS);
  } },

  // Bassin : margelle de pierre, eau franche, rides ; on y est dedans.
  pool: { k: 'free', f: (W, H) => {
    const r = 30, big = W * H > 10000;
    let rip = '', jt = '';
    for (let y = 34, k = 0; y < H - 26; y += 24, k++) for (let x = 26 + (k % 2) * 26; x < W - 40; x += 54) rip += `M${x} ${y} q5 -5 10 0 t10 0`;
    for (let x = 44; x < W - 34; x += 28) jt += `M${x} 9 V11 M${x} ${H - 16} V${H - 14}`;
    for (let y = 44; y < H - 34; y += 28) jt += `M9 ${y} H11 M${W - 11} ${y} H${W - 9}`;
    return ground(W / 2, H - 5, W / 2 - 12, 3) + rc(5, 9, W - 10, H - 15, r, ST_D) + rc(5, 5, W - 10, H - 15, r, ST) + ln(jt, 3, ST_D) + rc(5, 5, W - 10, H - 15, r) +
      rc(15, 15, W - 30, H - 35, r - 9, LAG) + pa(`M17 ${n(36)} Q17 17 36 17 H${W - 36} Q${W - 17} 17 ${W - 17} 36 Q${W - 19} 25 ${W - 36} 25 H36 Q19 25 17 36 Z`, '#1A9DB0', NS) +
      ln(rip, 3.4, LAG_L) + (big ? el(W - 46, H - 42, 13, 8, APP, { sw: 3 }) + ln(`M${W - 46} ${H - 42} l9 -4`, 2.6) + ci(W - 51, H - 45, 4.5, ROS, { sw: 2.6 }) : '');
  } },

  // Perchoir : barre à oiseaux, balançoire, deux gamelles.
  perch: { k: 'fix', f: () =>
    ground(50, 93, 32, 3) +
    rc(46, 14, 8, 72, 2, WD_D) + sh('M24 90 Q26 80 40 80 H60 Q74 80 76 90 Z', WD, 'M58 80 H60 Q74 80 76 90 H60 Z', WD_D) + ci(50, 9, 6, SUN, { sw: 4 }) +
    ln('M26 28 V56 M44 28 V56', 3) + rc(20, 54, 30, 7, 3.5, COR, { sw: 3.5 }) +
    tube('M50 62 H78', 5, WD) +
    rc(6, 22, 88, 9, 4.5, WD) + hl('M13 25.5 H34', WD_L, 2.8) +
    pa('M4 14 H22 Q21 25 13 25 Q5 25 4 14 Z', SKY, { sw: 3.5 }) + pa('M78 14 H96 Q95 25 87 25 Q79 25 78 14 Z', MIN, { sw: 3.5 }) + pa('M79 14 Q87 6 95 14 Z', SUN, { sw: 3 }) +
    pa('M66 44 Q82 40 84 56 Q70 58 66 44 Z', COR, { sw: 3 }) + ln('M70 47 L79 53', 2.4) },

  // Niche : toit rouge, porte ronde, os au fronton.
  kennel: { k: 'fix', f: () =>
    ground(50, 94, 42, 3) +
    sh('M16 40 L50 14 L84 40 V90 H16 Z', WD, 'M70 30 L84 40 V90 H70 Z', WD_D) + ln('M17 56 H28 M17 73 H26 M73 56 H83 M75 73 H83', 3, BR_D) +
    pa('M29 90 V64 Q29 46 50 46 Q71 46 71 64 V90 Z', DK_D) + pa('M33 88 Q50 76 67 88 V90 H33 Z', COR_L, NS) + pa('M29 90 V64 Q29 46 50 46 Q71 46 71 64 V90 Z') +
    pa('M50 5 L97 41 L89 51 L50 21 L11 51 L3 41 Z', COR) + pa('M50 5 L97 41 L89 51 L84 47 L50 13 Z', COR_D, NS) + pa('M50 5 L97 41 L89 51 L50 21 L11 51 L3 41 Z') + hl('M14 39 L38 21', COR_L, 3.5) +
    pa('M42 32 H58 A4 4 0 1 1 62 35.5 A4 4 0 1 1 58 39 H42 A4 4 0 1 1 38 35.5 A4 4 0 1 1 42 32 Z', WH, { sw: 3 }) + rc(10, 86, 80, 7, 3, WD_L, { sw: 4 }) },

  // Rocher à singes : gradins de pierre, tronc mort, corde et pneu, bananes.
  monkeyrock: { k: 'fix', f: () =>
    ground(50, 93, 44, 3) +
    tube('M66 58 L70 12 M69 24 L90 9 M70 20 L56 7', 5.5, WD_D) + ln('M84 14 V34', 3.4) + ci(84, 42, 9, DK) + ci(84, 42, 3.6, CREAM, { sw: 3 }) +
    sh('M22 56 L27 34 L44 27 L60 36 L66 60 Z', GR_L, 'M44 27 L60 36 L66 60 H50 Z', GR) +
    sh('M5 90 L9 62 L28 50 L56 54 L76 50 L93 66 L96 90 Z', GR, 'M56 54 L76 50 L93 66 L96 90 H60 L66 70 Z', GR_D) + ln('M28 50 L33 68 L22 78 M56 54 L66 70 L60 90 M33 68 L48 74', 3.4) + hl('M14 66 L25 58 M31 38 L41 33', WH, 4) +
    pa('M36 88 Q46 88 50 74 L54 74 Q56 92 38 95 Z', SUN, { sw: 3 }) + pa('M50 74 L52 70 L55 71 L54 75 Z', BR_D, { sw: 2.4 }) },
};

// Cadrage fin des dessins d'une case trop larges : tout reste à 3 unités au moins du bord.
const FIT = {
  tiger: 'translate(3.5 0.9) scale(0.99)',
  elephant: 'translate(4.1 8.1) scale(0.91)',
  giraffe: 'translate(3.1 5.9) scale(0.95)',
  zebra: 'translate(3.8 4.0) scale(0.97)',
  rhino: 'translate(4.9 5.4) scale(0.94)',
  monkey: 'translate(-0.2 1.2) scale(1.0)',
  panda: 'translate(0.0 0.9) scale(0.99)',
  kangaroo: 'translate(5.2 2.9) scale(0.99)',
  crocodile: 'translate(3.3 3.6) scale(0.96)',
  snake: 'translate(-3.5 0.4) scale(1.0)',
  turtle: 'translate(2.6 2.7) scale(0.97)',
  parrot: 'translate(2.6 3.0) scale(0.95)',
  sealion: 'translate(3.2 3.6) scale(0.96)',
  ostrich: 'translate(2.0 4.2) scale(0.96)',
  wolf: 'translate(0.0 1.4) scale(1.0)',
  fox: 'translate(1.6 1.8) scale(0.98)',
  camel: 'translate(3.8 4.5) scale(0.95)',
  pig: 'translate(4.2 0.0) scale(1.0)',
  cow: 'translate(3.9 4.5) scale(0.95)',
  sheep: 'translate(-1.7 0.0) scale(1.0)',
  feeder: 'translate(2.6 3.5) scale(0.95)',
  perch: 'translate(1.1 2.2) scale(0.98)',
  kennel: 'translate(2.6 4.5) scale(0.95)',
  monkeyrock: 'translate(1.1 2.9) scale(0.97)',
};

/** Tableau proposé (non branché). n = libellé, g = genre, pl = pluriel, occ = occupable, on = préposition,
 *  sizes = tailles [w, h] dessinées. Même forme que OBJECTS et OBJECT_SIZES de engine.js. */
export const ANIMAL_OBJECTS = {
  lion:       { kind: 'animal', occ: false, g: 'm', n: 'lion',        pl: 'lions',        sizes: [[1, 1]] },
  tiger:      { kind: 'animal', occ: false, g: 'm', n: 'tigre',       pl: 'tigres',       sizes: [[1, 1]] },
  elephant:   { kind: 'animal', occ: false, g: 'm', n: 'éléphant',    pl: 'éléphants',    sizes: [[1, 1], [2, 1]] },
  giraffe:    { kind: 'animal', occ: false, g: 'f', n: 'girafe',      pl: 'girafes',      sizes: [[1, 1], [1, 2]] },
  zebra:      { kind: 'animal', occ: false, g: 'm', n: 'zèbre',       pl: 'zèbres',       sizes: [[1, 1]] },
  hippo:      { kind: 'animal', occ: false, g: 'm', n: 'hippopotame', pl: 'hippopotames', sizes: [[1, 1]] },
  rhino:      { kind: 'animal', occ: false, g: 'm', n: 'rhinocéros',  pl: 'rhinocéros',   sizes: [[1, 1]] },
  monkey:     { kind: 'animal', occ: false, g: 'm', n: 'singe',       pl: 'singes',       sizes: [[1, 1]] },
  gorilla:    { kind: 'animal', occ: false, g: 'm', n: 'gorille',     pl: 'gorilles',     sizes: [[1, 1]] },
  panda:      { kind: 'animal', occ: false, g: 'm', n: 'panda',       pl: 'pandas',       sizes: [[1, 1]] },
  bear:       { kind: 'animal', occ: false, g: 'm', n: 'ours',        pl: 'ours',         sizes: [[1, 1]] },
  kangaroo:   { kind: 'animal', occ: false, g: 'm', n: 'kangourou',   pl: 'kangourous',   sizes: [[1, 1]] },
  crocodile:  { kind: 'animal', occ: false, g: 'm', n: 'crocodile',   pl: 'crocodiles',   sizes: [[1, 1], [2, 1]] },
  snake:      { kind: 'animal', occ: false, g: 'm', n: 'serpent',     pl: 'serpents',     sizes: [[1, 1], [2, 1]] },
  turtle:     { kind: 'animal', occ: false, g: 'f', n: 'tortue',      pl: 'tortues',      sizes: [[1, 1]] },
  flamingo:   { kind: 'animal', occ: false, g: 'm', n: 'flamant rose', pl: 'flamants roses', sizes: [[1, 1]] },
  parrot:     { kind: 'animal', occ: false, g: 'm', n: 'perroquet',   pl: 'perroquets',   sizes: [[1, 1]] },
  penguin:    { kind: 'animal', occ: false, g: 'm', n: 'manchot',     pl: 'manchots',     sizes: [[1, 1]] },
  sealion:    { kind: 'animal', occ: false, g: 'f', n: 'otarie',      pl: 'otaries',      sizes: [[1, 1]] },
  dolphin:    { kind: 'animal', occ: false, g: 'm', n: 'dauphin',     pl: 'dauphins',     sizes: [[1, 1], [2, 1]] },
  peacock:    { kind: 'animal', occ: false, g: 'm', n: 'paon',        pl: 'paons',        sizes: [[1, 1]] },
  ostrich:    { kind: 'animal', occ: false, g: 'f', n: 'autruche',    pl: 'autruches',    sizes: [[1, 1]] },
  wolf:       { kind: 'animal', occ: false, g: 'm', n: 'loup',        pl: 'loups',        sizes: [[1, 1]] },
  fox:        { kind: 'animal', occ: false, g: 'm', n: 'renard',      pl: 'renards',      sizes: [[1, 1]] },
  camel:      { kind: 'animal', occ: true,  g: 'm', n: 'chameau',     pl: 'chameaux',     on: 'sur', sizes: [[1, 1]] },
  pig:        { kind: 'animal', occ: false, g: 'm', n: 'cochon',      pl: 'cochons',      sizes: [[1, 1]] },
  cow:        { kind: 'animal', occ: false, g: 'f', n: 'vache',       pl: 'vaches',       sizes: [[1, 1]] },
  sheep:      { kind: 'animal', occ: false, g: 'm', n: 'mouton',      pl: 'moutons',      sizes: [[1, 1]] },
  // Accessoires
  pen:        { kind: 'decor', occ: true,  g: 'm', n: 'enclos',          pl: 'enclos',            on: 'dans', sizes: [[2, 1], [1, 2]] },
  feeder:     { kind: 'decor', occ: false, g: 'f', n: 'mangeoire',       pl: 'mangeoires',        sizes: [[1, 1]] },
  trough:     { kind: 'decor', occ: false, g: 'm', n: 'abreuvoir',       pl: 'abreuvoirs',        sizes: [[1, 1], [2, 1]] },
  bucket:     { kind: 'decor', occ: false, g: 'm', n: 'seau de poissons', pl: 'seaux de poissons', sizes: [[1, 1]] },
  pool:       { kind: 'decor', occ: true,  g: 'm', n: 'bassin',          pl: 'bassins',           on: 'dans', sizes: [[2, 1], [2, 2]] },
  perch:      { kind: 'decor', occ: false, g: 'm', n: 'perchoir',        pl: 'perchoirs',         sizes: [[1, 1]] },
  kennel:     { kind: 'decor', occ: false, g: 'f', n: 'niche',           pl: 'niches',            sizes: [[1, 1]] },
  monkeyrock: { kind: 'decor', occ: true,  g: 'm', n: 'rocher à singes', pl: 'rochers à singes',  on: 'sur', sizes: [[1, 1]] },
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
    if (W === 100 && H === 100 && FIT[type]) body = g(FIT[type], body);
  } catch (e) {
    body = unknown(W, H);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="alibi-obj" data-type="${esc(type)}"><g fill="none" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}
