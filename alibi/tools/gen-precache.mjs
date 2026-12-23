#!/usr/bin/env node
// Liste des fichiers du jeu à garder sur l'appareil pour jouer hors ligne : alibi/precache.json,
// une empreinte courte par fichier. À relancer après chaque modification du jeu, avant de publier.
//   node alibi/tools/gen-precache.mjs                écrit la liste
//   node alibi/tools/gen-precache.mjs --check        échoue si la liste n'est plus à jour (fait aussi par verify.mjs)
//   … <dossier>                                      travaille sur une autre copie du jeu (essais)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIST = 'precache.json';
// Tout le reste du dossier fait partie du jeu : un nouveau fichier est pris sans rien déclarer.
const SKIP = new Set(['tools', 'n8n', 'sw.js', LIST]); // sw.js : gardé par le navigateur lui-même
const SKIP_FILE = /^\.|\.(md|txt)$|~$/;

/** Chemin (relatif au jeu) -> empreinte. La page d'accueil est rangée sous « ./ », son adresse habituelle. */
export function listFiles(root = GAME_DIR) {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const name = dir + entry.name;
      if (SKIP.has(name) || SKIP_FILE.test(entry.name)) continue;
      if (entry.isDirectory()) walk(`${name}/`);
      else found.push(name);
    }
  };
  walk('');
  return Object.fromEntries(found.sort().map((name) => [
    name === 'index.html' ? './' : name,
    createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex').slice(0, 12), // même calcul dans sw.js
  ]));
}
export function writePrecache(root = GAME_DIR) {
  const files = listFiles(root);
  const text = `${JSON.stringify({ files }, null, 1)}\n`;
  fs.writeFileSync(path.join(root, LIST), text);
  return files;
}
/** Écarts entre la liste et les fichiers ; vide si tout est à jour. */
export function precacheProblems(root = GAME_DIR) {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(path.join(root, LIST), 'utf8')).files; } catch { saved = null; }
  if (!saved || typeof saved !== 'object') return [`${LIST} absent ou illisible`];
  const now = listFiles(root);
  return [...new Set([...Object.keys(now), ...Object.keys(saved)])].sort().filter((f) => now[f] !== saved[f])
    .map((f) => `${f} : ${!saved[f] ? 'manque dans la liste' : !now[f] ? 'n’existe plus' : 'a changé'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const root = path.resolve(args.find((a) => !a.startsWith('--')) || GAME_DIR);
  if (args.includes('--check')) {
    const problems = precacheProblems(root);
    console.log(problems.length
      ? `✗ ${LIST} n’est plus à jour :\n  ${problems.join('\n  ')}\n  → node alibi/tools/gen-precache.mjs`
      : `✓ ${LIST} à jour (${Object.keys(listFiles(root)).length} fichiers).`);
    process.exit(problems.length ? 1 : 0);
  }
  const files = Object.keys(writePrecache(root));
  const size = files.reduce((n, f) => n + fs.statSync(path.join(root, f === './' ? 'index.html' : f)).size, 0);
  console.log(`${LIST} : ${files.length} fichiers, ${(size / 1024 / 1024).toFixed(1)} Mo.`);
}
