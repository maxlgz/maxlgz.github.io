#!/usr/bin/env node
// Tests du moteur d'Alibi : node alibi/tools/test-engine.mjs
import assert from 'node:assert/strict';
import {
  OBJECTS, OBJECT_SIZES, FLOORS, CLUE_TYPES, prepare, dims, canPlace, clueHTML, personCluesHTML, checkClue,
  evaluate, murdererOf, solve, generateClues, validateLevel, explain, liarOf, weaponOf, isAwkwardClue,
} from '../js/engine.js';
import { LEVELS } from '../js/levels.js';
// Les tests historiques (génération d'indices classiques, parcours avec les aides) portent sur les
// niveaux sans variante ; les niveaux à menteur ou à arme ont leurs propres tests.
const CLASSIC = LEVELS.filter((l) => !l.twist);

let passed = 0, failedCount = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failedCount++; console.log(`  ✗ ${name}\n    ${e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n    ') : e}`); }
}
const clone = x => JSON.parse(JSON.stringify(x));
const strip = html => html.replace(/<\/?b>/g, '');
const fnv = s => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
// Non-régression : empreintes par niveau, fnv(JSON.stringify({ sol: solve(niveau, { max: 3 }), phrases: personCluesHTML
// de chaque personne })). Capturées avec le moteur d'avant les plans rectangulaires ; recalculées depuis pour les
// 8 niveaux dont les phrases ont changé (directions dites « à gauche / au-dessus… » et indices peu lisibles
// remplacés : vignoble, chapiteau, observatoire, musee, station, opera, manoir, grand-hotel ; et, pour musee et
// station, « dans les Armures » / « sur la Banquise » au lieu de « dans la pièce … »). Les 13 autres n'ont
// aucun indice de direction : leur empreinte d'origine est inchangée. Les solutions, elles, sont toutes identiques.
const REF_LEVELS = {
  peniche: '946e16dc', refuge: '95f5bb9b', librairie: '6533c825', boulangerie: '3b3a3c68', camping: '43f1ef3f',
  gare: 'd0cfde4d', serre: 'e2490077', marche: 'c159a63b', ecole: '1bba00d1', ferme: 'e9151c7b', piscine: '6fffc04d',
  coiffure: '3b6a0c8f', phare: 'a628fffb', vignoble: '9e98d0c0', chapiteau: 'a4a9634c', observatoire: '63b3c5f9',
  musee: '25e34641', station: '429cd0b4', opera: '143a3aac', manoir: '9c3cfd80', 'grand-hotel': 'ddb0f8b9',
};
// generateClues sur ces 21 niveaux, difficultés 1 à 3, graines 1, 2, 3, 'abc' (dans l'ordre de LEVELS).
// Moteur d'avant les nouvelles mécaniques : 'af0a0a0d' (les trois difficultés mêlées), puis '58d1402e' (d2-d3,
// { sees: false }) et '4454c7f2' (d1). Depuis que le générateur écarte les indices peu lisibles (négations de
// direction, même ligne / colonne, « voyait ») et toute direction visant la victime, empreintes recalculées :
// - difficultés 2 et 3 avec { sees: false } : le tirage de base ; sans cette option, au plus un indice remplacé
//   par un « voyait » ;
// - difficulté 1 : restreinte aux indices simples.
const REF_GEN_D23 = '5d5c9daa';
const REF_GEN_D1 = 'a47d3fc4';

// Petit niveau 5×5 de référence.
//   a a b b b      a : Atelier (une seule pièce à gauche), b : Grenier, c : Terrasse
//   a a b b b
//   a a c c c
//   a a c c c
//   a a c c c
function base(extra = {}) {
  return {
    id: 'test', title: 'Test', difficulty: 1, size: 5,
    rooms: [
      { key: 'a', name: 'Atelier', floor: 'wood' },
      { key: 'b', name: 'Grenier', floor: 'parquet' },
      { key: 'c', name: 'Terrasse', floor: 'deck' },
    ],
    roomMap: ['aabbb', 'aabbb', 'aaccc', 'aaccc', 'aaccc'],
    objects: [
      { type: 'sofa', r: 0, c: 0, w: 2, h: 1 },   // (0,0)-(0,1) dans a
      { type: 'tree', r: 2, c: 4 },               // c
      { type: 'barrel', r: 1, c: 2 },             // b
      { type: 'chair', r: 4, c: 2 },              // c
      { type: 'chair', r: 1, c: 4 },              // b
    ],
    people: [
      { id: 'A', name: 'Agathe', gender: 'f', clues: [] },
      { id: 'B', name: 'Bruno', gender: 'm', clues: [] },
      { id: 'C', name: 'Chloé', gender: 'f', clues: [] },
      { id: 'D', name: 'Denis', gender: 'm', clues: [] },
      { id: 'V', name: 'Victor', gender: 'm', victim: true, clues: [] },
    ],
    ...extra,
  };
}
const L = prepare(base());
const P = id => L.people.find(p => p.id === id);
const chk = (pl, id, clue) => checkClue(L, pl, P(id), clue);

console.log('Catalogue et préparation');
test('OBJECTS contient les 34 types du contrat d’origine et les 136 ajoutés, complets', () => {
  const ids = ['tree', 'bush', 'rock', 'plant', 'shelf', 'table', 'desk', 'counter', 'wardrobe', 'barrel', 'crate',
    'statue', 'fountain', 'piano', 'stove', 'fireplace', 'lamp', 'telescope', 'aquarium', 'well',
    'chair', 'armchair', 'sofa', 'stool', 'bench', 'bed', 'deckchair', 'hammock', 'rug', 'bathtub', 'boat', 'car', 'tent', 'stage'];
  assert.equal(Object.keys(OBJECTS).length, 34 + 38 + 24 + 36 + 38);
  for (const id of ids) {
    const o = OBJECTS[id];
    assert.ok(o, id);
    assert.ok(['m', 'f'].includes(o.g) && o.n && o.pl, id);
    assert.equal(typeof o.occ, 'boolean');
    if (o.occ) assert.ok(o.on, `${id} sans locution`);
  }
  assert.equal(ids.slice(0, 20).filter(i => OBJECTS[i].occ).length, 0);
  assert.equal(ids.slice(20).filter(i => !OBJECTS[i].occ).length, 0);
  assert.equal(OBJECTS.chair.on, 'assis sur');
  assert.equal(OBJECTS.tent.on, 'sous');
  assert.equal(OBJECTS.well.pl, 'puits');
  assert.equal(FLOORS.length, 12 + 9 + 4);
  assert.ok(CLUE_TYPES.length === 10 && CLUE_TYPES.every(c => c.t && c.label && Array.isArray(c.fields)));
});

test('prepare : cellules, objets multi-cases, sans modifier le niveau brut', () => {
  const raw = base();
  const snapshot = JSON.stringify(raw);
  const lv = prepare(raw);
  assert.equal(JSON.stringify(raw), snapshot);
  assert.equal(lv.cells.length, 5);
  assert.deepEqual(lv.cells[0][1], { room: 'a', objIndex: 0, objType: 'sofa', blocked: false });
  assert.deepEqual(lv.cells[2][4], { room: 'c', objIndex: 1, objType: 'tree', blocked: true });
  assert.deepEqual(lv.cells[3][3], { room: 'c', objIndex: null, objType: null, blocked: false });
  assert.equal(prepare(lv), lv, 'un niveau préparé est rendu tel quel');
  assert.equal(canPlace(lv, 2, 4), false);
  assert.equal(canPlace(lv, 0, 1), true);
  assert.equal(canPlace(raw, 1, 2), false, 'accepte un niveau brut');
  assert.equal(canPlace(lv, 5, 0), false);
});

console.log('Indices et négations');
test('room', () => {
  assert.equal(chk({ A: [0, 0] }, 'A', { t: 'room', room: 'a' }), true);
  assert.equal(chk({ A: [0, 3] }, 'A', { t: 'room', room: 'a' }), false);
  assert.equal(chk({ A: [0, 3] }, 'A', { t: 'room', room: 'a', not: true }), true);
  assert.equal(chk({}, 'A', { t: 'room', room: 'a' }), null);
});
test('on (objet multi-cases compris)', () => {
  assert.equal(chk({ A: [0, 1] }, 'A', { t: 'on', obj: 'sofa' }), true);
  assert.equal(chk({ A: [0, 0] }, 'A', { t: 'on', obj: 'sofa' }), true);
  assert.equal(chk({ A: [1, 0] }, 'A', { t: 'on', obj: 'sofa' }), false);
  assert.equal(chk({ A: [1, 0] }, 'A', { t: 'on', obj: 'sofa', not: true }), true);
});
test('beside : voisin orthogonal ET même pièce', () => {
  assert.equal(chk({ A: [1, 1] }, 'A', { t: 'beside', obj: 'sofa' }), true);
  assert.equal(chk({ A: [1, 1] }, 'A', { t: 'beside', obj: 'barrel' }), false, 'tonneau voisin mais autre pièce');
  assert.equal(chk({ A: [1, 1] }, 'A', { t: 'beside', obj: 'barrel', not: true }), true);
  assert.equal(chk({ A: [1, 3] }, 'A', { t: 'beside', obj: 'barrel' }), true);
  assert.equal(chk({ A: [2, 2] }, 'A', { t: 'beside', obj: 'barrel' }), false, 'voisin vertical, mais pièce différente');
  assert.equal(chk({ A: [3, 4] }, 'A', { t: 'beside', obj: 'tree' }), true);
  assert.equal(chk({ A: [3, 3] }, 'A', { t: 'beside', obj: 'tree' }), false, 'diagonale');
});
test('beside : l’objet sur lequel on se trouve ne compte pas, un autre du même type si', () => {
  const lv = prepare(base({ objects: [{ type: 'sofa', r: 0, c: 0, w: 2, h: 1 }, { type: 'bench', r: 1, c: 0, w: 2, h: 1 }, { type: 'bench', r: 2, c: 0 }] }));
  const pa = lv.people[0];
  assert.equal(checkClue(lv, { A: [0, 0] }, pa, { t: 'beside', obj: 'sofa' }), false);
  assert.equal(checkClue(lv, { A: [0, 0] }, pa, { t: 'beside', obj: 'bench' }), true);
  assert.equal(checkClue(lv, { A: [1, 0] }, pa, { t: 'beside', obj: 'bench' }), true, 'banc voisin distinct');
  assert.equal(checkClue(lv, { A: [1, 1] }, pa, { t: 'beside', obj: 'bench' }), false, 'seulement son propre banc');
});
test('besidePerson : même pièce exigée', () => {
  assert.equal(chk({ A: [1, 0], B: [1, 1] }, 'A', { t: 'besidePerson', who: 'B' }), true);
  assert.equal(chk({ A: [1, 1], B: [1, 2] }, 'A', { t: 'besidePerson', who: 'B' }), false, 'mur entre les deux');
  assert.equal(chk({ A: [1, 1], B: [1, 2] }, 'A', { t: 'besidePerson', who: 'B', not: true }), true);
  assert.equal(chk({ A: [1, 1] }, 'A', { t: 'besidePerson', who: 'B' }), null);
});
test('with', () => {
  assert.equal(chk({ A: [0, 0], B: [4, 1] }, 'A', { t: 'with', who: 'B' }), true);
  assert.equal(chk({ A: [0, 0], B: [4, 3] }, 'A', { t: 'with', who: 'B' }), false);
  assert.equal(chk({ A: [0, 0], B: [4, 3] }, 'A', { t: 'with', who: 'B', not: true }), true);
});
test('alone (et indétermination partielle)', () => {
  assert.equal(chk({ A: [0, 0], B: [4, 3] }, 'A', { t: 'alone' }), null);
  assert.equal(chk({ A: [0, 0], B: [4, 1] }, 'A', { t: 'alone' }), false);
  const full = { A: [0, 0], B: [1, 3], C: [2, 2], D: [3, 4], V: [4, 3] };
  assert.equal(chk(full, 'A', { t: 'alone' }), true);
  assert.equal(chk(full, 'A', { t: 'alone', not: true }), false);
  assert.equal(chk(full, 'C', { t: 'alone' }), false);
});
test('dir : personne, strict / exact', () => {
  const pl = { A: [0, 0], B: [3, 2] };
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'N', of: { who: 'B' } }), true);
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'S', of: { who: 'B' } }), false);
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'W', of: { who: 'B' } }), true);
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'N', of: { who: 'B' }, exact: 3 }), true);
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'N', of: { who: 'B' }, exact: 2 }), false);
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'W', of: { who: 'B' }, exact: 2 }), true);
  assert.equal(chk(pl, 'B', { t: 'dir', dir: 'E', of: { who: 'A' }, exact: 2 }), true);
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'N', of: { who: 'B' }, not: true }), false);
  assert.equal(chk({ A: [3, 0], B: [3, 2] }, 'A', { t: 'dir', dir: 'N', of: { who: 'B' } }), false, 'même ligne');
});
test('dir : objet (boîte englobante, existence)', () => {
  // canapé (0,0)-(0,1) ; arbre (2,4) ; chaises (4,2) et (1,4)
  assert.equal(chk({ A: [3, 2] }, 'A', { t: 'dir', dir: 'E', of: { obj: 'sofa' } }), true);
  assert.equal(chk({ A: [3, 1] }, 'A', { t: 'dir', dir: 'E', of: { obj: 'sofa' } }), false, 'colonne 1 couverte par le canapé');
  assert.equal(chk({ A: [3, 2] }, 'A', { t: 'dir', dir: 'E', of: { obj: 'sofa' }, exact: 1 }), true);
  assert.equal(chk({ A: [3, 3] }, 'A', { t: 'dir', dir: 'S', of: { obj: 'sofa' }, exact: 3 }), true);
  assert.equal(chk({ A: [0, 3] }, 'A', { t: 'dir', dir: 'N', of: { obj: 'chair' } }), true, 'au nord de l’une des chaises');
  assert.equal(chk({ A: [0, 3] }, 'A', { t: 'dir', dir: 'N', of: { obj: 'chair' }, exact: 4 }), true);
  assert.equal(chk({ A: [4, 3] }, 'A', { t: 'dir', dir: 'N', of: { obj: 'chair' } }), false);
  assert.equal(chk({ A: [4, 3] }, 'A', { t: 'dir', dir: 'N', of: { obj: 'chair' }, not: true }), true);
});
test('dir : quelqu’un sur un objet (une AUTRE personne)', () => {
  const clue = { t: 'dir', dir: 'E', of: { on: 'chair' }, exact: 2 };
  assert.equal(chk({ A: [3, 4], B: [4, 2] }, 'A', clue), true);
  assert.equal(chk({ A: [3, 4], B: [4, 1] }, 'A', clue), null, 'pas encore déterminable');
  const full = { A: [3, 4], B: [4, 1], C: [2, 0], D: [0, 3], V: [1, 2] };
  assert.equal(chk(full, 'A', clue), false);
  assert.equal(chk(full, 'A', { ...clue, not: true }), true);
  // soi-même sur une chaise ne compte pas
  const self = { A: [4, 2], B: [0, 0], C: [1, 1], D: [2, 3], V: [3, 4] };
  assert.equal(chk(self, 'A', { t: 'dir', dir: 'S', of: { on: 'chair' } }), false);
});
test('sameRow / sameCol', () => {
  assert.equal(chk({ A: [2, 0] }, 'A', { t: 'sameRow', obj: 'tree' }), true);
  assert.equal(chk({ A: [3, 0] }, 'A', { t: 'sameRow', obj: 'tree' }), false);
  assert.equal(chk({ A: [3, 0] }, 'A', { t: 'sameRow', obj: 'tree', not: true }), true);
  assert.equal(chk({ A: [3, 1] }, 'A', { t: 'sameCol', obj: 'sofa' }), true);
  assert.equal(chk({ A: [3, 3] }, 'A', { t: 'sameCol', obj: 'sofa' }), false);
});

console.log('Évaluation et règle de la victime');
const SOL = { A: [0, 1], B: [1, 0], C: [2, 2], D: [3, 3], V: [4, 4] };
// a : A, B ; c : C, D, V → 3 personnes dans la pièce de la victime
test('règle de la victime : exactement 2 personnes dans sa pièce', () => {
  let ev = evaluate(L, SOL);
  assert.equal(ev.complete, true);
  assert.equal(ev.lines.ok, true);
  assert.equal(ev.victimOk, false);
  assert.equal(ev.ok, false);
  assert.equal(ev.murderer, null);
  const good = { A: [0, 0], B: [1, 3], C: [2, 1], D: [3, 4], V: [4, 2] }; // C dans a, V sur une chaise
  ev = evaluate(L, good);
  assert.equal(ev.victimOk, true);
  assert.equal(ev.ok, true);
  assert.equal(ev.murderer, 'D');
  assert.equal(murdererOf(L, good), 'D');
  assert.equal(murdererOf(L, { V: [4, 3], D: [3, 4] }), 'D', 'partiel : une seule autre personne');
  assert.equal(murdererOf(L, { V: [4, 3] }), null);
});
test('evaluate : lignes/colonnes, cases bloquées, indices', () => {
  let ev = evaluate(L, { A: [0, 0], B: [0, 3] });
  assert.equal(ev.complete, false);
  assert.equal(ev.lines.ok, false);
  assert.deepEqual(ev.lines.rows, [0]);
  ev = evaluate(L, { A: [0, 0], B: [1, 3], C: [2, 4], D: [3, 1], V: [4, 2] }); // C sur l'arbre
  assert.equal(ev.ok, false);
  assert.deepEqual(ev.blocked, ['C']);
  const lv = prepare(base());
  lv.people[0].clues = [{ t: 'room', room: 'b' }];
  ev = evaluate(lv, { A: [0, 0], B: [1, 3], C: [2, 1], D: [3, 4], V: [4, 2] });
  assert.equal(ev.lines.ok, true);
  assert.equal(ev.victimOk, true);
  assert.equal(ev.ok, false, 'un indice faux suffit');
  assert.deepEqual(ev.people.A, { ok: false, clues: [false] });
  assert.deepEqual(ev.people.B, { ok: true, clues: [] });
  assert.deepEqual(evaluate(lv, {}).people.A, { ok: null, clues: [null] });
});

console.log('Texte français');
const T = (lv, id, clue) => strip(clueHTML(lv, lv.people.find(p => p.id === id), clue));
test('élisions, contractions, défini/indéfini', () => {
  const lv = prepare(base({
    objects: [
      { type: 'tree', r: 0, c: 0 }, { type: 'barrel', r: 0, c: 2 }, { type: 'shelf', r: 0, c: 3 }, { type: 'shelf', r: 0, c: 4 },
      { type: 'wardrobe', r: 1, c: 0 }, { type: 'aquarium', r: 2, c: 2 }, { type: 'stage', r: 3, c: 2, w: 2, h: 1 },
      { type: 'well', r: 4, c: 4 }, { type: 'chair', r: 4, c: 0 }, { type: 'boat', r: 4, c: 2 }, { type: 'boat', r: 4, c: 3 },
      { type: 'hammock', r: 2, c: 4 }, { type: 'bush', r: 1, c: 3 }, { type: 'bush', r: 1, c: 4 },
    ],
  }));
  assert.equal(T(lv, 'A', { t: 'beside', obj: 'tree' }), "Elle était à côté de l'arbre.");
  assert.equal(T(lv, 'A', { t: 'beside', obj: 'barrel' }), 'Elle était à côté du tonneau.');
  assert.equal(T(lv, 'B', { t: 'beside', obj: 'shelf', not: true }), "Il n'était pas à côté d'une étagère.");
  assert.equal(T(lv, 'B', { t: 'beside', obj: 'bush', not: true }), "Il n'était pas à côté d'un buisson.");
  assert.equal(T(lv, 'B', { t: 'beside', obj: 'wardrobe' }), "Il était à côté de l'armoire.");
  assert.equal(T(lv, 'B', { t: 'sameRow', obj: 'aquarium' }), "Il était sur la même ligne que l'aquarium.");
  assert.equal(T(lv, 'A', { t: 'on', obj: 'stage' }), "Elle était sur l'estrade.");
  // directions : lignes / colonnes, au-dessus / en dessous / à gauche / à droite (le nord du plan est en haut)
  assert.equal(T(lv, 'B', { t: 'dir', dir: 'N', of: { obj: 'well' } }), 'Il était sur une ligne au-dessus de celle du puits.');
  assert.equal(T(lv, 'B', { t: 'dir', dir: 'N', of: { obj: 'well' }, exact: 2 }), 'Il était exactement 2 lignes au-dessus du puits.');
  assert.equal(T(lv, 'B', { t: 'dir', dir: 'E', of: { obj: 'tree' }, exact: 1 }), "Il était exactement 1 colonne à droite de l'arbre.");
  assert.equal(T(lv, 'B', { t: 'sameCol', obj: 'shelf' }), "Il était dans la même colonne qu'une étagère.");
  assert.equal(T(lv, 'B', { t: 'beside', obj: 'hammock' }), 'Il était à côté du hamac.', 'h aspiré : pas d’élision');
  assert.equal(T(lv, 'A', { t: 'dir', dir: 'E', of: { on: 'boat' }, exact: 2 }), "Elle était exactement 2 colonnes à droite de quelqu'un se trouvant dans une barque.");
  assert.equal(T(lv, 'A', { t: 'dir', dir: 'W', of: { on: 'chair' } }), "Elle était dans une colonne à gauche de celle de quelqu'un se trouvant sur la chaise.");
  // Négations : forme simple et régulière, y compris avec une cible indéfinie (au sens : d'aucune étagère)
  assert.equal(T(lv, 'A', { t: 'dir', dir: 'N', of: { obj: 'shelf' }, not: true }), "Elle n'était pas sur une ligne au-dessus de celle d'une étagère.");
  assert.equal(T(lv, 'B', { t: 'dir', dir: 'W', of: { obj: 'bush' }, exact: 2, not: true }), "Il n'était pas exactement 2 colonnes à gauche d'un buisson.");
  assert.equal(T(lv, 'B', { t: 'dir', dir: 'S', of: { obj: 'well' }, not: true }), "Il n'était pas sur une ligne en dessous de celle du puits.");
});
test('accords en genre (assis/assise, allongé/allongée, seul/seule)', () => {
  const lv = prepare(base({ objects: [{ type: 'chair', r: 0, c: 0 }, { type: 'bed', r: 1, c: 0 }, { type: 'hammock', r: 2, c: 0 }, { type: 'armchair', r: 3, c: 0 }, { type: 'tent', r: 4, c: 0 }] }));
  assert.equal(T(lv, 'A', { t: 'on', obj: 'chair' }), 'Elle était assise sur la chaise.');
  assert.equal(T(lv, 'B', { t: 'on', obj: 'chair' }), 'Il était assis sur la chaise.');
  assert.equal(T(lv, 'A', { t: 'on', obj: 'bed', not: true }), "Elle n'était pas allongée sur le lit.");
  assert.equal(T(lv, 'A', { t: 'on', obj: 'hammock' }), 'Elle était allongée dans le hamac.');
  assert.equal(T(lv, 'B', { t: 'on', obj: 'armchair' }), 'Il était assis dans le fauteuil.');
  assert.equal(T(lv, 'C', { t: 'on', obj: 'tent' }), 'Elle était sous la tente.');
  assert.equal(T(lv, 'A', { t: 'alone' }), 'Elle était seule dans sa pièce.');
  assert.equal(T(lv, 'B', { t: 'alone', not: true }), "Il n'était pas seul dans sa pièce.");
  const v = personCluesHTML(lv, lv.people.find(p => p.id === 'V'));
  assert.equal(v[0], '<b>La victime.</b> Il était <b>seul avec</b> le meurtrier.');
  const lvf = prepare(base({ people: base().people.map(p => (p.id === 'V' ? { ...p, gender: 'f' } : p)) }));
  assert.equal(strip(personCluesHTML(lvf, 'V')[0]), 'La victime. Elle était seule avec le meurtrier.');
});
test('personnes, pièces, HTML échappé, mots-clés en gras', () => {
  assert.equal(T(L, 'A', { t: 'with', who: 'B' }), 'Elle était avec Bruno.');
  assert.equal(clueHTML(L, P('A'), { t: 'with', who: 'B', not: true }), "Elle n'était <b>pas avec Bruno</b>.");
  assert.equal(T(L, 'B', { t: 'besidePerson', who: 'A' }), "Il était à côté d'Agathe.");
  assert.equal(T(L, 'A', { t: 'besidePerson', who: 'B' }), 'Elle était à côté de Bruno.');
  assert.equal(T(L, 'A', { t: 'dir', dir: 'S', of: { who: 'B' } }), 'Elle était sur une ligne en dessous de celle de Bruno.');
  assert.equal(T(L, 'B', { t: 'dir', dir: 'S', of: { who: 'A' }, exact: 1 }), "Il était exactement 1 ligne en dessous d'Agathe.");
  assert.equal(T(L, 'B', { t: 'dir', dir: 'N', of: { who: 'A' } }), "Il était sur une ligne au-dessus de celle d'Agathe.");
  assert.equal(clueHTML(L, P('A'), { t: 'room', room: 'a' }), "Elle était dans l'<b>Atelier</b>.");
  assert.equal(T(L, 'A', { t: 'room', room: 'b', not: true }), "Elle n'était pas dans le Grenier.");
  assert.equal(T(L, 'A', { t: 'room', room: 'c' }), 'Elle était sur la Terrasse.');
  assert.equal(clueHTML(L, P('A'), { t: 'beside', obj: 'tree', not: true }), "Elle n'était <b>pas à côté</b> de l'<b>arbre</b>.");
  const evil = prepare(base({
    rooms: [{ key: 'a', name: '<i>Cave</i> & co', floor: 'stone' }, { key: 'b', name: 'Dortoir', floor: 'wood' }, { key: 'c', name: 'Zone 51', floor: 'sand' }],
    people: base().people.map(p => (p.id === 'B' ? { ...p, name: '<script>Bob' } : p)),
  }));
  const h1 = clueHTML(evil, evil.people[0], { t: 'room', room: 'a' });
  assert.ok(!h1.includes('<i>') && h1.includes('&lt;i&gt;Cave&lt;/i&gt; &amp; co'), h1);
  const h2 = clueHTML(evil, evil.people[0], { t: 'with', who: 'B' });
  assert.ok(!h2.includes('<script>') && h2.includes('&lt;script&gt;Bob'), h2);
  assert.equal(strip(clueHTML(evil, evil.people[0], { t: 'room', room: 'b' })), 'Elle était dans le Dortoir.');
  assert.equal(strip(clueHTML(evil, evil.people[0], { t: 'room', room: 'c' })), 'Elle était dans la pièce Zone 51.');
  // seules des balises <b> sont produites
  for (const lv of LEVELS) for (const p of prepare(lv).people) for (const h of personCluesHTML(lv, p)) {
    assert.ok(!/<(?!\/?b>)/.test(h), h);
  }
});

console.log('Solveur');
// Force brute : toutes les affectations ligne/colonne, filtrées par evaluate().ok.
function brute(level) {
  const lv = prepare(level);
  const N = lv.size, ids = lv.people.map(p => p.id);
  const perms = [];
  const rec = (a, used) => { if (a.length === N) { perms.push(a.slice()); return; } for (let i = 0; i < N; i++) if (!used[i]) { used[i] = 1; a.push(i); rec(a, used); a.pop(); used[i] = 0; } };
  rec([], []);
  let count = 0;
  for (const rows of perms) for (const cols of perms) {
    const pl = {};
    ids.forEach((id, k) => { pl[id] = [rows[k], cols[k]]; });
    if (evaluate(lv, pl).ok) count++;
  }
  return count;
}
function lcg(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
test('solve compte correctement les solutions (comparaison à la force brute)', () => {
  const rnd = lcg(7);
  const pool = [
    { t: 'room', room: 'a' }, { t: 'room', room: 'c' }, { t: 'on', obj: 'chair' }, { t: 'beside', obj: 'sofa' },
    { t: 'beside', obj: 'tree' }, { t: 'with', who: 'B' }, { t: 'besidePerson', who: 'C' }, { t: 'alone' },
    { t: 'dir', dir: 'N', of: { who: 'D' } }, { t: 'dir', dir: 'E', of: { obj: 'barrel' } },
    { t: 'dir', dir: 'S', of: { on: 'chair' } }, { t: 'sameRow', obj: 'tree' }, { t: 'sameCol', obj: 'sofa' },
    { t: 'dir', dir: 'W', of: { who: 'A' }, exact: 1 },
  ];
  let checked = 0;
  for (let k = 0; k < 12; k++) {
    const lvRaw = base();
    for (const p of lvRaw.people) {
      if (p.victim) continue;
      const nb = Math.floor(rnd() * 2);
      for (let j = 0; j < nb; j++) {
        const c = { ...pool[Math.floor(rnd() * pool.length)] };
        if (c.who === p.id || (c.of && c.of.who === p.id)) continue;
        if (rnd() < 0.3) c.not = true;
        p.clues.push(c);
      }
    }
    const expected = brute(lvRaw);
    const got = solve(lvRaw, { max: 100000 }).length;
    assert.equal(got, expected, JSON.stringify(lvRaw.people.map(p => p.clues)));
    assert.equal(solve(lvRaw, { max: 2 }).length, Math.min(2, expected));
    for (const s of solve(lvRaw, { max: 5 })) assert.equal(evaluate(lvRaw, s).ok, true);
    checked++;
  }
  assert.equal(checked, 12);
});
test('solve : niveaux d’exemple uniques, solution conforme', () => {
  for (const lv of LEVELS) {
    const s = solve(lv, { max: 2 });
    assert.equal(s.length, 1, lv.id);
    if (lv.solution) assert.deepEqual(s[0], Object.fromEntries(lv.people.map(p => [p.id, lv.solution[p.id]])));
  }
  assert.deepEqual(solve(base({ people: base().people.map(p => (p.id === 'A' ? { ...p, clues: [{ t: 'room', room: 'zz' }] } : p)) })), []);
});

console.log('Génération d’indices');
// Les plans aléatoires sont tirés parmi les 72 premiers types : agrandir le catalogue ne change pas ces plans figés.
const TIRAGE = Object.keys(OBJECTS).slice(0, 72);
function randomLevel(N, seed) {
  const R = lcg(seed);
  for (;;) {
    const K = 3 + Math.floor(R() * 3);
    const map = Array.from({ length: N }, () => Array(N).fill(null));
    const fr = [];
    for (let k = 0; k < K; k++) { let r, c; do { r = Math.floor(R() * N); c = Math.floor(R() * N); } while (map[r][c]); map[r][c] = 'abcdef'[k]; fr.push([r, c]); }
    let left = N * N - K;
    while (left > 0) {
      const [r, c] = fr[Math.floor(R() * fr.length)];
      const d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(R() * 4)];
      const rr = r + d[0], cc = c + d[1];
      if (rr < 0 || cc < 0 || rr >= N || cc >= N || map[rr][cc]) continue;
      map[rr][cc] = map[r][c]; fr.push([rr, cc]); left--;
    }
    const types = TIRAGE, objects = [], used = new Set();
    for (let i = 0; i < Math.floor(N * N * 0.22); i++) {
      const r = Math.floor(R() * N), c = Math.floor(R() * N);
      if (used.has(r * N + c)) continue;
      used.add(r * N + c); objects.push({ type: types[Math.floor(R() * types.length)], r, c });
    }
    const names = ['Anna', 'Basile', 'Clara', 'David', 'Elsa', 'Firmin', 'Gaëlle', 'Henri', 'Iris'].slice(0, N);
    const people = names.map((name, i) => ({ id: name[0], name, gender: i % 2 ? 'm' : 'f', victim: i === 0, clues: [] }));
    const level = { id: 'rnd', title: 'Aléatoire', difficulty: 1, size: N, rooms: 'abcdef'.slice(0, K).split('').map(k => ({ key: k, name: `Salle ${k}`, floor: 'wood' })), roomMap: map.map(r => r.join('')), objects, people };
    const lv = prepare(level);
    for (let t = 0; t < 300; t++) {
      const perm = [...Array(N).keys()];
      for (let i = N - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
      const sol = {};
      if (people.some((p, i) => !canPlace(lv, i, perm[i]))) continue;
      people.forEach((p, i) => { sol[p.id] = [i, perm[i]]; });
      const room = id => lv.cells[sol[id][0]][sol[id][1]].room;
      if (people.filter(p => room(p.id) === room('A')).length !== 2) continue;
      return { level, sol };
    }
  }
}
function checkGenerated(level, sol, clues, label, { validate = true } = {}) {
  assert.ok(clues, `${label} : null`);
  const lv = { ...level, people: level.people.map(p => ({ ...p, clues: clues[p.id] })) };
  const victim = lv.people.find(p => p.victim);
  assert.deepEqual(clues[victim.id], [], `${label} : la victime n'a pas d'indice`);
  for (const p of lv.people) {
    if (p.victim) continue;
    const { rows, cols } = dims(level);
    const maxClues = rows === cols ? 2 : 3; // un 3e indice n'est permis que sur un plan rectangulaire
    assert.ok(clues[p.id].length >= 1 && clues[p.id].length <= maxClues, `${label} : ${p.id} a ${clues[p.id].length} indices`);
    for (const c of clues[p.id]) {
      assert.equal(checkClue(lv, sol, p, c), true, `${label} : indice faux ${JSON.stringify(c)}`);
      if (c.t === 'with' || c.t === 'besidePerson') assert.notEqual(c.who, victim.id, `${label} : indice visant la victime`);
      if (c.t === 'dir') assert.ok(!c.of || c.of.who !== victim.id, `${label} : direction visant la victime`);
      assert.ok(!isAwkwardClue(c), `${label} : indice peu lisible ${JSON.stringify(c)}`);
    }
  }
  const s = solve(lv, { max: 2 });
  assert.equal(s.length, 1, `${label} : ${s.length} solutions`);
  assert.deepEqual(s[0], sol, `${label} : autre solution`);
  if (validate) assert.equal(validateLevel(lv).errors.length, 0, `${label} : ${validateLevel(lv).errors}`);
  return lv;
}
test('generateClues : solution unique, déterministe, sur les niveaux d’exemple (empreintes de référence)', () => {
  let d1 = '', d23 = '';
  for (const lvl of CLASSIC) for (const difficulty of [1, 2, 3]) for (const seed of [1, 2, 3, 'abc']) {
    const sol = Object.fromEntries(lvl.people.map(p => [p.id, lvl.solution[p.id]]));
    const a = generateClues(lvl, sol, { difficulty, seed });
    checkGenerated(lvl, sol, a, `${lvl.id} d${difficulty} s${seed}`);
    assert.deepEqual(generateClues(lvl, sol, { difficulty, seed }), a, 'déterministe');
    if (!REF_LEVELS[lvl.id]) continue;
    if (difficulty === 1) { d1 += JSON.stringify(a); continue; }
    const b = generateClues(lvl, sol, { difficulty, seed, sees: false });
    d23 += JSON.stringify(b);
    // seule différence permise : un indice remplacé par un « voyait »
    const diff = [];
    for (const id of Object.keys(a)) for (let i = 0; i < Math.max(a[id].length, b[id].length); i++) if (JSON.stringify(a[id][i]) !== JSON.stringify(b[id][i])) diff.push(a[id][i]);
    assert.ok(diff.length === 0 || (diff.length === 1 && diff[0].t === 'sees'), `${lvl.id} d${difficulty} s${seed} : ${JSON.stringify(diff)}`);
  }
  if (Object.keys(REF_LEVELS).every(id => LEVELS.some(l => l.id === id))) {
    assert.equal(fnv(d23), REF_GEN_D23, 'difficultés 2 et 3 : tirage de base ({ sees: false })');
    assert.equal(fnv(d1), REF_GEN_D1, 'difficulté 1 : référence des indices simples');
  }
});
test('generateClues : grilles aléatoires 6×6 à 8×8, trois difficultés', () => {
  const stats = { 1: {}, 2: {}, 3: {} };
  let n = 0;
  for (const N of [6, 7, 8]) for (const difficulty of [1, 2, 3]) for (const seed of [1, 2]) {
    const { level, sol } = randomLevel(N, N * 1000 + seed * 17 + difficulty);
    const clues = generateClues(level, sol, { difficulty, seed });
    if (!clues) continue; // « null si impossible » est permis, mais doit rester rare
    checkGenerated(level, sol, clues, `${N}×${N} d${difficulty} s${seed}`);
    n++;
    for (const c of Object.values(clues).flat()) {
      const k = c.t === 'dir' ? 'dir' : c.t;
      stats[difficulty][k] = (stats[difficulty][k] || 0) + 1;
      if (c.not) stats[difficulty].not = (stats[difficulty].not || 0) + 1;
    }
  }
  assert.ok(n >= 16, `seulement ${n}/18 générations réussies`);
  const share = (d, keys) => keys.reduce((s, k) => s + (stats[d][k] || 0), 0) / Object.entries(stats[d]).filter(([k]) => k !== 'not').reduce((s, [, v]) => s + v, 0);
  // Difficulté 1 : surtout pièce / objet / à côté ; difficulté 3 : davantage de directions et de lignes/colonnes.
  assert.ok(share(1, ['room', 'on', 'beside']) > share(3, ['room', 'on', 'beside']), JSON.stringify(stats));
  assert.ok(share(3, ['dir', 'sameRow', 'sameCol']) > share(1, ['dir', 'sameRow', 'sameCol']), JSON.stringify(stats));
});
test('generateClues : null si la solution est invalide', () => {
  const lvl = LEVELS[0];
  assert.equal(generateClues(lvl, { A: [0, 1] }), null, 'incomplète');
  const bad = { ...Object.fromEntries(lvl.people.map(p => [p.id, lvl.solution[p.id]])) };
  bad.A = [1, 3]; bad.B = [0, 4]; // A sur la table (bloquée), ligne/colonnes cassées
  assert.equal(generateClues(lvl, bad), null);
});

console.log('Validation');
test('validateLevel : niveaux d’exemple sans erreur', () => {
  for (const lv of LEVELS) assert.deepEqual(validateLevel(lv).errors, [], lv.id);
});
test('validateLevel : erreurs structurelles lisibles', () => {
  const raw = base();
  raw.roomMap = ['aabbb', 'aabbb', 'aaccc', 'aaccx', 'aacc'];
  raw.objects.push({ type: 'dragon', r: 0, c: 0 }, { type: 'tree', r: 4, c: 4, w: 2 }, { type: 'rock', r: 0, c: 1 });
  raw.people[1].id = 'A';
  raw.people[4].victim = false;
  raw.people[0].clues = [{ t: 'room', room: 'q' }, { t: 'on', obj: 'tree' }, { t: 'dir', dir: 'X', of: {} }, { t: 'with', who: 'Z' }, { t: 'fly' }];
  const { errors } = validateLevel(raw);
  const all = errors.join('\n');
  for (const frag of ['pièce inconnue « x »', 'ligne 5', 'type inconnu', 'sort de la grille', 'chevauche', 'en double', 'exactement une victime',
    'pièce inconnue « q »', 'occupable', 'direction invalide', 'cible (of)', 'personne inconnue « Z »', "type d'indice inconnu"]) {
    assert.ok(all.includes(frag), `manque « ${frag} » dans :\n${all}`);
  }
  assert.ok(validateLevel({ size: 12 }).errors.length > 0);
  assert.ok(validateLevel(null).errors.length > 0);
});

/* ================================================================== */
/* Extension : plans rectangulaires, nouveaux objets et sols           */
/* ================================================================== */

// Plan 4×6 de référence (4 lignes, 6 colonnes, 4 personnes).
//   a a a b b b     a : Cabine, b : Pont, c : Cale
//   a a a b b b
//   c c c c b b
//   c c c c b b
function rect(extra = {}) {
  return {
    id: 'rect', title: 'Rect', difficulty: 1, rows: 4, cols: 6,
    rooms: [
      { key: 'a', name: 'Cabine', floor: 'wood' },
      { key: 'b', name: 'Pont', floor: 'deck' },
      { key: 'c', name: 'Cale', floor: 'metal' },
    ],
    roomMap: ['aaabbb', 'aaabbb', 'ccccbb', 'ccccbb'],
    objects: [
      { type: 'seat', r: 0, c: 0 },                 // a
      { type: 'bunk', r: 1, c: 1, w: 2, h: 1 },     // a : (1,1)-(1,2)
      { type: 'ladder', r: 0, c: 4 },               // b
      { type: 'helm', r: 3, c: 5 },                 // b
      { type: 'anchor', r: 2, c: 0 },               // c
      { type: 'seat', r: 3, c: 3 },                 // c
    ],
    people: [
      { id: 'A', name: 'Anna', gender: 'f', clues: [] },
      { id: 'B', name: 'Basile', gender: 'm', clues: [] },
      { id: 'C', name: 'Clara', gender: 'f', clues: [] },
      { id: 'V', name: 'Victor', gender: 'm', victim: true, clues: [] },
    ],
    ...extra,
  };
}
// Transposée : 6 lignes × 4 colonnes.
function transpose(raw) {
  const H = raw.rows, W = raw.cols;
  const map = Array.from({ length: W }, (_, c) => Array.from({ length: H }, (_, r) => raw.roomMap[r][c]).join(''));
  const tr = { N: 'W', W: 'N', S: 'E', E: 'S' };
  const tClue = cl => (cl.t === 'dir' ? { ...cl, dir: tr[cl.dir] } : cl.t === 'sameRow' ? { ...cl, t: 'sameCol' } : cl.t === 'sameCol' ? { ...cl, t: 'sameRow' } : cl);
  return {
    ...raw, rows: W, cols: H, roomMap: map,
    objects: raw.objects.map(o => ({ ...o, r: o.c, c: o.r, w: o.h || 1, h: o.w || 1 })),
    people: raw.people.map(p => ({ ...p, clues: (p.clues || []).map(tClue) })),
  };
}
const R = prepare(rect());
const RP = id => R.people.find(p => p.id === id);
const rchk = (pl, id, clue) => checkClue(R, pl, RP(id), clue);

console.log('Plans rectangulaires');
test('prepare / dims : rows, cols, count ; size seulement pour un carré', () => {
  const raw = rect();
  const snapshot = JSON.stringify(raw);
  assert.deepEqual(dims(raw), { rows: 4, cols: 6, count: 4 });
  assert.deepEqual(dims(R), { rows: 4, cols: 6, count: 4 });
  assert.deepEqual(dims(transpose(raw)), { rows: 6, cols: 4, count: 4 });
  assert.deepEqual(dims(base()), { rows: 5, cols: 5, count: 5 });
  assert.deepEqual(dims(L), { rows: 5, cols: 5, count: 5 });
  assert.deepEqual(dims({}), { rows: 0, cols: 0, count: 0 });
  assert.equal(JSON.stringify(raw), snapshot, 'le niveau brut n’est pas modifié');
  assert.equal(R.rows, 4); assert.equal(R.cols, 6); assert.equal(R.count, 4);
  assert.equal(R.size, undefined, 'pas de size pour un rectangle');
  assert.equal(L.size, 5); assert.equal(L.rows, 5); assert.equal(L.cols, 5); assert.equal(L.count, 5);
  assert.equal(prepare({ ...rect(), rows: 5, cols: 5, roomMap: ['aaaaa', 'aaaaa', 'aaaaa', 'aaaaa', 'aaaaa'] }).size, 5, 'rows = cols : carré');
  assert.equal(R.cells.length, 4);
  assert.ok(R.cells.every(row => row.length === 6));
  assert.deepEqual(R.cells[1][2], { room: 'a', objIndex: 1, objType: 'bunk', blocked: false });
  assert.deepEqual(R.cells[3][5], { room: 'b', objIndex: 3, objType: 'helm', blocked: true });
  assert.deepEqual(R.cells[2][4], { room: 'b', objIndex: null, objType: null, blocked: false });
  assert.equal(canPlace(R, 0, 5), true);
  assert.equal(canPlace(R, 3, 5), false, 'gouvernail');
  assert.equal(canPlace(R, 4, 0), false, 'hors grille (ligne 4)');
  assert.equal(canPlace(R, 0, 6), false, 'hors grille (colonne 6)');
  const T = prepare(transpose(rect()));
  assert.equal(T.cells.length, 6); assert.ok(T.cells.every(row => row.length === 4));
  assert.equal(canPlace(T, 5, 3), false); assert.equal(canPlace(T, 5, 0), true); assert.equal(canPlace(T, 0, 4), false);
  assert.ok(OBJECT_SIZES && OBJECT_SIZES.billiard && OBJECT_SIZES.sofa);
});
test('indices sur un rectangle : room, on, beside, besidePerson, with, alone', () => {
  assert.equal(rchk({ A: [0, 5] }, 'A', { t: 'room', room: 'b' }), true);
  assert.equal(rchk({ A: [3, 4] }, 'A', { t: 'room', room: 'c', not: true }), true);
  assert.equal(rchk({ A: [1, 2] }, 'A', { t: 'on', obj: 'bunk' }), true);
  assert.equal(rchk({ A: [3, 3] }, 'A', { t: 'on', obj: 'seat' }), true);
  assert.equal(rchk({ A: [1, 0] }, 'A', { t: 'on', obj: 'bunk' }), false);
  assert.equal(rchk({ A: [0, 5] }, 'A', { t: 'beside', obj: 'ladder' }), true, 'colonne 5');
  assert.equal(rchk({ A: [1, 4] }, 'A', { t: 'beside', obj: 'ladder' }), true);
  assert.equal(rchk({ A: [0, 2] }, 'A', { t: 'beside', obj: 'ladder' }), false);
  assert.equal(rchk({ A: [2, 5] }, 'A', { t: 'beside', obj: 'helm' }), true);
  assert.equal(rchk({ A: [3, 4] }, 'A', { t: 'beside', obj: 'helm' }), true);
  assert.equal(rchk({ A: [3, 2] }, 'A', { t: 'beside', obj: 'seat' }), true);
  assert.equal(rchk({ A: [2, 4] }, 'A', { t: 'beside', obj: 'seat' }), false, 'pièce différente');
  assert.equal(rchk({ A: [2, 4], B: [2, 5] }, 'A', { t: 'besidePerson', who: 'B' }), true);
  assert.equal(rchk({ A: [2, 3], B: [2, 4] }, 'A', { t: 'besidePerson', who: 'B' }), false, 'mur');
  assert.equal(rchk({ A: [0, 5], B: [3, 4] }, 'A', { t: 'with', who: 'B' }), true);
  assert.equal(rchk({ A: [0, 5], B: [3, 3] }, 'A', { t: 'with', who: 'B', not: true }), true);
  const full = { A: [0, 5], B: [1, 0], C: [2, 1], V: [3, 2] };
  assert.equal(rchk(full, 'A', { t: 'alone' }), true);
  assert.equal(rchk(full, 'C', { t: 'alone' }), false);
  assert.equal(rchk({ A: [0, 5], B: [1, 0] }, 'A', { t: 'alone' }), null);
});
test('indices sur un rectangle : dir (personne, objet, quelqu’un sur), sameRow / sameCol', () => {
  const pl = { A: [0, 5], B: [3, 1] };
  assert.equal(rchk(pl, 'A', { t: 'dir', dir: 'N', of: { who: 'B' } }), true);
  assert.equal(rchk(pl, 'A', { t: 'dir', dir: 'E', of: { who: 'B' }, exact: 4 }), true, 'écart de 4 colonnes');
  assert.equal(rchk(pl, 'B', { t: 'dir', dir: 'S', of: { who: 'A' }, exact: 3 }), true);
  assert.equal(rchk(pl, 'B', { t: 'dir', dir: 'W', of: { who: 'A' }, exact: 3 }), false);
  assert.equal(rchk({ A: [0, 5] }, 'A', { t: 'dir', dir: 'N', of: { obj: 'helm' }, exact: 3 }), true);
  assert.equal(rchk({ A: [0, 5] }, 'A', { t: 'dir', dir: 'E', of: { obj: 'bunk' }, exact: 3 }), true, 'boîte (1,1)-(1,2)');
  assert.equal(rchk({ A: [0, 2] }, 'A', { t: 'dir', dir: 'E', of: { obj: 'bunk' } }), false);
  assert.equal(rchk({ A: [1, 5] }, 'A', { t: 'dir', dir: 'E', of: { obj: 'seat' } }), true, 'l’un des sièges');
  const on = { A: [0, 5], B: [3, 3], C: [1, 0], V: [2, 1] };
  assert.equal(rchk(on, 'A', { t: 'dir', dir: 'E', of: { on: 'seat' }, exact: 2 }), true);
  assert.equal(rchk(on, 'A', { t: 'dir', dir: 'N', of: { on: 'seat' } }), true);
  assert.equal(rchk(on, 'C', { t: 'dir', dir: 'W', of: { on: 'seat' } }), true);
  assert.equal(rchk(on, 'B', { t: 'dir', dir: 'S', of: { on: 'seat' } }), false, 'soi-même ne compte pas');
  assert.equal(rchk({ A: [0, 1] }, 'A', { t: 'sameRow', obj: 'ladder' }), true);
  assert.equal(rchk({ A: [1, 5] }, 'A', { t: 'sameRow', obj: 'ladder' }), false);
  assert.equal(rchk({ A: [0, 5] }, 'A', { t: 'sameCol', obj: 'helm' }), true, 'colonne 5');
  assert.equal(rchk({ A: [2, 4] }, 'A', { t: 'sameCol', obj: 'ladder' }), true);
  assert.equal(rchk({ A: [2, 3] }, 'A', { t: 'sameCol', obj: 'seat' }), true);
  assert.equal(rchk({ A: [2, 5] }, 'A', { t: 'sameCol', obj: 'seat', not: true }), true);
  // la même chose sur la transposée (6×4)
  const T = prepare(transpose(rect()));
  const tc = (plc, id, clue) => checkClue(T, Object.fromEntries(Object.entries(plc).map(([k, [r, c]]) => [k, [c, r]])), T.people.find(p => p.id === id), transpose({ ...rect(), people: [{ clues: [clue] }] }).people[0].clues[0]);
  assert.equal(tc(pl, 'A', { t: 'dir', dir: 'E', of: { who: 'B' }, exact: 4 }), true);
  assert.equal(tc({ A: [0, 5] }, 'A', { t: 'sameCol', obj: 'helm' }), true);
  assert.equal(tc({ A: [0, 5] }, 'A', { t: 'beside', obj: 'ladder' }), true);
  assert.equal(tc(on, 'A', { t: 'dir', dir: 'E', of: { on: 'seat' }, exact: 2 }), true);
});
test('evaluate sur un rectangle : au plus une personne par ligne et par colonne, complet à count personnes', () => {
  const good = { A: [0, 0], B: [1, 3], C: [2, 1], V: [3, 4] }; // colonnes 2 et 5 vides ; B et V sur le Pont
  let ev = evaluate(R, good);
  assert.equal(ev.complete, true);
  assert.equal(ev.lines.ok, true);
  assert.equal(ev.victimOk, true);
  assert.equal(ev.murderer, 'B');
  assert.equal(ev.ok, true);
  assert.equal(murdererOf(R, good), 'B');
  ev = evaluate(R, { A: [0, 0], B: [1, 3], C: [2, 1] });
  assert.equal(ev.complete, false, '3 personnes sur 4');
  assert.equal(ev.ok, false);
  ev = evaluate(R, { A: [0, 5], B: [3, 5] });
  assert.deepEqual(ev.lines.cols, [5]); assert.deepEqual(ev.lines.rows, []); assert.equal(ev.lines.ok, false);
  ev = evaluate(R, { A: [2, 0], B: [2, 4] });
  assert.deepEqual(ev.lines.rows, [2]);
  ev = evaluate(R, { A: [0, 0], B: [1, 3], C: [2, 1], V: [3, 5] }); // V sur le gouvernail
  assert.deepEqual(ev.blocked, ['V']); assert.equal(ev.ok, false);
  const T = prepare(transpose(rect()));
  ev = evaluate(T, { A: [0, 0], B: [3, 1], C: [1, 2], V: [4, 3] });
  assert.equal(ev.complete && ev.lines.ok && ev.victimOk && ev.ok, true);
  assert.equal(ev.murderer, 'B');
  // victime : la règle reste « seule avec le meurtrier »
  ev = evaluate(R, { A: [0, 4], B: [1, 3], C: [2, 1], V: [3, 4] });
  assert.equal(ev.victimOk, false);
});
test('validateLevel : rectangles valides, dimensions, personnes, roomMap', () => {
  assert.deepEqual(validateLevel(rect()).errors, []);
  assert.deepEqual(validateLevel(transpose(rect())).errors, []);
  const errs = raw => validateLevel(raw).errors.join('\n');
  assert.match(errs({ ...rect(), rows: 3 }), /lignes \(rows\).*entre 4 et 12/);
  assert.match(errs({ ...rect(), rows: 13 }), /lignes \(rows\).*entre 4 et 12/);
  assert.match(errs({ ...rect(), cols: 10 }), /colonnes \(cols\).*entre 4 et 9/);
  assert.match(errs({ ...rect(), cols: 3 }), /colonnes \(cols\).*entre 4 et 9/);
  assert.match(errs({ ...rect(), cols: undefined }), /colonnes \(cols\)/);
  assert.match(errs({ ...rect(), rows: 4.5 }), /lignes \(rows\)/);
  assert.match(errs({ ...rect(), size: 6 }), /size|rows/, 'size et rows/cols contradictoires');
  assert.match(errs({ ...rect(), people: rect().people.concat({ id: 'E', name: 'Eva', gender: 'f', clues: [] }) }), /exactement 4 personnes \(actuellement 5\)/);
  assert.match(errs({ ...rect(), people: rect().people.slice(1) }), /exactement 4 personnes/);
  assert.match(errs({ ...rect(), roomMap: ['aaabbb', 'aaabbb', 'ccccbb'] }), /roomMap\) doit contenir 4 lignes/);
  assert.match(errs({ ...rect(), roomMap: ['aaabbb', 'aaabb', 'ccccbb', 'ccccbb'] }), /ligne 2 : 6 caractères attendus/);
  assert.match(errs({ ...rect(), roomMap: ['aaabbbb', 'aaabbbb', 'ccccbbb', 'ccccbbb'] }), /6 caractères attendus/);
  assert.match(errs({ ...rect(), objects: [{ type: 'seat', r: 0, c: 6 }] }), /sort de la grille/);
  assert.match(errs({ ...rect(), objects: [{ type: 'seat', r: 4, c: 0 }] }), /sort de la grille/);
  assert.match(errs({ ...rect(), objects: [{ type: 'billiard', r: 3, c: 4, w: 1, h: 2 }] }), /sort de la grille/);
  assert.deepEqual(validateLevel({ ...rect(), objects: [{ type: 'billiard', r: 2, c: 4, w: 1, h: 2 }] }).errors, []);
  assert.ok(validateLevel({ ...rect(), objects: [{ type: 'billiard', r: 2, c: 4 }] }).warnings.some(w => w.includes('inhabituelle')));
  assert.match(errs({ ...rect(), solution: { A: [0, 6] } }), /position invalide/);
  assert.deepEqual(validateLevel({ ...rect(), solution: { A: [0, 5], B: [1, 0], C: [2, 1], V: [3, 2] } }).errors, []);
  // écart exact borné par la dimension concernée
  const withClue = cl => ({ ...rect(), people: rect().people.map(p => (p.id === 'A' ? { ...p, clues: [cl] } : p)) });
  assert.deepEqual(validateLevel(withClue({ t: 'dir', dir: 'E', of: { who: 'B' }, exact: 5 })).errors, []);
  assert.match(errs(withClue({ t: 'dir', dir: 'S', of: { who: 'B' }, exact: 4 })), /écart exact invalide/);
  assert.match(errs(withClue({ t: 'dir', dir: 'W', of: { who: 'B' }, exact: 6 })), /écart exact invalide/);
  // plus grand rectangle permis : 12 × 9, 9 personnes
  const big = { id: 'grand', title: 'Grand', difficulty: 2, rows: 12, cols: 9, rooms: [{ key: 'a', name: 'Pont', floor: 'deck' }],
    roomMap: Array(12).fill('aaaaaaaaa'), objects: [], people: 'ABCDEFGHI'.split('').map((id, i) => ({ id, name: `${id}ui`, gender: 'm', victim: i === 0, clues: [] })) };
  assert.deepEqual(validateLevel(big).errors, []);
  assert.ok(validateLevel({ size: 4 }).errors.length > 0, 'size reste entre 5 et 9');
});

// Force brute sur un rectangle : toutes les affectations injectives personne → ligne et personne → colonne.
function bruteRect(level) {
  const lv = prepare(level);
  const { rows: H, cols: W } = dims(lv);
  const ids = lv.people.map(p => p.id), k = ids.length;
  const arr = (n) => { const out = []; const rec = (a, used) => { if (a.length === k) { out.push(a.slice()); return; } for (let i = 0; i < n; i++) if (!used[i]) { used[i] = 1; a.push(i); rec(a, used); a.pop(); used[i] = 0; } }; rec([], []); return out; };
  const rs = arr(H), cs = arr(W);
  const vi = lv.people.findIndex(p => p.victim);
  let count = 0;
  for (const rows of rs) for (const cols of cs) {
    let bad = false;
    for (let x = 0; x < k && !bad; x++) if (lv.cells[rows[x]][cols[x]].blocked) bad = true;
    if (bad) continue;
    const vr = lv.cells[rows[vi]][cols[vi]].room;
    let cnt = 0;
    for (let x = 0; x < k; x++) if (lv.cells[rows[x]][cols[x]].room === vr) cnt++;
    if (cnt !== 2) continue;
    const pl = {};
    ids.forEach((id, x) => { pl[id] = [rows[x], cols[x]]; });
    if (evaluate(lv, pl).ok) count++;
  }
  return count;
}
// Plan rectangulaire aléatoire (pièces par croissance, objets anciens et nouveaux) et une solution admissible.
function randomRect(H, W, seed, density = 0.2) {
  const Rn = lcg(seed);
  for (;;) {
    const K = 3 + Math.floor(Rn() * 3);
    const map = Array.from({ length: H }, () => Array(W).fill(null));
    const fr = [];
    for (let k = 0; k < K; k++) { let r, c; do { r = Math.floor(Rn() * H); c = Math.floor(Rn() * W); } while (map[r][c]); map[r][c] = 'abcdef'[k]; fr.push([r, c]); }
    let left = H * W - K;
    while (left > 0) {
      const [r, c] = fr[Math.floor(Rn() * fr.length)];
      const d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Rn() * 4)];
      const rr = r + d[0], cc = c + d[1];
      if (rr < 0 || cc < 0 || rr >= H || cc >= W || map[rr][cc]) continue;
      map[rr][cc] = map[r][c]; fr.push([rr, cc]); left--;
    }
    const types = TIRAGE, objects = [], used = new Set();
    for (let i = 0; i < Math.floor(H * W * density); i++) {
      const r = Math.floor(Rn() * H), c = Math.floor(Rn() * W);
      if (used.has(r * W + c)) continue;
      used.add(r * W + c); objects.push({ type: types[Math.floor(Rn() * types.length)], r, c });
    }
    const n = Math.min(H, W);
    const names = ['Anna', 'Basile', 'Clara', 'David', 'Elsa', 'Firmin', 'Gaëlle', 'Henri', 'Iris'].slice(0, n);
    const people = names.map((name, i) => ({ id: name[0], name, gender: i % 2 ? 'm' : 'f', victim: i === 0, clues: [] }));
    const level = { id: 'rnd', title: 'Aléatoire', difficulty: 1, rows: H, cols: W, rooms: 'abcdef'.slice(0, K).split('').map(k => ({ key: k, name: `Salle ${k}`, floor: 'wood' })), roomMap: map.map(r => r.join('')), objects, people };
    const lv = prepare(level);
    for (let t = 0; t < 300; t++) {
      const big = Math.max(H, W);
      const perm = [...Array(big).keys()];
      for (let i = big - 1; i > 0; i--) { const j = Math.floor(Rn() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
      const at = i => (H <= W ? [i, perm[i]] : [perm[i], i]);
      if (people.some((p, i) => !canPlace(lv, ...at(i)))) continue;
      const sol = {};
      people.forEach((p, i) => { sol[p.id] = at(i); });
      const room = id => lv.cells[sol[id][0]][sol[id][1]].room;
      if (people.filter(p => room(p.id) === room('A')).length !== 2) continue;
      return { level, sol };
    }
  }
}
test('solve sur des rectangles = force brute (4×6, 6×4, 5×7, 7×5)', () => {
  let checked = 0, nonTrivial = 0;
  for (const [H, W, sets] of [[4, 6, 6], [6, 4, 6], [5, 7, 3], [7, 5, 3]]) {
    const rnd = lcg(H * 100 + W);
    for (let k = 0; k < sets; k++) {
      const { level } = randomRect(H, W, H * 977 + W * 13 + k, 0.15);
      const types = [...new Set(level.objects.map(o => o.type))];
      const occ = types.filter(t => OBJECTS[t].occ);
      const ids = level.people.map(p => p.id);
      const pick = a => a[Math.floor(rnd() * a.length)];
      for (const p of level.people) {
        if (p.victim) continue;
        const nb = Math.floor(rnd() * 3);
        for (let j = 0; j < nb; j++) {
          const who = pick(ids.filter(id => id !== p.id));
          const kind = Math.floor(rnd() * 11);
          const c = [
            () => ({ t: 'room', room: pick(level.rooms).key }),
            () => ({ t: 'beside', obj: pick(types) }),
            () => ({ t: 'sameRow', obj: pick(types) }),
            () => ({ t: 'sameCol', obj: pick(types) }),
            () => ({ t: 'with', who }),
            () => ({ t: 'besidePerson', who }),
            () => ({ t: 'alone' }),
            () => ({ t: 'dir', dir: pick(['N', 'S', 'E', 'W']), of: { who } }),
            () => ({ t: 'dir', dir: pick(['N', 'S', 'E', 'W']), of: { obj: pick(types) }, exact: 1 + Math.floor(rnd() * 3) }),
            () => (occ.length ? { t: 'on', obj: pick(occ) } : { t: 'alone' }),
            () => (occ.length ? { t: 'dir', dir: pick(['N', 'S', 'E', 'W']), of: { on: pick(occ) } } : { t: 'alone', not: true }),
          ][kind]();
          if (rnd() < 0.3) c.not = true;
          p.clues.push(c);
        }
      }
      const expected = bruteRect(level);
      const got = solve(level, { max: 1e6 });
      assert.equal(got.length, expected, `${H}×${W} n°${k} : ${JSON.stringify(level.people.map(p => p.clues))}`);
      assert.equal(new Set(got.map(s => JSON.stringify(s))).size, got.length, 'solutions distinctes');
      for (const s of got.slice(0, 20)) assert.equal(evaluate(level, s).ok, true);
      assert.equal(solve(level, { max: 2 }).length, Math.min(2, expected));
      if (expected > 0 && expected < 1000) nonTrivial++;
      checked++;
    }
  }
  assert.equal(checked, 18);
  assert.ok(nonTrivial >= 6, `trop peu de cas non triviaux (${nonTrivial})`);
});
// Tous les indices vrais et permis au générateur (lisibles, sans viser la victime), pour tous les suspects à la
// fois : si même cet ensemble ne rend pas la solution unique, aucune génération n'est possible. Sur un grand
// rectangle, c'est le cas dès que la case de la victime ne se déduit de rien (aucun indice ne peut la viser).
function allowedTrueClues(level, sol) {
  const lv = prepare(level);
  const { rows, cols } = dims(level);
  const victim = lv.people.find(p => p.victim);
  const types = [...new Set(level.objects.map(o => o.type))];
  const occ = types.filter(t => OBJECTS[t].occ);
  const typeAt = ([r, c]) => lv.cells[r][c].objType;
  const out = {};
  for (const p of lv.people) {
    if (p.victim) { out[p.id] = []; continue; }
    const cs = [];
    const add = c => { if (!isAwkwardClue(c) && checkClue(lv, sol, p, c) === true) cs.push(c); };
    for (const rm of level.rooms) { add({ t: 'room', room: rm.key }); add({ t: 'room', room: rm.key, not: true }); }
    for (const t of occ) { add({ t: 'on', obj: t }); add({ t: 'on', obj: t, not: true }); }
    for (const t of types) {
      add({ t: 'beside', obj: t }); add({ t: 'beside', obj: t, not: true });
      add({ t: 'sameRow', obj: t }); add({ t: 'sameCol', obj: t }); add({ t: 'sees', obj: t });
    }
    add({ t: 'alone' }); add({ t: 'alone', not: true });
    const ofs = [...lv.people.filter(q => q !== p && !q.victim).map(q => ({ who: q.id })), ...types.map(t => ({ obj: t })),
      ...occ.filter(t => t !== typeAt(sol[victim.id])).map(t => ({ on: t }))];
    for (const q of lv.people) if (q !== p && !q.victim) for (const t of ['with', 'besidePerson']) { add({ t, who: q.id }); add({ t, who: q.id, not: true }); }
    for (const of of ofs) for (const d of ['N', 'S', 'E', 'W']) {
      add({ t: 'dir', dir: d, of });
      for (let k = 1; k < Math.max(rows, cols); k++) add({ t: 'dir', dir: d, of, exact: k });
    }
    out[p.id] = cs;
  }
  return out;
}
const pinnable = (level, sol) => solve({ ...level, people: level.people.map(p => ({ ...p, clues: allowedTrueClues(level, sol)[p.id] })) }, { max: 2 }).length === 1;
test('generateClues : solution unique sur des rectangles 4×9, 6×9, 9×6, 5×12 (trois difficultés)', () => {
  let ok = 0, total = 0, three = 0, possible = 0;
  for (const [H, W] of [[4, 9], [6, 9], [9, 6], [5, 12]]) for (const difficulty of [1, 2, 3]) for (const seed of [1, 2]) {
    const { level, sol } = randomRect(H, W, H * 1000 + W * 31 + seed * 17 + difficulty);
    const clues = generateClues(level, sol, { difficulty, seed });
    total++;
    // Sans indice visant la victime, beaucoup de ces plans tirés au hasard n'ont plus aucune génération possible :
    // un échec n'est permis que dans ce cas (prouvé), et chaque plan possible doit réussir.
    const can = pinnable(level, sol);
    if (can) possible++;
    if (!clues) { assert.equal(can, false, `${H}×${W} d${difficulty} s${seed} : échec alors qu'une génération est possible`); continue; }
    // 5×12 dépasse la limite de 9 colonnes de validateLevel, mais le moteur doit le résoudre
    const lv = checkGenerated(level, sol, clues, `${H}×${W} d${difficulty} s${seed}`, { validate: W <= 9 });
    if (W > 9) assert.ok(validateLevel(lv).errors.some(e => e.includes('colonnes (cols)')));
    assert.deepEqual(generateClues(level, sol, { difficulty, seed }), clues, 'déterministe');
    three += lv.people.filter(p => p.clues.length === 3).length;
    ok++;
  }
  assert.equal(ok, possible, `seulement ${ok}/${possible} générations possibles réussies`);
  assert.ok(possible >= 4, `trop peu de plans possibles (${possible}/${total})`);
  console.log(`    (${ok}/${total} générations sur rectangles ; les ${total - possible} autres sont prouvées impossibles)`);
  // le 12×9 (plus grand plan permis) aussi
  const { level, sol } = randomRect(12, 9, 4242);
  checkGenerated(level, sol, generateClues(level, sol, { difficulty: 2, seed: 1 }), '12×9');
  // carré : jamais plus de 2 indices (vérifié par checkGenerated) ; rectangle : 3 seulement si nécessaire
  assert.ok(three <= ok * 3, `${three} suspects à 3 indices`);
});
test('generateClues : null si la solution d’un rectangle est invalide', () => {
  assert.equal(generateClues(rect(), { A: [0, 5], B: [1, 0], C: [2, 1] }), null, 'incomplète');
  assert.equal(generateClues(rect(), { A: [0, 5], B: [1, 5], C: [2, 1], V: [3, 2] }), null, 'même colonne');
  assert.equal(generateClues(rect(), { A: [0, 5], B: [1, 0], C: [2, 1], V: [3, 5] }), null, 'sur le gouvernail');
});

console.log('Nouveaux objets et sols');
const NEW_A = ['seat', 'bunk', 'stretcher', 'bike', 'tractor', 'sled', 'suitcase', 'trolley', 'helm', 'buoy', 'anchor', 'console',
  'locker', 'ladder', 'robot', 'antenna', 'fridge', 'sink', 'vending'];
const NEW_B = ['throne', 'swing', 'towel', 'parasol', 'horse', 'cushion', 'cactus', 'campfire', 'palm', 'chest', 'cannon', 'pillar',
  'cauldron', 'blackboard', 'globe', 'tv', 'snowman', 'hay', 'billiard'];
const NEW = [...NEW_A, ...NEW_B];
// défini (objet unique), indéfini, forme « à côté de … »
const DEF = {
  seat: 'du siège', bunk: 'de la couchette', stretcher: 'du brancard', bike: 'du vélo', tractor: 'du tracteur', sled: 'de la luge',
  suitcase: 'de la valise', trolley: 'du chariot', helm: 'du gouvernail', buoy: 'de la bouée', anchor: "de l'ancre", console: 'du pupitre',
  locker: 'du casier', ladder: "de l'échelle", robot: 'du robot', antenna: "de l'antenne", fridge: 'du frigo', sink: 'du lavabo',
  vending: 'du distributeur', throne: 'du trône', swing: 'de la balançoire', towel: 'de la serviette', parasol: 'du parasol',
  horse: 'du cheval', cushion: 'du coussin', cactus: 'du cactus', campfire: 'du feu de camp', palm: 'du palmier', chest: 'du coffre',
  cannon: 'du canon', pillar: 'du pilier', cauldron: 'du chaudron', blackboard: 'du tableau', globe: 'du globe', tv: 'de la télévision',
  snowman: 'du bonhomme de neige', hay: 'de la botte de foin', billiard: 'du billard',
};
const PLURAL = {
  seat: 'sièges', bunk: 'couchettes', stretcher: 'brancards', bike: 'vélos', tractor: 'tracteurs', sled: 'luges', suitcase: 'valises',
  trolley: 'chariots', helm: 'gouvernails', buoy: 'bouées', anchor: 'ancres', console: 'pupitres', locker: 'casiers', ladder: 'échelles',
  robot: 'robots', antenna: 'antennes', fridge: 'frigos', sink: 'lavabos', vending: 'distributeurs', throne: 'trônes', swing: 'balançoires',
  towel: 'serviettes', parasol: 'parasols', horse: 'chevaux', cushion: 'coussins', cactus: 'cactus', campfire: 'feux de camp',
  palm: 'palmiers', chest: 'coffres', cannon: 'canons', pillar: 'piliers', cauldron: 'chaudrons', blackboard: 'tableaux', globe: 'globes',
  tv: 'télévisions', snowman: 'bonshommes de neige', hay: 'bottes de foin', billiard: 'billards',
};
// « Elle était … » / « Il était … » sur l'objet (occupables), objet unique
const ON = {
  seat: ['assise sur le siège', 'assis sur le siège'], bunk: ['allongée sur la couchette', 'allongé sur la couchette'],
  stretcher: ['allongée sur le brancard', 'allongé sur le brancard'], bike: ['sur le vélo', 'sur le vélo'],
  tractor: ['sur le tracteur', 'sur le tracteur'], sled: ['sur la luge', 'sur la luge'],
  throne: ['assise sur le trône', 'assis sur le trône'], swing: ['assise sur la balançoire', 'assis sur la balançoire'],
  towel: ['allongée sur la serviette', 'allongé sur la serviette'], parasol: ['sous le parasol', 'sous le parasol'],
  horse: ['sur le cheval', 'sur le cheval'], cushion: ['assise sur le coussin', 'assis sur le coussin'],
};
function catalogLevel(times) {
  const objects = [];
  let k = 0;
  for (let t = 0; t < times; t++) for (const type of NEW) { objects.push({ type, r: Math.floor(k / 9), c: k % 9 }); k++; }
  return prepare({ id: 'cat', title: 'Catalogue', rows: 12, cols: 9, rooms: [{ key: 'a', name: 'Hall', floor: 'tile' }],
    roomMap: Array(12).fill('aaaaaaaaa'), objects, people: base().people });
}
test('catalogue : 38 nouveaux objets, genres, pluriels, occupables, tailles, sols', () => {
  assert.equal(NEW.length, 38);
  for (const id of NEW) {
    const o = OBJECTS[id];
    assert.ok(o, id);
    assert.ok(['m', 'f'].includes(o.g) && o.n && o.pl, id);
    assert.equal(o.pl, PLURAL[id], `pluriel de ${id}`);
    assert.equal(o.occ, id in ON, `${id} occupable ?`);
    if (o.occ) assert.ok(o.on, `${id} sans locution`);
  }
  assert.equal(OBJECTS.horse.n, 'cheval'); assert.equal(OBJECTS.snowman.n, 'bonhomme de neige');
  assert.equal(OBJECTS.campfire.n, 'feu de camp'); assert.equal(OBJECTS.hay.n, 'botte de foin'); assert.equal(OBJECTS.hay.g, 'f');
  assert.equal(OBJECTS.tv.n, 'télévision'); assert.equal(OBJECTS.tv.g, 'f'); assert.equal(OBJECTS.blackboard.n, 'tableau');
  assert.equal(OBJECTS.seat.on, 'assis sur'); assert.equal(OBJECTS.bunk.on, 'allongé sur'); assert.equal(OBJECTS.parasol.on, 'sous');
  // tailles autorisées (orientation explicite) ; absent = 1×1 seul
  const sz = t => (OBJECT_SIZES[t] || [[1, 1]]).map(([w, h]) => `${w}x${h}`).sort().join(' ');
  for (const t of ['bunk', 'stretcher', 'tractor', 'console', 'towel', 'blackboard']) assert.equal(sz(t), '1x1 1x2 2x1', t);
  assert.equal(sz('billiard'), '1x2 2x1');
  for (const t of ['seat', 'bike', 'sled', 'suitcase', 'horse', 'snowman', 'hay', 'cactus']) assert.equal(sz(t), '1x1', t);
  assert.equal(sz('sofa'), '1x2 2x1'); assert.equal(sz('chair'), '1x1');
  for (const [t, list] of Object.entries(OBJECT_SIZES)) {
    assert.ok(OBJECTS[t], t);
    for (const s of list) assert.ok(Array.isArray(s) && s.length === 2 && s.every(v => Number.isInteger(v) && v >= 1), t);
  }
  for (const f of ['metal', 'water', 'tatami', 'checker', 'dirt', 'ice', 'moon', 'brick', 'cobble']) assert.ok(FLOORS.includes(f), f);
  assert.equal(new Set(FLOORS).size, FLOORS.length);
  // un plan qui les utilise est valide (sols et objets connus, pas d'avertissement de sol)
  const raw = { ...rect(), rooms: rect().rooms.map((r, i) => ({ ...r, floor: ['water', 'moon', 'cobble'][i] })) };
  assert.deepEqual(validateLevel(raw).errors, []);
  assert.ok(!validateLevel(raw).warnings.some(w => w.includes('sol inconnu')));
});
test('textes des 38 nouveaux objets : défini / indéfini, élisions, contractions, accords', () => {
  const one = catalogLevel(1), two = catalogLevel(2);
  const Tx = (lv, id, clue) => strip(clueHTML(lv, lv.people.find(p => p.id === id), clue));
  for (const t of NEW) {
    const o = OBJECTS[t];
    const def = DEF[t];
    const indef = (o.g === 'f' ? "d'une " : "d'un ") + o.n;
    const bare = def.replace(/^du /, 'le ').replace(/^de la /, 'la ').replace(/^de l'/, "l'");
    const que = def.replace(/^du /, 'que le ').replace(/^de la /, 'que la ').replace(/^de l'/, "que l'");
    assert.equal(Tx(one, 'A', { t: 'beside', obj: t }), `Elle était à côté ${def}.`, t);
    assert.equal(Tx(one, 'B', { t: 'beside', obj: t, not: true }), `Il n'était pas à côté ${def}.`, t);
    assert.equal(Tx(two, 'A', { t: 'beside', obj: t }), `Elle était à côté ${indef}.`, t);
    assert.equal(Tx(one, 'B', { t: 'sameRow', obj: t }), `Il était sur la même ligne ${que}.`, t);
    assert.equal(Tx(two, 'B', { t: 'sameCol', obj: t }), `Il était dans la même colonne ${o.g === 'f' ? "qu'une" : "qu'un"} ${o.n}.`, t);
    assert.equal(Tx(one, 'B', { t: 'dir', dir: 'N', of: { obj: t } }), `Il était sur une ligne au-dessus de celle ${def}.`, t);
    assert.equal(Tx(one, 'B', { t: 'dir', dir: 'E', of: { obj: t }, exact: 2 }), `Il était exactement 2 colonnes à droite ${def}.`, t);
    assert.equal(Tx(two, 'A', { t: 'dir', dir: 'N', of: { obj: t }, not: true }), `Elle n'était pas sur une ligne au-dessus de celle ${indef}.`, t);
    if (o.occ) {
      const [fem, masc] = ON[t];
      assert.equal(Tx(one, 'A', { t: 'on', obj: t }), `Elle était ${fem}.`, t);
      assert.equal(Tx(one, 'B', { t: 'on', obj: t }), `Il était ${masc}.`, t);
      assert.equal(Tx(one, 'A', { t: 'on', obj: t, not: true }), `Elle n'était pas ${fem}.`, t);
      const prep = o.on.split(' ').pop();
      assert.equal(Tx(one, 'B', { t: 'dir', dir: 'W', of: { on: t } }), `Il était dans une colonne à gauche de celle de quelqu'un se trouvant ${prep} ${bare}.`, t);
      assert.equal(Tx(two, 'B', { t: 'dir', dir: 'S', of: { on: t }, exact: 1 }), `Il était exactement 1 ligne en dessous de quelqu'un se trouvant ${prep} ${o.g === 'f' ? 'une' : 'un'} ${o.n}.`, t);
    }
  }
  // quelques phrases complètes, en toutes lettres
  assert.equal(Tx(one, 'A', { t: 'beside', obj: 'ladder' }), "Elle était à côté de l'échelle.");
  assert.equal(Tx(one, 'A', { t: 'beside', obj: 'snowman' }), 'Elle était à côté du bonhomme de neige.');
  assert.equal(Tx(two, 'A', { t: 'beside', obj: 'hay' }), "Elle était à côté d'une botte de foin.");
  assert.equal(Tx(two, 'B', { t: 'beside', obj: 'anchor', not: true }), "Il n'était pas à côté d'une ancre.");
  assert.equal(Tx(one, 'A', { t: 'on', obj: 'seat' }), 'Elle était assise sur le siège.');
  assert.equal(Tx(one, 'A', { t: 'on', obj: 'bunk' }), 'Elle était allongée sur la couchette.');
  assert.equal(Tx(one, 'C', { t: 'on', obj: 'parasol' }), 'Elle était sous le parasol.');
  assert.equal(Tx(one, 'B', { t: 'on', obj: 'horse' }), 'Il était sur le cheval.');
  assert.equal(Tx(one, 'D', { t: 'on', obj: 'bike', not: true }), "Il n'était pas sur le vélo.");
  assert.equal(Tx(one, 'B', { t: 'dir', dir: 'E', of: { obj: 'antenna' }, exact: 1 }), "Il était exactement 1 colonne à droite de l'antenne.");
  assert.equal(Tx(two, 'B', { t: 'dir', dir: 'W', of: { obj: 'campfire' }, exact: 2, not: true }), "Il n'était pas exactement 2 colonnes à gauche d'un feu de camp.");
  assert.equal(Tx(one, 'B', { t: 'dir', dir: 'S', of: { obj: 'tv' }, not: true }), "Il n'était pas sur une ligne en dessous de celle de la télévision.");
  assert.equal(clueHTML(one, one.people[0], { t: 'beside', obj: 'snowman' }), 'Elle était <b>à côté</b> du <b>bonhomme de neige</b>.');
  // pluriels irréguliers (utilisés par l'interface, ex. « les chevaux ») et contraction « des »
  assert.equal(`des ${OBJECTS.campfire.pl}`, 'des feux de camp');
  for (const [t, pl] of [['horse', 'chevaux'], ['blackboard', 'tableaux'], ['snowman', 'bonshommes de neige'], ['campfire', 'feux de camp'], ['hay', 'bottes de foin'], ['cactus', 'cactus']]) assert.equal(OBJECTS[t].pl, pl);
});

console.log('Non-régression des 21 niveaux carrés');
test('les 21 niveaux gardent leur solution unique et leurs phrases d’indices de référence', () => {
  for (const [id, hash] of Object.entries(REF_LEVELS)) {
    const raw = LEVELS.find(l => l.id === id);
    assert.ok(raw, `niveau « ${id} » absent de levels.js`);
    const lv = prepare(raw);
    const sols = solve(raw, { max: 3 });
    assert.equal(sols.length, 1, id);
    for (const p of raw.people) assert.deepEqual(sols[0][p.id], raw.solution[p.id], `${id} : solution modifiée (${p.id})`);
    assert.equal(dims(raw).rows, raw.size); assert.equal(dims(raw).cols, raw.size);
    const phrases = lv.people.map(p => personCluesHTML(lv, p));
    assert.equal(fnv(JSON.stringify({ sol: sols, phrases })), hash, `${id} : solution ou phrases modifiées`);
  }
});

/* ------------------------------------------------------------------ */
/* Nouvelles mécaniques : « voyait », aide qui explique, variantes      */
/* ------------------------------------------------------------------ */

// Plan 5×5 pour « voyait » et l'arme du crime.
//   a a a a a     ligne 0 : (0,1)-(0,2) tapis, (0,4) piano
//   a a a a a     ligne 1 : (1,2) plante
//   a a a a a     ligne 2 : (2,0) tonneau
//   b b b b b     ligne 3 : (3,2) chaise
//   b b b b b     ligne 4 : (4,0)-(4,1) banc, (4,4) tonneau
function seesBase(extra = {}) {
  return {
    id: 'vue', title: 'Vue', difficulty: 2, size: 5,
    rooms: [{ key: 'a', name: 'Salon', floor: 'wood' }, { key: 'b', name: 'Cuisine', floor: 'tile' }],
    roomMap: ['aaaaa', 'aaaaa', 'aaaaa', 'bbbbb', 'bbbbb'],
    objects: [
      { type: 'piano', r: 0, c: 4 },            // 0
      { type: 'barrel', r: 2, c: 0 },           // 1
      { type: 'barrel', r: 4, c: 4 },           // 2
      { type: 'rug', r: 0, c: 1, w: 2, h: 1 },  // 3
      { type: 'plant', r: 1, c: 2 },            // 4
      { type: 'chair', r: 3, c: 2 },            // 5
      { type: 'bench', r: 4, c: 0, w: 2, h: 1 },// 6
    ],
    people: [
      { id: 'A', name: 'Anna', gender: 'f', clues: [] },
      { id: 'B', name: 'Bruno', gender: 'm', clues: [] },
      { id: 'C', name: 'Chloé', gender: 'f', clues: [] },
      { id: 'D', name: 'Denis', gender: 'm', clues: [] },
      { id: 'V', name: 'Victor', gender: 'm', victim: true, clues: [] },
    ],
    ...extra,
  };
}
const SV = prepare(seesBase());
const sv = (pl, id, clue) => checkClue(SV, pl, SV.people.find(p => p.id === id), clue);
const SEES = obj => ({ t: 'sees', obj }), NSEES = obj => ({ t: 'sees', obj, not: true });

console.log('Indice « voyait »');
test('CLUE_TYPES : entrée « sees » (objet, négation, aide)', () => {
  const e = CLUE_TYPES.find(c => c.t === 'sees');
  assert.ok(e);
  assert.deepEqual(e.fields, ['obj']);
  assert.equal(e.negatable, true);
  assert.equal(e.help, 'Même ligne ou même colonne, dans la même pièce, sans rien entre les deux.');
  assert.match(e.label, /voyait/i);
});
test('sees : aligné en ligne, en colonne, adjacent', () => {
  assert.equal(sv({ A: [2, 4] }, 'A', SEES('piano')), true, 'colonne, une case vide entre');
  assert.equal(sv({ A: [0, 3] }, 'A', SEES('piano')), true, 'juste à côté');
  assert.equal(sv({ A: [2, 3] }, 'A', SEES('barrel')), true, 'ligne, deux cases vides entre');
  assert.equal(sv({ A: [1, 1] }, 'A', SEES('piano')), false, 'ni même ligne ni même colonne');
  assert.equal(sv({ A: [1, 1] }, 'A', SEES('rug')), true, 'tapis juste au nord');
});
test('sees : pièce différente, objet intercalé, personne intercalée', () => {
  assert.equal(sv({ A: [3, 4] }, 'A', SEES('piano')), false, 'même colonne mais autre pièce');
  assert.equal(sv({ A: [3, 4] }, 'A', SEES('barrel')), true, 'le tonneau de la Cuisine, juste au sud');
  assert.equal(sv({ A: [3, 0] }, 'A', SEES('barrel')), false, 'tonneau du Salon : autre pièce');
  assert.equal(sv({ A: [2, 2] }, 'A', SEES('plant')), true);
  assert.equal(sv({ A: [2, 2] }, 'A', SEES('rug')), false, 'la plante cache le tapis');
  assert.equal(sv({ A: [0, 0] }, 'A', SEES('piano')), false, 'le tapis est entre les deux');
  assert.equal(sv({ A: [2, 4], B: [1, 4] }, 'A', SEES('piano')), false, 'Bruno est entre les deux');
  assert.equal(sv({ A: [2, 4], B: [0, 4] }, 'A', SEES('piano')), true, 'une personne SUR l’objet ne le cache pas');
  assert.equal(sv({ A: [2, 4], B: [1, 3] }, 'A', SEES('piano')), true);
});
test('sees : l’objet porté est exclu (et arrête le regard), un autre du même type compte', () => {
  assert.equal(sv({ A: [0, 2] }, 'A', SEES('rug')), false, 'sur le tapis : l’autre case du même tapis ne compte pas');
  assert.equal(sv({ A: [0, 2] }, 'A', SEES('piano')), true, 'depuis le tapis, vers l’est');
  assert.equal(sv({ A: [0, 1] }, 'A', SEES('piano')), false, 'l’autre case du tapis est entre les deux');
  assert.equal(sv({ A: [4, 1] }, 'A', SEES('bench')), false, 'sur le banc');
  const two = prepare(seesBase({ objects: [{ type: 'chair', r: 1, c: 1 }, { type: 'chair', r: 1, c: 3 }] }));
  assert.equal(checkClue(two, { A: [1, 1] }, two.people[0], SEES('chair')), true, 'sur une chaise, en voit une autre');
});
test('sees : négation et placements partiels', () => {
  assert.equal(sv({ A: [2, 4] }, 'A', NSEES('piano')), false);
  assert.equal(sv({ A: [1, 1] }, 'A', NSEES('piano')), true);
  assert.equal(sv({}, 'A', SEES('piano')), null, 'sujet non posé');
  assert.equal(sv({ B: [2, 4] }, 'A', NSEES('piano')), null);
  // une personne non posée ne peut pas s'interposer (elle partagerait la ligne ou la colonne) : tranché
  assert.equal(sv({ A: [2, 4] }, 'A', SEES('piano')), true);
});
test('sees : textes défini / indéfini, accords', () => {
  const t = (id, c) => clueHTML(SV, SV.people.find(p => p.id === id), c);
  assert.equal(t('A', SEES('piano')), 'Elle <b>voyait</b> le <b>piano</b>.');
  assert.equal(t('B', SEES('piano')), 'Il <b>voyait</b> le <b>piano</b>.');
  assert.equal(t('A', NSEES('piano')), 'Elle <b>ne voyait pas</b> le <b>piano</b>.');
  assert.equal(t('A', SEES('barrel')), 'Elle <b>voyait</b> un <b>tonneau</b>.');
  assert.equal(t('B', NSEES('barrel')), 'Il <b>ne voyait pas</b> de <b>tonneau</b>.');
  assert.equal(t('A', SEES('plant')), 'Elle <b>voyait</b> la <b>plante</b>.');
  const two = prepare(seesBase({ objects: [{ type: 'aquarium', r: 0, c: 0 }, { type: 'aquarium', r: 0, c: 4 }, { type: 'statue', r: 2, c: 2 }] }));
  assert.equal(strip(clueHTML(two, two.people[0], NSEES('aquarium'))), "Elle ne voyait pas d'aquarium.");
  assert.equal(strip(clueHTML(two, two.people[0], SEES('aquarium'))), 'Elle voyait un aquarium.');
  assert.equal(strip(clueHTML(two, two.people[1], SEES('statue'))), 'Il voyait la statue.');
});
test('sees : validateLevel, solve = force brute, evaluate', () => {
  const raw = seesBase();
  raw.people[0].clues = [SEES('piano')];
  assert.deepEqual(validateLevel(raw).errors, []);
  raw.people[1].clues = [{ t: 'sees', obj: 'dragon' }];
  assert.ok(validateLevel(raw).errors.some(e => e.includes('dragon')));
  const rnd = lcg(99);
  const pool = [SEES('piano'), SEES('barrel'), SEES('plant'), SEES('rug'), SEES('chair'), SEES('bench'),
    { t: 'room', room: 'a' }, { t: 'on', obj: 'rug' }, { t: 'beside', obj: 'barrel' }, { t: 'with', who: 'B' }];
  let nonTrivial = 0;
  for (let k = 0; k < 14; k++) {
    const lv = seesBase();
    for (const p of lv.people) {
      if (p.victim) continue;
      const nb = rnd() < 0.8 ? 1 : 0;
      for (let j = 0; j < nb; j++) {
        const c = { ...pool[Math.floor(rnd() * pool.length)] };
        if (c.who === p.id) continue;
        if (rnd() < 0.3) c.not = true;
        p.clues.push(c);
      }
    }
    const expected = brute(lv);
    assert.equal(solve(lv, { max: 1e5 }).length, expected, JSON.stringify(lv.people.map(p => p.clues)));
    if (expected > 0 && expected < 1000) nonTrivial++;
  }
  assert.ok(nonTrivial >= 6, `trop peu de cas non triviaux (${nonTrivial})`);
});
test('sees : generateClues en produit aux difficultés 2 et 3, jamais en 1, au plus un par niveau', () => {
  const count = { 1: 0, 2: 0, 3: 0 };
  for (const lvl of LEVELS.slice(0, 14)) for (const difficulty of [1, 2, 3]) for (const seed of [1, 2, 3]) {
    const a = generateClues(lvl, lvl.solution, { difficulty, seed });
    checkGenerated(lvl, lvl.solution, a, `${lvl.id} d${difficulty} s${seed}`);
    const k = Object.values(a).flat().filter(c => c.t === 'sees').length;
    assert.ok(k <= 1, `${lvl.id} : ${k} « voyait »`);
    count[difficulty] += k;
  }
  assert.equal(count[1], 0);
  assert.ok(count[2] + count[3] >= 3, JSON.stringify(count));
  assert.ok(count[2] + count[3] <= 0.5 * 14 * 3 * 2, `trop de « voyait » : ${JSON.stringify(count)}`);
});

console.log('« h » muet et « h » aspiré');
test('pièces : élision devant un h muet, pas devant un h aspiré', () => {
  const names = ['Habitat', 'Hôtel', 'Hôpital', 'Herbier', 'Horloge', 'Hall', 'Hangar', 'Halle', 'Hublot', 'Hamac', 'Yourte'];
  const lv = prepare({ id: 'h', title: 'H', size: 5, rooms: names.map((name, i) => ({ key: 'abcdefghijk'[i], name, floor: 'wood' })),
    roomMap: ['abcde', 'fghij', 'kkkkk', 'kkkkk', 'kkkkk'], objects: [], people: base().people });
  const t = k => strip(clueHTML(lv, lv.people[0], { t: 'room', room: k }));
  assert.deepEqual('abcdefghijk'.split('').map(t), [
    "Elle était dans l'Habitat.", "Elle était dans l'Hôtel.", "Elle était dans l'Hôpital.", "Elle était dans l'Herbier.",
    "Elle était dans l'Horloge.", 'Elle était dans le Hall.', 'Elle était dans le Hangar.', 'Elle était dans la Halle.',
    'Elle était dans le Hublot.', 'Elle était dans la pièce Hamac.', 'Elle était dans la Yourte.']);
  assert.equal(strip(clueHTML(lv, lv.people[1], { t: 'room', room: 'b', not: true })), "Il n'était pas dans l'Hôtel.");
});
test('objets : « de l’horloge », « l’herbier », mais « le hamac », « du hamac », « du hublot »', () => {
  OBJECTS.__horloge = { occ: false, g: 'f', n: 'horloge', pl: 'horloges' };
  OBJECTS.__herbier = { occ: false, g: 'm', n: 'herbier', pl: 'herbiers' };
  OBJECTS.__hublot = { occ: false, g: 'm', n: 'hublot', pl: 'hublots' };
  try {
    const lv = prepare(base({ objects: [{ type: '__horloge', r: 0, c: 0 }, { type: '__herbier', r: 1, c: 0 }, { type: '__hublot', r: 2, c: 0 },
      { type: 'hammock', r: 3, c: 0 }, { type: 'hammock', r: 4, c: 3 }, { type: 'hammock', r: 0, c: 3 }] }));
    const A = lv.people[0];
    assert.equal(strip(clueHTML(lv, A, { t: 'beside', obj: '__horloge' })), "Elle était à côté de l'horloge.");
    assert.equal(strip(clueHTML(lv, A, { t: 'sameRow', obj: '__herbier' })), "Elle était sur la même ligne que l'herbier.");
    assert.equal(strip(clueHTML(lv, A, { t: 'sees', obj: '__herbier' })), "Elle voyait l'herbier.");
    assert.equal(strip(clueHTML(lv, A, { t: 'beside', obj: '__hublot' })), 'Elle était à côté du hublot.');
    assert.equal(strip(clueHTML(lv, A, { t: 'beside', obj: 'hammock' })), "Elle était à côté d'un hamac.");
  } finally { delete OBJECTS.__horloge; delete OBJECTS.__herbier; delete OBJECTS.__hublot; }
  const one = prepare(base({ objects: [{ type: 'hammock', r: 0, c: 0 }] }));
  assert.equal(strip(clueHTML(one, one.people[0], { t: 'on', obj: 'hammock' })), 'Elle était allongée dans le hamac.');
  assert.equal(strip(clueHTML(one, one.people[1], { t: 'beside', obj: 'hammock' })), 'Il était à côté du hamac.');
  assert.equal(strip(clueHTML(one, one.people[1], { t: 'dir', dir: 'S', of: { obj: 'hammock' } })), 'Il était sur une ligne en dessous de celle du hamac.');
  assert.equal(strip(clueHTML(one, one.people[1], { t: 'sees', obj: 'hammock', not: true })), 'Il ne voyait pas le hamac.');
  assert.equal(Object.keys(OBJECTS).length, 34 + 38 + 24 + 36 + 38);
});

test('animaux et accessoires : les 74 types, genres, élisions, pluriels et prépositions', () => {
  // [au singulier défini avec « à côté », à l'indéfini, au pluriel]
  const T = {
    lion: ['du lion', "d'un lion", 'lions'], tiger: ['du tigre', "d'un tigre", 'tigres'],
    elephant: ["de l'éléphant", "d'un éléphant", 'éléphants'], giraffe: ['de la girafe', "d'une girafe", 'girafes'],
    zebra: ['du zèbre', "d'un zèbre", 'zèbres'], hippo: ["de l'hippopotame", "d'un hippopotame", 'hippopotames'],
    rhino: ['du rhinocéros', "d'un rhinocéros", 'rhinocéros'], monkey: ['du singe', "d'un singe", 'singes'],
    gorilla: ['du gorille', "d'un gorille", 'gorilles'], panda: ['du panda', "d'un panda", 'pandas'],
    bear: ["de l'ours", "d'un ours", 'ours'], kangaroo: ['du kangourou', "d'un kangourou", 'kangourous'],
    crocodile: ['du crocodile', "d'un crocodile", 'crocodiles'], snake: ['du serpent', "d'un serpent", 'serpents'],
    turtle: ['de la tortue', "d'une tortue", 'tortues'], flamingo: ['du flamant rose', "d'un flamant rose", 'flamants roses'],
    parrot: ['du perroquet', "d'un perroquet", 'perroquets'], penguin: ['du manchot', "d'un manchot", 'manchots'],
    sealion: ["de l'otarie", "d'une otarie", 'otaries'], dolphin: ['du dauphin', "d'un dauphin", 'dauphins'],
    peacock: ['du paon', "d'un paon", 'paons'], ostrich: ["de l'autruche", "d'une autruche", 'autruches'],
    wolf: ['du loup', "d'un loup", 'loups'], fox: ['du renard', "d'un renard", 'renards'],
    camel: ['du chameau', "d'un chameau", 'chameaux'], pig: ['du cochon', "d'un cochon", 'cochons'],
    cow: ['de la vache', "d'une vache", 'vaches'], sheep: ['du mouton', "d'un mouton", 'moutons'],
    pen: ["de l'enclos", "d'un enclos", 'enclos'], feeder: ['de la mangeoire', "d'une mangeoire", 'mangeoires'],
    trough: ["de l'abreuvoir", "d'un abreuvoir", 'abreuvoirs'], bucket: ['du seau de poissons', "d'un seau de poissons", 'seaux de poissons'],
    pool: ['du bassin', "d'un bassin", 'bassins'], perch: ['du perchoir', "d'un perchoir", 'perchoirs'],
    kennel: ['de la niche', "d'une niche", 'niches'], monkeyrock: ['du rocher à singes', "d'un rocher à singes", 'rochers à singes'],
    // seconde série
    donkey: ["de l'âne", "d'un âne", 'ânes'], goat: ['de la chèvre', "d'une chèvre", 'chèvres'],
    hen: ['de la poule', "d'une poule", 'poules'], rooster: ['du coq', "d'un coq", 'coqs'],
    duck: ['du canard', "d'un canard", 'canards'], goose: ["de l'oie", "d'une oie", 'oies'],
    rabbit: ['du lapin', "d'un lapin", 'lapins'], dog: ['du chien', "d'un chien", 'chiens'],
    cat: ['du chat', "d'un chat", 'chats'], deer: ['du cerf', "d'un cerf", 'cerfs'],
    boar: ['du sanglier', "d'un sanglier", 'sangliers'], hedgehog: ['du hérisson', "d'un hérisson", 'hérissons'],
    squirrel: ["de l'écureuil", "d'un écureuil", 'écureuils'], owl: ['du hibou', "d'un hibou", 'hiboux'],
    beaver: ['du castor', "d'un castor", 'castors'], raccoon: ['du raton laveur', "d'un raton laveur", 'ratons laveurs'],
    eagle: ["de l'aigle", "d'un aigle", 'aigles'], reindeer: ['du renne', "d'un renne", 'rennes'],
    shark: ['du requin', "d'un requin", 'requins'], whale: ['de la baleine', "d'une baleine", 'baleines'],
    octopus: ['de la pieuvre', "d'une pieuvre", 'pieuvres'], jellyfish: ['de la méduse', "d'une méduse", 'méduses'],
    crab: ['du crabe', "d'un crabe", 'crabes'], ray: ['de la raie', "d'une raie", 'raies'],
    seahorse: ["de l'hippocampe", "d'un hippocampe", 'hippocampes'], seaturtle: ['de la tortue de mer', "d'une tortue de mer", 'tortues de mer'],
    walrus: ['du morse', "d'un morse", 'morses'], polarbear: ["de l'ours polaire", "d'un ours polaire", 'ours polaires'],
    koala: ['du koala', "d'un koala", 'koalas'], sloth: ['du paresseux', "d'un paresseux", 'paresseux'],
    llama: ['du lama', "d'un lama", 'lamas'], toucan: ['du toucan', "d'un toucan", 'toucans'],
    chameleon: ['du caméléon', "d'un caméléon", 'caméléons'], frog: ['de la grenouille', "d'une grenouille", 'grenouilles'],
    meerkat: ['du suricate', "d'un suricate", 'suricates'], cheetah: ['du guépard', "d'un guépard", 'guépards'],
    dinosaur: ['du dinosaure', "d'un dinosaure", 'dinosaures'], unicorn: ['de la licorne', "d'une licorne", 'licornes'],
  };
  const ON = { camel: 'sur le chameau', pen: "dans l'enclos", pool: 'dans le bassin', monkeyrock: 'sur le rocher à singes',
    donkey: "sur l'âne", llama: 'sur le lama', unicorn: 'sur la licorne' };
  assert.deepEqual(Object.keys(OBJECTS).slice(96), Object.keys(T));
  for (const [t, o] of Object.entries(OBJECTS)) assert.equal(!!o.fam, o.kind === 'animal', t); // tout animal a son rayon dans l'éditeur
  assert.equal(Object.values(OBJECTS).filter(o => o.kind === 'animal').length, 66);
  for (const [t, [def, indef, pl]] of Object.entries(T)) {
    const plan = n => prepare(base({ objects: Array.from({ length: n }, (_, i) => ({ type: t, r: i * 2, c: 0 })) }));
    const one = plan(1), two = plan(2), say = (lv, clue) => strip(clueHTML(lv, lv.people[0], clue));
    const bare = def.replace(/^du /, 'le ').replace(/^de /, '');
    assert.equal(say(one, { t: 'beside', obj: t }), `Elle était à côté ${def}.`);
    assert.equal(say(two, { t: 'beside', obj: t }), `Elle était à côté ${indef}.`);
    assert.equal(say(one, { t: 'sees', obj: t }), `Elle voyait ${bare}.`);
    assert.equal(say(one, { t: 'sameRow', obj: t }), `Elle était sur la même ligne que ${bare}.`);
    assert.equal(OBJECTS[t].pl, pl);
    assert.equal(OBJECTS[t].occ, t in ON, t);
    if (ON[t]) assert.equal(say(one, { t: 'on', obj: t }), `Elle était ${ON[t]}.`);
  }
});

console.log('Aide qui explique');
const solPl = lv => solve(lv, { max: 2 })[0];
const sameCell = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
// Joue un niveau en suivant les aides du début à la fin ; vérifie les garanties à chaque étape.
function playWithHints(raw, { rnd = null, stats = null } = {}) {
  const lv = prepare(raw);
  const sol = solPl(lv);
  const pl = {};
  for (let step = 0; step <= lv.people.length + 1; step++) {
    const unplaced = lv.people.filter(p => !pl[p.id]).map(p => p.id);
    const prefer = rnd && unplaced.length ? unplaced[Math.floor(rnd() * unplaced.length)] : undefined;
    const e = explain(lv, pl, prefer ? { prefer } : {});
    assert.ok(['forced', 'narrow', 'reveal', 'done'].includes(e.kind), `${raw.id} : ${e.kind}`);
    assert.equal(typeof e.html, 'string');
    assert.ok(!/<(?!\/?b>)/.test(e.html), e.html);
    if (e.kind === 'done') { assert.equal(unplaced.length, 0, `${raw.id} : done trop tôt`); return lv; }
    assert.ok(unplaced.includes(e.person), `${raw.id} : ${e.person} déjà posé`);
    if (e.kind === 'narrow') {
      assert.ok(e.cells.length >= 2 && e.cells.some(c => sameCell(c, sol[e.person])), `${raw.id} : narrow sans la bonne case`);
    } else {
      assert.ok(sameCell(e.cell, sol[e.person]), `${raw.id} : ${e.kind} ${e.person} ${e.cell} ≠ ${sol[e.person]} (${e.html})`);
      assert.deepEqual(e.cells, [e.cell]);
    }
    if (stats) stats[e.kind]++;
    pl[e.person] = sol[e.person];
  }
  assert.fail(`${raw.id} : pas de fin`);
}
test('explain : les 24 niveaux joués pas à pas (forced/reveal = solution, narrow la contient, done à la fin)', () => {
  const stats = { forced: 0, narrow: 0, reveal: 0 };
  let tmax = 0;
  for (const raw of CLASSIC) {
    const t0 = performance.now();
    playWithHints(raw, { stats });
    tmax = Math.max(tmax, (performance.now() - t0) / (raw.people.length + 1));
  }
  const tot = stats.forced + stats.narrow + stats.reveal;
  const pc = k => `${(100 * stats[k] / tot).toFixed(1)} %`;
  console.log(`    (étapes : forced ${stats.forced} = ${pc('forced')}, narrow ${stats.narrow} = ${pc('narrow')}, reveal ${stats.reveal} = ${pc('reveal')} ; ${tot} au total)`);
  assert.ok(stats.forced / tot > 0.5, JSON.stringify(stats));
  assert.ok(stats.reveal / tot < 0.1, JSON.stringify(stats));
  assert.ok(tmax < 30, `explain trop lent : ${tmax.toFixed(1)} ms`);
});
test('explain : préférence du joueur, ordres de pose quelconques', () => {
  for (const raw of CLASSIC) playWithHints(raw, { rnd: lcg(raw.id.length * 31) });
  // depuis des états partiels corrects tirés au hasard
  const rnd = lcg(5);
  for (const raw of CLASSIC) {
    const lv = prepare(raw), sol = solPl(lv);
    for (let k = 0; k < 6; k++) {
      const pl = {};
      for (const p of lv.people) if (rnd() < 0.4) pl[p.id] = sol[p.id];
      const e = explain(lv, pl);
      if (e.kind === 'done') { assert.equal(Object.keys(pl).length, lv.people.length); continue; }
      if (e.kind === 'narrow') assert.ok(e.cells.some(c => sameCell(c, sol[e.person])));
      else assert.ok(sameCell(e.cell, sol[e.person]), `${raw.id} ${e.kind}`);
    }
  }
  // un personnage forcé est annoncé en priorité s'il est celui que le joueur a sélectionné
  const lv = prepare(LEVELS.find(l => l.id === 'boulangerie'));
  const e0 = explain(lv, {});
  assert.equal(e0.kind, 'forced');
  assert.equal(explain(lv, {}, { prefer: e0.person }).person, e0.person);
});
test('explain : wrong détecte un personnage déplacé, done quand tout est en place', () => {
  for (const raw of CLASSIC) {
    const lv = prepare(raw), sol = solPl(lv);
    const all = Object.fromEntries(lv.people.map(p => [p.id, sol[p.id]]));
    const done = explain(lv, all);
    assert.equal(done.kind, 'done');
    assert.equal(done.person, null);
    // déplacer un personnage sur une autre case libre
    const p = lv.people[raw.id.length % lv.people.length];
    const { rows, cols } = dims(lv);
    let moved = null;
    for (let r = 0; r < rows && !moved; r++) for (let c = 0; c < cols && !moved; c++) if (canPlace(lv, r, c) && !sameCell([r, c], sol[p.id])) moved = [r, c];
    const pl = { ...all, [p.id]: moved };
    const e = explain(lv, pl);
    assert.equal(e.kind, 'wrong', raw.id);
    assert.equal(e.person, p.id);
    assert.deepEqual(e.cell, moved);
    assert.ok(e.html.includes(`<b>${p.name}</b>`), e.html);
    // seul le mal placé est en cause, même avec d'autres absents
    const partial = { [p.id]: moved, [lv.people[0].id === p.id ? lv.people[1].id : lv.people[0].id]: sol[lv.people[0].id === p.id ? lv.people[1].id : lv.people[0].id] };
    assert.equal(explain(lv, partial).person, p.id);
  }
});
test('explain : textes (raison décisive, échappement)', () => {
  const lv = prepare(LEVELS.find(l => l.id === 'boulangerie'));
  const e = explain(lv, {});
  assert.equal(strip(e.html), "Sonia était assise sur le tabouret : il n'y a qu'un tabouret sur le plan.");
  const sol = solPl(lv);
  const e2 = explain(lv, { S: sol.S });
  assert.equal(strip(e2.html), "Lucie était assise sur le banc : deux cases conviennent, mais l'une est dans la ligne de Sonia.");
  const raw = clone(LEVELS.find(l => l.id === 'boulangerie'));
  raw.people.find(p => p.id === 'S').name = 'So<nia>';
  const e3 = explain(raw, {});
  assert.ok(e3.html.includes('<b>So&lt;nia&gt;</b>'), e3.html);
});

console.log('Variante : témoin menteur');
const withClues = (lv, clues, extra = {}) => ({ ...lv, ...extra, people: lv.people.map(p => ({ ...p, clues: clues[p.id] || [] })) });
test('liarOf / evaluate : menteur unique, indices factuels', () => {
  const raw = withClues(base(), {
    A: [{ t: 'room', room: 'a' }], B: [{ t: 'room', room: 'c' }], C: [{ t: 'room', room: 'b' }], D: [{ t: 'room', room: 'c' }],
  }, { twist: { liar: true } });
  // tous les indices vrais : personne ne ment, la disposition n'est pas valable
  const allTrue = { A: [2, 0], B: [3, 3], C: [0, 2], D: [4, 4], V: [1, 1] };
  assert.equal(liarOf(raw, allTrue), null);
  const ev0 = evaluate(raw, allTrue);
  assert.equal(ev0.liar, null); assert.equal(ev0.lines.ok, true); assert.equal(ev0.victimOk, true);
  assert.equal(ev0.ok, false, 'il faut un menteur');
  // C (4,4) n'est pas dans le Grenier, seul son indice est faux → C ment
  const pl = { A: [0, 1], V: [1, 0], B: [2, 2], D: [3, 3], C: [4, 4] };
  assert.equal(liarOf(raw, pl), 'C');
  const ev = evaluate(raw, pl);
  assert.equal(ev.liar, 'C'); assert.equal(ev.ok, true);
  assert.deepEqual(ev.people.C.clues, [false]); assert.equal(ev.people.C.ok, false);
  assert.deepEqual(ev.people.A.clues, [true]);
  // plusieurs suspects aux indices faux : pas de menteur
  assert.equal(liarOf(raw, { A: [0, 3], B: [1, 0], C: [2, 2], D: [3, 1], V: [4, 4] }), null);
  assert.equal(evaluate(raw, { A: [0, 3], B: [1, 0], C: [2, 2], D: [3, 1], V: [4, 4] }).ok, false);
  assert.equal(liarOf(raw, { A: [0, 1] }), null, 'incomplet');
  assert.equal(evaluate(raw, { A: [0, 1] }).liar, null);
  // niveau classique : pas de champ « liar », résultat inchangé
  const classic = withClues(base(), { A: [{ t: 'room', room: 'a' }] });
  assert.equal('liar' in evaluate(classic, SOL), false);
});
test('solve avec menteur = force brute (5×5 et 4×6)', () => {
  const rnd = lcg(2024);
  const pool = [
    { t: 'room', room: 'a' }, { t: 'room', room: 'c' }, { t: 'on', obj: 'chair' }, { t: 'beside', obj: 'sofa' },
    { t: 'beside', obj: 'tree' }, { t: 'with', who: 'B' }, { t: 'alone' }, { t: 'dir', dir: 'N', of: { who: 'D' } },
    { t: 'sameRow', obj: 'tree' }, { t: 'sameCol', obj: 'sofa' }, { t: 'sees', obj: 'barrel' }, { t: 'dir', dir: 'S', of: { on: 'chair' } },
  ];
  let nonTrivial = 0;
  for (let k = 0; k < 10; k++) {
    const lv = base({ twist: { liar: true } });
    for (const p of lv.people) {
      if (p.victim) continue;
      const nb = 1 + Math.floor(rnd() * 2);
      while (p.clues.length < nb) {
        const c = { ...pool[Math.floor(rnd() * pool.length)] };
        if (c.who === p.id || (c.of && c.of.who === p.id)) continue;
        if (rnd() < 0.3) c.not = true;
        p.clues.push(c);
      }
    }
    const expected = brute(lv);
    const got = solve(lv, { max: 1e5 });
    assert.equal(got.length, expected, JSON.stringify(lv.people.map(p => p.clues)));
    assert.equal(new Set(got.map(s => JSON.stringify(s))).size, got.length);
    for (const s of got.slice(0, 10)) { assert.ok(liarOf(lv, s)); assert.equal(evaluate(lv, s).ok, true); }
    assert.equal(solve(lv, { max: 2 }).length, Math.min(2, expected));
    if (expected > 0 && expected < 1000) nonTrivial++;
  }
  assert.ok(nonTrivial >= 4, `trop peu de cas non triviaux (${nonTrivial})`);
  for (let k = 0; k < 6; k++) {
    const { level } = randomRect(4, 6, 31 + k, 0.15);
    const types = [...new Set(level.objects.map(o => o.type))];
    for (const p of level.people) if (!p.victim) p.clues = [k % 2 ? { t: 'room', room: level.rooms[(p.id.charCodeAt(0) + k) % level.rooms.length].key } : { t: 'beside', obj: types[(p.id.charCodeAt(0) + k) % types.length] }];
    level.twist = { liar: true };
    assert.equal(solve(level, { max: 1e6 }).length, bruteRect(level), `4×6 n°${k}`);
  }
});
test('validateLevel : variantes', () => {
  const raw = withClues(base(), { A: [{ t: 'room', room: 'a' }], B: [{ t: 'room', room: 'a' }], C: [{ t: 'room', room: 'c' }] }, { twist: { liar: true } });
  assert.ok(validateLevel(raw).errors.some(e => e.includes('Denis') && e.includes('menteur')), 'suspect sans indice');
  assert.ok(validateLevel({ ...raw, twist: 'oui' }).errors.length > 0);
  assert.ok(validateLevel({ ...raw, twist: { liar: 1 } }).errors.some(e => e.includes('liar')));
  assert.ok(validateLevel({ ...raw, twist: { color: true } }).warnings.some(e => e.includes('color')));
  for (const lv of LEVELS) {
    assert.equal(validateLevel({ ...lv, twist: { weapon: true } }).errors.length === 0, weaponOf(lv, lv.solution) != null, lv.id);
  }
});
test('generateClues({ liar: true }) : unique, menteur aux indices tous faux, carrés et rectangles', () => {
  const cases = [];
  for (const id of ['peniche', 'librairie', 'vignoble', 'chapiteau', 'opera', 'aeroport', 'lune']) {
    const lv = LEVELS.find(l => l.id === id);
    cases.push({ level: lv, sol: lv.solution, label: id });
  }
  for (const N of [6, 7, 8]) cases.push({ ...randomLevel(N, N * 7 + 3), label: `${N}×${N}` });
  for (const [H, W] of [[4, 9], [6, 9], [9, 6]]) cases.push({ ...randomRect(H, W, H * 13 + W), label: `${H}×${W}` });
  let ok = 0, total = 0;
  const liars = new Set();
  const can = new Map();
  for (const { level, sol, label } of cases) for (const difficulty of [1, 2, 3]) for (const seed of [1, 2]) {
    if (dims(level).rows > 7 && seed === 2) continue;
    total++;
    const g = generateClues(level, sol, { difficulty, seed, liar: true });
    if (!g) {
      // échec permis seulement quand la case de la victime ne peut se déduire d'aucun indice permis
      if (!can.has(label)) can.set(label, pinnable(level, sol));
      assert.equal(can.get(label), false, `${label} d${difficulty} s${seed} : échec avec menteur sur un plan où la victime peut être située`);
      continue;
    }
    const lv = withClues(level, g, { twist: { liar: true } });
    const L = `${label} d${difficulty} s${seed}`;
    const s = solve(lv, { max: 2 });
    assert.equal(s.length, 1, `${L} : ${s.length} solutions`);
    assert.deepEqual(s[0], Object.fromEntries(lv.people.map(p => [p.id, sol[p.id]])), L);
    const liar = liarOf(lv, sol);
    assert.ok(liar, L);
    liars.add(`${label}:${liar}`);
    const ev = evaluate(lv, sol);
    assert.equal(ev.ok, true, L); assert.equal(ev.liar, liar);
    for (const p of lv.people) {
      if (p.victim) { assert.deepEqual(p.clues, []); continue; }
      assert.ok(p.clues.length >= 1 && p.clues.length <= (dims(lv).rows === dims(lv).cols ? 2 : 3), `${L} : ${p.id}`);
      assert.deepEqual(ev.people[p.id].clues, p.clues.map(() => p.id !== liar), `${L} : ${p.id}`);
      for (const c of p.clues) {
        if (c.t === 'with' || c.t === 'besidePerson') assert.notEqual(c.who, lv.people.find(q => q.victim).id);
        if (c.t === 'dir') assert.ok(!c.of || c.of.who !== lv.people.find(q => q.victim).id, `${L} : direction visant la victime`);
        // menteur compris : une affirmation fausse reste une phrase lisible
        assert.ok(!isAwkwardClue(c), `${L} : indice peu lisible ${JSON.stringify(c)}`);
      }
    }
    if (dims(lv).cols <= 9) assert.deepEqual(validateLevel(lv).errors, [], L);
    if (seed === 1 && difficulty === 2 && dims(level).rows < 8) assert.deepEqual(generateClues(level, sol, { difficulty, seed, liar: true }), g, `${L} : déterministe`);
    // sans la variante, la solution n'en est pas une (les indices du menteur y sont faux)
    assert.equal(evaluate(withClues(level, g), sol).ok, false, `${L} : sans menteur`);
    ok++;
  }
  // « null si impossible » est permis : cela arrive sur le 4×9 (trois suspects seulement), où rien ne permet de
  // situer la victime sans indice qui la vise (vérifié ci-dessus)
  console.log(`    (${ok}/${total} générations avec menteur réussies)`);
  assert.ok(ok >= total - 6, `seulement ${ok}/${total}`);
  assert.ok(liars.size >= 8, 'menteurs variés');
});
test('explain sur un niveau à menteur : seulement wrong, reveal, done', () => {
  const lv0 = LEVELS.find(l => l.id === 'librairie');
  const lv = prepare(withClues(lv0, generateClues(lv0, lv0.solution, { difficulty: 2, seed: 3, liar: true }), { twist: { liar: true } }));
  const sol = solPl(lv);
  const pl = {};
  for (let k = 0; k < lv.people.length; k++) {
    const e = explain(lv, pl);
    assert.equal(e.kind, 'reveal');
    assert.ok(/menteur/.test(e.html), e.html);
    assert.ok(sameCell(e.cell, sol[e.person]));
    pl[e.person] = sol[e.person];
  }
  assert.equal(explain(lv, pl).kind, 'done');
  const p = lv.people[0];
  const other = sol[lv.people[1].id];
  const w = explain(lv, { [p.id]: [sol[p.id][0], other[1]] });
  assert.equal(w.kind, 'wrong');
  assert.ok(!w.html.includes('indice'), w.html);
});

console.log('Variante : arme du crime');
test('weaponOf : zéro, un, plusieurs objets voisins ; objet porté et autre pièce exclus', () => {
  const W5 = prepare(seesBase({ twist: { weapon: true } }));
  const others = { B: [0, 0], C: [1, 1], D: [2, 3] }; // dans le Salon
  const at = (a, v = [4, 3]) => ({ ...others, A: a, V: v });
  assert.equal(murdererOf(W5, at([3, 3])), 'A');
  assert.equal(weaponOf(W5, at([3, 3])), 5, 'la chaise seulement (au nord : autre pièce)');
  assert.equal(weaponOf(W5, at([4, 3], [3, 4])), 2, 'le tonneau de la Cuisine');
  assert.equal(weaponOf(W5, at([3, 1])), null, 'chaise et banc : deux objets');
  assert.equal(weaponOf(W5, at([3, 0])), 6, 'le banc compte ; le tonneau du Salon (autre pièce) non');
  assert.equal(weaponOf(W5, at([4, 1])), null, 'sur le banc : son autre case ne compte pas');
  assert.equal(weaponOf(W5, at([3, 2])), null, 'sur la chaise, sans objet voisin');
  assert.equal(weaponOf(W5, { ...others, A: [3, 3] }), null, 'disposition incomplète');
  assert.equal(weaponOf(W5, { B: [0, 0], C: [1, 1], D: [3, 1], A: [3, 3], V: [4, 3] }), null, 'meurtrier non identifié');
  // objet multi-cases touché par deux côtés (pièces superposées) : compté une fois
  const ov = prepare(seesBase({ objects: [{ type: 'chair', r: 3, c: 0 }, { type: 'rug', r: 3, c: 0, w: 2, h: 2 }] }));
  assert.equal(weaponOf(ov, at([3, 0], [4, 3])), 1);
  assert.equal(weaponOf(W5, at([3, 3])), weaponOf(prepare(seesBase()), at([3, 3])), 'indépendant de la variante');
});

console.log('Génération en difficulté 1');
test('generateClues difficulté 1 : indices simples (au plus un with/sameRow/sameCol, au plus une négation)', () => {
  const simple = clues => {
    const all = Object.values(clues).flat();
    return all.every(c => ['room', 'on', 'beside', 'alone', 'with', 'sameRow', 'sameCol'].includes(c.t))
      && all.filter(c => ['with', 'sameRow', 'sameCol'].includes(c.t)).length <= 1
      && all.filter(c => c.not).length <= 1;
  };
  let kept = 0, total = 0;
  for (const lvl of CLASSIC) {
    // L'exigence « que des indices simples » vaut pour les petits plans conçus comme faciles ; un plan
    // moyen de même taille peut ne pas avoir de solution unique avec ces seuls indices.
    const small = lvl.difficulty === 1 && dims(lvl).rows * dims(lvl).cols <= 45;
    for (const seed of [1, 2, 3, 'abc']) {
      const a = generateClues(lvl, lvl.solution, { difficulty: 1, seed });
      checkGenerated(lvl, lvl.solution, a, `${lvl.id} s${seed}`);
      if (small) { total++; if (simple(a)) kept++; }
    }
  }
  assert.equal(kept, total, `${kept}/${total} générations simples sur les petits plans faciles`);
  let n = 0, s = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { level, sol } = randomLevel(6, 600 + seed);
    const a = generateClues(level, sol, { difficulty: 1, seed });
    if (!a) continue;
    checkGenerated(level, sol, a, `6×6 s${seed}`);
    n++; if (simple(a)) s++;
  }
  // plans aléatoires (pièces et objets tirés au hasard) : l'unicité y exige souvent d'autres types,
  // le repli est alors permis ; on le signale seulement
  console.log(`    (6×6 aléatoires : ${s}/${n} générations limitées aux indices simples)`);
});


/* ------------------------------------------------------------------ */
/* Indices plus clairs : directions en lignes / colonnes, indices peu  */
/* lisibles écartés, « passer à une autre piste »                       */
/* ------------------------------------------------------------------ */

console.log('Indices plus clairs');
test('directions : au-dessus / en dessous / à gauche / à droite, sans écart exact', () => {
  // L : Agathe (f), Bruno (m), Chloé (f), Denis (m), Victor (victime) ; Atelier, Grenier, Terrasse ;
  // objets : canapé (unique), arbre (unique), tonneau (unique), deux chaises
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'W', of: { who: 'B' } }), 'Elle était dans une colonne <b>à gauche</b> de celle de <b>Bruno</b>.');
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'E', of: { who: 'B' } }), 'Elle était dans une colonne <b>à droite</b> de celle de <b>Bruno</b>.');
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'N', of: { who: 'B' } }), 'Elle était sur une ligne <b>au-dessus</b> de celle de <b>Bruno</b>.');
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'S', of: { who: 'B' } }), 'Elle était sur une ligne <b>en dessous</b> de celle de <b>Bruno</b>.');
  assert.equal(T(L, 'B', { t: 'dir', dir: 'W', of: { who: 'A' } }), "Il était dans une colonne à gauche de celle d'Agathe.");
  // objet unique : article défini, contraction « du », élision « de l' »
  assert.equal(T(L, 'B', { t: 'dir', dir: 'E', of: { obj: 'barrel' } }), 'Il était dans une colonne à droite de celle du tonneau.');
  assert.equal(T(L, 'B', { t: 'dir', dir: 'N', of: { obj: 'tree' } }), "Il était sur une ligne au-dessus de celle de l'arbre.");
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'S', of: { obj: 'sofa' } }), 'Elle était sur une ligne <b>en dessous</b> de celle du <b>canapé</b>.');
  // objet multiple : article indéfini
  assert.equal(T(L, 'B', { t: 'dir', dir: 'W', of: { obj: 'chair' } }), "Il était dans une colonne à gauche de celle d'une chaise.");
  // quelqu'un sur un objet
  assert.equal(T(L, 'A', { t: 'dir', dir: 'E', of: { on: 'sofa' } }), "Elle était dans une colonne à droite de celle de quelqu'un se trouvant sur le canapé.");
  assert.equal(T(L, 'A', { t: 'dir', dir: 'N', of: { on: 'chair' } }), "Elle était sur une ligne au-dessus de celle de quelqu'un se trouvant sur une chaise.");
  const hm = prepare(base({ objects: [{ type: 'hammock', r: 0, c: 0 }, { type: 'bench', r: 4, c: 2, w: 2 }, { type: 'bench', r: 2, c: 2, w: 2 }] }));
  assert.equal(T(hm, 'B', { t: 'dir', dir: 'S', of: { on: 'hammock' } }), "Il était sur une ligne en dessous de celle de quelqu'un se trouvant dans le hamac.");
  assert.equal(T(hm, 'B', { t: 'dir', dir: 'W', of: { obj: 'bench' } }), "Il était dans une colonne à gauche de celle d'un banc.");
  // plus aucun point cardinal ni « plus … que »
  for (const d of ['N', 'S', 'E', 'W']) for (const of of [{ who: 'B' }, { obj: 'tree' }, { obj: 'chair' }, { on: 'chair' }]) for (const exact of [undefined, 1, 2]) for (const not of [false, true]) {
    const c = { t: 'dir', dir: d, of, ...(exact ? { exact } : {}), ...(not ? { not } : {}) };
    const h = T(L, 'A', c);
    assert.ok(!/nord|sud|est\b|ouest|plus |Aucun|Personne/.test(h), h);
    assert.ok(/^Elle (était|n'était pas) /.test(h), h);
  }
});
test('directions : écart exact, accords singulier / pluriel', () => {
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'W', of: { who: 'B' }, exact: 2 }), 'Elle était exactement <b>2 colonnes à gauche</b> de <b>Bruno</b>.');
  assert.equal(T(L, 'A', { t: 'dir', dir: 'N', of: { who: 'B' }, exact: 1 }), 'Elle était exactement 1 ligne au-dessus de Bruno.');
  assert.equal(T(L, 'A', { t: 'dir', dir: 'N', of: { who: 'B' }, exact: 3 }), 'Elle était exactement 3 lignes au-dessus de Bruno.');
  assert.equal(T(L, 'B', { t: 'dir', dir: 'E', of: { who: 'A' }, exact: 1 }), "Il était exactement 1 colonne à droite d'Agathe.");
  assert.equal(T(L, 'B', { t: 'dir', dir: 'S', of: { who: 'C' }, exact: 4 }), 'Il était exactement 4 lignes en dessous de Chloé.');
  assert.equal(T(L, 'B', { t: 'dir', dir: 'W', of: { obj: 'barrel' }, exact: 2 }), 'Il était exactement 2 colonnes à gauche du tonneau.');
  assert.equal(T(L, 'B', { t: 'dir', dir: 'S', of: { obj: 'tree' }, exact: 1 }), "Il était exactement 1 ligne en dessous de l'arbre.");
  assert.equal(T(L, 'B', { t: 'dir', dir: 'E', of: { obj: 'chair' }, exact: 3 }), "Il était exactement 3 colonnes à droite d'une chaise.");
  assert.equal(T(L, 'A', { t: 'dir', dir: 'W', of: { on: 'sofa' }, exact: 2 }), "Elle était exactement 2 colonnes à gauche de quelqu'un se trouvant sur le canapé.");
  assert.equal(T(L, 'A', { t: 'dir', dir: 'N', of: { on: 'chair' }, exact: 1 }), "Elle était exactement 1 ligne au-dessus de quelqu'un se trouvant sur une chaise.");
  const shelf = prepare(base({ objects: [{ type: 'shelf', r: 0, c: 4 }, { type: 'counter', r: 2, c: 4 }] }));
  assert.equal(T(shelf, 'A', { t: 'dir', dir: 'W', of: { obj: 'shelf' } }), "Elle était dans une colonne à gauche de celle de l'étagère.");
  assert.equal(T(shelf, 'A', { t: 'dir', dir: 'W', of: { obj: 'counter' }, exact: 2 }), 'Elle était exactement 2 colonnes à gauche du comptoir.');
  assert.equal(T(shelf, 'A', { t: 'dir', dir: 'W', of: { obj: 'counter' } }), 'Elle était dans une colonne à gauche de celle du comptoir.');
});
test('directions : négations simples et régulières (cible définie, indéfinie, personne, quelqu’un sur)', () => {
  assert.equal(clueHTML(L, P('A'), { t: 'dir', dir: 'W', of: { who: 'B' }, not: true }), "Elle n'était <b>pas</b> dans une colonne <b>à gauche</b> de celle de <b>Bruno</b>.");
  assert.equal(T(L, 'B', { t: 'dir', dir: 'N', of: { who: 'A' }, not: true }), "Il n'était pas sur une ligne au-dessus de celle d'Agathe.");
  assert.equal(T(L, 'B', { t: 'dir', dir: 'E', of: { obj: 'barrel' }, not: true }), "Il n'était pas dans une colonne à droite de celle du tonneau.");
  // cible indéfinie : « de celle d'une chaise » (au sens : d'aucune chaise)
  assert.equal(T(L, 'A', { t: 'dir', dir: 'S', of: { obj: 'chair' }, not: true }), "Elle n'était pas sur une ligne en dessous de celle d'une chaise.");
  assert.equal(T(L, 'A', { t: 'dir', dir: 'W', of: { on: 'chair' }, not: true }), "Elle n'était pas dans une colonne à gauche de celle de quelqu'un se trouvant sur une chaise.");
  assert.equal(clueHTML(L, P('B'), { t: 'dir', dir: 'E', of: { who: 'A' }, exact: 2, not: true }), "Il n'était <b>pas</b> exactement <b>2 colonnes à droite</b> d'<b>Agathe</b>.");
  assert.equal(T(L, 'B', { t: 'dir', dir: 'S', of: { obj: 'chair' }, exact: 1, not: true }), "Il n'était pas exactement 1 ligne en dessous d'une chaise.");
  // la sémantique ne change pas : « pas à gauche d'une chaise » = à gauche d'aucune chaise
  const pl = { A: [0, 3], B: [1, 0], C: [2, 1], D: [3, 4], V: [4, 2] };
  // chaises en colonnes 2 et 4 : en colonne 3, A est à gauche de celle de la colonne 4 (négation fausse) ;
  // en colonne 4, elle n'est à gauche d'aucune (négation vraie)
  assert.equal(chk(pl, 'A', { t: 'dir', dir: 'W', of: { obj: 'chair' }, not: true }), false);
  assert.equal(chk({ ...pl, A: [0, 4] }, 'A', { t: 'dir', dir: 'W', of: { obj: 'chair' }, not: true }), true);
  assert.equal(chk({ ...pl, A: [0, 1] }, 'A', { t: 'dir', dir: 'W', of: { obj: 'chair' }, not: true }), false);
});
test('pièces « ouvertes » : sur la Piste, la Banquise, la Scène, la Pelouse, la Glace, le Quai, le Toit…', () => {
  const names = ['Piste', 'Banquise', 'Scène', 'Pelouse', 'Glace', 'Quai', 'Toit', 'Place', 'Parvis', 'Digue', 'Terrasse', 'Pont', 'Plage', 'Ponton'];
  const lv = prepare(base({
    rooms: names.map((name, i) => ({ key: 'abcdefghijklmn'[i], name, floor: 'wood' })),
    roomMap: ['abcde', 'fghij', 'klmnn', 'aaaaa', 'aaaaa'],
    objects: [],
  }));
  const got = names.map((_, i) => strip(clueHTML(lv, lv.people[1], { t: 'room', room: 'abcdefghijklmn'[i] })));
  assert.deepEqual(got, ['Il était sur la Piste.', 'Il était sur la Banquise.', 'Il était sur la Scène.', 'Il était sur la Pelouse.',
    'Il était sur la Glace.', 'Il était sur le Quai.', 'Il était sur le Toit.', 'Il était sur la Place.', 'Il était sur le Parvis.',
    'Il était sur la Digue.', 'Il était sur la Terrasse.', 'Il était sur le Pont.', 'Il était sur la Plage.', 'Il était sur le Ponton.']);
  assert.equal(strip(clueHTML(lv, lv.people[0], { t: 'room', room: 'b', not: true })), "Elle n'était pas sur la Banquise.");
  assert.equal(clueHTML(lv, lv.people[0], { t: 'room', room: 'a' }), 'Elle était sur la <b>Piste</b>.');
  // niveaux officiels : plus de repli « dans la pièce … » sauf la Radio de la station (« dans la Radio » sonnerait faux)
  const fallback = [];
  for (const raw of LEVELS) {
    const L2 = prepare(raw);
    for (const rm of raw.rooms) if (/dans la pièce/.test(clueHTML(L2, L2.people[0], { t: 'room', room: rm.key }))) fallback.push(`${raw.id}:${rm.name}`);
  }
  assert.deepEqual(fallback.filter(x => !x.startsWith('station:Radio')), []);
  const st = prepare(LEVELS.find(l => l.id === 'station')), ch = prepare(LEVELS.find(l => l.id === 'chapiteau'));
  assert.equal(strip(clueHTML(st, st.people.find(p => p.id === 'M'), { t: 'room', room: 'f', not: true })), "Il n'était pas sur la Banquise.");
  assert.equal(strip(clueHTML(ch, ch.people[0], { t: 'room', room: 'a' })), 'Il était sur la Piste.');
});
test('CLUE_TYPES : entrée « dir » sans points cardinaux, libellés d’options pour l’éditeur', () => {
  const d = CLUE_TYPES.find(c => c.t === 'dir');
  assert.ok(d && !/nord|sud|est\b|ouest/i.test(d.label + (d.help || '')), d && d.label);
  assert.deepEqual(d.fields, ['dir', 'of', 'exact']);
  assert.deepEqual(Object.fromEntries(d.options.dir), { N: 'au-dessus', S: 'en dessous', W: 'à gauche', E: 'à droite' });
});
test('isAwkwardClue : négations de dir, sameRow, sameCol, sees seulement', () => {
  for (const c of [
    { t: 'dir', dir: 'N', of: { who: 'B' }, not: true }, { t: 'dir', dir: 'E', of: { obj: 'tree' }, exact: 2, not: true },
    { t: 'dir', dir: 'W', of: { on: 'chair' }, not: true }, { t: 'sameRow', obj: 'tree', not: true },
    { t: 'sameCol', obj: 'chair', not: true }, { t: 'sees', obj: 'piano', not: true },
  ]) assert.equal(isAwkwardClue(c), true, JSON.stringify(c));
  for (const c of [
    { t: 'dir', dir: 'N', of: { who: 'B' } }, { t: 'dir', dir: 'E', of: { obj: 'tree' }, exact: 2 }, { t: 'sameRow', obj: 'tree' },
    { t: 'sameCol', obj: 'chair' }, { t: 'sees', obj: 'piano' }, { t: 'sameRow', obj: 'tree', not: false },
    { t: 'room', room: 'a', not: true }, { t: 'on', obj: 'chair', not: true }, { t: 'beside', obj: 'tree', not: true },
    { t: 'besidePerson', who: 'B', not: true }, { t: 'with', who: 'B', not: true }, { t: 'alone', not: true }, { t: 'alone' },
  ]) assert.equal(isAwkwardClue(c), false, JSON.stringify(c));
  for (const x of [null, undefined, 0, 'dir', {}, []]) assert.equal(isAwkwardClue(x), false);
});
test('validateLevel : avertissement (pas d’erreur) pour chaque indice peu lisible', () => {
  const awk = [
    { t: 'dir', dir: 'N', of: { who: 'A' }, not: true }, { t: 'sameRow', obj: 'tree', not: true },
    { t: 'sameCol', obj: 'chair', not: true }, { t: 'sees', obj: 'barrel', not: true },
  ];
  const lv = base({ people: base().people.map(p => (p.id === 'B' ? { ...p, clues: awk.slice(0, 2) } : p.id === 'C' ? { ...p, clues: awk.slice(2) } : p)) });
  const { errors, warnings } = validateLevel(lv);
  assert.deepEqual(errors, []);
  const w = warnings.filter(x => /peu lisible/.test(x));
  assert.equal(w.length, 4, warnings.join(' | '));
  assert.ok(w[0].startsWith('Bruno, indice 1') && w[2].startsWith('Chloé, indice 1'), w.join(' | '));
  assert.ok(w.every(x => /préférez une affirmation/.test(x)));
  // affirmations et négations simples : aucun avertissement
  const ok = base({ people: base().people.map(p => (p.id === 'B' ? { ...p, clues: [{ t: 'dir', dir: 'N', of: { who: 'A' } }, { t: 'room', room: 'a', not: true }] } : p)) });
  assert.ok(!validateLevel(ok).warnings.some(x => /peu lisible/.test(x)));
});
test('niveaux officiels : aucun indice peu lisible, aucun avertissement, contraintes de lisibilité des 8 niveaux retouchés', () => {
  let awkward = 0;
  for (const lv of LEVELS) {
    for (const p of lv.people) awkward += p.clues.filter(isAwkwardClue).length;
    const { errors, warnings } = validateLevel(lv);
    assert.deepEqual(errors, [], lv.id); assert.deepEqual(warnings, [], lv.id);
  }
  assert.equal(awkward, 0);
  for (const id of ['vignoble', 'chapiteau', 'observatoire', 'musee', 'station', 'opera', 'manoir', 'grand-hotel']) {
    const lv = LEVELS.find(l => l.id === id);
    const victim = lv.people.find(p => p.victim).id;
    const all = lv.people.flatMap(p => p.clues);
    const counts = lv.people.filter(p => !p.victim).map(p => p.clues.length);
    assert.ok(counts.every(k => k >= 1 && k <= 3) && counts.filter(k => k === 3).length <= 1, `${id} : ${counts}`);
    assert.ok(all.filter(c => c.not).length <= 2, `${id} : trop de négations`);
    assert.ok(all.filter(c => c.t === 'dir').length <= 3, `${id} : trop de directions`);
    assert.ok(!all.some(c => c.who === victim || (c.of && c.of.who === victim)), `${id} : indice visant la victime`);
    assert.ok(new Set(all.map(c => c.t)).size >= 5, `${id} : types peu variés`);
    assert.equal(solve(lv, { max: 2 }).length, 1, id);
  }
});
test('generateClues : jamais d’indice peu lisible ni visant la victime (graines, tailles, difficultés, menteur)', () => {
  let n = 0, nl = 0;
  const check = (level, sol, g, label, liar) => {
    if (!g) return;
    const victim = level.people.find(p => p.victim).id;
    for (const [id, cs] of Object.entries(g)) for (const c of cs) {
      assert.ok(!isAwkwardClue(c), `${label} : ${id} ${JSON.stringify(c)}`);
      assert.ok(!((c.t === 'with' || c.t === 'besidePerson') && c.who === victim), `${label} : ${id} vise la victime`);
      assert.ok(!(c.t === 'dir' && c.of && c.of.who === victim), `${label} : ${id} direction vers la victime`);
    }
    if (liar) nl++; else n++;
  };
  for (const N of [5, 6, 7, 8]) for (const seed of [11, 12, 13]) {
    const { level, sol } = randomLevel(N, N * 313 + seed);
    for (const difficulty of [1, 2, 3]) {
      check(level, sol, generateClues(level, sol, { difficulty, seed }), `${N}×${N} d${difficulty} s${seed}`, false);
      if (N <= 7 && seed !== 13) check(level, sol, generateClues(level, sol, { difficulty, seed, liar: true }), `${N}×${N} d${difficulty} s${seed} menteur`, true);
    }
  }
  for (const [H, W] of [[4, 7], [7, 4], [5, 9]]) for (const difficulty of [1, 2, 3]) {
    const { level, sol } = randomRect(H, W, H * 71 + W * 5 + difficulty);
    check(level, sol, generateClues(level, sol, { difficulty, seed: 1 }), `${H}×${W} d${difficulty}`, false);
  }
  for (const lv of LEVELS) for (const difficulty of [1, 2, 3]) {
    check(lv, lv.solution, generateClues(lv, lv.solution, { difficulty, seed: 'clair' }), `${lv.id} d${difficulty}`, false);
    if (difficulty === 2 && dims(lv).rows <= 7) check(lv, lv.solution, generateClues(lv, lv.solution, { difficulty, seed: 'clair', liar: true }), `${lv.id} menteur`, true);
  }
  assert.ok(n >= 60 && nl >= 25, `${n} générations, ${nl} avec menteur`);
  console.log(`    (${n} générations classiques et ${nl} avec menteur contrôlées)`);
});
test('generateClues : rectangles où la victime peut être située, toujours une génération', () => {
  let found = 0;
  for (let seed = 1; found < 5 && seed < 60; seed++) {
    const [H, W] = [[4, 8], [6, 9], [9, 5], [7, 9]][seed % 4];
    const { level, sol } = randomRect(H, W, 9000 + seed);
    if (!pinnable(level, sol)) continue;
    found++;
    for (const difficulty of [1, 3]) checkGenerated(level, sol, generateClues(level, sol, { difficulty, seed }), `${H}×${W} n°${seed} d${difficulty}`);
  }
  assert.ok(found >= 3, `${found} plans possibles trouvés`);
});
test('explain({ skip }) : ne repropose pas un personnage ignoré tant qu’un autre est disponible', () => {
  for (const raw of LEVELS.filter(l => !l.twist)) {
    const lv = prepare(raw), sol = solPl(lv);
    const e0 = explain(lv, {});
    assert.deepEqual(explain(lv, {}, { skip: [] }), e0, `${raw.id} : skip vide = sans skip`);
    assert.deepEqual(explain(lv, {}, {}), e0);
    const e1 = explain(lv, {}, { skip: [e0.person] });
    assert.notEqual(e1.person, e0.person, `${raw.id} : ${e0.person} reproposé`);
    assert.ok(['forced', 'narrow', 'reveal'].includes(e1.kind), raw.id);
    if (e1.kind === 'narrow') assert.ok(e1.cells.some(c => sameCell(c, sol[e1.person])), raw.id);
    else assert.ok(sameCell(e1.cell, sol[e1.person]), `${raw.id} : ${e1.kind} ${e1.cell}`);
    // tous ignorés sauf un : c'est lui qui est proposé
    const ids = lv.people.map(p => p.id);
    const last = ids[ids.length - 1];
    assert.equal(explain(lv, {}, { skip: ids.slice(0, -1) }).person, last, raw.id);
    // tous ignorés : ils sont de nouveau proposés (même réponse que sans skip, sans préférence)
    assert.deepEqual(explain(lv, {}, { skip: ids }), e0, `${raw.id} : tous ignorés`);
    // prefer n'est prioritaire que hors skip
    const pr = ids.find(id => id !== e0.person);
    const ep = explain(lv, {}, { prefer: pr, skip: [pr] });
    assert.notEqual(ep.person, pr, `${raw.id} : prefer ignoré par skip`);
  }
});
test('explain({ skip }) : parcours complets en passant des pistes, garanties conservées', () => {
  for (const raw of LEVELS.filter(l => !l.twist)) {
    const lv = prepare(raw), sol = solPl(lv);
    const rnd = lcg(raw.id.length * 977);
    const pl = {};
    const skip = [];
    for (let step = 0; step < 3 * lv.people.length + 3; step++) {
      const unplaced = lv.people.filter(p => !pl[p.id]).map(p => p.id);
      const e = explain(lv, pl, { skip });
      if (e.kind === 'done') { assert.equal(unplaced.length, 0); break; }
      assert.ok(unplaced.includes(e.person), `${raw.id} : ${e.person}`);
      const others = unplaced.filter(id => !skip.includes(id));
      if (others.length) assert.ok(!skip.includes(e.person), `${raw.id} : ${e.person} ignoré mais proposé (${others})`);
      if (e.kind === 'narrow') assert.ok(e.cells.some(c => sameCell(c, sol[e.person])), raw.id);
      else assert.ok(sameCell(e.cell, sol[e.person]), `${raw.id} : ${e.kind} ${e.person}`);
      if (rnd() < 0.4 && !skip.includes(e.person)) { skip.push(e.person); continue; } // « autre piste »
      pl[e.person] = sol[e.person];
      skip.length = 0;
    }
    assert.equal(Object.keys(pl).length, lv.people.length, `${raw.id} : parcours incomplet`);
  }
});
test('explain({ skip }) : seul restant, wrong et done non concernés, menteur', () => {
  const raw = LEVELS.find(l => l.id === 'librairie');
  const lv = prepare(raw), sol = solPl(lv);
  const ids = lv.people.map(p => p.id);
  // tout le monde posé sauf X, ignoré : X est proposé quand même
  const X = ids[2];
  const pl = Object.fromEntries(ids.filter(id => id !== X).map(id => [id, sol[id]]));
  const e = explain(lv, pl, { skip: [X] });
  assert.equal(e.person, X); assert.ok(sameCell(e.cell, sol[X]));
  // un personnage mal placé reste signalé, même ignoré
  const bad = { ...pl, [ids[0]]: sol[X] };
  const w = explain(lv, bad, { skip: [ids[0]] });
  assert.equal(w.kind, 'wrong'); assert.deepEqual(w, explain(lv, bad));
  // done
  assert.equal(explain(lv, sol, { skip: ids }).kind, 'done');
  // id inconnu ignoré
  assert.deepEqual(explain(lv, {}, { skip: ['?', 42] }), explain(lv, {}));
  // menteur : reveal hors skip
  const lr = LEVELS.find(l => l.twist && l.twist.liar);
  const L2 = prepare(lr), s2 = solPl(L2);
  const r0 = explain(L2, {});
  const r1 = explain(L2, {}, { skip: [r0.person] });
  assert.equal(r1.kind, 'reveal'); assert.notEqual(r1.person, r0.person); assert.ok(sameCell(r1.cell, s2[r1.person]));
});

console.log(`\n${passed} réussi(s), ${failedCount} échoué(s).`);
process.exit(failedCount ? 1 : 0);
