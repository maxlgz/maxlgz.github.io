#!/usr/bin/env node
// Recontrôle toutes les enquêtes du jour de alibi/daily/ : format, règles, unicité, qualité des indices, variété.
// Usage : node alibi/tools/check-daily.mjs [dossier]   (code de sortie ≠ 0 au moindre défaut)
// gen-daily.mjs applique les mêmes règles (`levelProblems`) avant d'accepter un niveau.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  prepare, validateLevel, solve, dims, weaponOf, evaluate, isAwkwardClue, personCluesHTML, OBJECTS, OBJECT_SIZES,
} from '../js/engine.js';
import { isAmbience } from '../js/ambience.js';
import { LOOK_OPTIONS } from '../js/art-people.js';
import { THEMES, NAMES } from './daily-themes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DAILY_DIR = path.join(HERE, '..', 'daily');
export const THEME_GAP = 20;

const DAY = 86400000;
export const dayNumber = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY);
export const dateOfDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && dateOfDay(dayNumber(s)) === s;
/** 0 = dimanche … 6 = samedi (jour civil, sans fuseau). */
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Formats admis selon le jour de la semaine. */
export function formatOf(date) {
  const w = weekdayOf(date);
  if (w === 1 || w === 2) return { sizes: [[5, 5]], difficulty: () => 1, weapon: false };
  if (w === 3 || w === 4) return { sizes: [[6, 6]], difficulty: () => 2, weapon: false };
  if (w === 5) return { sizes: [[5, 8], [6, 8]], difficulty: () => 2, weapon: false };
  if (w === 6) return { sizes: [[7, 7]], difficulty: () => 3, weapon: false };
  return { sizes: [[6, 6], [7, 7]], difficulty: (rows) => (rows === 6 ? 2 : 3), weapon: true };
}
export function roomRange(rows, cols) {
  if (rows === 5 && cols === 5) return [3, 5];
  if (rows === 6 && cols === 6) return [4, 6];
  return [5, 7];
}

/** Résumé d'un niveau dans index.json : [titre, taille, difficulté]. */
export const infoOf = (raw) => { const { rows, cols } = dims(raw); return [raw.title, `${rows}×${cols}`, raw.difficulty]; };

/** L'étiquette de la pièce tient-elle, sur un téléphone de 360 px, à l'endroit où board.js la pose ? */
export function labelFits(map, key, name) {
  const W = map[0].length;
  const need = Math.min(W, Math.ceil(name.length * 0.14 + 0.2));
  let best = null;
  map.forEach((line, r) => {
    for (const m of line.matchAll(new RegExp(`${key}+`, 'g'))) {
      const len = m[0].length, score = Math.min(len, need) * 100 - r * 3;
      if (!best || score > best.score) best = { len, score };
    }
  });
  return !!best && (best.len - 0.24) * (312 / W) >= name.length * 7.5 + 12;
}

/** Règles du plan : nombre, taille et forme des pièces, sols voisins, objets, lignes praticables. */
export function planProblems(raw) {
  const out = [];
  const { rows: H, cols: W } = dims(raw);
  const map = raw.roomMap;
  const [lo, hi] = roomRange(H, W);
  if (raw.rooms.length < lo || raw.rooms.length > hi) out.push(`${raw.rooms.length} pièces (attendu ${lo} à ${hi})`);
  let bands = 0, shaped = 0;
  for (const rm of raw.rooms) {
    if (!rm.name || rm.name.length > 12) out.push(`nom de pièce trop long : ${rm.name}`);
    if (!['m', 'f', 'p'].includes(rm.g)) out.push(`pièce sans genre : ${rm.name}`);
    if (!labelFits(map, rm.key, rm.name)) out.push(`nom de pièce tronqué sur le plan : ${rm.name}`);
    const cells = [];
    map.forEach((l, r) => [...l].forEach((k, c) => { if (k === rm.key) cells.push([r, c]); }));
    if (cells.length < 2) out.push(`pièce d'une seule case : ${rm.name}`);
    const rs = cells.map((x) => x[0]), cs = cells.map((x) => x[1]);
    const h = Math.max(...rs) - Math.min(...rs) + 1, w = Math.max(...cs) - Math.min(...cs) + 1;
    if (h * w !== cells.length) shaped++;
    else if (h === H || w === W) bands++;
  }
  if (new Set(raw.rooms.map((r) => r.name)).size !== raw.rooms.length) out.push('deux pièces du même nom');
  if (shaped < 2 || bands > 1) out.push('plan découpé en bandes');
  const floor = Object.fromEntries(raw.rooms.map((r) => [r.key, r.floor]));
  const clash = new Set();
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) for (const [a, b] of [[r + 1, c], [r, c + 1]]) {
    const k = map[r][c], q = map[a] && map[a][b];
    if (q && q !== k && floor[k] === floor[q]) clash.add([k, q].sort().join(''));
  }
  if (clash.size) out.push(`même sol dans des pièces voisines : ${[...clash].join(', ')}`);

  const objs = raw.objects;
  if (objs.length < 7 || objs.length > 14) out.push(`${objs.length} objets (attendu 7 à 14)`);
  const occ = objs.filter((o) => OBJECTS[o.type] && OBJECTS[o.type].occ).length;
  if (occ < 2 || objs.length - occ < 2) out.push('pas de vrai mélange entre objets occupables et bloquants');
  const multi = objs.filter((o) => (o.w || 1) * (o.h || 1) > 1);
  if (multi.length < 1 || multi.length > 3) out.push(`${multi.length} objets multi-cases (attendu 1 à 3)`);
  for (const o of objs) {
    const w = o.w || 1, h = o.h || 1;
    if (!(OBJECT_SIZES[o.type] || [[1, 1]]).some(([a, b]) => a === w && b === h)) out.push(`taille ${w}×${h} non prévue pour ${o.type}`);
  }
  const words = new Set(objs.flatMap((o) => (OBJECTS[o.type] ? [OBJECTS[o.type].n, OBJECTS[o.type].pl] : [])));
  for (const rm of raw.rooms) if (words.has(rm.name.toLowerCase())) out.push(`pièce homonyme d'un objet : ${rm.name}`);
  const L = prepare(raw);
  const free = (r, c) => !L.cells[r][c].blocked;
  for (let r = 0; r < H; r++) if (Array.from({ length: W }, (_, c) => free(r, c)).filter(Boolean).length < 2) out.push(`ligne ${r + 1} presque impraticable`);
  for (let c = 0; c < W; c++) if (Array.from({ length: H }, (_, r) => free(r, c)).filter(Boolean).length < 2) out.push(`colonne ${c + 1} presque impraticable`);
  for (const rm of raw.rooms) if (!L.cells.some((row) => row.some((x) => x.room === rm.key && !x.blocked))) out.push(`pièce entièrement bloquée : ${rm.name}`);
  return out;
}

/** Règles des indices (lisibilité), sans l'unicité, plus coûteuse. */
export function clueProblems(raw) {
  const out = [];
  let neg = 0, dir = 0, limited = 0;
  for (const p of raw.people) {
    if (p.victim) { if (p.clues.length) out.push('la victime a des indices'); continue; }
    if (p.clues.length < 1 || p.clues.length > 2) out.push(`${p.name} : ${p.clues.length} indices`);
    for (const c of p.clues) {
      if (c.not) neg++;
      if (c.t === 'dir') dir++;
      if (isAwkwardClue(c)) out.push(`${p.name} : indice peu lisible`);
      if (raw.difficulty === 1) {
        if (['with', 'sameRow', 'sameCol'].includes(c.t)) limited++;
        else if (!['room', 'on', 'beside', 'alone'].includes(c.t)) out.push(`${p.name} : indice « ${c.t} » un jour facile`);
      }
    }
  }
  if (neg > 2) out.push(`${neg} négations`);
  if (dir > 3) out.push(`${dir} indices de direction`);
  if (limited > 1) out.push(`${limited} indices « avec / même ligne / même colonne » un jour facile`);
  if (raw.people.some((p) => personCluesHTML(raw, p).some((h) => h.includes('dans la pièce')))) out.push('indice « dans la pièce »');
  return out;
}

/** Tous les défauts d'une enquête du jour (liste vide = niveau accepté). */
export function levelProblems(raw) {
  const { errors, warnings } = validateLevel(raw);
  if (errors.length) return errors;
  const out = [...warnings];
  const fmt = formatOf(raw.date);
  const { rows, cols, count } = dims(raw);
  if (!fmt.sizes.some(([a, b]) => a === rows && b === cols)) out.push(`format ${rows}×${cols} inattendu ce jour-là`);
  if (raw.difficulty !== fmt.difficulty(rows)) out.push(`difficulté ${raw.difficulty} inattendue`);
  const tw = raw.twist || {};
  if (tw.liar) out.push('témoin menteur interdit');
  if (!!tw.weapon !== fmt.weapon) out.push('bonus de l\'arme inattendu ou manquant');
  if (raw.id !== `jour-${raw.date}`) out.push('id différent de la date');
  if (!isAmbience(raw.ambience)) out.push(`ambiance inconnue : ${raw.ambience}`);
  out.push(...planProblems(raw), ...clueProblems(raw));
  // personnages
  const all = { f: new Set(NAMES.f), m: new Set(NAMES.m) };
  const looks = new Set();
  for (const p of raw.people) {
    if (!all[p.gender].has(p.name)) out.push(`prénom hors réserve ou genre incohérent : ${p.name}`);
    const k = p.look;
    if (!k || ['skin', 'hair', 'hairColor', 'bg'].some((f) => !Number.isInteger(k[f]) || k[f] < 0 || k[f] >= LOOK_OPTIONS[f])
      || !LOOK_OPTIONS.accessory.includes(k.accessory)) { out.push(`${p.name} : apparence invalide`); continue; }
    if (p.gender === 'f' && ['beard', 'moustache'].includes(k.accessory)) out.push(`${p.name} : barbe ou moustache`);
    looks.add(`${k.hair}|${k.accessory}`);
  }
  if (looks.size !== raw.people.length) out.push('deux personnages se ressemblent trop');
  const victim = raw.people.find((p) => p.victim);
  if (!raw.intro || !raw.intro.includes(victim.name)) out.push('l\'intro ne nomme pas la victime');
  if (/[{}[\]|]|undefined/.test(raw.intro)) out.push(`intro mal remplie : ${raw.intro}`);
  // solution
  const L = prepare(raw);
  const sols = solve(L, { max: 2 });
  if (sols.length !== 1) out.push(`${sols.length === 0 ? 'aucune' : 'plusieurs'} solution(s)`);
  else if (!raw.solution || !raw.people.every((p) => String(raw.solution[p.id]) === String(sols[0][p.id]))) out.push('solution fournie différente de celle du solveur');
  if (raw.solution && !evaluate(L, raw.solution).ok) out.push('evaluate() refuse la solution');
  if (raw.solution) {
    const on = Object.values(raw.solution).filter(([r, c]) => L.cells[r][c].objIndex != null).length;
    if (on < 2 || on > 3) out.push(`${on} personnes sur un objet (attendu 2 ou 3)`);
    if (fmt.weapon && weaponOf(L, raw.solution) == null) out.push('arme du crime indéterminée');
    if (Object.keys(raw.solution).length !== count) out.push('solution incomplète');
  }
  return out;
}

function main() {
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : DAILY_DIR;
  let failed = 0;
  const bad = (label, list) => { failed++; console.log(`✗ ${label} : ${list.join(' ; ')}`); };
  if (THEMES.length < 24) bad('thèmes', [`${THEMES.length} univers seulement`]);
  if (new Set([...NAMES.f, ...NAMES.m]).size < 250) bad('prénoms', ['moins de 250 prénoms']);

  const files = fs.readdirSync(dir).filter((f) => f !== 'index.json').sort();
  const dates = [];
  const stats = { formats: {}, difficulties: {}, clues: {}, types: {}, themes: {} };
  const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const lastTheme = new Map();
  const plans = new Map();
  const infos = {};
  for (const f of files) {
    const date = f.replace(/\.json$/, '');
    if (!/\.json$/.test(f) || !isDate(date)) { bad(f, ['nom de fichier inattendu']); continue; }
    dates.push(date);
    let raw;
    try { raw = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { bad(date, [`JSON illisible : ${e.message}`]); continue; }
    try { infos[date] = infoOf(raw); } catch { /* signalé plus bas */ }
    if (raw.date !== date) { bad(date, [`date interne « ${raw.date} »`]); continue; }
    let problems;
    try { problems = levelProblems(raw); } catch (e) { problems = [`contrôle interrompu : ${e.message}`]; }
    const theme = THEMES.find((t) => t.title === raw.title);
    if (!theme) problems.push(`univers inconnu : ${raw.title}`);
    else {
      const names = new Set(theme.rooms.map((r) => r[0]));
      for (const r of raw.rooms || []) if (!names.has(r.name)) problems.push(`pièce étrangère à l'univers : ${r.name}`);
      inc(stats.themes, theme.title);
    }
    const n = dayNumber(date);
    if (lastTheme.has(raw.title) && n - lastTheme.get(raw.title) < THEME_GAP) problems.push(`univers déjà vu il y a ${n - lastTheme.get(raw.title)} jours`);
    lastTheme.set(raw.title, n);
    const sig = JSON.stringify([raw.roomMap, raw.objects]);
    if (plans.has(sig)) problems.push(`même plan que le ${plans.get(sig)}`);
    plans.set(sig, date);
    if (problems.length) { bad(date, problems); continue; }
    const { rows, cols } = dims(raw);
    inc(stats.formats, `${rows}×${cols}${raw.twist ? ' + arme' : ''}`);
    inc(stats.difficulties, raw.difficulty);
    inc(stats.clues, raw.people.reduce((s, p) => s + p.clues.length, 0));
    raw.people.forEach((p) => p.clues.forEach((c) => inc(stats.types, `${c.t}${c.not ? ' (négation)' : ''}`)));
  }
  let index = null;
  try { index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); } catch (e) { bad('index.json', [e.message]); }
  if (index) {
    if (JSON.stringify(index.dates) !== JSON.stringify(dates)) bad('index.json', ['liste des dates différente des fichiers présents']);
    if (JSON.stringify(index.info) !== JSON.stringify(infos)) bad('index.json', ['résumés (info) différents des fichiers présents']);
    if (!index.generated) bad('index.json', ['champ « generated » absent']);
  }
  for (let i = 1; i < dates.length; i++) if (dayNumber(dates[i]) !== dayNumber(dates[i - 1]) + 1) bad(dates[i], ['jour manquant juste avant']);

  if (dates.length) console.log(`${dates.length} enquêtes du jour, du ${dates[0]} au ${dates[dates.length - 1]}`);
  for (const [k, v] of Object.entries({ formats: 'Formats', difficulties: 'Difficultés', clues: "Nombre d'indices", types: "Types d'indices" })) {
    console.log(`${v} : ${Object.entries(stats[k]).map(([a, b]) => `${a} → ${b}`).join(', ')}`);
  }
  console.log(`Univers utilisés : ${Object.keys(stats.themes).length} sur ${THEMES.length}`);
  console.log(failed ? `\n${failed} défaut(s).` : '\nAucun défaut.');
  process.exit(failed ? 1 : 0);
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
