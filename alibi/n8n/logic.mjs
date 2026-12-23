// Logique métier d'Alibi en ligne, SANS entrée-sortie : elle tourne telle quelle dans les nœuds Code de n8n.
// JavaScript standard seulement (ni require, ni fetch, ni crypto, ni Buffer, ni URL…) : le bac à sable de n8n
// n'offre rien d'autre. build-workflow.mjs recopie ce fichier, sans les « export », dans chaque nœud Code.
//
// step(state, results) → { state, requests: [{ method, table, path, qs, body }] }   requêtes NocoDB à exécuter
//                      → { respond: { status, body, origin } }                      réponse finale
// Premier appel : step({ input: { body, origin, entropy, now, config } }). Ensuite, results contient une
// réponse { status, body } par requête demandée, dans le même ordre. Quatre tours de requêtes au plus.

/** Erreur destinée au joueur : statut HTTP, code stable pour le jeu, phrase en français. */
class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ---------------- hachage : SHA-256 en JavaScript pur ---------------- */
const SHA_K = [];
const SHA_H0 = [];
for (let n = 2; SHA_K.length < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
  if (!prime) continue;
  const frac = (x) => ((x - Math.floor(x)) * 2 ** 32) | 0;
  if (SHA_H0.length < 8) SHA_H0.push(frac(Math.sqrt(n)));
  SHA_K.push(frac(Math.cbrt(n)));
}

const utf8 = (text) => {
  const bytes = [];
  for (const part of encodeURIComponent(text).match(/%..|[^%]/g) || []) {
    bytes.push(part.length === 3 ? parseInt(part.slice(1), 16) : part.charCodeAt(0));
  }
  return bytes;
};

export function sha256(text) {
  const bytes = utf8(text);
  const bits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (const word of [Math.floor(bits / 2 ** 32), bits >>> 0]) for (let s = 24; s >= 0; s -= 8) bytes.push((word >>> s) & 255);
  const h = [...SHA_H0];
  const w = new Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 64; t++) {
      if (t < 16) {
        const p = i + t * 4;
        w[t] = (bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3];
      } else {
        const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let t = 0; t < 64; t++) {
      const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[t] + w[t]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, k].forEach((v, j) => { h[j] = (h[j] + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Comparaison à temps constant de deux textes (hachés d'abord : même longueur). */
function safeEqual(a, b) {
  const x = sha256(String(a));
  const y = sha256(String(b));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/* ---------------- identifiants et codes ---------------- */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Suite d'octets tirée de l'entropie fournie par n8n (une étiquette différente = une suite indépendante). */
function* randomBytes(entropy, label) {
  for (let block = 0; ; block++) {
    const hex = sha256(`${entropy}|${label}|${block}`);
    for (let i = 0; i < 64; i += 2) yield parseInt(hex.slice(i, i + 2), 16);
  }
}
export function randomString(entropy, label, alphabet, length) {
  const limit = 256 - (256 % alphabet.length); // rejet au-delà : tirage sans biais
  let out = '';
  for (const b of randomBytes(entropy, label)) {
    if (b < limit) out += alphabet[b % alphabet.length];
    if (out.length === length) return out;
  }
  return out;
}

const formatCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;
const hashCode = (playerId, code) => sha256(`${playerId}:${code}`);

/** Code saisi (tiret et casse libres) → 8 caractères, ou null. */
function normalizeCode(v) {
  if (typeof v !== 'string' || v.length > 32) return null;
  const code = v.toUpperCase().replace(/[\s-]/g, '');
  return code.length === 8 && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

/* ---------------- pseudos ---------------- */
// Alphabet latin seulement : pas de sosies cyrilliques ou grecs d'un pseudo existant.
const PSEUDO_RE = /^[\p{Script=Latin}0-9 ._-]{3,16}$/u;
const FOLD = { œ: 'oe', æ: 'ae', ß: 'ss', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

const RESERVED = new Set(['admin', 'administrateur', 'administratrice', 'administrator', 'alibi', 'moderateur',
  'moderatrice', 'moderator', 'moderation', 'support', 'systeme', 'system', 'root', 'staff', 'officiel', 'official']);
// Refusés où qu'ils soient dans le pseudo…
const BAD_ANYWHERE = ['connard', 'connasse', 'encule', 'enculer', 'salope', 'salaud', 'putain', 'merde', 'batard',
  'niquetamere', 'nique', 'hitler', 'fuck', 'bitch', 'nigger', 'nigga', 'asshole', 'faggot', 'whore'];
// … ou seulement comme mot entier (« pute » ne doit pas interdire « Député », ni « cul » « Hercule »).
const BAD_WORDS = new Set(['pute', 'putes', 'con', 'conne', 'cul', 'bite', 'bites', 'couille', 'couilles', 'chatte',
  'pd', 'pede', 'fdp', 'ntm', 'nazi', 'negre', 'negro', 'bougnoule', 'youpin', 'viol', 'violeur', 'shit', 'cunt', 'slut', 'rape', 'porn', 'porno', 'sexe']);

/** Forme de comparaison : minuscules, sans accents, espaces réduits. */
export const pseudoKey = (pseudo) => pseudo.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[œæßøłđðþı]/g, (c) => FOLD[c]).replace(/\s+/g, ' ').trim();

/** Nettoie un pseudo saisi ; null si sa forme n'est pas acceptable. */
function cleanPseudo(v) {
  if (typeof v !== 'string' || v.length > 100) return null;
  const pseudo = v.normalize('NFKC').trim().replace(/ +/g, ' ');
  return PSEUDO_RE.test(pseudo) && /[\p{L}0-9]/u.test(pseudo) ? pseudo : null;
}

/** Pseudo choisi par un joueur : forme, noms réservés, grossièretés. */
export function checkPseudo(v) {
  const pseudo = cleanPseudo(v);
  if (!pseudo) {
    throw new ApiError(400, 'pseudo_invalid', 'Le pseudo doit faire 3 à 16 caractères : lettres, chiffres, espace, tiret, point ou tiret bas.');
  }
  const key = pseudoKey(pseudo);
  const unleet = key.replace(/[013457]/g, (c) => LEET[c]);
  const forms = [key, unleet];
  const compact = forms.map((f) => f.replace(/[ ._-]/g, ''));
  if (compact.some((f) => f.startsWith('anonyme'))) {
    throw new ApiError(400, 'pseudo_invalid', 'Un pseudo ne peut pas commencer par « Anonyme ».');
  }
  const letters = [...compact, compact[0].replace(/[0-9]/g, '')];
  if (letters.some((f) => RESERVED.has(f))) throw new ApiError(400, 'pseudo_invalid', 'Ce pseudo est réservé, choisissez-en un autre.');
  const words = [...forms.flatMap((f) => f.split(/[ ._-]+/)), ...key.split(/[ ._0-9-]+/), ...letters];
  if (words.some((w) => BAD_WORDS.has(w)) || compact.some((f) => BAD_ANYWHERE.some((b) => f.includes(b)))) {
    throw new ApiError(400, 'pseudo_invalid', 'Ce pseudo n’est pas accepté, choisissez-en un autre.');
  }
  return { pseudo, key };
}

/* ---------------- scores ---------------- */
const LEVEL_RE = /^[a-z0-9-]{1,40}$/;
const isRankedLevel = (v) => typeof v === 'string' && LEVEL_RE.test(v) && v !== 'test' && !v.startsWith('perso-');
const intIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isScoreTime = (v) => intIn(v, 3, 86_400);

/* ---------------- progression ---------------- */
const MAX_ENTRIES = 2000;
const PROGRESS_TOO_LARGE = () => new ApiError(413, 'progress_too_large', 'La progression est trop volumineuse pour être sauvegardée en ligne.');
const MAX_BEST = 10_000_000;

const cleanSeconds = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0
  ? Math.min(MAX_BEST, Math.max(1, Math.round(v))) : undefined);
const minDefined = (a, b) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));

function isCalendarDay(key) {
  if (!/^20\d\d-\d\d-\d\d$/.test(key)) return false;
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

// Instant accepté en millisecondes ou en texte ISO ; rendu sous la forme reçue.
const instant = (at) => (typeof at === 'number' ? at : Date.parse(at));
function cleanAt(at) {
  if (typeof at !== 'number' && !(typeof at === 'string' && at.length <= 40 && /^\d{4}-\d\d-\d\d[T0-9:.Z+-]*$/.test(at))) return undefined;
  const t = instant(at);
  return t >= Date.UTC(2020, 0, 1) && t < Date.UTC(2100, 0, 1) ? at : undefined;
}
function earliest(a, b) {
  if (a === undefined || b === undefined) return a ?? b;
  const d = instant(a) - instant(b);
  if (d !== 0) return d < 0 ? a : b;
  return String(a) <= String(b) ? a : b; // même instant écrit autrement : choix stable
}

const compactObject = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// Objets sans prototype : « constructor » est un identifiant de niveau syntaxiquement valable.
function cleanEntries(raw, validKey, cleanEntry) {
  const out = Object.create(null);
  if (!isPlainObject(raw)) return out;
  for (const key of Object.keys(raw)) {
    if (!validKey(key) || !isPlainObject(raw[key])) continue;
    const entry = cleanEntry(raw[key]);
    if (entry) out[key] = entry;
  }
  return out;
}

export const cleanProgress = (raw) => cleanEntries(raw, (k) => LEVEL_RE.test(k), (e) => {
  const entry = compactObject({ done: e.done === true || undefined, best: cleanSeconds(e.best), bonus: e.bonus === true || undefined });
  return Object.keys(entry).length ? entry : null;
});

export function cleanDaily(raw) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    done: cleanEntries(src.done, isCalendarDay, (e) => compactObject({ seconds: cleanSeconds(e.seconds), at: cleanAt(e.at), onTime: e.onTime === true })),
    bestStreak: intIn(src.bestStreak, 0, 100_000) ? src.bestStreak : 0,
  };
}

function mergeEntries(a, b, mergeEntry) {
  const out = Object.create(null);
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    out[key] = a[key] && b[key] ? mergeEntry(a[key], b[key]) : { ...(a[key] || b[key]) };
  }
  if (Object.keys(out).length > MAX_ENTRIES) {
    // Refus plutôt que troncature : la fusion ne doit jamais rien perdre en silence.
    throw PROGRESS_TOO_LARGE();
  }
  return out;
}

export const mergeProgress = (a, b) => mergeEntries(a, b, (x, y) => compactObject({
  done: x.done || y.done, best: minDefined(x.best, y.best), bonus: x.bonus || y.bonus,
}));

export const mergeDaily = (a, b) => ({
  done: mergeEntries(a.done, b.done, (x, y) => compactObject({
    seconds: minDefined(x.seconds, y.seconds), at: earliest(x.at, y.at), onTime: x.onTime || y.onTime,
  })),
  bestStreak: Math.max(a.bestStreak, b.bestStreak),
});

/* ---------------- fuseaux et abonnements ---------------- */
function validTimeZone(tz) {
  if (typeof tz !== 'string' || !/^[A-Za-z][A-Za-z0-9_+/-]{1,63}$/.test(tz)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

/** Date (AAAA-MM-JJ) et heure (0-23) d'un instant dans un fuseau. */
export function localTime(now, timeZone) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  }).formatToParts(new Date(now))) parts[p.type] = p.value;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** Origine d'une adresse de push acceptable, sinon null. Seuls les services de push connus sont admis :
    sans cette liste, n'importe qui ferait appeler l'adresse de son choix par la tâche horaire. */
export function pushOrigin(config, endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return null;
  const m = /^(https:\/\/([a-z0-9.-]+)|http:\/\/127\.0\.0\.1:\d+)\/[\x21-\x7e]*$/i.exec(endpoint);
  if (!m) return null;
  const origin = m[1].toLowerCase();
  const host = (m[2] || '').toLowerCase();
  // Une entrée « http://127.0.0.1:… » ne sert qu'aux tests.
  return config.pushHosts.some((h) => (host ? host === h || host.endsWith(`.${h}`) : origin === h)) ? origin : null;
}

/* ---------------- requêtes NocoDB ---------------- */
const PAGE = 1000; // plafond du serveur
const CHUNK = 100;

// Rempart contre l'injection dans « where » : ni virgule, ni parenthèse, ni tilde, ni guillemet.
const SAFE_TEXT = /^[\p{Script=Latin}0-9 ._:-]{1,64}$/u;

export function buildWhere(filters) {
  return filters.map(([field, op, value]) => {
    const ok = /^[A-Za-z]+$/.test(field) && ['eq', 'lt', 'neq'].includes(op)
      && (typeof value === 'number' ? Number.isSafeInteger(value) : typeof value === 'string' && SAFE_TEXT.test(value));
    if (!ok) throw new Error(`filtre refusé sur ${field}`);
    return `(${field},${op},${value})`;
  }).join('~and');
}

const chunks = (list) => {
  const out = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
};
const where = (filters) => (filters.length ? { where: buildWhere(filters) } : {});
const find = (table, filters, { sort = 'Id', limit = PAGE, offset = 0, fields } = {}) => ({
  method: 'GET', table, path: 'records', qs: { ...where(filters), sort, limit, offset, ...(fields && { fields }) }, filters,
});
const count = (table, filters) => ({ method: 'GET', table, path: 'records/count', qs: where(filters) });
const insert = (table, rows) => chunks(rows).map((body) => ({ method: 'POST', table, path: 'records', qs: {}, body }));
const update = (table, rows) => chunks(rows).map((body) => ({ method: 'PATCH', table, path: 'records', qs: {}, body }));
// Une requête par ligne : une ligne déjà supprimée par un appel simultané ne fait pas échouer les autres.
const removeEach = (table, ids) => ids.map((Id) => ({ method: 'DELETE', table, path: 'records', qs: {}, body: [{ Id }] }));

const UNAVAILABLE = () => new ApiError(502, 'unavailable', 'Le service est momentanément indisponible. Réessayez dans un instant.');

/** Lit la réponse d'une requête : lignes, nombre, identifiants créés… ou erreur « indisponible ». */
function readResult(request, result) {
  const { status, body } = result || {};
  if (request.method === 'DELETE' && status >= 400 && status < 500) return null;
  // Demander au-delà de la dernière ligne est une erreur pour NocoDB ; ici, c'est une page vide.
  if (request.qs.offset > 0 && status === 422 && isPlainObject(body) && body.error === 'INVALID_OFFSET_VALUE') return { rows: [], total: 0 };
  if (!(status >= 200 && status < 300)) throw UNAVAILABLE();
  if (request.path === 'records/count') {
    if (!isPlainObject(body) || !Number.isInteger(body.count)) throw UNAVAILABLE();
    return body.count;
  }
  if (request.method === 'GET') {
    if (!isPlainObject(body) || !Array.isArray(body.list)) throw UNAVAILABLE();
    // Un filtre ignoré par le serveur ne doit jamais faire passer la ligne d'un autre pour la bonne.
    const wrong = body.list.some((row) => request.filters.some(([f, op, v]) => op === 'eq' && row[f] !== v));
    if (wrong) throw UNAVAILABLE();
    return { rows: body.list, total: isPlainObject(body.pageInfo) ? body.pageInfo.totalRows : body.list.length };
  }
  if (request.method === 'POST') {
    if (!Array.isArray(body)) throw UNAVAILABLE();
    return body.map((r) => r.Id);
  }
  return null;
}

/* ---------------- éléments communs aux actions ---------------- */
// Chaque action est un générateur : « yield [requêtes] » rend les résultats, « return » rend la réponse.
const MAX_LOGIN_FAILS = 8;
const LOCK_MS = 15 * 60_000;
const MAX_STORED = 95_000; // NocoDB refuse les textes de plus de 100 000 caractères
const MAX_SCORES = 2000; // par joueur
const TOP_MAX = 50;

const iso = (now) => new Date(now).toISOString();
const publicPlayer = (u) => ({ id: u.PlayerId, pseudo: u.Pseudo, anonymous: Boolean(u.Anonymous) });
const UNAUTHORIZED = () => new ApiError(401, 'unauthorized', 'Compte non reconnu. Reconnectez-vous avec votre pseudo et votre code.');
const PSEUDO_TAKEN = () => new ApiError(409, 'pseudo_taken', 'Ce pseudo est déjà pris.');
const BAD_LOGIN = () => new ApiError(401, 'bad_login', 'Pseudo ou code incorrect.');
const LEVEL_INVALID = () => new ApiError(400, 'level_invalid', 'Ce niveau n’a pas de classement.');
const SCORE_INVALID = () => new ApiError(400, 'score_invalid', 'Ce résultat ne peut pas être classé.');
const TOO_MANY_SCORES = () => new ApiError(429, 'too_many_scores', 'Ce compte a atteint le nombre maximal de résultats classés.');
const PUSH_INVALID = () => new ApiError(400, 'push_invalid', 'Cet abonnement aux notifications n’est pas valable.');

/** « <playerId>:<code> » → { id, code }, ou null. */
function parseAuth(auth) {
  const m = typeof auth === 'string' ? /^([a-z0-9]{12}):(\S{8,12})$/.exec(auth) : null;
  const code = m && normalizeCode(m[2]);
  return code ? { id: m[1], code } : null;
}
function requireAuth(body) {
  const auth = parseAuth(body.auth);
  if (!auth) throw UNAUTHORIZED();
  return auth;
}
const findUser = (auth) => find('users', [['PlayerId', 'eq', auth.id]], { limit: 1 });
const matchUser = (auth, { rows: [user] }) => (user && safeEqual(hashCode(auth.id, auth.code), user.CodeHash) ? user : null);
function verifyUser(auth, result) {
  const user = matchUser(auth, result);
  if (!user) throw UNAUTHORIZED();
  return user;
}
const holders = (key) => find('users', [['PseudoKey', 'eq', key]]);
const scorePages = (playerId) => [0, PAGE].map((offset) => find('scores', [['PlayerId', 'eq', playerId]], { offset }));
const mineAt = (playerId, level) => find('scores', [['PlayerId', 'eq', playerId], ['Level', 'eq', level]]);

/* ---------------- actions : comptes ---------------- */
function* createPlayer({ body, entropy, now, config }) {
  const wanted = body.pseudo === undefined || body.pseudo === null || body.pseudo === '' ? null : checkPseudo(body.pseudo);
  const candidates = wanted ? [wanted] : [4, 4, 4, 5, 5].map((digits, i) => {
    const n = randomString(entropy, `n${i}`, '123456789', 1) + randomString(entropy, `m${i}`, '0123456789', digits - 1);
    return { pseudo: `Anonyme${n}`, key: `anonyme${n}` };
  });
  // Plafond général de créations par heure : la n-ième création la plus récente date-t-elle de moins d'une heure ?
  const [recent, ...taken] = yield [
    find('users', [], { sort: '-Id', limit: 1, offset: config.maxSignupsPerHour - 1, fields: 'Id,CreatedAt' }),
    ...candidates.map((c) => holders(c.key)),
  ];
  const free = candidates.find((c, i) => !taken[i].rows.length);
  if (!free) throw wanted ? PSEUDO_TAKEN() : UNAVAILABLE();
  if (recent.rows.length) {
    const wait = Date.parse(String(recent.rows[0].CreatedAt).replace(' ', 'T')) + 3_600_000 - now;
    if (wait > 0) {
      throw new ApiError(429, 'rate_limited', 'Trop de comptes viennent d’être créés. Réessayez un peu plus tard.', { retryAfter: Math.ceil(wait / 1000) });
    }
  }

  const id = randomString(entropy, 'id', ID_ALPHABET, 12);
  const code = randomString(entropy, 'code', CODE_ALPHABET, 8);
  const user = {
    Pseudo: free.pseudo, PlayerId: id, PseudoKey: free.key, CodeHash: hashCode(id, code), Anonymous: !wanted,
    Progress: '', LoginFails: 0, LockedUntil: '', LastSeen: iso(now),
  };
  const [[rowId]] = yield insert('users', [user]);
  // NocoDB n'a pas de contrainte d'unicité : si deux créations se croisent, la plus ancienne ligne gagne.
  const [after] = yield [holders(free.key)];
  if (after.rows.some((u) => u.Id < rowId)) {
    yield removeEach('users', [rowId]);
    throw wanted ? PSEUDO_TAKEN() : UNAVAILABLE();
  }
  return { status: 201, player: publicPlayer(user), code: formatCode(code) };
}

function* getMe({ body }) {
  const auth = requireAuth(body);
  const [found] = yield [findUser(auth)];
  return { player: publicPlayer(verifyUser(auth, found)) };
}

function* renameMe({ body }) {
  const auth = requireAuth(body);
  const { pseudo, key } = checkPseudo(body.pseudo);
  const [found, before] = yield [findUser(auth), holders(key)];
  const user = verifyUser(auth, found);
  const taken = ({ rows }) => rows.some((u) => u.Id !== user.Id);
  if (taken(before)) throw PSEUDO_TAKEN();
  yield update('users', [{ Id: user.Id, Pseudo: pseudo, PseudoKey: key, Anonymous: false }]);
  const [after, ...pages] = yield [holders(key), ...scorePages(user.PlayerId)];
  if (taken(after)) { // pris entre-temps par une demande simultanée : retour en arrière
    yield update('users', [{ Id: user.Id, Pseudo: user.Pseudo, PseudoKey: user.PseudoKey, Anonymous: Boolean(user.Anonymous) }]);
    throw PSEUDO_TAKEN();
  }
  const scores = pages.flatMap((p) => p.rows);
  if (scores.length) yield update('scores', scores.map((s) => ({ Id: s.Id, Pseudo: pseudo })));
  return { player: publicPlayer({ ...user, Pseudo: pseudo, Anonymous: false }) };
}

function* login({ body, now }) {
  const pseudo = cleanPseudo(body.pseudo);
  if (!pseudo) throw BAD_LOGIN();
  const code = normalizeCode(body.code);
  const [{ rows: [user] }] = yield [holders(pseudoKey(pseudo))];
  if (!user) throw BAD_LOGIN();
  const wait = Date.parse(user.LockedUntil || '') - now;
  if (wait > 0) throw new ApiError(423, 'locked', 'Trop d’essais ratés sur ce compte. Réessayez dans quelques minutes.', { retryAfter: Math.ceil(wait / 1000) });
  if (!code || !safeEqual(hashCode(user.PlayerId, code), user.CodeHash)) {
    const fails = (user.LoginFails || 0) + 1;
    yield update('users', [fails >= MAX_LOGIN_FAILS
      ? { Id: user.Id, LoginFails: 0, LockedUntil: iso(now + LOCK_MS) }
      : { Id: user.Id, LoginFails: fails }]);
    throw BAD_LOGIN();
  }
  yield update('users', [{ Id: user.Id, LoginFails: 0, LockedUntil: '', LastSeen: iso(now) }]);
  return { player: publicPlayer(user), code: formatCode(code) };
}

/* ---------------- actions : progression ---------------- */
function* sync({ body, now }) {
  const auth = requireAuth(body);
  const [found] = yield [findUser(auth)];
  const user = verifyUser(auth, found);
  let stored = {};
  try { stored = JSON.parse(user.Progress || '{}') || {}; } catch { /* illisible : on repart de ce que l'appareil envoie */ }
  const progress = mergeProgress(cleanProgress(stored.progress), cleanProgress(body.progress));
  const daily = mergeDaily(cleanDaily(stored.daily), cleanDaily(body.daily));
  const text = JSON.stringify({ progress, daily });
  if (text.length > MAX_STORED) throw PROGRESS_TOO_LARGE();
  yield update('users', [{ Id: user.Id, Progress: text, LastSeen: iso(now) }]);
  return { progress, daily, updatedAt: iso(now) };
}

/* ---------------- actions : classement ---------------- */
// Seule la première partie terminée d'un joueur sur un niveau est classée ; elle n'est jamais modifiée ensuite.
const RANK_ORDER = ['Assisted', 'Seconds', 'At', 'Id'];
const publicScore = (s) => ({ seconds: s.Seconds, hints: s.Hints, errors: s.Errors, at: s.At });
const scoreRow = (user, level, seconds, hints, errors, now) => ({
  PlayerId: user.PlayerId, Pseudo: user.Pseudo, Level: level, Seconds: seconds, Hints: hints, Errors: errors, Assisted: hints > 0 ? 1 : 0, At: iso(now),
});

/** Comptages donnant le rang : les résultats des AUTRES joueurs strictement devant, dans l'ordre RANK_ORDER. */
function rankCounts(score) {
  const same = [['Level', 'eq', score.Level], ['PlayerId', 'neq', score.PlayerId]];
  const out = [];
  for (const field of RANK_ORDER) {
    if (!(field === 'Assisted' && score.Assisted === 0)) out.push(count('scores', [...same, [field, 'lt', score[field]]]));
    same.push([field, 'eq', score[field]]);
  }
  return out;
}
const rankFrom = (counts) => 1 + counts.reduce((a, b) => a + b, 0);

function* submitScore({ body, now }) {
  const auth = requireAuth(body);
  const { level, seconds, hints, errors } = body;
  if (!isRankedLevel(level)) throw LEVEL_INVALID();
  if (!isScoreTime(seconds) || !intIn(hints, 0, 999) || !intIn(errors, 0, 999)) throw SCORE_INVALID();
  const [found, mine, owned] = yield [findUser(auth), mineAt(auth.id, level), count('scores', [['PlayerId', 'eq', auth.id]])];
  const user = verifyUser(auth, found);
  let score = mine.rows[0];
  let counted = false;
  let extra = [];
  if (!score) {
    if (owned >= MAX_SCORES) throw TOO_MANY_SCORES();
    const [[rowId]] = yield insert('scores', [scoreRow(user, level, seconds, hints, errors, now)]);
    // Envois simultanés : la plus ancienne ligne reste, les autres disparaissent.
    const [again] = yield [mineAt(auth.id, level)];
    [score, ...extra] = again.rows;
    if (!score) throw UNAVAILABLE();
    counted = score.Id === rowId;
  }
  const others = [['Level', 'eq', level], ['PlayerId', 'neq', auth.id]];
  const [total, ...rest] = yield [count('scores', others), ...rankCounts(score), ...removeEach('scores', extra.map((s) => s.Id))];
  return { counted, score: publicScore(score), rank: rankFrom(rest.filter((n) => n !== null)), total: total + 1 };
}

function* submitScores({ body, now }) {
  const auth = requireAuth(body);
  if (!Array.isArray(body.scores) || body.scores.length > 100) throw SCORE_INVALID();
  const wanted = new Map();
  const rejected = [];
  body.scores.forEach((s, i) => {
    if (!isPlainObject(s) || !isRankedLevel(s.level) || !isScoreTime(s.seconds)) rejected.push(i);
    else wanted.set(s.level, Math.min(s.seconds, wanted.has(s.level) ? wanted.get(s.level) : s.seconds));
  });
  const [found, ...pages] = yield [findUser(auth), ...scorePages(auth.id)];
  const user = verifyUser(auth, found);
  const existing = pages.flatMap((p) => p.rows);
  const ranked = new Set(existing.map((s) => s.Level));
  const fresh = [...wanted.keys()].filter((l) => !ranked.has(l));
  if (existing.length + fresh.length > MAX_SCORES) throw TOO_MANY_SCORES();
  let counted = [];
  if (fresh.length) {
    const ids = new Set((yield insert('scores', fresh.map((l) => scoreRow(user, l, wanted.get(l), 0, 0, now)))).flat());
    const kept = new Map();
    const extra = [];
    for (const s of (yield scorePages(auth.id)).flatMap((p) => p.rows)) { // triés par Id : le premier vu est le plus ancien
      if (kept.has(s.Level)) extra.push(s.Id);
      else kept.set(s.Level, s.Id);
    }
    if (extra.length) yield removeEach('scores', extra);
    counted = fresh.filter((l) => ids.has(kept.get(l)));
  }
  return { counted, skipped: [...wanted.keys()].filter((l) => !counted.includes(l)), rejected };
}

function* listScores({ body }) {
  const { level } = body;
  if (!isRankedLevel(level)) throw LEVEL_INVALID();
  const limit = Number.isInteger(body.limit) ? Math.min(TOP_MAX, Math.max(1, body.limit)) : 20;
  const auth = parseAuth(body.auth); // facultatif : un compte non reconnu voit le classement comme un visiteur
  const [board, found, mine] = yield [
    find('scores', [['Level', 'eq', level]], { sort: RANK_ORDER.join(','), limit: TOP_MAX }),
    ...(auth ? [findUser(auth), mineAt(auth.id, level)] : []),
  ];
  const user = auth && matchUser(auth, found);
  let me = null;
  if (user && mine.rows.length) {
    const [score] = mine.rows;
    const at = board.rows.findIndex((s) => s.Id === score.Id);
    me = { rank: at >= 0 ? at + 1 : rankFrom(yield rankCounts(score)), seconds: score.Seconds, hints: score.Hints };
  }
  const top = board.rows.slice(0, limit).map((s, i) => ({
    rank: i + 1, pseudo: s.Pseudo, seconds: s.Seconds, hints: s.Hints, me: Boolean(user) && s.PlayerId === user.PlayerId,
  }));
  return { level, total: board.total, top, me };
}

function* myScores({ body }) {
  const auth = requireAuth(body);
  const [found, ...pages] = yield [findUser(auth), ...scorePages(auth.id)];
  verifyUser(auth, found);
  const levels = Object.create(null);
  for (const s of pages.flatMap((p) => p.rows)) {
    if (!levels[s.Level]) levels[s.Level] = { seconds: s.Seconds, hints: s.Hints, at: s.At };
  }
  return { levels };
}

/* ---------------- actions : notifications ---------------- */
const byEndpoint = (endpoint) => find('push', [['EndpointHash', 'eq', sha256(endpoint)]]);

function* subscribePush({ body, now, config }) {
  const endpoint = isPlainObject(body.subscription) ? body.subscription.endpoint : null;
  if (!pushOrigin(config, endpoint)) throw PUSH_INVALID();
  if (!validTimeZone(body.tz)) throw new ApiError(400, 'tz_invalid', 'Le fuseau horaire n’est pas reconnu.');
  const auth = parseAuth(body.auth);
  const [{ rows: [old, ...extra] }, found] = yield [byEndpoint(endpoint), ...(auth ? [findUser(auth)] : [])];
  const user = auth && matchUser(auth, found);
  yield old
    ? [...update('push', [{ Id: old.Id, Tz: body.tz, Fails: 0, ...(user && { PlayerId: user.PlayerId }) }]), ...removeEach('push', extra.map((r) => r.Id))]
    : insert('push', [{ EndpointHash: sha256(endpoint), Endpoint: endpoint, PlayerId: user ? user.PlayerId : '', Tz: body.tz, LastSent: '', Fails: 0, At: iso(now) }]);
  return {};
}

function* unsubscribePush({ body }) {
  if (typeof body.endpoint !== 'string' || !/^[\x21-\x7e]{1,1000}$/.test(body.endpoint)) throw PUSH_INVALID();
  const [{ rows }] = yield [byEndpoint(body.endpoint)];
  if (rows.length) yield removeEach('push', rows.map((r) => r.Id));
  return { removed: rows.length > 0 };
}

/* ---------------- machine à états ---------------- */
const VERSION = '1.0.0';
const MAX_BODY = 64 * 1024;
const ACTIONS = new Map(Object.entries({
  health: function* health() { return { version: VERSION }; },
  'push.key': function* pushKey({ config }) { return { publicKey: config.vapidPublicKey || null }; },
  'players.create': createPlayer,
  'me.get': getMe,
  'me.rename': renameMe,
  login,
  sync,
  'scores.submit': submitScore,
  'scores.batch': submitScores,
  'scores.list': listScores,
  'scores.mine': myScores,
  'push.subscribe': subscribePush,
  'push.unsubscribe': unsubscribePush,
}));

const originAllowed = (config, origin) => typeof origin === 'string' && (config.allowedOrigins.includes(origin)
  || (config.allowLocalhost === true && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)));

function utf8Length(text) {
  let n = 0;
  for (const c of text) {
    const p = c.codePointAt(0);
    n += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4;
  }
  return n;
}

function parseBody(raw) {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw === undefined ? null : raw);
  if (text.length > MAX_BODY || utf8Length(text) > MAX_BODY) throw new ApiError(413, 'body_too_large', 'La demande est trop volumineuse.');
  let body = raw;
  if (typeof raw === 'string') try { body = JSON.parse(raw); } catch { body = null; }
  if (!isPlainObject(body)) throw new ApiError(400, 'invalid_json', 'La demande est illisible.');
  return body;
}

function* handle(input) {
  const { origin, config } = input;
  const refused = () => new ApiError(403, 'origin_refused', 'Ce site n’est pas autorisé à utiliser le service.');
  if (origin && !originAllowed(config, origin)) throw refused();
  const body = parseBody(input.body);
  if (!origin && body.action !== 'health') throw refused();
  const action = ACTIONS.get(body.action);
  if (!action) throw new ApiError(404, 'unknown_action', 'Demande inconnue.');
  if (body.action === 'players.create' && !(typeof input.entropy === 'string' && input.entropy.length >= 32)) {
    throw UNAVAILABLE(); // sans aléa sûr, mieux vaut ne pas créer de code que d'en créer un devinable
  }
  return yield* action({ ...input, body });
}

/** L'état ne contient que l'entrée et les résultats déjà reçus : l'action est rejouée depuis le début à
    chaque tour (elle est déterministe), ce qui évite d'avoir à sauvegarder où elle en était. */
export function step(state, results) {
  const { input } = state;
  const history = [...(state.history || []), ...(results ? [results] : [])];
  const origin = originAllowed(input.config, input.origin) ? input.origin : null;
  const respond = (status, body) => ({ respond: { status, body: { ...body, status }, origin } });
  try {
    const run = handle(input);
    let turn = run.next();
    for (const received of history) {
      const asked = turn.value;
      turn = run.next(asked.map((request, i) => readResult(request, received[i])));
    }
    if (!turn.done) {
      return { state: { input, history }, requests: turn.value.map(({ method, table, path, qs, body }) => ({ method, table, path, qs, body })) };
    }
    const { status = 200, ...body } = turn.value;
    return respond(status, { ok: true, ...body });
  } catch (e) {
    if (e instanceof ApiError) return respond(e.status, { ok: false, error: e.code, message: e.message, ...e.extra });
    return respond(500, { ok: false, error: 'internal', message: 'Une erreur est survenue. Réessayez dans un instant.' });
  }
}

/* ---------------- tâche horaire des notifications ---------------- */
const SEND_HOUR = 8;
const MAX_PUSH_FAILS = 5;

/** Première étape : les abonnements, les moins récemment prévenus d'abord (5 000 au plus). */
export const pushQueries = () => [0, 1, 2, 3, 4].map((i) => {
  const { method, table, path, qs } = find('push', [], { sort: 'LastSent,Id', offset: i * PAGE });
  return { method, table, path, qs };
});

/** Deuxième étape : ceux chez qui il est 8 h et qui n'ont pas encore été prévenus aujourd'hui. */
export function pushDue(results, { now, config }) {
  const local = new Map();
  const seen = new Set();
  const due = [];
  for (const row of results.flatMap((r) => (r.status === 200 && isPlainObject(r.body) && Array.isArray(r.body.list) ? r.body.list : []))) {
    if (due.length >= config.maxPushPerRun) break;
    const aud = pushOrigin(config, row.Endpoint);
    if (!aud || seen.has(row.Endpoint) || !validTimeZone(row.Tz)) continue;
    if (!local.has(row.Tz)) local.set(row.Tz, localTime(now, row.Tz));
    const { day, hour } = local.get(row.Tz);
    if (hour !== SEND_HOUR || row.LastSent === day) continue;
    seen.add(row.Endpoint);
    due.push({
      id: row.Id, endpoint: row.Endpoint, fails: row.Fails || 0, day, publicKey: config.vapidPublicKey,
      claims: { aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: config.siteUrl },
    });
  }
  return due;
}

/** Dernière étape : réponses des services de push → mises à jour et suppressions dans NocoDB. */
export function pushReport(due, results) {
  const rows = [];
  const gone = [];
  due.forEach((sub, i) => {
    const status = (results[i] && results[i].status) || 0;
    if (status === 404 || status === 410) { gone.push(sub.id); return; }
    let { fails } = sub;
    if (status >= 200 && status < 300) fails = 0;
    // 401/403 : clés VAPID mal réglées. Ne pas faire perdre leurs abonnements aux joueurs pour ça.
    else if (status !== 401 && status !== 403) fails += 1;
    if (fails >= MAX_PUSH_FAILS) gone.push(sub.id);
    else rows.push({ Id: sub.id, LastSent: sub.day, Fails: fails });
  });
  return [...update('push', rows), ...removeEach('push', gone)];
}
