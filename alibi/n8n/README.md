# Alibi en ligne : workflows n8n

Le jeu est un site statique ; il ne peut pas contenir le jeton NocoDB. Deux workflows n8n font l'intermédiaire. Il n'y a aucun serveur à héberger.

| Fichier à importer | Rôle |
| --- | --- |
| `alibi-api.workflow.json` | Webhook appelé par le jeu : comptes, progression, classement, abonnements |
| `alibi-push.workflow.json` | Toutes les heures : notification aux abonnés chez qui il est 8 h |

Les autres fichiers ne vont pas dans n8n. `logic.mjs` contient toutes les règles ; `build-workflow.mjs` le recopie dans les nœuds Code. Pour changer une règle : modifier `logic.mjs`, lancer `node build-workflow.mjs`, réimporter.

## Installation dans n8n

1. **Identifiant NocoDB.** Credentials → Add → « NocoDB API Token ». API Token : votre jeton. Host : `https://nocodb.hwsagency.com`.
2. **Importer.** Nouveau workflow → menu « … » → Import from file → `alibi-api.workflow.json`.
3. **Choisir l'identifiant** dans les quatre nœuds « NocoDB 1 » à « NocoDB 4 ».
4. **Config** : déjà réglé (adresse NocoDB, tables, site autorisé). Rien à changer pour commencer.
5. **Enregistrer et activer** le workflow. Si un autre workflow utilise déjà le chemin `alibi-api`, le désactiver avant.
6. **Vérifier** :

```sh
API=https://n8n.hwsagency.com/webhook/alibi-api

# Le service répond (sans toucher à la base)
curl -s "$API" -H 'Content-Type: text/plain' -d '{"action":"health"}'
# → {"ok":true,"version":"1.0.0","status":200}

# La base répond aussi
curl -s "$API" -H 'Origin: https://maxlgz.github.io' -H 'Content-Type: text/plain' -d '{"action":"scores.list","level":"phare"}'
# → {"ok":true,"level":"phare","total":0,"top":[],"me":null,"status":200}
```

Si la deuxième commande répond `unavailable`, l'identifiant NocoDB manque dans un des quatre nœuds, ou son jeton est refusé.

7. **Côté jeu** : `API_URL = 'https://n8n.hwsagency.com/webhook/alibi-api'`.

### Notifications (facultatif, peut attendre)

1. Ouvrir `vapid.html` dans un navigateur et créer les clés, une seule fois.
2. Coller la clé publique dans `vapidPublicKey` du nœud « Config » du premier workflow.
3. Importer `alibi-push.workflow.json` et coller la même clé dans son nœud « Config ».
4. Credentials → Add → « JWT Auth » : Key Type « PEM Key », Private Key et Public Key données par la page, Algorithm « ES256 ».
5. Choisir cet identifiant dans « Signer », et l'identifiant NocoDB dans « Lire les abonnements » et « Enregistrer ».
6. Activer.

Tant que `vapidPublicKey` est vide, le second workflow ne fait rien et `push.key` répond `null`.

## Protocole

Toujours un `POST` vers la même adresse, corps JSON envoyé en `Content-Type: text/plain` (le navigateur ne fait alors pas de pré-requête CORS) :

```js
fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'me.get', auth: `${id}:${code}` }) })
```

Réponse : `{ ok: true, status, … }` ou `{ ok: false, status, error, message }`, `message` étant une phrase à montrer au joueur. `status` reprend le code HTTP. Si n8n lui-même échoue, la réponse peut être vide ou ne pas être du JSON : le jeu doit traiter ce cas comme une panne.

« Compte » : `auth` obligatoire (oui), facultatif (peut) ou ignoré (non).

| Action | Compte | Paramètres | Réponse |
| --- | --- | --- | --- |
| `health` | non | | `version` |
| `players.create` | non | `pseudo?` | 201, `player: { id, pseudo, anonymous }`, `code` |
| `me.get` | oui | | `player` |
| `me.rename` | oui | `pseudo` | `player` |
| `login` | non | `pseudo, code` | `player`, `code` |
| `sync` | oui | `progress, daily` | `progress`, `daily` (fusionnés), `updatedAt` |
| `scores.submit` | oui | `level, seconds, hints, errors` | `counted`, `score: { seconds, hints, errors, at }`, `rank`, `total` |
| `scores.batch` | oui | `scores: [{ level, seconds }]` (100 au plus) | `counted: [niveaux]`, `skipped: [niveaux]`, `rejected: [positions]` |
| `scores.list` | peut | `level, limit?` (1 à 50, 20 par défaut) | `level`, `total`, `top: [{ rank, pseudo, seconds, hints, me }]`, `me: { rank, seconds, hints }` ou `null` |
| `scores.mine` | oui | | `levels: { niveau: { seconds, hints, at } }` |
| `push.key` | non | | `publicKey` ou `null` |
| `push.subscribe` | peut | `subscription: { endpoint }, tz` | |
| `push.unsubscribe` | non | `endpoint` | `removed` |

Erreurs : `invalid_json`, `pseudo_invalid`, `level_invalid`, `score_invalid`, `push_invalid`, `tz_invalid` (400) ; `unauthorized`, `bad_login` (401) ; `origin_refused` (403) ; `unknown_action` (404) ; `pseudo_taken` (409) ; `body_too_large`, `progress_too_large` (413) ; `locked` (423, avec `retryAfter` en secondes) ; `rate_limited` (avec `retryAfter`), `too_many_scores` (429) ; `internal` (500) ; `unavailable` (502).

Règles à connaître :

- **Seule la première partie terminée compte au classement.** Rejouer renvoie `counted: false` et le résultat déjà classé. Ordre : sans indice d'abord, puis temps, puis date.
- **`sync` ne perd rien** : union des niveaux et des bonus, meilleur temps personnel, jour le plus ancien. C'est distinct du classement.
- Après 8 codes faux, la connexion à un compte est bloquée 15 minutes. Les appareils déjà connectés ne sont pas gênés.

## Tables NocoDB

Base `pcspciv4c9dq52n`. `NOCODB_TOKEN=… node setup-nocodb.mjs` les crée ou les complète, sans jamais rien supprimer.

| Table | Colonnes |
| --- | --- |
| `Users` `mnpmqnq1mo0at4w` | `Pseudo`, `PlayerId`, `PseudoKey` (pseudo sans casse ni accents), `CodeHash`, `Anonymous`, `Progress` (JSON), `LoginFails`, `LockedUntil`, `LastSeen` |
| `Scores` `m6o7be2n7grcl4u` | `PlayerId`, `Pseudo`, `Level`, `Seconds`, `Hints`, `Errors`, `Assisted`, `At` |
| `Push` `mzgdehw1aaixgq8` | `EndpointHash`, `Endpoint`, `PlayerId`, `Tz`, `LastSent`, `Fails`, `At` |

Ne pas renommer ces colonnes. Pour retirer un tricheur, supprimer sa ligne dans `Scores`.

## Essais sur son ordinateur

```sh
node run-local.mjs --memory --port 8787   # le service sans n8n ni base, pour essayer le jeu
node --test test-api.mjs                  # tout le contrat, en mémoire
NOCODB_TOKEN=… node test-nocodb.mjs       # sur la vraie base ; nettoie derrière lui
```

`run-local.mjs` exécute les workflows générés, nœud par nœud. Le jeu l'appelle à `http://127.0.0.1:8787/webhook/alibi-api`.

## Limites

- Les temps sont déclarés par le navigateur : un tricheur motivé peut en fausser un.
- Un code perdu ne se retrouve pas : la base n'en garde qu'une empreinte.
- Le contrôle d'origine arrête les autres sites, pas un script. Contre les robots, il y a un plafond de 300 comptes par heure pour tout le jeu (`maxSignupsPerHour`) : une attaque peut donc bloquer les inscriptions pendant une heure.
- Les exécutions réussies ne sont pas enregistrées par n8n. Celles en erreur le sont, et contiennent alors le code du joueur concerné.
