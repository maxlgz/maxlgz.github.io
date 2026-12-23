// Alibi — visuels « Cartoon franc ». Point d'entrée unique : le jeu et l'éditeur importent d'ici.
import { objectSVG as baseObject, OBJECT_TYPES as BASE_TYPES } from './art-objects.js';
import { objectSVG as objectA, OBJECT_TYPES as TYPES_A } from './art-objects-a.js';
import { objectSVG as objectB, OBJECT_TYPES as TYPES_B } from './art-objects-b.js';
import { objectSVG as objectC, OBJECT_TYPES as TYPES_C } from './art-objects-c.js';

export { floorCSS, floorColor } from './art-floors.js';
export { avatarSVG, LOOK_OPTIONS } from './art-people.js';

// Les objets sont répartis en lots : le socle d'origine, « voyage » (a), « lieux et aventures » (b)
// et « fête, secours, mine, cinéma, couture » (c).
const LOT_A = new Set(TYPES_A);
const LOT_B = new Set(TYPES_B);
const LOT_C = new Set(TYPES_C);

export const OBJECT_TYPES = [...BASE_TYPES, ...TYPES_A, ...TYPES_B, ...TYPES_C];

export function objectSVG(type, opts) {
  if (LOT_A.has(type)) return objectA(type, opts);
  if (LOT_B.has(type)) return objectB(type, opts);
  if (LOT_C.has(type)) return objectC(type, opts);
  return baseObject(type, opts);
}
