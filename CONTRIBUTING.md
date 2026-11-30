# Contribuer à WaCopilote

Merci de l'intérêt que vous portez au projet. Ce guide décrit comment mettre en
route l'environnement, ce qui est le plus utile à faire, et les conventions du
dépôt.

Les échanges se font en français ou en anglais, au choix.

---

## Mettre en route

### Prérequis

- **Node.js 22.12+** (exigé par Electron 45) et **npm 9+**
- **Redis** sur le port 6379 (cache et limitation de débit)
- Un navigateur pour les factures PDF et les extracteurs : **Microsoft Edge**
  (déjà présent sous Windows 10 et 11), à défaut Google Chrome, à défaut le
  Chromium de Playwright (`npx playwright install chromium` dans `backend/`).
  Playwright n'installe rien de lui-même (voir `backend/services/navigateur.js`).

### Installation

Le dépôt contient l'application dans un sous-dossier — attention au `cd`, c'est
l'erreur la plus fréquente :

```bash
git clone https://github.com/auceps-dev-team/lunar-nova.git
cd lunar-nova/whatsapp-ai-saas

npm install
cd backend && npm install && cd ..

cp backend/.env.example backend/.env
docker run -d -p 6379:6379 --name wacopilote-redis redis:alpine

npm run start:all
```

Aucune clé d'API n'est nécessaire pour démarrer. Elles se saisissent dans les
Réglages de l'application une fois lancée.

### Commandes

| Commande | Effet |
| --- | --- |
| `npm run start:all` | Backend + Vite + Electron, la commande du quotidien |
| `npm run dev` | Frontend seul (Vite) |
| `npm run start:backend` | Backend Express seul |
| `npm test` | Suite Vitest |
| `npm run lint` | ESLint 9 |
| `npm run build` | Bundle de production |

---

## Comprendre l'architecture en cinq minutes

Trois processus cohabitent, et savoir lequel vous modifiez évite beaucoup de
confusion :

1. **Le renderer** (`src/`) — React 19 dans une fenêtre Electron. Environnement
   navigateur : pas de `require`, pas d'accès au système de fichiers.
2. **Le processus principal Electron** (`electron/`) — CommonJS, accès système.
   Il lance le backend en production, gère les fenêtres et la clé maître.
3. **Le backend Express** (`backend/`) — CommonJS, écoute sur `127.0.0.1:3000`.
   Il parle aux fournisseurs d'IA, à SQLite et pilote WhatsApp Web.

Un quatrième environnement, moins évident : le code passé à `page.evaluate()`
dans `backend/orderListener.js`, `backend/routes/wa.js` et
`backend/scrapers/` s'exécute **dans la page WhatsApp**, pas dans Node. Il n'a
accès ni à `require`, ni aux variables du fichier qui l'entoure. La
configuration ESLint distingue ces quatre cas.

Le backend exige un **token d'authentification** sur toutes ses routes. Il est
généré au premier lancement dans le fichier `api-token` et transmis au renderer
par IPC. Si vous testez l'API à la main :

```bash
curl -H "Authorization: Bearer $(cat api-token)" http://127.0.0.1:3000/api/settings
```

---

## Par où commencer

Le projet vient d'un développement produit interne et en porte les traces. Les
contributions les plus utiles, dans l'ordre :

1. **Des tests.** La couverture est faible. Les zones qui cassent réellement en
   production sont les parseurs de scraping, les adaptateurs LLM et les
   migrations de schéma. Extraire la logique de parsing hors de `page.evaluate()`
   pour la rendre testable est en soi une excellente contribution.
2. **Les avertissements `react-hooks/exhaustive-deps`.** Il en reste une
   vingtaine. Ils demandent un examen au cas par cas : ajouter mécaniquement les
   dépendances manquantes provoque des boucles de rendu.
3. **Le découpage des grosses pages.** Plusieurs dépassent 800 lignes.

Les issues étiquetées `good first issue` correspondent aux deux premiers points.

---

## Conventions

### Code

Suivez le style du fichier que vous modifiez plutôt qu'un style personnel. Le
projet est en **JavaScript**, pas en TypeScript : il n'y a pas de vérification
de types à lancer.

Faites passer `npm run lint` et `npm test` avant de proposer une modification.

Les commentaires expliquent **pourquoi**, pas **quoi**. Un commentaire qui
paraphrase la ligne suivante sera signalé en revue ; un commentaire qui explique
qu'une garde existe parce que WhatsApp régénère ses classes CSS à chaque refonte
vaut de l'or.

### Messages de commit

Le dépôt suit ce format :

```
WaCopilote vX.Y.Z - type: description courte

Corps expliquant le problème résolu et pourquoi cette solution.
```

Les types utilisés : `feat`, `fix`, `security`, `chore`, `docs`.

### Versionnage & journal des changements (norme projet)

Ces règles s'appliquent à tous les projets Auceps, sans exception :

- **Changement majeur ou important** (nouvelle fonctionnalité, changement de
  contrat ou d'architecture) : `+0.1.0`
- **Correctif ou changement mineur mais important** : `+0.0.1`
- **Autre** (documentation interne, commentaires, formatage) : pas de changement

La version est changée **sur l'ensemble du projet dans le même lot** :
les deux `package.json` (racine et `backend/`) et leurs lockfiles,
`index.html`, les badges des deux README et le gabarit de bug —
`./bump_version.sh <patch|feature|major>` automatise cette propagation.

Un seul installeur Windows : le NSIS d'electron-builder (`WaCopilote_Setup.exe`).
La mise à jour intégrée ne sait installer que lui ; une release ne doit donc
porter qu'un `.exe`. L'installeur Inno Setup a été abandonné le 26/11/2026.

Chaque version est documentée :

1. dans **`whatsapp-ai-saas/src/pages/Support.jsx`** (constante `changelog`,
   entrée en tête : version, date, liste des changements — visible par
   l'utilisateur dans l'application) ;
2. dans les **README** (racine + interne), avec les correctifs et la version
   correspondante.

### Pull requests

Une PR = un sujet. Décrivez le problème résolu avant la solution. Si le
comportement visible change, dites-le explicitement.

---

## Sélecteurs WhatsApp

Les repères lus dans WhatsApp Web sont dans **un seul registre** :
`whatsapp-ai-saas/backend/wa/waSelectors.js` (`KEYS`). N'écrivez plus de
sélecteur WhatsApp en dur dans le code : ajoutez une clé, avec ses valeurs
livrées et son `mode` (`first` : candidats essayés dans l'ordre ; `any` :
union). Seuls les ancrages *interprétés* par le code (`[data-id]` et ses
préfixes `true_`/`false_`, `conv-msg-<id>`) restent écrits en dur.

Quand une refonte de WhatsApp Web casse un repère, il se corrige **sans
nouvelle version de l'application**, par un fichier de données signé :

1. Écrire `wa-selectors.json` — `schema: 1`, `version` **strictement
   supérieure** à celle en service, `minApp` facultatif, et pour chaque clé à
   corriger une liste de 1 à 8 sélecteurs CSS. Les clés absentes gardent leurs
   valeurs livrées ; les candidats du fichier passent *devant* elles, jamais à
   leur place.
2. Le signer : `node scripts/wa-selectors/sign.cjs wa-selectors.json <clé privée .pem>`
   (depuis `whatsapp-ai-saas/`). Le script valide le fichier avec le module de
   l'application, signe, relit la signature et dit si la clé est reconnue.
3. Le publier sur la release **`wa-selectors`** de `wacopilote-releases`, qui
   doit rester une **pré-version** : l'updater lit `releases/latest`, et une
   release ordinaire sans installeur y passerait devant la dernière version.
   `gh release upload wa-selectors wa-selectors.json wa-selectors.json.sig --clobber -R auceps-dev-team/wacopilote-releases`

Les applications vérifient la release 30 s après le démarrage puis toutes les
6 h (`GET /api/wa/selectors` pour l'état, `POST /api/wa/selectors/check` et
`/rollback` pour agir). Un retour arrière écarte définitivement la version
fautive : corrigez-la en publiant une version supérieure.

**Clé de signature.** `node scripts/wa-selectors/keygen.cjs <dossier hors du dépôt>`
crée la paire ; la clé publique imprimée va dans `TRUSTED_KEYS`. Tant que
cette liste est vide, rien de distant n'est appliqué. La clé privée ne va
**jamais** dans le dépôt, un ticket, une conversation ni un secret de CI sans
décision explicite des mainteneurs. Pour la remplacer : ajouter la nouvelle
clé publique à `TRUSTED_KEYS`, publier une version de l'application, puis
seulement retirer l'ancienne.

---

## Marketplace : fonctionnalités et accès externes

Depuis la v1.53.0, chaque fonctionnalité s'active ou s'éteint depuis la page
Marketplace (ticket #30, `whatsapp-ai-saas/docs/MARKETPLACE_ETUDE_DEPOTS.md`).
**Éteinte veut dire éteinte, pas cachée** : ni l'interface, ni l'API locale,
ni le serveur MCP, ni le CLI, ni une tâche de fond ne l'atteignent. Le contrôle
se fait côté serveur ; l'interface n'est qu'un confort.

### Ajouter une route, un outil MCP ou une commande CLI

- Le catalogue `whatsapp-ai-saas/features/catalogue.json` est la seule
  source. Chaque route d'API, outil MCP, commande CLI, route de l'interface et
  entrée de menu y appartient à une fonctionnalité (`surfaces`). Sinon,
  `backend/__tests__/featuresCatalogue.test.js` échoue : il confronte le
  catalogue au code, dans les deux sens.
- Une page de fonctionnalité se charge par `React.lazy` dans `App.jsx`, et un
  routeur lourd du backend par `routeurParesseux` : une fonctionnalité éteinte
  ne charge pas son code (règle 5.2 de l'étude).
- Une tâche de fond enregistre son arrêt avec
  `features.quandDesactivee(id, arreter)`.
- Dans l'interface, un appel vers l'API d'une autre fonctionnalité que celle
  de la page passe par `useFonctionnalite('id')`, et ne part que si elle vaut
  `true`. `src/__tests__/marketplaceAppelsCroises.test.js` relève ces appels.

### Ajouter une fonctionnalité

- Une entrée dans le catalogue, avec `labelKey` et `descriptionKey` dans les
  quatre langues (`src/locales`, vérifié par `i18nParity.test.js`).
- Sa valeur `defaut` s'applique aux installations neuves, et une fois aux
  installations existantes qui ne la connaissaient pas. Changer plus tard un
  `defaut` ne touche que les nouvelles installations.
- Ses `risques` (`automatisation-whatsapp`, `acces-externe`,
  `execution-locale`) déclenchent une confirmation à l'activation, avec une
  phrase par risque.
- Chacune de ses pages reste sous **150 Ko compressés à son ouverture**, sans
  compter ce que l'application a déjà chargé au démarrage (règle 5.6 de
  l'étude). Après `vite build`, `node scripts/budget-poids.mjs` mesure chaque
  page du catalogue et échoue au-delà ; la CI le lance. Un bloc lourd se
  charge par `import()` au moment où il s'affiche.
- `e2e/marketplace.spec.js` éteint et rallume une fonctionnalité par la page
  Marketplace, sur l'application construite, et vérifie l'interface, l'API,
  le CLI et le serveur MCP (voir `e2e/README.md`). Étendez-la si la vôtre
  ouvre un accès externe ou lance une tâche de fond.

### Accès externes

« MCP externe » et « Agents CLI locaux » donnent à un programme extérieur un
pouvoir sur le poste ou sur les données. Trois règles :

- **Aucun outil MCP ni aucune commande CLI ne change l'état des
  fonctionnalités.** Sinon, un agent extérieur pourrait s'ouvrir lui-même des
  accès.
- **Tout agent en ligne de commande est lancé par
  `backend/services/externalAgentRunner.js`**, sur sa liste fermée
  (`ALLOWED_COMMANDS`). Y ajouter un nom est une décision des mainteneurs. Éteinte, « Agents CLI locaux » ne lance rien, pas même la
  détection des versions.
- **Tout appel d'agent passe par `backend/services/agentFallbackRouter.js`**,
  qui écarte les canaux `cli` et `mcp` éteints. Un appel qui porte du contenu
  écrit par des tiers (messages WhatsApp, fiches de prospects) passe
  `untrustedInput: true` : ces deux canaux sont alors exclus, même actifs.

Ce que chacune ouvre est décrit dans le
[README de l'application](whatsapp-ai-saas/README.md#-bridge-cli--protocoles-agentiques-mcp).
Tenez cette description à jour quand vous ajoutez un outil MCP ou un canal.

---

## Sécurité

**N'ouvrez pas d'issue publique pour une faille.** La procédure est décrite dans
[SECURITY.md](SECURITY.md).

Points de vigilance propres à ce projet, à garder en tête en contribuant :

- **N'augmentez pas la surface d'automatisation de WhatsApp Web sans y réfléchir.**
  Faire saisir du texte par l'automatisation dans les champs de WhatsApp est
  précisément ce qui déclenche les restrictions de compte. Les délais « humains »
  disséminés dans le code ne sont pas décoratifs.
- **Le port de débogage Chromium ne s'ouvre jamais en production.** Depuis la
  v1.52.0, le backend pilote WhatsApp Web par le canal privé du processus
  principal (`electron/waDriverHost.cjs` ↔ `backend/wa/waDriver.js`) ; tout
  accès aux webviews passe par ce pilote, qui ne connaît que WhatsApp Web et n'y
  navigue que vers `web.whatsapp.com`. Le port 8315 ne s'ouvre qu'en
  développement (`npm run electron:dev`, backend lancé à part). Les sondes de
  test qui en ont besoin lancent l'application avec `--remote-debugging-port`
  et un profil jetable (`--user-data-dir`) — jamais sur de vraies sessions.
- **Les données de prospection sont des données personnelles.** Ne commitez
  jamais de dump de page scrapée, même à titre de fixture, sans l'avoir vidé de
  toute coordonnée réelle.
- **En développement, la clé maître est en clair à côté de la base.** Selon la
  façon dont vous lancez le projet, `database.sqlite`, `master-key` et
  `api-token` peuvent être créés à la racine de `whatsapp-ai-saas/`. Ils sont
  ignorés par git, mais une copie du dossier (synchronisation cloud, sauvegarde,
  clé USB) emporte la base **et** la clé qui la déchiffre : le chiffrement au
  repos ne protège plus rien sur cette copie. Excluez le dépôt de toute
  synchronisation, et n'y mettez pas de vraies clés d'API ni de vrais contacts.
  L'application installée, elle, scelle la clé maître avec le magasin de secrets
  du système (`master-key.enc`, via `safeStorage`).

---

## Licence et droits

WaCopilote est distribué sous **AGPL-3.0**. En contribuant, vous acceptez que
votre contribution soit distribuée sous cette licence.

Le projet proposant par ailleurs une licence commerciale, un accord de
contribution (CLA) sera mis en place pour les contributions substantielles. Il
n'est pas encore rédigé ; il sera annoncé dans les issues avant d'être appliqué.
Les contributions acceptées d'ici là ne seront pas concernées rétroactivement
sans votre accord.
