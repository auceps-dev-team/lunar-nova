# Tests E2E — WaCopilote (P2-4)

Smoke tests Playwright pilotant la **vraie application Electron** (renderer
buildé + backend forké), pas un navigateur isolé : ils couvrent le démarrage
complet `Electron → main.cjs → backend Express` tel que vécu par l'utilisateur.

## Exécuter en local

Prérequis :

1. Dépendances, puis binaire Electron. Depuis Electron 42, `npm install` ne
   télécharge plus le binaire ; la commande `install-electron` du paquet le fait :
   ```bash
   npm install
   npx install-electron
   ```
2. Renderer de production :
   ```bash
   npm run build
   ```
3. Lancer :
   ```bash
   npm run test:e2e
   ```
   Sous Linux sans affichage (CI, conteneur) :
   ```bash
   xvfb-run -a npm run test:e2e
   ```

Le backend forké requiert le binding natif `sqlite3` (prébuilds Linux/macOS/
Windows via `npm install` standard).

## Ce que couvre le smoke actuel

- démarrage de l'application et montage du renderer React ;
- navigation interne (HashRouter) vers la page Réglages ;
- présence des cinq champs de clé API (`type="password"`, indépendant de la
  langue) ;
- résistance du couple Electron ↔ backend (pas d'arrêt brutal).

Les sélecteurs sont volontairement indépendants de la locale (fr/en/es/ar) —
toute extension des tests devrait préserver cette propriété, ou forcer
explicitement la langue du profil de test.

## Sonde du Marketplace (`marketplace.spec.js`)

Elle vérifie sur l'application construite ce que demande le §6 du ticket #30 :

- **Installation neuve.**
  - Chaque fonctionnalité prend sa valeur par défaut, lue dans `features/catalogue.json`.
  - « Prospection » éteinte par la page Marketplace n'est plus atteignable : plus d'entrée au menu, la route renvoie au Marketplace, et le code de la page n'est jamais chargé. Son API répond 403 `FEATURE_DISABLED`, `wacopilote prospect` sort avec le code 1, et `prospect_leads` quitte `tools/list`.
  - Rallumée, tout revient, y compris une exécution de pipeline créée avant.
- **Accès externes.**
  - « Agents CLI locaux » éteinte ne lance aucun programme.
  - Allumée après confirmation, elle ne lance que la liste fermée.
  - « MCP externe » éteinte, `wacopilote mcp` ne démarre pas.
- **Mise à jour d'une base 1.52.5** : rien n'est éteint, et ses données sont gardées. La base vient de `fixtures/base-1.52.5.sql`, produite par le code de la 1.52.5 ; son en-tête dit comment la refaire.

Ce qui l'isole :

- **Données.** L'application a un dossier de données jetable (`--user-data-dir`). Le CLI et le serveur MCP sont lancés sur le même dossier (`USER_DATA_PATH`), et la sonde vérifie qu'il est dans le dossier temporaire avant chaque lancement.
- **Programmes du poste.** De faux programmes sont placés en tête du `PATH` de l'application : les agents de la liste fermée, et `python`, `git`, `gh`, `gcloud`. Chacun note son nom dans un journal, si bien que la sonde voit ce que l'application lance vraiment. Aucun vrai agent CLI n'est lancé.
- **Ports.** Elle refuse de démarrer si les ports de l'application (3000 pour l'API, 8315 pour le CDP) répondent déjà : l'application installée tournerait alors à côté, avec ses vraies données.
- **Langue.** L'assistant d'accueil est passé en choisissant le français : les textes vérifiés sont ceux de `fr.json`.

## Branchement CI (prêt, v1.48.1 — publication manuelle requise)

Le job **`e2e-smoke`** (ubuntu-latest, `xvfb-run -a npm run test:e2e`,
dépendant du job de build) est préparé : la modification de
`.github/workflows/ci.yml` est prête dans la copie de travail du dépôt et le
workflow final intégral est fourni dans `e2e/ci-snippet.yml`. Le jeton GitHub
App utilisé pour les contributions automatisées n'a pas la permission
`workflows` (constat H2) : la publication du workflow doit être faite par un
membre de l'équipe éditrice (copier `e2e/ci-snippet.yml` vers
`.github/workflows/ci.yml`).

## Étendre

- Ajouter les specs dans `e2e/*.spec.js` (un fichier par parcours).
- Pour les webviews WhatsApp : `page.locator('webview')` après le branchement
  d'une instance — le DOM de WhatsApp Web reste fragile par nature (sélecteurs
  Meta), cf. SECURITY.md ; privilégier des assertions d'état applicatif.
