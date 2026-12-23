// Génère les deux workflows importables dans n8n à partir de logic.mjs.
//   node build-workflow.mjs
// Les nœuds Code contiennent une copie exacte de logic.mjs : modifier logic.mjs puis relancer, jamais le JSON à la main.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SITE_ORIGIN = 'https://maxlgz.github.io';
const HTTP_TURNS = 4;

export const LOGIC = readFileSync(new URL('./logic.mjs', import.meta.url), 'utf8').replace(/^export /gm, '');

/* ---------------- nœud « Config » (le même texte de base dans les deux workflows) ---------------- */
const configCode = (specific) => `// ===== RÉGLAGES D'ALIBI : c'est le seul nœud à modifier =====
// Aucun secret ici : le jeton NocoDB et la clé privée des notifications sont dans les identifiants n8n.
return [{ json: {
  // Adresse de NocoDB et identifiants des trois tables.
  nocodbUrl: 'https://nocodb.hwsagency.com',
  tables: { users: 'mnpmqnq1mo0at4w', scores: 'm6o7be2n7grcl4u', push: 'mzgdehw1aaixgq8' },

  // Clé PUBLIQUE des notifications, donnée par vapid.html. Laisser vide tant qu'elles ne sont pas en place.
  // À mettre à l'identique dans les deux workflows.
  vapidPublicKey: '',

${specific}
  // Services de notification des navigateurs (Chrome, Edge, Firefox, Safari).
  pushHosts: ['googleapis.com', 'google.com', 'mozilla.com', 'windows.com', 'apple.com'],
} }];
`;
const API_CONFIG = configCode(`  // Sites autorisés à appeler le service. À garder identique à l'option « Allowed Origins » du nœud Webhook.
  allowedOrigins: ['${SITE_ORIGIN}'],
  allowLocalhost: false, // true pour essayer le jeu depuis http://localhost

  // Nombre maximal de comptes créés par heure, tous joueurs confondus (protection contre les robots).
  maxSignupsPerHour: 300,
`);
const PUSH_CONFIG = configCode(`  // Adresse du jeu, transmise aux services de notification pour s'identifier.
  siteUrl: '${SITE_ORIGIN}/alibi/',

  // Nombre maximal de notifications par passage (une fois par heure).
  maxPushPerRun: 500,
`);

/* ---------------- code des nœuds ---------------- */
const RUNTIME = `
/* ---------------- raccord avec n8n ---------------- */
const readResponses = (items) => items.map(({ json }) => ({ status: json.statusCode || 0, body: json.body }));
const toRequest = (config, r) => ({ method: r.method, url: \`\${config.nocodbUrl}/api/v2/tables/\${config.tables[r.table]}/\${r.path}\`, qs: r.qs, body: r.body || {} });
`;
const code = (tail) => `${LOGIC}${RUNTIME}${tail}`;

// L'état et la réponse circulent en texte JSON : n8n parcourt les objets qu'on lui rend et trébuche sur certains
// (objets sans prototype, clé « constructor »…), alors qu'il laisse un texte intact.
const EMIT = `
if (out.respond) return [{ json: { continuer: false, status: out.respond.status, origin: out.respond.origin, body: JSON.stringify(out.respond.body) } }];
return out.requests.map((r, i) => ({ json: { continuer: true, ...toRequest(out.state.input.config, r), ...(i === 0 && { state: JSON.stringify(out.state) }) } }));
`;
const FIRST_TURN = `
const webhook = $('Webhook').first().json;
const out = step({ input: {
  body: webhook.body,
  origin: webhook.headers.origin,
  entropy: $('Aléa').first().json.entropie,
  now: Date.now(),
  config: $('Config').first().json,
} });
${EMIT}`;
const nextTurn = (n) => `
const out = step(JSON.parse($('Tour ${n - 1}').first().json.state), readResponses($input.all()));
${EMIT}`;

const PUSH_READ = `
const config = $('Config').first().json;
if (!config.vapidPublicKey) return []; // notifications pas encore réglées
return pushQueries().map((r) => ({ json: toRequest(config, r) }));
`;
const PUSH_CHOOSE = `
return pushDue(readResponses($input.all()), { now: Date.now(), config: $('Config').first().json }).map((json) => ({ json }));
`;
const PUSH_REPORT = `
const due = $('Choisir').all().map(({ json }) => json);
return pushReport(due, readResponses($input.all())).map((r) => ({ json: toRequest($('Config').first().json, r) }));
`;

/* ---------------- nœuds n8n (versions anciennes et stables) ---------------- */
let serial = 0;
const node = (name, type, typeVersion, position, parameters, extra = {}) => ({
  id: `a11b1000-0000-4000-8000-${String(++serial).padStart(12, '0')}`,
  name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...extra,
});
const codeNode = (name, position, jsCode) => node(name, 'code', 2, position, { jsCode });

// Une exécution par élément reçu. Une erreur HTTP ou réseau ne coupe jamais la chaîne : logic.mjs en décide.
const KEEP_GOING = { onError: 'continueRegularOutput' };
const nocodbNode = (name, position) => node(name, 'httpRequest', 4.1, position, {
  method: '={{ $json.method }}',
  url: '={{ $json.url }}',
  authentication: 'predefinedCredentialType',
  nodeCredentialType: 'nocoDbApiToken',
  sendQuery: true,
  specifyQuery: 'json',
  jsonQuery: '={{ JSON.stringify($json.qs) }}',
  sendBody: true,
  specifyBody: 'json',
  jsonBody: '={{ JSON.stringify($json.body) }}',
  options: { timeout: 10000, response: { response: { fullResponse: true, neverError: true } } },
}, KEEP_GOING);

const note = (name, position, width, height, content) => node(name, 'stickyNote', 1, position, { width, height, content });

function connect(links) {
  const connections = {};
  for (const [from, to, output = 0] of links) {
    const main = ((connections[from] ??= { main: [] }).main);
    while (main.length <= output) main.push([]);
    main[output].push({ node: to, type: 'main', index: 0 });
  }
  return connections;
}
const workflow = (name, nodes, links, settings) => ({
  name, nodes, connections: connect(links), active: false, pinData: {}, meta: {},
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'all', saveExecutionProgress: false, ...settings },
});

export function buildApi() {
  serial = 0;
  const nodes = [
    note('Mode d’emploi', [-60, -240], 640, 220, '## Alibi : comptes, progression, classement\n1. Choisir l’identifiant **NocoDB** dans les quatre nœuds « NocoDB 1 » à « NocoDB 4 ».\n2. Vérifier le nœud **Config**.\n3. Activer le workflow.\n\nLe code vient de `alibi/n8n/logic.mjs` : ne pas le modifier ici.'),
    node('Webhook', 'webhook', 2, [0, 0], {
      httpMethod: 'POST', path: 'alibi-api', responseMode: 'responseNode', options: { allowedOrigins: SITE_ORIGIN },
    }, { webhookId: 'a11b1a11-0000-4000-8000-000000000001' }),
    node('Aléa', 'crypto', 1, [200, 0], { action: 'generate', dataPropertyName: 'entropie', encodingType: 'hex', stringLength: 64 }),
    codeNode('Config', [400, 0], API_CONFIG),
  ];
  const links = [['Webhook', 'Aléa'], ['Aléa', 'Config'], ['Config', 'Tour 1']];
  for (let n = 1; n <= HTTP_TURNS; n++) {
    const x = 600 * n;
    nodes.push(
      codeNode(`Tour ${n}`, [x, 0], code(n === 1 ? FIRST_TURN : nextTurn(n))),
      node(`Des requêtes ? ${n}`, 'if', 1, [x + 200, 0], { conditions: { boolean: [{ value1: '={{ $json.continuer }}', value2: true }] } }),
      nocodbNode(`NocoDB ${n}`, [x + 400, -100]),
    );
    links.push([`Tour ${n}`, `Des requêtes ? ${n}`], [`Des requêtes ? ${n}`, `NocoDB ${n}`, 0], [`Des requêtes ? ${n}`, 'Réponse', 1], [`NocoDB ${n}`, `Tour ${n + 1}`]);
  }
  const x = 600 * (HTTP_TURNS + 1);
  nodes.push(
    codeNode(`Tour ${HTTP_TURNS + 1}`, [x, 0], code(nextTurn(HTTP_TURNS + 1))),
    node('Réponse', 'respondToWebhook', 1.1, [x + 300, 200], {
      respondWith: 'json',
      responseBody: '={{ $json.body }}',
      options: {
        responseCode: '={{ $json.status }}',
        responseHeaders: { entries: [
          // Origine refusée : on renvoie celle du site, que le navigateur du visiteur refusera.
          { name: 'Access-Control-Allow-Origin', value: `={{ $json.origin || '${SITE_ORIGIN}' }}` },
          { name: 'Vary', value: 'Origin' },
          { name: 'Cache-Control', value: 'no-store' },
        ] },
      },
    }),
  );
  links.push([`Tour ${HTTP_TURNS + 1}`, 'Réponse']);
  return workflow('Alibi - service en ligne', nodes, links);
}

export function buildPush() {
  serial = 100;
  const step = (i) => [200 * i, 0];
  const nodes = [
    note('Mode d’emploi', [-60, -260], 640, 240, '## Alibi : rappel quotidien à 8 h (heure du joueur)\n1. Ouvrir `alibi/n8n/vapid.html` pour créer la paire de clés.\n2. **Config** : coller la clé publique (ici ET dans l’autre workflow).\n3. **Signer** : choisir l’identifiant JWT (type PEM, ES256, clé privée).\n4. « Lire les abonnements » et « Enregistrer » : choisir l’identifiant NocoDB.\n5. Activer.'),
    node('Toutes les heures', 'scheduleTrigger', 1.1, step(0), { rule: { interval: [{ field: 'hours', triggerAtMinute: 0 }] } }),
    codeNode('Config', step(1), PUSH_CONFIG),
    codeNode('Préparer', step(2), code(PUSH_READ)),
    nocodbNode('Lire les abonnements', step(3)),
    codeNode('Choisir', step(4), code(PUSH_CHOOSE)),
    node('Signer', 'jwt', 1, step(5), { operation: 'sign', useJson: true, claimsJson: '={{ JSON.stringify($json.claims) }}', options: { algorithm: 'ES256' } }),
    node('Envoyer', 'httpRequest', 4.1, step(6), {
      method: 'POST',
      url: "={{ $('Choisir').item.json.endpoint }}",
      sendHeaders: true,
      headerParameters: { parameters: [
        { name: 'Authorization', value: "={{ 'vapid t=' + $json.token + ', k=' + $('Choisir').item.json.publicKey }}" },
        { name: 'TTL', value: '43200' },
        { name: 'Urgency', value: 'normal' },
      ] },
      options: {
        batching: { batch: { batchSize: 20, batchInterval: 500 } },
        redirect: { redirect: { followRedirects: false } },
        timeout: 10000,
        response: { response: { fullResponse: true, neverError: true, responseFormat: 'text' } },
      },
    }, KEEP_GOING),
    codeNode('Bilan', step(7), code(PUSH_REPORT)),
    nocodbNode('Enregistrer', step(8)),
  ];
  const chain = nodes.slice(1).map((n) => n.name);
  return workflow('Alibi - rappel quotidien', nodes, chain.slice(1).map((to, i) => [chain[i], to]));
}

export const FILES = { 'alibi-api.workflow.json': buildApi, 'alibi-push.workflow.json': buildPush };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  for (const [file, build] of Object.entries(FILES)) {
    writeFileSync(new URL(file, import.meta.url), `${JSON.stringify(build(), null, 2)}\n`);
    console.log(`${file} écrit`);
  }
}
