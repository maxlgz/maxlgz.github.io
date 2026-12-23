#!/usr/bin/env node
// Générateur des enquêtes du jour : un fichier par date dans alibi/daily/, plus index.json (et precache.json).
//   node alibi/tools/gen-daily.mjs                              prolonge de 60 jours après la dernière date
//   node alibi/tools/gen-daily.mjs --days 120                   idem, 120 jours
//   node alibi/tools/gen-daily.mjs --from 2026-12-23 --days 120
//   … --force                                                   réécrit aussi les jours déjà présents
//   … --out <dossier>                                           écrit ailleurs (essais)
// Déterministe : la date est la graine, la même date redonne donc le même niveau.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateClues, explain, weaponOf, prepare, OBJECTS, OBJECT_SIZES } from '../js/engine.js';
import { LOOK_OPTIONS } from '../js/art-people.js';
import { writePrecache } from './gen-precache.mjs';
import { THEMES, NAMES } from './daily-themes.mjs';
import {
  DAILY_DIR, dayNumber, dateOfDay, isDate, weekdayOf, formatOf, roomRange, planProblems, clueProblems, levelProblems, infoOf, labelFits,
} from './check-daily.mjs';

/* ---------------- hasard reproductible ---------------- */
function makeRng(seed) {
  let a = 2166136261 >>> 0;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.codePointAt(0), 16777619) >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = (arr) => arr[Math.floor(next() * arr.length)];
  const shuffle = (arr) => {
    const x = arr.slice();
    for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
    return x;
  };
  const weighted = (arr, w) => {
    const ws = arr.map(w);
    let t = next() * ws.reduce((s, x) => s + x, 0);
    for (let i = 0; i < arr.length; i++) { t -= ws[i]; if (t < 0) return arr[i]; }
    return arr[arr.length - 1];
  };
  return { next, int, pick, shuffle, weighted };
}

/* ---------------- univers du jour ---------------- */
// Tous les univers défilent à chaque cycle. L'ordre varie d'un cycle à l'autre, mais seulement à l'intérieur
// de paquets de huit : le même univers revient donc au plus tôt (nombre d'univers − 7) jours plus tard.
const PACK = 8;
export function themeOf(date) {
  const n = dayNumber(date), N = THEMES.length;
  const cycle = Math.floor(n / N), slot = n - cycle * N;
  const base = makeRng('alibi-univers').shuffle(THEMES.map((_, i) => i));
  const pack = Math.floor(slot / PACK);
  const order = makeRng(`alibi-univers#${cycle}#${pack}`).shuffle(base.slice(pack * PACK, (pack + 1) * PACK));
  return { theme: THEMES[order[slot - pack * PACK]], cycle };
}

const NUMBERS = { 4: 'quatre', 5: 'cinq', 6: 'six' };
function fillText(text, victim, suspects) {
  const n = NUMBERS[suspects];
  const vowel = /^[aeiouy]/i.test(victim.name.normalize('NFD'));
  return text
    .replace(/\[([^|\]]*)\|([^\]]*)\]/g, (_, m, f) => (victim.gender === 'f' ? f : m))
    .replace(/\{de v\}/g, `${vowel ? "d'" : 'de '}${victim.name}`)
    .replace(/\{que v\}/g, `${vowel ? "qu'" : 'que '}${victim.name}`)
    .replace(/\{v\}/g, victim.name)
    .replace(/\{n\}/g, n)
    .replace(/\{N\}/g, n[0].toUpperCase() + n.slice(1));
}

/* ---------------- plan ---------------- */
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KEYS = 'abcdefg';

/** Pièces par croissance de régions : contiguës, de formes et de tailles variées. */
function growRooms(rng, H, W, count) {
  const own = Array.from({ length: H }, () => new Array(W).fill(-1));
  const appetite = Array.from({ length: count }, () => 0.6 + rng.next());
  const size = new Array(count).fill(1);
  const all = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) all.push([r, c]);
  const seeds = [];
  for (const [r, c] of rng.shuffle(all)) {
    if (seeds.length === count) break;
    if (seeds.every(([a, b]) => Math.abs(a - r) + Math.abs(b - c) >= 2)) { own[r][c] = seeds.length; seeds.push([r, c]); }
  }
  if (seeds.length < count) return null;
  for (let left = H * W - count; left > 0; left--) {
    const options = [];
    for (const [r, c] of all) {
      if (own[r][c] >= 0) continue;
      const touch = new Map();
      for (const [dr, dc] of NEAR) { const k = own[r + dr]?.[c + dc]; if (k >= 0) touch.set(k, (touch.get(k) || 0) + 1); }
      for (const [k, t] of touch) options.push({ r, c, k, w: (appetite[k] / size[k] ** 1.3) * t ** 1.6 });
    }
    const o = rng.weighted(options, (x) => x.w);
    own[o.r][o.c] = o.k; size[o.k]++;
  }
  if (Math.min(...size) < 3 || Math.max(...size) > 0.45 * H * W) return null;
  return own.map((row) => row.map((k) => KEYS[k]).join(''));
}

// Sols de teinte trop proche pour être voisins sans confusion.
const LOOKALIKE = [['wood', 'parquet', 'deck'], ['gravel', 'concrete'], ['sand', 'tatami'], ['snow', 'ice']];
const alike = (a, b) => a === b || LOOKALIKE.some((g) => g.includes(a) && g.includes(b));

/** Attribue des pièces de l'univers aux régions, avec des sols bien distincts entre voisines. */
function dressRooms(rng, theme, map, count) {
  const touching = new Set();
  map.forEach((row, r) => [...row].forEach((k, c) => {
    for (const [a, b] of [[r + 1, c], [r, c + 1]]) { const q = map[a]?.[b]; if (q && q !== k) { touching.add(k + q); touching.add(q + k); } }
  }));
  const pool = rng.shuffle(theme.rooms);
  const chosen = [];
  const go = (i) => {
    if (i === count) return true;
    for (const room of pool) {
      if (chosen.some((x) => x.room === room) || !labelFits(map, KEYS[i], room[0])) continue;
      for (const floor of rng.shuffle(room[2].split(' '))) {
        if (chosen.some((x, j) => touching.has(KEYS[i] + KEYS[j]) && alike(x.floor, floor))) continue;
        chosen.push({ room, floor });
        if (go(i + 1)) return true;
        chosen.pop();
      }
    }
    return false;
  };
  if (!go(0)) return null;
  return chosen.map(({ room, floor }, i) => ({ key: KEYS[i], name: room[0], g: room[1], floor, types: room[3].split(' ') }));
}

/** Meuble le plan : un à trois objets multi-cases, puis des objets simples, sans étouffer aucune ligne. */
function furnish(rng, H, W, map, rooms) {
  const area = H * W;
  const target = area <= 25 ? rng.int(7, 9) : area <= 40 ? rng.int(9, 11) : rng.int(11, 14);
  const objects = [];
  const taken = Array.from({ length: H }, () => new Array(W).fill(null));
  const perType = {};
  const isOcc = (t) => OBJECTS[t].occ;
  const cellsOf = {};
  map.forEach((row, r) => [...row].forEach((k, c) => (cellsOf[k] ||= []).push([r, c])));
  const put = (type, r, c, w, h, key) => {
    for (let a = r; a < r + h; a++) for (let b = c; b < c + w; b++) if (map[a]?.[b] !== key || taken[a][b]) return false;
    for (let a = r; a < r + h; a++) for (let b = c; b < c + w; b++) taken[a][b] = type;
    const blockedIn = (list) => list.filter(([a, b]) => taken[a][b] && !isOcc(taken[a][b])).length;
    const free = cellsOf[key].filter(([a, b]) => !taken[a][b]).length;
    let ok = free >= Math.max(1, Math.ceil(cellsOf[key].length * 0.3));
    for (let a = 0; a < H && ok; a++) if (W - blockedIn(taken[a].map((_, b) => [a, b])) < 3) ok = false;
    for (let b = 0; b < W && ok; b++) if (H - blockedIn(taken.map((_, a) => [a, b])) < 3) ok = false;
    if (!ok) { for (let a = r; a < r + h; a++) for (let b = c; b < c + w; b++) taken[a][b] = null; return false; }
    perType[type] = (perType[type] || 0) + 1;
    const o = { type, r, c };
    if (w > 1) o.w = w;
    if (h > 1) o.h = h;
    objects.push(o);
    return true;
  };
  const sizes = (t) => OBJECT_SIZES[t] || [[1, 1]];
  const wantMulti = rng.int(1, area <= 25 ? 2 : 3);
  let multi = 0;
  for (let i = 0; i < 80 && multi < wantMulti; i++) {
    const room = rng.pick(rooms);
    const types = room.types.filter((t) => !perType[t] && sizes(t).some(([w, h]) => w * h > 1 && w * h <= 4));
    if (!types.length) continue;
    const type = rng.pick(types);
    const [w, h] = rng.pick(sizes(type).filter(([a, b]) => a * b > 1 && a * b <= 4));
    const [r, c] = rng.pick(cellsOf[room.key]);
    if (put(type, r, c, w, h, room.key)) multi++;
  }
  if (!multi) return null;
  const inRoom = (k) => objects.filter((o) => map[o.r][o.c] === k).length;
  for (let i = 0; i < 260 && objects.length < target; i++) {
    const room = rng.weighted(rooms, (x) => cellsOf[x.key].length / (1 + 2.2 * inRoom(x.key)));
    const occ = objects.filter((o) => isOcc(o.type)).length;
    const types = room.types.filter((t) => (perType[t] || 0) < 2 && sizes(t).some(([w, h]) => w * h === 1)
      && !objects.some((o) => o.type === t && map[o.r][o.c] === room.key)
      && (isOcc(t) ? occ < Math.ceil(target * 0.55) : objects.length - occ < Math.ceil(target * 0.6)));
    if (!types.length) continue;
    const type = rng.weighted(types, (t) => (perType[t] ? 0.35 : 1));
    const [r, c] = rng.pick(cellsOf[room.key]);
    put(type, r, c, 1, 1, room.key);
  }
  if (objects.length < 7 || objects.length < target - 1) return null;
  return objects.sort((a, b) => a.r - b.r || a.c - b.c);
}

/* ---------------- personnages ---------------- */
const HAIR = { f: [2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 0], m: [0, 1, 4, 5, 6, 7, 8, 11, 13] };
const ACC = {
  f: ['none', 'none', 'glasses', 'hat', 'cap', 'earrings', 'earrings', 'scarf', 'bow', 'bandana', 'beret', 'headphones'],
  m: ['none', 'none', 'glasses', 'hat', 'cap', 'beard', 'beard', 'moustache', 'moustache', 'scarf', 'bow', 'bandana', 'beret', 'headphones'],
};
const initial = (name) => name.normalize('NFD')[0].toUpperCase();

function castPeople(rng, theme, count) {
  const women = rng.int(Math.floor(count / 2), Math.ceil(count / 2));
  const genders = rng.shuffle([...Array(women).fill('f'), ...Array(count - women).fill('m')]);
  const used = { id: new Set(), hair: new Set(), acc: new Set(), bg: new Set() };
  const skins = rng.shuffle(Array.from({ length: LOOK_OPTIONS.skin }, (_, i) => i));
  const hues = rng.shuffle(Array.from({ length: LOOK_OPTIONS.hairColor }, (_, i) => i));
  // chaque valeur ne resservirait que si la réserve était épuisée
  const fresh = (arr, set) => {
    const left = arr.filter((x) => !set.has(x));
    const v = rng.pick(left.length ? left : arr);
    set.add(v);
    return v;
  };
  return genders.map((gender, i) => {
    const name = rng.pick(NAMES[gender].filter((n) => !used.id.has(initial(n))));
    used.id.add(initial(name));
    const themed = theme.acc.filter((a) => !used.acc.has(a));
    const accessory = themed.length && rng.next() < 0.3 ? rng.pick(themed) : fresh(ACC[gender], used.acc);
    used.acc.add(accessory);
    return {
      id: initial(name), name, gender,
      look: {
        skin: skins[i % skins.length], hair: fresh(HAIR[gender], used.hair), hairColor: hues[i % hues.length], accessory,
        bg: fresh(Array.from({ length: LOOK_OPTIONS.bg }, (_, k) => k), used.bg),
      },
      clues: [],
    };
  });
}

/* ---------------- solutions ---------------- */
/** Une disposition au hasard : une personne par ligne (toutes les lignes, colonnes distinctes), 2 à 3 sur un objet. */
function drawPositions(rng, L, H, W) {
  const cols = rng.shuffle(Array.from({ length: W }, (_, i) => i)).slice(0, H);
  const pos = cols.map((c, r) => [r, c]);
  if (pos.some(([r, c]) => L.cells[r][c].blocked)) return null;
  const on = pos.filter(([r, c]) => L.cells[r][c].objIndex != null).length;
  if (on < 2 || on > 3) return null;
  const byRoom = {};
  pos.forEach((p, i) => (byRoom[L.cells[p[0]][p[1]].room] ||= []).push(i));
  const pairs = Object.values(byRoom).filter((x) => x.length === 2);
  if (!pairs.length) return null;
  return { pos, pair: rng.pick(pairs) };
}

/* ---------------- lisibilité ---------------- */
// Note visée par difficulté : en dessous, un jour moyen ou difficile se résoudrait sans réfléchir.
const AIM = { 1: 0, 2: 2.5, 3: 5 };
const COST = { room: 0, on: 0, beside: 0.4, alone: 0.6, with: 0.8, besidePerson: 0.8, sees: 1.2, sameRow: 1.4, sameCol: 1.4, dir: 2 };
/** Plus la note est basse, meilleur est le jeu d'indices (lisible, sans être trivial). null = refusé. */
function rateClues(raw) {
  let score = 0;
  const types = new Set();
  for (const p of raw.people) for (const c of p.clues) {
    score += COST[c.t] + (c.not ? 1.6 : 0);
    if (c.t === 'dir') {
      if (c.exact > 3) return null; // « exactement cinq colonnes à droite » : trop pénible à compter
      if (c.exact != null) score += 0.8;
      if (c.of.on != null) return null; // « de quelqu'un se trouvant sur un tabouret » : phrase à tiroirs
    }
    types.add(c.t);
  }
  // variété, et enchaînement : l'aide du jeu doit savoir expliquer (presque) chaque pose
  score -= 0.5 * types.size;
  const placed = {};
  let stuck = 0;
  for (let i = 0; i < raw.people.length; i++) {
    const h = explain(raw, placed);
    if (!h || h.person == null) break;
    if (h.kind === 'reveal') stuck++;
    placed[h.person] = raw.solution[h.person];
  }
  if (stuck > (raw.difficulty === 1 ? 0 : raw.difficulty === 2 ? 1 : 2)) return null;
  score += 2.5 * stuck;
  const aim = AIM[raw.difficulty];
  return score < aim ? aim + (aim - score) * 1.2 : score;
}

/* ---------------- un jour ---------------- */
export function generateDay(date) {
  const rng = makeRng(`alibi-jour:${date}`);
  const { theme, cycle } = themeOf(date);
  const fmt = formatOf(date);
  const [H, W] = weekdayOf(date) === 0 ? rng.weighted(fmt.sizes, ([h]) => (h === 6 ? 2 : 1)) : rng.pick(fmt.sizes);
  const difficulty = fmt.difficulty(H);
  const [lo, hi] = roomRange(H, W);
  const stat = { plans: 0, tries: 0, sets: 0, kept: 0 };
  // Jeux d'indices acceptables à comparer avant de choisir (moins sur plan allongé, bien plus lent à générer).
  const WANTED = H === W ? 12 : 5;
  let best = null;
  for (let attempt = 0; attempt < 4000 && stat.kept < WANTED; attempt++) {
    const count = rng.int(lo === 3 ? rng.int(3, 4) : lo, hi);
    const map = growRooms(rng, H, W, count);
    const rooms = map && dressRooms(rng, theme, map, count);
    const objects = rooms && furnish(rng, H, W, map, rooms);
    if (!objects) continue;
    const base = {
      id: `jour-${date}`, date, title: theme.title, difficulty,
      ...(H === W ? { size: H } : { rows: H, cols: W }),
      ...(fmt.weapon ? { twist: { weapon: true } } : {}),
      ambience: theme.ambience, intro: '',
      rooms: rooms.map(({ key, name, g, floor }) => ({ key, name, g, floor })),
      roomMap: map, objects, people: [], solution: {},
    };
    if (planProblems(base).length) continue;
    stat.plans++;
    const L = prepare(base);
    let keptHere = 0;
    for (let s = 0, found = 0; s < 400 && found < 5 && keptHere < 4; s++) {
      const draw = drawPositions(rng, L, H, W);
      if (!draw) continue;
      const people = castPeople(rng, theme, H);
      const solution = Object.fromEntries(people.map((p, i) => [p.id, draw.pos[i]]));
      people[rng.pick(draw.pair)].victim = true;
      const raw = { ...base, people: rng.shuffle(people), solution };
      if (fmt.weapon && weaponOf(raw, solution) == null) continue;
      found++;
      for (let k = 0; k < 6; k++) {
        stat.tries++;
        const clues = generateClues(raw, solution, { difficulty, seed: `${date}/${attempt}/${s}/${k}` });
        if (!clues) continue;
        const lvl = { ...raw, people: raw.people.map((p) => ({ ...p, clues: clues[p.id] || [] })) };
        stat.sets++;
        if (clueProblems(lvl).length) continue;
        const score = rateClues(lvl);
        if (score == null) continue;
        const victim = lvl.people.find((p) => p.victim);
        lvl.intro = `${fillText(theme.open[cycle % theme.open.length], victim, H - 1)} ${fillText(theme.close[(cycle + (cycle >> 2)) % theme.close.length], victim, H - 1)}`;
        if (levelProblems(lvl).length) continue;
        stat.kept++; keptHere++;
        if (!best || score < best.score) best = { score, level: lvl };
      }
    }
  }
  if (!best) throw new Error(`aucun niveau acceptable pour le ${date}`);
  return { level: best.level, score: best.score, stat };
}

/* ---------------- écriture ---------------- */
/** JSON compact mais relisible : une ligne par pièce, objet et personnage. */
export function formatLevel(level) {
  const lines = Object.entries(level).map(([k, v]) => {
    const many = Array.isArray(v) && v.length && typeof v[0] === 'object';
    return `  ${JSON.stringify(k)}: ${many ? `[\n${v.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]` : JSON.stringify(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const force = args.includes('--force');
  const out = opt('--out') ? path.resolve(opt('--out')) : DAILY_DIR;
  const days = Number(opt('--days') ?? 60);
  if (!Number.isInteger(days) || days < 1) { console.error('--days : entier positif attendu.'); process.exit(2); }
  fs.mkdirSync(out, { recursive: true });
  const listDates = () => fs.readdirSync(out).map((f) => f.replace(/\.json$/, '')).filter(isDate).sort();
  const existing = listDates();
  const from = opt('--from') ?? (existing.length ? dateOfDay(dayNumber(existing[existing.length - 1]) + 1) : null);
  if (!isDate(from)) { console.error('Aucune enquête existante, ou date invalide : précisez --from AAAA-MM-JJ.'); process.exit(2); }
  const total = { made: 0, kept: 0, sets: 0, tries: 0, plans: 0, ms: 0, max: 0 };
  for (let i = 0; i < days; i++) {
    const date = dateOfDay(dayNumber(from) + i);
    const file = path.join(out, `${date}.json`);
    if (!force && fs.existsSync(file)) { console.log(`· ${date} déjà présent`); continue; }
    const t0 = performance.now();
    const { level, score, stat } = generateDay(date);
    const ms = performance.now() - t0;
    fs.writeFileSync(file, formatLevel(level));
    total.made++; total.kept += stat.kept; total.sets += stat.sets; total.tries += stat.tries; total.plans += stat.plans;
    total.ms += ms; total.max = Math.max(total.max, ms);
    const n = level.people.reduce((s, p) => s + p.clues.length, 0);
    console.log(`✓ ${date}  ${(level.size ? `${level.size}×${level.size}` : `${level.rows}×${level.cols}`)}  d${level.difficulty}  ${level.title.padEnd(22)} ${String(n).padStart(2)} indices  note ${score.toFixed(1).padStart(5)}  ${stat.kept}/${stat.sets} jeux retenus  ${ms.toFixed(0)} ms`);
  }
  const dates = listDates();
  // `info` : [titre, taille, difficulté] de chaque jour, pour lister les enquêtes passées en une seule requête.
  const info = Object.fromEntries(dates.map((d) => [d, infoOf(JSON.parse(fs.readFileSync(path.join(out, `${d}.json`), 'utf8')))]));
  const index = JSON.stringify({ dates, generated: new Date().toISOString(), info }).replace(/("info":\{|\],)/g, '$1\n');
  fs.writeFileSync(path.join(out, 'index.json'), `${index}\n`);
  if (out === DAILY_DIR) writePrecache(); // les nouvelles enquêtes doivent aussi être disponibles hors ligne
  if (total.made) {
    console.log(`\n${total.made} jour(s) écrit(s) en ${(total.ms / 1000).toFixed(1)} s (${(total.ms / total.made).toFixed(0)} ms en moyenne, ${total.max.toFixed(0)} ms au pire).`);
    console.log(`${total.plans} plans, ${total.tries} appels au générateur d'indices, ${total.sets} jeux obtenus, ${total.kept} conformes (rejet : ${(100 * (1 - total.kept / total.sets)).toFixed(0)} %).`);
  }
  console.log(`${dates.length} date(s) dans l'index, jusqu'au ${dates[dates.length - 1]}.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
