// Faux NocoDB en mémoire, pour les tests et pour essayer le jeu sans base : même API d'enregistrements (v2),
// limitée à ce que logic.mjs utilise. handle({ method, url, qs, body }) → { status, body }.

const OPS = { eq: (a, b) => a === b, neq: (a, b) => a !== b, lt: (a, b) => a !== null && a !== undefined && a < b };

export class FakeNocodb {
  constructor(tables) {
    this.tables = new Map(Object.values(tables).map((id) => [id, new Map()]));
    this.nextId = 1;
  }

  static #filter(where) {
    const tests = where.split('~and').map((part) => {
      const m = /^\((\w+),(eq|neq|lt),([^,()~]+)\)$/.exec(part);
      if (!m) throw new Error(`filtre illisible : ${part}`);
      return m.slice(1);
    });
    return (row) => tests.every(([f, op, v]) => OPS[op](row[f], typeof row[f] === 'number' ? Number(v) : v));
  }

  handle({ method, url, qs = {}, body }) {
    const [, table, count] = /\/api\/v2\/tables\/(\w+)\/records(\/count)?$/.exec(url) || [];
    const rows = this.tables.get(table);
    if (!rows) return { status: 404, body: { error: 'TABLE_NOT_FOUND' } };
    if (method === 'GET') {
      let list = [...rows.values()];
      if (qs.where) list = list.filter(FakeNocodb.#filter(qs.where));
      if (count) return { status: 200, body: { count: list.length } };
      const sort = String(qs.sort || 'Id').split(',').map((s) => (s[0] === '-' ? [s.slice(1), -1] : [s, 1]));
      list.sort((a, b) => {
        for (const [f, dir] of sort) if (a[f] !== b[f]) return a[f] < b[f] ? -dir : dir;
        return a.Id - b.Id;
      });
      const [offset, limit] = [Number(qs.offset || 0), Math.min(1000, Number(qs.limit || 25))];
      if (offset > 0 && offset >= list.length) return { status: 422, body: { error: 'INVALID_OFFSET_VALUE' } }; // comme le vrai
      return { status: 200, body: { list: structuredClone(list.slice(offset, offset + limit)), pageInfo: { totalRows: list.length } } };
    }
    const items = Array.isArray(body) ? body : [body];
    if (method !== 'POST' && !items.every((r) => rows.has(r.Id))) return { status: 404, body: { error: 'RECORD_NOT_FOUND' } };
    for (const item of items) {
      if (method === 'POST') {
        item.Id = this.nextId++;
        rows.set(item.Id, { ...item, CreatedAt: new Date().toISOString().replace('T', ' ').replace(/\.\d+Z/, '+00:00') });
      } else if (method === 'PATCH') Object.assign(rows.get(item.Id), item);
      else rows.delete(item.Id);
    }
    return { status: 200, body: items.map(({ Id }) => ({ Id })) };
  }
}
