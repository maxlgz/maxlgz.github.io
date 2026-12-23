// Alibi — visuels « Cartoon franc ». Point d'entrée unique : le jeu et l'éditeur importent d'ici.
import { objectSVG as baseObject, OBJECT_TYPES as BASE_TYPES } from './art-objects.js';
import { objectSVG as objectA, OBJECT_TYPES as TYPES_A } from './art-objects-a.js';
import { objectSVG as objectB, OBJECT_TYPES as TYPES_B } from './art-objects-b.js';
import { objectSVG as objectC, OBJECT_TYPES as TYPES_C } from './art-objects-c.js';
import { objectSVG as animal, OBJECT_TYPES as TYPES_ANIMALS } from './art-animals.js';
import { objectSVG as animal2, OBJECT_TYPES as TYPES_ANIMALS_2 } from './art-animals-2.js';

export { floorCSS, floorColor } from './art-floors.js';
export { avatarSVG, LOOK_OPTIONS } from './art-people.js';

// Les objets sont répartis en lots : le socle d'origine, « voyage » (a), « lieux et aventures » (b),
// « fête, secours, mine, cinéma, couture » (c) et les animaux (deux séries) avec leurs accessoires.
const LOT_A = new Set(TYPES_A);
const LOT_B = new Set(TYPES_B);
const LOT_C = new Set(TYPES_C);
const LOT_ANIMALS = new Set(TYPES_ANIMALS);
const LOT_ANIMALS_2 = new Set(TYPES_ANIMALS_2);

export const OBJECT_TYPES = [...BASE_TYPES, ...TYPES_A, ...TYPES_B, ...TYPES_C, ...TYPES_ANIMALS, ...TYPES_ANIMALS_2];

export function objectSVG(type, opts) {
  if (LOT_A.has(type)) return objectA(type, opts);
  if (LOT_B.has(type)) return objectB(type, opts);
  if (LOT_C.has(type)) return objectC(type, opts);
  if (LOT_ANIMALS.has(type)) return animal(type, opts);
  if (LOT_ANIMALS_2.has(type)) return animal2(type, opts);
  return baseObject(type, opts);
}
