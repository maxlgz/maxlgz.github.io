// Met la base NocoDB « Alibi » dans l'état attendu par le service.
// Relançable à volonté : n'ajoute que ce qui manque, ne supprime jamais rien.
//
//   NOCODB_TOKEN=… node setup-nocodb.mjs
//
// Derrière un proxy (HTTPS_PROXY), ajouter NODE_USE_ENV_PROXY=1 (Node ≥ 22.21).
import { pathToFileURL } from 'node:url';

const T = 'SingleLineText';
const SCHEMA = {
  Users: {
    renames: { Title: 'Pseudo' },
    columns: {
      Pseudo: T, PlayerId: T, PseudoKey: T, CodeHash: T, Anonymous: 'Checkbox', Progress: 'LongText',
      LoginFails: 'Number', LockedUntil: T, LastSeen: T,
    },
  },
  Scores: {
    columns: {
      PlayerId: T, Pseudo: T, Level: T, Seconds: 'Number', Hints: 'Number', Errors: 'Number', Assisted: 'Number', At: T,
    },
  },
  Push: {
    columns: {
      EndpointHash: T, Endpoint: 'LongText', PlayerId: T, Tz: T, LastSent: T, Fails: 'Number', At: T,
    },
  },
};

const snake = (s) => s.replace(/(?!^)([A-Z])/g, '_$1').toLowerCase();
const columnBody = (title, uidt) => ({ title, column_name: snake(title), uidt });

export async function setup({ url, token, base, log = console.log }) {
  const meta = async (method, path, body) => {
    const res = await fetch(`${url}/api/v2/meta/${path}`, {
      method,
      headers: { 'xc-token': token, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} : HTTP ${res.status} ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };

  const ids = {};
  const { list: tables } = await meta('GET', `bases/${base}/tables`);
  for (const [name, wanted] of Object.entries(SCHEMA)) {
    let table = tables.find((t) => t.title === name);
    if (!table) {
      table = await meta('POST', `bases/${base}/tables`, {
        title: name,
        table_name: name,
        columns: [{ title: 'Id', column_name: 'id', uidt: 'ID' },
          ...Object.entries(wanted.columns).map(([title, uidt]) => columnBody(title, uidt))],
      });
      log(`+ table ${name}`);
    }
    ids[name] = table.id;

    let { columns } = await meta('GET', `tables/${table.id}`);
    const has = (title) => columns.find((c) => c.title === title);
    for (const [from, to] of Object.entries(wanted.renames || {})) {
      const col = has(from);
      if (!col || has(to)) continue;
      await meta('PATCH', `columns/${col.id}`, { title: to, column_name: col.column_name, uidt: col.uidt });
      log(`~ ${name}.${from} renommée ${to}`);
      ({ columns } = await meta('GET', `tables/${table.id}`));
    }
    for (const [title, uidt] of Object.entries(wanted.columns)) {
      const col = has(title);
      if (!col) {
        await meta('POST', `tables/${table.id}/columns`, columnBody(title, uidt));
        log(`+ ${name}.${title} (${uidt})`);
      } else if (col.uidt !== uidt) {
        log(`! ${name}.${title} est de type ${col.uidt} (attendu : ${uidt}) ; laissée telle quelle, à corriger à la main.`);
      }
    }
    ({ columns } = await meta('GET', `tables/${table.id}`));
    log(`= ${name} (${table.id}) : ${columns.filter((c) => !c.system).map((c) => `${c.title}:${c.uidt}`).join(', ')}`);
  }
  return ids;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (!process.env.NOCODB_TOKEN) {
    console.error('NOCODB_TOKEN manquant (jeton d’API NocoDB).');
    process.exit(1);
  }
  const ids = await setup({
    url: process.env.NOCODB_URL || 'https://nocodb.hwsagency.com',
    token: process.env.NOCODB_TOKEN,
    base: process.env.NOCODB_BASE || 'pcspciv4c9dq52n',
  });
  console.log(`\nÀ reporter dans wrangler.toml :\nNC_USERS = "${ids.Users}"\nNC_SCORES = "${ids.Scores}"\nNC_PUSH = "${ids.Push}"`);
}
