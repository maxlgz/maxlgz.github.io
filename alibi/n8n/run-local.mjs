// Émulateur local des workflows n8n : lit les JSON générés et les exécute nœud par nœud, avec le code
// des nœuds Code dans un contexte appauvri (ni require, ni process, ni fetch, ni crypto, ni Buffer, ni TextEncoder).
//
//   node run-local.mjs --memory --port 8787      sans base : tout est perdu à l'arrêt
//   NOCODB_TOKEN=… node run-local.mjs            sur la vraie base (ajouter NODE_USE_ENV_PROXY=1 derrière un proxy)
//
// Le jeu l'appelle à http://127.0.0.1:8787/webhook/alibi-api. Les origines http://localhost:* sont admises.
import { randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { FakeNocodb } from './fake-nocodb.mjs';

const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))); // comme n8n : seules des données JSON circulent
// n8n échoue sur un objet sans prototype rendu par un nœud Code (constaté sur la version 1.97.1) : l'émulateur aussi.
function refuseBareObjects(v) {
  if (v === null || typeof v !== 'object') return;
  if (Object.getPrototypeOf(v) === null) throw new Error('un nœud Code a rendu un objet sans prototype');
  Object.values(v).forEach(refuseBareObjects);
}
export const loadWorkflow = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));

/** Requête HTTP réelle ; une panne réseau devient un élément « error », comme avec onError: continueRegularOutput. */
async function realFetch({ method, url, qs, headers, body }) {
  try {
    const query = new URLSearchParams(qs).toString();
    const res = await fetch(query ? `${url}?${query}` : url, {
      method, headers, body: method === 'GET' ? undefined : body, redirect: 'manual', signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    let parsed = text;
    try { parsed = JSON.parse(text); } catch { /* pas du JSON */ }
    return { statusCode: res.status, body: parsed };
  } catch (e) {
    return { error: { message: e.message } };
  }
}

/**
 * options : config (remplace des réglages du nœud « Config »), fake (FakeNocodb), token (jeton NocoDB),
 * now (horloge), jwtKey (clé privée EC pour le nœud JWT).
 */
export function createEngine(workflow, { config = {}, fake = null, token = '', now = Date.now, jwtKey = null } = {}) {
  const nodes = new Map(workflow.nodes.map((n) => [n.name, n]));
  const scripts = new Map(workflow.nodes.filter((n) => n.parameters.jsCode)
    .map((n) => [n.name, new vm.Script(`(() => {${n.parameters.jsCode}\n})()`, { filename: n.name })]));

  return async function execute(startName, startItems) {
    const outputs = new Map();
    let response = null;

    const accessor = (name) => {
      if (!outputs.has(name)) throw new Error(`le nœud « ${name} » n’a pas encore été exécuté`);
      const items = outputs.get(name);
      return { first: () => items[0], all: () => items };
    };
    const evaluate = (value, items, i) => {
      const m = typeof value === 'string' && /^=\{\{([\s\S]*)\}\}$/.exec(value);
      if (!m) return value;
      const $ = (name) => ({ ...accessor(name), item: accessor(name).all()[i] });
      return vm.runInNewContext(`(${m[1]})`, { $, $json: items[i].json });
    };

    const run = {
      webhook: (n, items) => items,
      scheduleTrigger: (n, items) => items,
      crypto: ({ parameters: p }, items) => items.map(({ json }) => ({ json: { ...json, [p.dataPropertyName]: randomBytes(p.stringLength).toString(p.encodingType).slice(0, p.stringLength) } })),
      code: (n, items) => {
        const context = vm.createContext({ $: accessor, $input: { all: () => items, first: () => items[0] }, __now: now });
        vm.runInContext('{ const n = __now; Date.now = () => n(); delete globalThis.__now; }', context);
        const raw = scripts.get(n.name).runInContext(context);
        refuseBareObjects(raw);
        const out = plain(raw);
        if (n.name === 'Config') Object.assign(out[0].json, plain(config));
        return out;
      },
      httpRequest: ({ parameters: p }, items) => Promise.all(items.map(async (item, i) => {
        const get = (v) => evaluate(v, items, i);
        const request = { method: get(p.method), url: get(p.url), qs: p.sendQuery ? JSON.parse(get(p.jsonQuery)) : {}, headers: {} };
        for (const h of p.headerParameters?.parameters || []) request.headers[h.name] = get(h.value);
        if (p.sendBody) { request.body = get(p.jsonBody); request.headers['Content-Type'] = 'application/json'; }
        const nocodb = p.nodeCredentialType === 'nocoDbApiToken';
        if (nocodb && fake) {
          await new Promise(setImmediate); // laisse les appels simultanés s'entrelacer
          const { status, body } = fake.handle({ ...request, body: JSON.parse(request.body) });
          return { json: plain({ statusCode: status, body }) };
        }
        if (nocodb) request.headers['xc-token'] = token;
        return { json: plain(await realFetch(request)) };
      })),
      jwt: ({ parameters: p }, items) => items.map((item, i) => {
        const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
        const data = `${part({ alg: p.options.algorithm, typ: 'JWT' })}.${part({ ...JSON.parse(evaluate(p.claimsJson, items, i)), iat: Math.floor(now() / 1000) })}`;
        return { json: { token: `${data}.${sign('sha256', Buffer.from(data), { key: jwtKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}` } };
      }),
      respondToWebhook: ({ parameters: p }, items) => {
        const headers = Object.fromEntries(p.options.responseHeaders.entries.map((h) => [h.name, evaluate(h.value, items, 0)]));
        response = { status: evaluate(p.options.responseCode, items, 0), headers, body: evaluate(p.responseBody, items, 0) };
        return items;
      },
    };

    const queue = [[startName, startItems]];
    while (queue.length) {
      const [name, items] = queue.shift();
      if (!items.length) continue; // comme n8n : un nœud qui ne reçoit rien ne s'exécute pas
      const n = nodes.get(name);
      const type = n.type.replace('n8n-nodes-base.', '');
      const links = workflow.connections[name]?.main || [];
      let branches;
      if (type === 'if') {
        const [test] = n.parameters.conditions.boolean;
        branches = [[], []];
        items.forEach((item, i) => branches[evaluate(test.value1, items, i) === test.value2 ? 0 : 1].push(item));
        outputs.set(name, items);
      } else {
        const out = await run[type](n, items);
        outputs.set(name, out);
        branches = [out];
      }
      branches.forEach((out, b) => (links[b] || []).forEach((link) => queue.push([link.node, out])));
    }
    return { response, outputs };
  };
}

/** Serveur HTTP qui se comporte comme l'URL de production du webhook. */
export function startServer({ port = 8787, ...options } = {}) {
  const execute = createEngine(loadWorkflow('./alibi-api.workflow.json'), options);
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (d) => chunks.push(d)).on('end', async () => {
      const origin = req.headers.origin;
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { ...(origin && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type' }), 'Access-Control-Allow-Methods': 'OPTIONS, POST' }).end();
        return;
      }
      if (req.method !== 'POST' || req.url !== '/webhook/alibi-api') { res.writeHead(404).end('{"code":404,"message":"webhook inconnu"}'); return; }
      try {
        let body = Buffer.concat(chunks).toString('utf8');
        if ((req.headers['content-type'] || '').startsWith('application/json')) body = JSON.parse(body); // comme n8n
        const { response } = await execute('Webhook', [{ json: { headers: req.headers, params: {}, query: {}, body } }]);
        res.writeHead(response.status, { 'Content-Type': 'application/json; charset=utf-8', ...response.headers }).end(response.body);
      } catch (e) {
        console.error(e);
        res.writeHead(500).end('{"code":0,"message":"Error in workflow"}');
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

export const API_TABLES = () => {
  const config = loadWorkflow('./alibi-api.workflow.json').nodes.find((n) => n.name === 'Config').parameters.jsCode;
  return vm.runInNewContext(`(() => {${config}\n})()`)[0].json.tables;
};

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2);
  const memory = args.includes('--memory');
  const port = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : 8787;
  if (!memory && !process.env.NOCODB_TOKEN) {
    console.error('NOCODB_TOKEN manquant (ou lancer avec --memory).');
    process.exit(1);
  }
  const server = await startServer({ port, config: { allowLocalhost: true }, fake: memory ? new FakeNocodb(API_TABLES()) : null, token: process.env.NOCODB_TOKEN });
  console.log(`alibi-api (émulateur n8n${memory ? ', en mémoire' : ''}) : http://127.0.0.1:${server.address().port}/webhook/alibi-api`);
}
