// Alibi — objets du lot C (fête, secours, mine, cinéma, couture…), style « Cartoon franc » : contours
// épais bleu nuit, aplats francs, une ombre découpée par forme, rehaut clair, trame de points.
// Module pur : aucun DOM. objectSVG(type, { w, h }) → <svg viewBox="0 0 w*100 h*100"> ; 100 unités par
// case, marge ≈ 8. Autonome : les petits outils de dessin sont recopiés de art-objects.js (même vocabulaire).

import { INK, CREAM } from './palette.js';

// ------------------------------------------------------------------ teintes (aplat / ombre / rehaut)
const COR = '#FF6B5E', COR_D = '#D9493F', COR_L = '#FFB2AA';
const SUN = '#FFC83D', SUN_D = '#E0A01C', SUN_L = '#FFE7A6';
const MIN = '#4FCFA3', MIN_D = '#2FA27C', MIN_L = '#B6F0DA';
const SKY = '#57B8FF', SKY_D = '#2F86CC', SKY_L = '#B5DEFF';
const LIL = '#B58CFF', LIL_D = '#8F63E0', LIL_L = '#E0CFFF';
const ROS = '#FF8FC7', ROS_D = '#E0609F', ROS_L = '#FFD0E8';
const APP = '#A6D94A', APP_D = '#7BAF25';
const MAN = '#FF9F45', MAN_D = '#DB7A1F', MAN_L = '#FFD3A8';
const LAG = '#35C6D9', LAG_L = '#A6EBF4';
const WD = '#F2A65A', WD_D = '#C97B32', WD_L = '#FFDDB0';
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
const dt = (p) => {
  let s = '';
  for (let i = 0; i + 1 < p.length; i += 2) s += `<circle cx="${n(p[i])}" cy="${n(p[i + 1])}" r="1.4"/>`;
  return `<g fill="${INK}" stroke="none" opacity=".3">${s}</g>`;
};
function dz(x, y, w, h, st = 7) {
  const p = [];
  let row = 0;
  for (let yy = y + 3; yy <= y + h - 3; yy += st * 0.8, row++) {
    for (let xx = x + 3 + (row % 2 ? st / 2 : 0); xx <= x + w - 3; xx += st) p.push(xx, yy);
  }
  return dt(p);
}
// Croissant d'ombre sur le côté droit d'un disque.
const crescent = (cx, cy, r, f, k = 0.55) => pa(`M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r} A${n(r * k)} ${r} 0 0 0 ${cx} ${cy - r} Z`, f, NS);
const pt = (cx, cy, r, a) => [n(cx + r * Math.cos(a)), n(cy + r * Math.sin(a))];
// Étoile à cinq branches et petit éclat à quatre pointes.
function star(cx, cy, r, f, o) {
  let d = '';
  for (let i = 0; i < 10; i++) { const [x, y] = pt(cx, cy, i % 2 ? r * 0.45 : r, -Math.PI / 2 + i * Math.PI / 5); d += `${i ? 'L' : 'M'}${x} ${y} `; }
  return pa(`${d}Z`, f, o);
}
const spark = (x, y, r = 7) => pa(`M${x} ${y - r} Q${x + 1.4} ${y - 1.4} ${x + r} ${y} Q${x + 1.4} ${y + 1.4} ${x} ${y + r} Q${x - 1.4} ${y + 1.4} ${x - r} ${y} Q${x - 1.4} ${y - 1.4} ${x} ${y - r} Z`, SUN_L, { sw: 2.5 });
// Roue de profil : pneu, jante, moyeu.
const wheel = (x, y, r, rim) => ci(x, y, r, DK) + ci(x, y, r * 0.52, rim, { sw: 3 }) + ci(x, y, 1.8, INK, NS) +
  hl(`M${n(x - r * 0.74)} ${n(y - r * 0.2)} Q${n(x - r * 0.62)} ${n(y - r * 0.62)} ${n(x - r * 0.22)} ${n(y - r * 0.76)}`, DK_L, 3);
// Mise à l'échelle d'un dessin dont la hauteur vaut 100.
const scaled = (s, inner) => (s === 1 ? inner : g(`scale(${n(s)})`, inner));

// ------------------------------------------------------------------ les dessins
// k : 'fix'  → dessin 100×100 (carré n×n : agrandi ; autre taille : répété par case)
//     'free' → f(W, H) gère toute taille
//     'rot'  → f(W, H) dans l'orientation canonique o ('h' large, 'v' haut), pivotée sinon

const DRAW = {
  // ============================================================ occupables
  // Nacelle de grande roue : toit rayé, montants, banquette, coque à étoile.
  gondola: { k: 'fix', f: () => {
    const roof = 'M8 36 Q14 12 50 12 Q86 12 92 36 Z';
    const hull = 'M9 58 H91 Q90 88 68 91 H32 Q10 88 9 58 Z';
    return ground(50, 94, 32, 3) +
      rc(24, 40, 52, 24, 7, LIL_D) + hl('M32 47 H52', LIL, 4) +
      tube('M17 36 V60 M83 36 V60', 4.5, SUN) +
      pa(roof, COR, NS) + pa('M50 12 Q37 12 32 36 H50 Z M50 12 Q63 12 68 36 H50 Z', CREAM, NS) +
      pa('M50 12 V36 H68 Q63 12 50 12 Z', '#F3DDBF', NS) + pa('M50 12 Q86 12 92 36 H68 Q63 12 50 12 Z', COR_D, NS) +
      ln('M32 36 Q37 12 50 12 V36 M68 36 Q63 12 50 12', 3) + pa(roof) + hl('M16 29 Q19 21 29 17', COR_L, 4) +
      ci(50, 9, 5.5, SUN, { sw: 3.5 }) +
      pa(hull, MIN, NS) + pa('M72 58 H91 Q90 88 68 91 H52 Q72 84 72 58 Z', MIN_D, NS) + dt([79, 68, 84, 74, 76, 78]) + pa(hull) +
      hl('M18 70 Q20 79 27 83', MIN_L, 4) +
      rc(6, 54, 88, 10, 5, SUN) + rc(8, 59.5, 84, 3.5, 1.5, SUN_D, NS) + rc(6, 54, 88, 10, 5) +
      star(50, 77, 10, SUN, { sw: 3 });
  } },

  // Auto tamponneuse : gros pare-chocs de caoutchouc, coque ronde, volant, perche électrique.
  bumper: { k: 'fix', f: () => {
    const body = 'M13 72 V54 Q13 40 25 40 Q35 40 37 53 H56 L63 45 Q88 45 92 72 Z';
    return ground(50, 94, 44, 3) +
      tube('M17 46 V10', 4, GR) + rc(8, 5, 18, 8, 4, SUN, { sw: 3.5 }) +
      ln('M33 4 L30 9 H36 L33 14', 2.6, SUN_D) +
      tube('M53 54 L46 42', 4, GR) + ln('M37 45 L52 36', 10) + ln('M37 45 L52 36', 3.6, COR) +
      pa(body, LAG, NS) + pa('M13 62 H91 L92 72 H13 Z', '#1A9DB0', NS) + dt([20, 66, 28, 67, 78, 66, 86, 67]) + pa(body) +
      hl('M20 56 Q20 48 26 47 M66 51 Q76 51 81 57', LAG_L, 4) +
      ci(50, 63, 8.5, WH, { sw: 3 }) + ln('M46.8 59.4 H53.4 L49.4 67.4', 3) +
      ci(84, 60, 5, SUN, { sw: 3 }) +
      rc(4, 70, 92, 21, 10.5, DK) + rc(10, 82, 80, 6, 3, DK_D, NS) + hl('M14 76 H44', DK_L, 4.5) +
      ci(62, 77, 2, SUN, NS) + ci(72, 77, 2, SUN, NS) + ci(82, 77, 2, SUN, NS);
  } },

  // Trampoline rond, vu en légère plongée : pieds, bourrelet, ressorts, toile.
  trampoline: { k: 'free', f: (W, H) => {
    const cx = W / 2, k = H / 100, cy = H * 0.45, rx = W / 2 - 7, ry = H * 0.36, b = 11 * Math.sqrt(k);
    let legs = '', sp = '';
    for (const t of [-0.78, -0.3, 0.3, 0.78]) {
      const x = cx + t * rx, y = cy + Math.sqrt(1 - t * t) * ry;
      legs += `M${n(x)} ${n(y - 4)} V${n(Math.min(H - 7, y + 14 * k + 4))}`;
    }
    const N = W > 150 ? 26 : 16;
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      sp += `M${n(cx + c * (rx - b - 1))} ${n(cy + s * (ry - b * 0.8 - 1))} L${n(cx + c * (rx - b - 8))} ${n(cy + s * (ry - b * 0.8 - 7))}`;
    }
    const pad = (f, o) => el(cx, cy, rx, ry, f, o);
    return ground(cx, H - 6, rx * 0.86, 4) + tube(legs, 5, GR) +
      el(cx, cy + 5, rx, ry, SKY_D) + pad(SKY) +
      hl(`M${n(cx - rx * 0.93)} ${n(cy - ry * 0.18)} Q${n(cx - rx * 0.86)} ${n(cy - ry * 0.62)} ${n(cx - rx * 0.5)} ${n(cy - ry * 0.82)}`, SKY_L, 4) +
      el(cx, cy, rx - b, ry - b * 0.8, CREAM, { sw: 3 }) + ln(sp, 3, GR_D) +
      el(cx, cy, rx - b - 9, ry - b * 0.8 - 8, DK, { sw: 3 }) +
      hl(`M${n(cx - rx * 0.5)} ${n(cy - ry * 0.1)} Q${n(cx - rx * 0.42)} ${n(cy - ry * 0.4)} ${n(cx - rx * 0.12)} ${n(cy - ry * 0.46)}`, DK_L, 4) +
      star(cx, cy + ry * 0.06, ry * 0.3, SUN, { sw: 3 });
  } },

  // Panier d'animal : osier tressé, bord échancré, coussin, os.
  basket: { k: 'fix', f: () => {
    const front = 'M6 46 Q10 60 26 62 H74 Q90 60 94 46 L88 80 Q86 90 74 90 H26 Q14 90 12 80 Z';
    let w = '';
    for (const [y, a] of [[70, 0], [80, 7]]) for (let x = 20 + a; x < 82; x += 14) w += `M${x} ${y} q5 5 9 0`;
    return ground(50, 93, 40, 3) +
      pa('M6 46 Q8 16 50 16 Q92 16 94 46 Q88 66 50 66 Q12 66 6 46 Z', WD_D) +
      hl('M15 40 Q20 25 44 23', WD, 4) +
      pa('M17 50 Q18 33 50 33 Q82 33 83 50 Q80 68 50 68 Q20 68 17 50 Z', ROS) + pa('M66 36 Q83 40 83 50 Q80 66 54 68 Q72 58 66 36 Z', ROS_D, NS) +
      pa('M17 50 Q18 33 50 33 Q82 33 83 50 Q80 68 50 68 Q20 68 17 50 Z') + hl('M27 45 Q32 39 43 38', ROS_L, 4) +
      pa(front, WD, NS) + pa('M12 80 L10.5 74 Q50 88 89.5 74 L88 80 Q86 90 74 90 H26 Q14 90 12 80 Z', WD_D, NS) + ln(w, 3, WD_D) + ln('M14 72 q3 4 7 1', 3, WD_D) +
      pa(front) + hl('M13 60 Q18 67 26 67', WD_L, 3.5) +
      g('rotate(-14 50 76)', pa('M41 72 H59 A5 5 0 1 1 65 76 A5 5 0 1 1 59 80 H41 A5 5 0 1 1 35 76 A5 5 0 1 1 41 72 Z', WH, { sw: 3 }));
  } },

  // Balance à plateau : cadran rond, colonne, plateau au sol.
  scale: { k: 'fix', f: () => {
    let tk = '';
    for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.12 + i * 0.095), [x1, y1] = pt(50, 32, 18, a), [x2, y2] = pt(50, 32, 13.5, a); tk += `M${x1} ${y1} L${x2} ${y2}`; }
    return ground(50, 94, 44, 3) +
      rc(41, 52, 18, 28, 3, GR) + rc(51, 53, 7, 26, 2, GR_D, NS) + rc(41, 52, 18, 28, 3) +
      ci(50, 32, 26, COR, NS) + crescent(50, 32, 26, COR_D) + ci(50, 32, 26) + hl('M29 25 Q33 14 42 11', COR_L, 4) +
      ci(50, 32, 19.5, CREAM, { sw: 3 }) + ln(tk, 2.6) + ln('M50 32 L60 22', 4, COR_D) + ci(50, 32, 3.6, INK, NS) +
      ln('M43 43 H57', 3) +
      rc(8, 76, 84, 15, 6, SKY) + rc(8, 84, 84, 7, 4, SKY_D, NS) + rc(8, 76, 84, 15, 6) + hl('M16 80.5 H40', SKY_L, 3.5) +
      ln('M60 80 H84', 2.5, SKY_D) + rc(14, 90, 10, 5, 2, DK, { sw: 3 }) + rc(76, 90, 10, 5, 2, DK, { sw: 3 });
  } },

  // Camion de pompiers de profil : cabine à droite, échelle sur le toit, coffres, gyrophare.
  firetruck: { k: 'rot', o: 'h', f: (W, H) => {
    const s = H / 100, L = W / s, cab = L > 150 ? 62 : 44, x0 = 6, xc = L - cab - 4, e = L - 5;
    const box = xc - x0 + 4;
    let d = ground(L / 2, 93, L / 2 - 7, 3);
    // échelle couchée sur le toit
    let rungs = '';
    for (let x = x0 + 12; x < xc + 8; x += 13) rungs += `M${n(x)} 15 V27`;
    d += rc(x0 + 10, 26, 7, 10, 1, GR_D, { sw: 3 }) + rc(xc - 10, 26, 7, 10, 1, GR_D, { sw: 3 }) +
      tube(rungs, 2.5, SUN_D) + tube(`M${x0} 13 H${n(xc + 14)} M${x0} 28 H${n(xc + 14)}`, 3, SUN);
    // cabine
    const cp = `M${n(xc)} 26 H${n(e - 17)} Q${n(e - 11)} 26 ${n(e - 8)} 34 L${n(e - 2)} 52 Q${e} 56 ${e} 60 V80 H${n(xc)} Z`;
    d += rc(xc + cab * 0.36, 15, 15, 12, 5, SKY, { sw: 3.5 }) + hl(`M${n(xc + cab * 0.36 + 4)} 19.5 H${n(xc + cab * 0.36 + 7)}`, SKY_L, 3) +
      pa(cp, COR) + rc(xc + 2, 68, cab - 5, 11, 0, COR_D, NS) + pa(cp) +
      pa(`M${n(xc + cab * 0.42)} 34 H${n(e - 18)} L${n(e - 11)} 52 H${n(xc + cab * 0.42)} Z`, SKY_L, { sw: 3.5 }) +
      hl(`M${n(xc + cab * 0.42 + 6)} 46 L${n(xc + cab * 0.42 + 12)} 39`, WH, 3.5) +
      el(e - 5, 65, 4, 5, SUN, { sw: 3 });
    // caisse
    d += rc(x0, 34, box, 46, 5, COR, NS) + rc(x0, 68, box, 12, 4, COR_D, NS) + rc(x0 + 1, 57, box - 2, 7, 0, WH, NS) +
      ln(`M${x0 + 2} 57 H${n(xc + 2)} M${x0 + 2} 64 H${n(xc + 2)}`, 2.5) + rc(x0, 34, box, 46, 5);
    const nb = Math.max(1, Math.floor((box - 12) / 40)), bw = (box - 10) / nb;
    for (let i = 0; i < nb; i++) {
      const x = x0 + 5 + i * bw;
      d += i === nb - 1 && nb > 1
        ? ci(x + bw / 2, 48, 9.5, DK, { sw: 3 }) + ci(x + bw / 2, 48, 5, SUN, { sw: 2.5 }) + ci(x + bw / 2, 48, 1.6, INK, NS)
        : rc(x + 3, 39, bw - 6, 14, 3, GR_L, { sw: 3 }) + ln(`M${n(x + 7)} 43.6 H${n(x + bw - 7)} M${n(x + 7)} 48.4 H${n(x + bw - 7)}`, 2.2, GR_D);
    }
    d += rc(x0 - 2, 76, L - 8, 7, 3, GR_D, { sw: 3.5 });
    const wx = L > 250 ? [36, 74, L - 38] : L > 150 ? [36, L - 38] : [25, L - 25];
    for (const x of wx) d += wheel(x, 80, L > 150 ? 13 : 11.5, GR_L);
    return scaled(s, d);
  } },

  // Wagonnet de mine : benne évasée rivetée, roues sur le rail.
  minecart: { k: 'fix', f: () => {
    const tub = 'M7 30 H93 L82 72 H18 Z';
    return ground(50, 94, 44, 3) +
      g('translate(0 -4)', pa('M12 26 L16 14 L27 9 L36 17 L45 10 L57 15 L66 8 L78 13 L88 26 Z', GR_D) + hl('M20 18 L27 14 M60 15 L66 13', GR_L, 3.5) + pa('M42 26 L46 17 L55 19 L58 26 Z', SUN, { sw: 3 }) +
      pa(tub, DK_L, NS) + pa('M70 30 H93 L82 72 H60 Z', DK, NS) + dt([82, 40, 76, 48, 82, 54, 74, 60]) + pa(tub) +
      hl('M18 42 L22 58', '#8E93CC', 4.5) +
      pa('M43 30 H57 V72 H43 Z', MAN, { sw: 3 }) + ci(50, 42, 2.2, INK, NS) + ci(50, 51, 2.2, INK, NS) + ci(50, 60, 2.2, INK, NS) +
      rc(4, 25, 92, 10, 4, MAN) + rc(7, 30.5, 86, 3.4, 1.5, MAN_D, NS) + rc(4, 25, 92, 10, 4) + hl('M11 28.6 H34', MAN_L, 2.8) +
      rc(14, 70, 72, 8, 3, DK_D) +
      wheel(29, 79, 12, SUN) + wheel(71, 79, 12, SUN)) +
      tube('M9 91 H91', 3, GR);
  } },

  // Pouf : cylindre bas à côtes, galon, bouton.
  pouf: { k: 'fix', f: () => {
    const side = 'M9 42 Q5 60 10 76 Q14 90 50 91 Q86 90 90 76 Q95 60 91 42 Z';
    return ground(50, 93, 42, 3) +
      pa(side, MAN, NS) + pa('M68 50 L91 42 Q95 60 90 76 Q87 88 62 91 Q72 72 68 50 Z', MAN_D, NS) + dt([78, 60, 84, 68, 76, 76, 85, 56]) +
      ln('M27 56 Q23 72 28 87 M50 60 V90 M73 56 Q77 72 72 87', 3) + pa(side) + hl('M15 60 Q14 69 17 76', MAN_L, 4) +
      el(50, 40, 42, 21, SUN) + el(50, 37, 42, 21, SUN) +
      ln('M50 37 L18 27 M50 37 L82 27 M50 37 L24 51 M50 37 L76 51 M50 37 V17 M50 37 V57', 2.6, SUN_D) +
      el(50, 37, 42, 21) + hl('M18 34 Q22 25 36 21.5', SUN_L, 4) + ci(50, 37, 5.5, COR, { sw: 3 });
  } },

  // ============================================================ bloquants
  // Grande roue : jante double, rayons, cabines de couleur, pied en A.
  ferris: { k: 'free', f: (W, H) => {
    const big = Math.min(W, H) > 150, u = Math.min(W, H) / 100, cx = W / 2, cy = H / 2 - 5 * u, R = 36 * u, N = big ? 8 : 6;
    const cols = [COR, SUN, MIN, LIL, SKY, ROS, MAN, APP], cw = big ? 25 : 17, ch = big ? 20 : 14;
    let sp = '', cab = '', bulbs = '';
    for (let i = 0; i < N; i++) {
      const a = -Math.PI / 2 + i / N * Math.PI * 2, [x, y] = pt(cx, cy, R, a);
      sp += `M${cx} ${n(cy)} L${x} ${y}`;
      cab += (big ? ln(`M${x} ${y} V${n(y + 5)}`, 3.5) : '') +
        pa(`M${n(x - cw / 2)} ${n(y + ch * 0.35)} H${n(x + cw / 2)} L${n(x + cw * 0.36)} ${n(y + ch * 0.9)} H${n(x - cw * 0.36)} Z`, cols[i % 8], { sw: big ? 4 : 3 }) +
        pa(`M${n(x - cw / 2)} ${n(y + ch * 0.1)} Q${x} ${n(y - ch * 0.75)} ${n(x + cw / 2)} ${n(y + ch * 0.1)} Z`, i % 2 ? CREAM : cols[(i + 3) % 8], { sw: big ? 4 : 3 });
      if (big) { const [bx, by] = pt(cx, cy, R * 0.62, a + Math.PI / N); bulbs += ci(bx, by, 3, SUN_L, { sw: 2 }); }
    }
    const foot = H - 9 * Math.min(u, 1.4);
    return ground(cx, H - 6, W / 2 - 12, 4) +
      tube(`M${cx} ${n(cy)} L${n(cx - 25 * u)} ${n(foot)} M${cx} ${n(cy)} L${n(cx + 25 * u)} ${n(foot)}`, big ? 8 : 4, COR) +
      ln(ellO(cx, cy, R), big ? 14 : 9) + ln(ellO(cx, cy, R), big ? 6 : 3.5, SUN) +
      ln(sp, big ? 9 : 6) + ln(sp, big ? 3.5 : 2, SUN_L) +
      (big ? ln(ellO(cx, cy, R * 0.62), 3) : '') + bulbs + cab +
      ci(cx, cy, big ? 14 : 7, COR, { sw: big ? 4.5 : 3 }) + star(cx, cy, big ? 9 : 4.5, SUN, big ? { sw: 2.5 } : NS) +
      rc(cx - 31 * u, foot - 4, 62 * u, big ? 12 : 8, 4, SKY) + hl(`M${n(cx - 26 * u)} ${n(foot)} H${n(cx - 8 * u)}`, SKY_L, 3);
  } },

  // Barbe à papa : gros nuage rose sur son bâton, dans la cuve d'un petit chariot.
  candyfloss: { k: 'fix', f: () => {
    const cl = 'M30 46 Q14 46 15 33 Q16 23 26 22 Q26 8 41 8 Q50 1 60 8 Q74 6 76 19 Q88 22 86 34 Q85 46 70 46 Q60 53 50 48 Q40 53 30 46 Z';
    return ground(50, 94, 38, 3) +
      pa('M44 42 H56 L52 72 H48 Z', CREAM, { sw: 3.5 }) +
      pa(cl, ROS, NS) + pa('M76 19 Q88 22 86 34 Q85 46 70 46 Q60 53 50 48 Q74 42 76 19 Z', ROS_D, NS) + dt([79, 28, 80, 36, 73, 41]) + pa(cl) +
      ln('M36 34 Q34 20 48 20 Q60 21 58 31 Q56 38 48 35', 3.2, ROS_D) + hl('M23 34 Q22 28 28 28', ROS_L, 4) +
      pa('M12 60 H88 L82 72 H18 Z', GR) + pa('M64 60 H88 L82 72 H60 Z', GR_D, NS) + pa('M12 60 H88 L82 72 H18 Z') +
      rc(8, 55, 84, 9, 4.5, GR_L) +
      rc(18, 71, 64, 18, 4, SKY, NS) + pa('M31 71 H44 V89 H31 Z M57 71 H70 V89 H57 Z', WH, NS) + rc(18, 71, 64, 18, 4) +
      ci(29, 89, 6.5, SUN, { sw: 3.5 }) + ci(71, 89, 6.5, SUN, { sw: 3.5 }) + ci(29, 89, 1.6, INK, NS) + ci(71, 89, 1.6, INK, NS);
  } },

  // Cible sur chevalet, une flèche plantée au centre.
  target: { k: 'fix', f: () =>
    ground(50, 94, 38, 3) +
    tube('M36 66 L22 91 M64 66 L78 91', 5.5, WD) +
    ci(50, 42, 36, CREAM, NS) + crescent(50, 42, 36, ST_D, 0.7) + ci(50, 42, 36) +
    ci(50, 42, 27.5, SKY, { sw: 3 }) + ci(50, 42, 19, COR, { sw: 3 }) + ci(50, 42, 9.5, SUN, { sw: 3 }) +
    hl('M20 34 Q23 22 32 15', WH, 4) +
    tube('M50 42 L79 17', 3, WD_L) + pa('M76 20 L79 8 L88 2 L87 12 L97 12 L90 20 L79 19 Z', MIN, { sw: 3 }) + ci(50, 42, 2.2, INK, NS) },

  // Cage à barreaux, un chat roux à l'intérieur.
  cage: { k: 'fix', f: () => {
    const cat = 'M30 82 Q24 60 32 52 L31 38 L42 45 H58 L69 38 L68 52 Q76 60 70 82 Z';
    return ground(50, 94, 42, 3) +
      ln('M37 17 Q37 5 50 5 Q63 5 63 17', 10) + ln('M37 17 Q37 5 50 5 Q63 5 63 17', 3.5, SUN) +
      rc(9, 22, 82, 62, 3, LAG_L, NS) + rc(9, 22, 82, 9, 0, '#7FD8E4', NS) +
      pa(cat, MAN, NS) + pa('M62 45 L69 38 L68 52 Q76 60 70 82 H58 Q68 62 62 45 Z', MAN_D, NS) + pa(cat, null, { sw: 3.5 }) +
      ci(43, 57, 3.2, INK, NS) + ci(57, 57, 3.2, INK, NS) + pa('M47.5 63 H52.5 L50 66 Z', ROS_D, { sw: 2 }) + ln('M50 66 Q47 71 44 68 M50 66 Q53 71 56 68', 2.4) +
      ln('M22 28 V82 M36 28 V82 M50 28 V54 M50 72 V82 M64 28 V82 M78 28 V82', 6.5) + ln('M22 28 V82 M36 28 V82 M50 28 V54 M50 72 V82 M64 28 V82 M78 28 V82', 2.2, GR_L) +
      ln('M9 24 V84 M91 24 V84', 8) + ln('M9 24 V84 M91 24 V84', 2.6, GR_L) +
      rc(5, 16, 90, 12, 4, LIL) + rc(7, 22.5, 86, 4, 2, LIL_D, NS) + rc(5, 16, 90, 12, 4) + hl('M12 20.5 H34', LIL_L, 3) +
      rc(5, 80, 90, 12, 4, LIL) + rc(7, 86.5, 86, 4, 2, LIL_D, NS) + rc(5, 80, 90, 12, 4) + hl('M12 84.5 H34', LIL_L, 3);
  } },

  // Borne d'incendie rouge à capuchons jaunes.
  hydrant: { k: 'fix', f: () =>
    ground(50, 94, 34, 3) +
    rc(8, 42, 20, 20, 5, SUN) + rc(72, 42, 20, 20, 5, SUN_D) + rc(4, 46, 8, 12, 3, SUN, { sw: 3.5 }) + rc(88, 46, 8, 12, 3, SUN_D, { sw: 3.5 }) +
    rc(28, 34, 44, 52, 4, COR, NS) + rc(58, 34, 14, 52, 3, COR_D, NS) + dt([63, 40, 67, 48, 63, 72, 67, 78]) + rc(28, 34, 44, 52, 4) +
    hl('M34 42 V74', COR_L, 4.5) +
    pa('M28 30 Q29 11 50 11 Q71 11 72 30 Z', COR, NS) + pa('M56 12 Q71 13 72 30 H60 Q62 18 56 12 Z', COR_D, NS) + pa('M28 30 Q29 11 50 11 Q71 11 72 30 Z') + hl('M35 25 Q37 18 43 16', COR_L, 3.5) +
    rc(43, 4, 14, 9, 3, SUN, { sw: 3.5 }) +
    rc(22, 28, 56, 10, 4, COR) + rc(24, 33.5, 52, 3.5, 1.5, COR_D, NS) + rc(22, 28, 56, 10, 4) +
    ci(50, 56, 13, SUN) + ci(50, 56, 7, SUN_D, { sw: 3 }) + rc(47, 53, 6, 6, 1, INK, NS) +
    rc(18, 82, 64, 11, 4, COR) + rc(20, 88, 60, 4, 2, COR_D, NS) + rc(18, 82, 64, 11, 4) + ci(27, 87.5, 1.8, INK, NS) + ci(73, 87.5, 1.8, INK, NS) },

  // Extincteur : bouteille rouge, poignée, tuyau et cornet, étiquette à flamme.
  extinguisher: { k: 'fix', f: () =>
    ground(48, 94, 30, 3) +
    ln('M56 18 Q82 16 82 38 V58', 10.5) + ln('M56 18 Q82 16 82 38 V58', 3.5, DK_L) + pa('M77 54 H87 L92 80 H72 Z', DK) + hl('M80 60 L78.5 72', DK_L, 3.5) +
    rc(39, 17, 14, 15, 2, GR) +
    pa('M24 14 L62 8 L64 15 L26 21 Z', DK, { sw: 3.5 }) + rc(30, 21, 32, 7, 3, DK_L, { sw: 3.5 }) +
    ci(31, 31, 6.5, WH, { sw: 3 }) + ln('M31 31 L34 28', 2.4, COR_D) +
    pa('M20 48 Q20 31 46 31 Q72 31 72 48 V86 Q72 92 66 92 H26 Q20 92 20 86 Z', COR, NS) + pa('M58 32.6 Q72 36 72 48 V86 Q72 92 66 92 H56 Q60 60 58 32.6 Z', COR_D, NS) + dt([64, 48, 68, 56, 64, 80, 68, 72]) +
    pa('M20 48 Q20 31 46 31 Q72 31 72 48 V86 Q72 92 66 92 H26 Q20 92 20 86 Z') + hl('M27 50 Q27 42 34 39', COR_L, 4.5) +
    rc(29, 53, 30, 27, 4, CREAM, { sw: 3.5 }) +
    pa('M37 75 Q32 68 39 61 Q40 66 43 66 Q41 59 48 56 Q48 63 52 67 Q55 72 51 75 Z', MAN, { sw: 2.5 }) },

  // Tas d'or : pépites empilées qui scintillent.
  goldpile: { k: 'fix', f: () => {
    const nug = (x, y, k, f, sh) => {
      const P = (a, b) => `${n(x + a * k)} ${n(y + b * k)}`, d = `M${P(-14, 4)} L${P(-11, -8)} L${P(-1, -12)} L${P(11, -8)} L${P(14, 3)} L${P(6, 11)} L${P(-8, 11)} Z`;
      return pa(d, f, NS) + pa(`M${P(3, 0)} L${P(11, -8)} L${P(14, 3)} L${P(6, 11)} L${P(-8, 11)} Z`, sh, NS) + pa(d, null, { sw: 3.8 }) +
        hl(`M${P(-7, -3)} L${P(-1, -7)}`, SUN_L, 3.5);
    };
    return ground(50, 93, 45, 4) +
      nug(50, 25, 1.05, SUN, SUN_D) + nug(33, 47, 1.15, SUN, SUN_D) + nug(65, 45, 1.2, SUN, SUN_D) +
      nug(18, 75, 1.05, SUN, SUN_D) + nug(84, 75, 1, SUN, SUN_D) + nug(49, 72, 1.5, SUN, SUN_D) +
      spark(18, 24, 11) + spark(84, 21, 8) + spark(90, 48, 6);
  } },

  // Foreuse de mine : chenille, moteur, cabine, grande vrille à droite.
  drill: { k: 'rot', o: 'h', f: (W, H) => {
    const s = H / 100, L = W / s, big = L > 150, b = big ? L * 0.6 : 56, tip = L - 5, y = 48;
    let d = ground(L / 2 - 6, 93, L / 2 - 12, 3);
    // vrille conique : trois tours de spire
    const R = big ? 27 : 21, x1 = b + 8, len = tip - x1;
    const edge = (t) => R * (1 - t);
    const cone = `M${n(x1)} ${y - R} L${n(tip)} ${y} L${n(x1)} ${y + R} Z`;
    d += pa(cone, GR_L, NS) + pa(`M${n(x1)} ${y + 5} L${n(tip)} ${y} L${n(x1)} ${y + R} Z`, GR_D, NS) + pa(cone);
    let sp = '';
    for (const t of big ? [0.18, 0.42, 0.66] : [0.25, 0.58]) sp += `M${n(x1 + t * len)} ${n(y - edge(t))} Q${n(x1 + (t - 0.03) * len)} ${y} ${n(x1 + (t - 0.17) * len)} ${n(y + edge(t - 0.17))}`;
    d += ln(sp, 3.8) + rc(b - 3, y - R - 5, 13, 2 * R + 10, 4, DK_L);
    // cabine et moteur
    if (big) {
      d += tube(`M18 34 V14`, 5, DK_L) + ci(18, 9, 5, GR_L, { sw: 3 }) + ci(28, 5, 3.5, GR_L, { sw: 2.5 }) +
        rc(b - 62, 10, 44, 34, 6, SUN) + rc(b - 54, 17, 28, 20, 3, SKY_L, { sw: 3.5 }) + hl(`M${n(b - 48)} 31 L${n(b - 42)} 23`, WH, 3.5) + rc(b - 67, 6, 54, 8, 4, DK);
    } else d += rc(14, 12, 32, 26, 5, SUN) + rc(20, 18, 20, 14, 3, SKY_L, { sw: 3 }) + rc(10, 8, 40, 7, 3, DK);
    d += rc(7, 34, b - 9, 34, 7, SUN, NS) + rc(7, 56, b - 9, 12, 5, SUN_D, NS) + rc(7, 34, b - 9, 34, 7) + hl(`M15 41 H${n(b * 0.4)}`, SUN_L, 4);
    if (big) d += ln('M18 48 H40 M18 54 H40', 3, SUN_D) + ci(b - 24, 51, 7, COR, { sw: 3 }) + ci(b - 24, 51, 2, INK, NS);
    // bandes de chantier puis chenille
    d += rc(5, 66, b - 4, 26, 13, DK) + rc(12, 72, b - 18, 14, 7, DK_D, { sw: 3 });
    const nw = Math.max(2, Math.round((b - 18) / 22));
    for (let i = 0; i < nw; i++) d += ci(19 + (b - 32) * i / (nw - 1), 79, 5.6, MAN, { sw: 3 });
    let tr = '';
    for (let x = 18; x < b - 10; x += 10) tr += `M${n(x)} 66 V69.5 M${n(x)} 88.5 V92`;
    return scaled(s, d + ln(tr, 3, DK_L));
  } },

  // Lanterne de mineur : anse, chapeau, verre et flamme, socle.
  lantern: { k: 'fix', f: () =>
    ground(50, 94, 30, 3) +
    ln('M26 44 Q20 5 50 5 Q80 5 74 44', 10.5) + ln('M26 44 Q20 5 50 5 Q80 5 74 44', 3.5, GR) +
    rc(43, 15, 14, 9, 2, MIN_D) +
    pa('M31 36 Q32 22 50 22 Q68 22 69 36 Z', MIN) + pa('M56 23 Q68 24 69 36 H60 Q61 28 56 23 Z', MIN_D, NS) + pa('M31 36 Q32 22 50 22 Q68 22 69 36 Z') +
    pa('M30 38 Q18 56 30 74 H70 Q82 56 70 38 Z', SUN_L, NS) + ci(50, 58, 15, '#FFF3CC', NS) + pa('M62 38 H70 Q82 56 70 74 H62 Q72 56 62 38 Z', SUN, NS) + pa('M30 38 Q18 56 30 74 H70 Q82 56 70 38 Z') +
    pa('M50 41 Q62 54 59 64 Q56 72 50 72 Q44 72 41 64 Q39 55 50 41 Z', MAN, { sw: 3 }) + pa('M50 56 Q55 63 53 67 Q51 70 50 70 Q48 70 47 67 Q45 63 50 56 Z', SUN_L, NS) +
    hl('M31 46 Q26 56 31 66', WH, 4) +
    rc(25, 33, 50, 8, 4, MIN) + hl('M31 36 H44', MIN_L, 2.8) +
    pa('M26 74 H74 L79 90 H21 Z', MIN) + pa('M60 74 H74 L79 90 H62 Z', MIN_D, NS) + pa('M26 74 H74 L79 90 H21 Z') + hl('M31 80 H46', MIN_L, 3.5) + ci(70, 82, 4, SUN, { sw: 2.5 }) },

  // Caméra de cinéma : deux bobines, boîtier, objectif, trépied.
  camera: { k: 'fix', f: () => {
    const reel = (x, y, r, f, fd) => {
      let h = '';
      for (let i = 0; i < 5; i++) { const [a, b] = pt(x, y, r * 0.58, -Math.PI / 2 + i * Math.PI * 0.4); h += ci(a, b, r * 0.19, INK, NS); }
      return ci(x, y, r, f, NS) + crescent(x, y, r, fd, 0.6) + ci(x, y, r) + h + ci(x, y, r * 0.14, INK, NS);
    };
    return ground(46, 95, 36, 2.5) +
      tube('M46 66 L24 92 M46 66 L68 92 M46 66 V93', 4.5, GR) +
      reel(26, 23, 17, COR, COR_D) + reel(58, 21, 15, SUN, SUN_D) +
      pa('M76 46 L94 37 V67 L76 58 Z', DK_L) + ln('M94 38 V66', 5) + rc(68, 42, 11, 20, 3, GR) +
      rc(9, 36, 62, 32, 6, DK, NS) + rc(9, 57, 62, 11, 5, DK_D, NS) + rc(9, 36, 62, 32, 6) + hl('M17 43 H38', DK_L, 4) +
      ci(27, 54, 6, LAG_L, { sw: 3 }) + ci(58, 45, 3.5, COR, { sw: 2.5 }) + ln('M42 53 H60 M42 59 H60', 2.8, DK_L);
  } },

  // Projecteur de plateau : gros corps jaune, volets, faisceau, trépied.
  spotlight: { k: 'fix', f: () =>
    ground(38, 95, 30, 2.5) +
    pa('M66 24 L97 10 V74 L66 56 Z', SUN_L, NS) + pa('M66 46 L97 52 V74 L66 56 Z', '#FFF3CC', NS) +
    tube('M36 56 V72 M36 70 L16 92 M36 70 L56 92 M36 70 V93', 4.5, GR) +
    ln('M20 40 Q20 62 36 62 Q52 62 52 40', 10) + ln('M20 40 Q20 62 36 62 Q52 62 52 40', 3.5, GR_L) +
    pa('M10 28 Q10 18 20 18 H50 L62 14 V66 L50 58 H20 Q10 58 10 48 Z', LIL, NS) + pa('M10 44 H62 V66 L50 58 H20 Q10 58 10 48 Z', LIL_D, NS) + dt([20, 50, 28, 53, 36, 50, 44, 53]) +
    pa('M10 28 Q10 18 20 18 H50 L62 14 V66 L50 58 H20 Q10 58 10 48 Z') + hl('M17 28 Q18 24.5 23 24.5 H34', LIL_L, 4) +
    ln('M26 32 V44 M33 32 V44 M40 32 V44', 3) +
    el(62, 40, 7, 24, SUN) + el(62, 40, 3, 13, WH, NS) +
    pa('M58 15 L80 3 L84 9 L66 20 Z', DK, { sw: 3.5 }) + pa('M58 65 L80 78 L84 72 L66 60 Z', DK, { sw: 3.5 }) + ci(36, 40, 0.1, INK, NS) },

  // Décor de cinéma : toile peinte (soleil, collines, mer) tendue sur un châssis, jambes de force.
  backdrop: { k: 'rot', o: 'h', f: (W, H) => {
    const s = H / 100, L = W / s, x0 = 10, x1 = L - 10, y0 = 10, y1 = 78, w = x1 - x0, sx = x0 + w * 0.68;
    const hill = (a, b, h, f) => pa(`M${n(x0 + w * a)} ${y1} Q${n(x0 + w * (a + b) / 2)} ${n(y1 - h * 2)} ${n(x0 + w * b)} ${y1} Z`, f, { sw: 3 });
    const cloud = (x, y, k) => pa(`M${n(x - 14 * k)} ${y} Q${n(x - 16 * k)} ${n(y - 8 * k)} ${n(x - 7 * k)} ${n(y - 8 * k)} Q${n(x - 2 * k)} ${n(y - 15 * k)} ${n(x + 5 * k)} ${n(y - 9 * k)} Q${n(x + 15 * k)} ${n(y - 9 * k)} ${n(x + 14 * k)} ${y} Z`, WH, { sw: 3 });
    let rays = '';
    for (let i = 0; i <= 6; i++) { const a = Math.PI * (1.02 + i * 0.16), [a1, b1] = pt(sx, 52, 22, a), [a2, b2] = pt(sx, 52, 28, a); rays += `M${a1} ${b1} L${a2} ${b2}`; }
    let props = '';
    for (const x of L > 250 ? [26, L / 2, L - 26] : [22, L - 22]) props += `M${n(x)} 82 L${n(x - 10)} 93 M${n(x)} 82 L${n(x + 10)} 93`;
    let d = ground(L / 2, 95, L / 2 - 10, 2.5) + tube(props, 4, WD_D) +
      rc(x0, y0, w, y1 - y0, 0, '#FFD3E4', NS) + rc(x0, y0, w, 20, 0, SKY_L, NS) + rc(x0, 58, w, 20, 0, LAG, NS) +
      ln(rays, 3, SUN_D) + pa(`M${n(sx - 17)} 58 A17 17 0 0 1 ${n(sx + 17)} 58 Z`, SUN, { sw: 3 }) + ln(`M${x0} 58 H${x1}`, 3) +
      ln(`M${n(sx - 10)} 66 H${n(sx + 10)} M${n(sx - 5)} 72 H${n(sx + 15)}`, 2.8, LAG_L);
    if (L > 150) d += hill(0.16, 0.56, 22, APP_D);
    d += hill(0, L > 150 ? 0.38 : 0.55, L > 150 ? 32 : 26, APP);
    if (L > 250) d += cloud(L * 0.44, 28, 0.9) + hill(0.84, 1, 16, APP);
    d += cloud(L > 150 ? L * 0.24 : 32, 32, L > 150 ? 1 : 0.8);
    // cache des débords, puis châssis
    d += rc(x0 - 3, y0 - 3, w + 6, y1 - y0 + 6, 3, null, { s: INK, sw: 13 }) + rc(x0 - 3, y0 - 3, w + 6, y1 - y0 + 6, 3, null, { s: WD, sw: 5 }) +
      hl(`M${x0 + 3} 7 H${n(x0 + w * 0.3)}`, WD_L, 2.4);
    for (const [x, y] of [[7, 7], [L - 7, 7], [7, 81], [L - 7, 81]]) d += ci(x, y, 1.9, INK, NS);
    return scaled(s, d);
  } },

  // Table de maquillage : miroir à ampoules, tiroirs, flacon et houppette.
  vanity: { k: 'fix', f: () => {
    let b = '';
    for (const [x, y] of [[17, 47], [17, 33], [20, 19], [34, 9], [50, 7], [66, 9], [80, 19], [83, 33], [83, 47]]) b += ci(x, y, 4.6, SUN_L, { sw: 2.8 });
    return ground(50, 94, 42, 3) +
      rc(14, 78, 8, 14, 2, WD_D, { sw: 3.5 }) + rc(78, 78, 8, 14, 2, WD_D, { sw: 3.5 }) +
      rc(12, 4, 76, 62, 16, ROS, NS) + pa('M72 4 Q88 4 88 20 V62 H74 Z', ROS_D, NS) + rc(12, 4, 76, 62, 16) +
      rc(25, 15, 50, 46, 10, SKY_L, { sw: 3.5 }) + hl('M34 38 L48 23 M38 48 L60 25', WH, 4.5) + b +
      rc(8, 58, 84, 9, 4, WH) + rc(10, 63, 80, 3, 1.5, ST_D, NS) + rc(8, 58, 84, 9, 4) +
      rc(12, 66, 76, 17, 4, ROS) + rc(14, 76, 72, 6, 2, ROS_D, NS) + rc(12, 66, 76, 17, 4) + ln('M50 67 V83', 3) + ci(31, 74, 2.8, SUN, { sw: 2.4 }) + ci(69, 74, 2.8, SUN, { sw: 2.4 }) +
      rc(66, 49, 12, 11, 2.5, LIL, { sw: 3 }) + rc(69.5, 43, 5, 6, 1, SUN, { sw: 2.5 }) + ci(33, 53, 6.5, COR_L, { sw: 3 });
  } },

  // Machine à coudre : bras coudé, volant, bobine, étoffe sous l'aiguille.
  sewing: { k: 'fix', f: () => {
    const m = 'M12 24 Q12 18 18 18 H78 Q88 18 88 28 V72 H62 V46 H34 V50 H12 Z';
    return ground(50, 93, 44, 3) +
      rc(44, 5, 13, 15, 2, COR, { sw: 3.5 }) + ln('M45 10 H56 M45 14.5 H56', 2.2, COR_D) + rc(41, 2, 19, 5, 2, WD_L, { sw: 3 }) +
      ln('M44 9 Q28 6 24 18', 2.4, COR_D) +
      pa(m, MIN, NS) + pa('M76 18 H78 Q88 18 88 28 V72 H72 Q80 44 76 18 Z', MIN_D, NS) + pa('M12 40 H34 V50 H12 Z', MIN_D, NS) + dt([81, 36, 83, 48, 80, 60]) + pa(m) +
      hl('M19 25 H42', MIN_L, 4.5) + ci(66, 32, 6, SUN, { sw: 3 }) + ln('M66 32 L69 29', 2.4) + pa('M46 26 q4 5 8 0 q-1 8 -4 11 q-3 -3 -4 -11 Z', ROS, { sw: 2 }) +
      rc(87, 30, 8, 24, 4, GR) + ln('M91 36 V48', 2.4, GR_D) +
      ln('M23 50 V68', 5) + ln('M23 50 V68', 1.6, GR_L) + ln('M17 66 H29', 5) +
      pa('M4 70 Q14 63 24 69 T46 68 L52 76 V84 Q40 80 30 85 T4 84 Z', SKY, { sw: 3.5 }) + ln('M10 76 l4 -1 M19 75 l4 1 M28 76 l4 -1 M37 75 l4 1', 2.4, WH) +
      rc(8, 74, 84, 16, 5, WD) + rc(10, 83, 80, 6, 3, WD_D, NS) + rc(8, 74, 84, 16, 5) + hl('M56 79 H74', WD_L, 3.5) +
      pa('M12 70 Q20 65 30 69 L44 69 L46 80 Q36 77 28 81 Q18 84 12 80 Z', SKY, { sw: 3.5 }) + ln('M18 75 l4 -1 M27 74.6 l4 0 M36 74 l4 0', 2.6, WH);
  } },

  // Mannequin de couturière : buste, mètre ruban, épingles, pied tourné.
  dressform: { k: 'fix', f: () => {
    const b = 'M43 17 H57 Q58 23 73 25 Q80 27 79 34 Q73 38 73 45 Q72 51 65 56 Q74 62 77 77 Q50 83 23 77 Q26 62 35 56 Q28 51 27 45 Q27 38 21 34 Q20 27 27 25 Q42 23 43 17 Z';
    return ground(50, 95, 30, 2.5) +
      tube('M50 78 V89 M50 86 L32 92 M50 86 L68 92', 4.5, WD_D) +
      pa(b, ROS, NS) + pa('M62 23.4 L73 25 Q80 27 79 34 Q73 38 73 45 Q72 51 65 56 Q74 62 77 77 Q68 79 58 80 Q66 66 56 56 Q66 46 62 23.4 Z', ROS_D, NS) + dt([70, 33, 68, 43, 67, 65, 70, 73]) + pa(b) +
      ln('M50 40 V79', 2.4, ROS_D) + ln('M35 56 Q50 61 65 56', 3) + hl('M30 32 Q34 39 34 45', ROS_L, 4) +
      rc(39, 11, 22, 8, 3, WD) + ci(50, 7, 4, WD, { sw: 3 }) +
      ln('M41 22 Q41 37 50 37 Q59 37 59 22 M41 24 Q42 44 40 68', 8) + ln('M41 22 Q41 37 50 37 Q59 37 59 22 M41 24 Q42 44 40 68', 3.4, SUN) +
      ln('M57 64 L63 61 M59 71 L65 68', 2.4) + ci(64, 60.5, 2.4, LAG, { sw: 2 }) + ci(66, 67.5, 2.4, SUN, { sw: 2 });
  } },

  // Planche à repasser vue de dessus : housse à pois, bout arrondi, fer posé au large.
  ironing: { k: 'rot', o: 'h', f: (W, H) => {
    const s = H / 100, L = W / s, big = L > 150, e = L - 6;
    const bd = (x, y, r) => `M${x + 10} ${y} H${n(e - (big ? 62 : 38) - r)} Q${n(e - 12 - r)} ${y + 3} ${n(e - r)} 50 Q${n(e - 12 - r)} ${97 - y} ${n(e - (big ? 62 : 38) - r)} ${100 - y} H${x + 10} Q${x} ${100 - y} ${x} ${90 - y} V${y + 10} Q${x} ${y} ${x + 10} ${y} Z`;
    let dots = '';
    for (let x = big ? 88 : 60, i = 0; x < e - 22; x += 15, i++) for (const y of i % 2 ? [35, 65] : [50]) dots += ci(x, y, 3.4, SKY_D, NS);
    // fer vu de dessus, pointe vers la droite
    const k = big ? 1 : 0.8, ix = big ? 48 : 36;
    const iron = g(`translate(${ix} 50) scale(${k})`,
      pa('M-28 -20 Q-28 -25 -22 -25 H0 Q22 -24 34 0 Q22 24 0 25 H-22 Q-28 25 -28 20 Z', COR, NS) +
      pa('M-28 8 H31 Q20 24 0 25 H-22 Q-28 25 -28 20 Z', COR_D, NS) + pa('M-28 -20 Q-28 -25 -22 -25 H0 Q22 -24 34 0 Q22 24 0 25 H-22 Q-28 25 -28 20 Z') +
      rc(-22, -8, 36, 16, 8, CREAM, { sw: 4 }) + hl('M-14 -2.5 H4', WH, 3) + ci(21, 0, 3.4, SUN, { sw: 2.4 }) + hl('M-20 -18 H-4', COR_L, 3.5));
    return scaled(s, ground(L / 2, 90, L / 2 - 12, 4) +
      tube(`M22 14 V90 M${n(e - (big ? 66 : 42))} 14 V90`, 5, GR) +
      pa(bd(7, 21, 0), SKY, NS) + pa(`M8 68 H${n(e - 30)} L${n(e - 58)} 79 H17 Q8 79 7 70 Z`, SKY_D, NS) + dots + pa(bd(7, 21, 0)) +
      (big ? hl(`M92 28 H${n(e - 66)}`, SKY_L, 4) : '') + iron);
  } },
};

// Cercle sous forme de tracé.
function ellO(cx, cy, r) {
  return `M${n(cx - r)} ${n(cy)} a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0 a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0 Z`;
}

// ------------------------------------------------------------------ objet inconnu : pictogramme « ? »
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
  } catch (e) {
    body = unknown(W, H);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="alibi-obj" data-type="${esc(type)}"><g fill="none" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}
