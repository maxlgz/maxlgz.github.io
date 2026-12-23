#!/usr/bin/env node
// Petit serveur statique sans dépendance, qui imite GitHub Pages (cache de 10 min, ETag, 304).
// Usage : node alibi/tools/serve.mjs [port] [racine]   (défauts : 8911, la racine du dépôt)
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

export function createStaticServer(root = REPO_ROOT) {
  const base = resolve(root);
  return http.createServer(async (req, res) => {
    const send = (code, headers = {}, body = '') => { res.writeHead(code, headers); res.end(req.method === 'HEAD' ? undefined : body); };
    const notFound = () => send(404, { 'Content-Type': 'text/plain; charset=utf-8' }, '404');
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405);
      const raw = req.url.split('?')[0].split('#')[0];
      const path = decodeURIComponent(raw);
      let file = join(base, path);
      if (file !== base && !file.startsWith(base + sep)) return send(403);
      let info = await stat(file);
      if (info.isDirectory()) {
        if (!raw.endsWith('/')) return send(301, { Location: `${raw}/` });
        file = join(file, 'index.html');
        info = await stat(file);
      }
      const body = await readFile(file);
      const headers = {
        'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'max-age=600',
        ETag: `"${createHash('sha1').update(body).digest('hex')}"`,
      };
      if (req.headers['if-none-match'] === headers.ETag) return send(304, headers);
      return send(200, { ...headers, 'Content-Length': body.length }, body);
    } catch {
      return notFound();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.argv[2]) || 8911;
  const root = process.argv[3] ? resolve(process.argv[3]) : REPO_ROOT;
  createStaticServer(root).listen(port, () => console.log(`http://localhost:${port}/  (racine : ${root})`));
}
