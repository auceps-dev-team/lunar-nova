# Arsenal du commercial — délégation des 19 outils

Version du 30/11/2026. Ce fichier fixe les règles de configuration. Le tableau de suivi ci-dessous montre l'état de départ : les responsables, les statuts et les réponses du mainteneur se tiennent dans le document partagé par le mainteneur, et dans les PR.

18 outils restent à construire : le 01, la télécommande, est livré en v1.53.0 (pré-version). Chaque outil devient une fonctionnalité du Marketplace, sur sa propre branche, configurée selon les règles de ce document. Claude vérifie chaque PR après la remise à zéro des limites du mainteneur.

## Fiche de la tâche

Règle du mainteneur : aucune tâche ne commence sans sa fiche. Chaque collaborateur recopie ces quatre questions **en tête de sa PR** et y répond pour son outil, avant d'écrire du code.

| Question | Réponse pour ce document | Ce qu'elle devient |
| --- | --- | --- |
| 1. Que ferait le meilleur expert du domaine ? | Une configuration identique pour les 18 outils, un ordre qui respecte les dépendances, et un critère de fin vérifiable par outil. | Le périmètre |
| 2. De quelle matière brute partir ? | Du code de l'app 01 (v1.53.0) et d'une session WhatsApp Web réelle, pas de ce document. Tout repère du DOM est mesuré sur une session connectée, et daté. | La première action |
| 3. Quels outils et quelle méthode ? | Catalogue du Marketplace, tests de garde, Vitest ciblé, sondes sur l'application construite, mutations avec témoin. | Le mode opératoire |
| 4. Qu'est-ce qui prouve, hors de nous, que c'est bon ? | La CI verte, des tests qui échouent sans le code, et un essai du mainteneur sur son téléphone et son poste. | Le critère de fin |

Dans les PR, chaque fait dit s'il est **mesuré** (avec sa date) ou **lu** (avec son lien).

## Suivi des 19 outils

Chaque collaborateur inscrit son nom dans **Responsable** avant de créer sa branche, puis tient à jour le statut et le numéro de PR. Un outil n'a qu'un responsable à la fois. Les identifiants sont proposés : le responsable peut en changer avant la PR, pas après.

| # | Outil | Id catalogue | Vague | Dépend de | Risque | Responsable | Statut | PR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | Télécommande de poche | `telecommande` | livré | — | automatisation-whatsapp | Claude | Fusionné | #46 |
| 02 | Journal vocal de tournée | `journal-vocal` | 1 | `telecommande`, `notes-vocales` | automatisation-whatsapp |  | À prendre |  |
| 03 | Garde du compte | `garde-compte` | 0 | — | aucun |  | À prendre |  |
| 04 | Affiches qui parlent | `affiches-qr` | 1 | `commandes` | automatisation-whatsapp |  | À prendre |  |
| 05 | Radar de groupes | `radar-groupes` | 2 | `commandes`, `garde-compte` | automatisation-whatsapp |  | À prendre |  |
| 06 | Tournée du jour | `tournee` | 1 | `crm` | aucun |  | À prendre |  |
| 07 | Fenêtre d'or | `fenetre-or` | 2 | `crm`, `garde-compte` | automatisation-whatsapp |  | À prendre |  |
| 08 | Thermomètre d'intention | `thermometre` | 1 | `commandes` | automatisation-whatsapp |  | À prendre |  |
| 09 | Fiche vivante | `fiche-vivante` | 3 | `crm` | automatisation-whatsapp |  | À prendre |  |
| 10 | Devis en 30 secondes | `devis-express` | 2 | `devis-factures`, `garde-compte` | automatisation-whatsapp |  | À prendre |  |
| 11 | Coach de négociation | `coach-negociation` | 1 | `agents` | automatisation-whatsapp |  | À prendre |  |
| 12 | Stock de poche | `stock` | 3 | `devis-factures` | aucun |  | À prendre |  |
| 13 | Détecteur de promesses | `promesses` | 1 | `taches` | automatisation-whatsapp |  | À prendre |  |
| 14 | Rapprochement Mobile Money | `mobile-money` | 1 | `devis-factures` | automatisation-whatsapp |  | À prendre |  |
| 15 | Relances d'impayés graduées | `relances-impayes` | 2 | `devis-factures`, `garde-compte` | automatisation-whatsapp |  | À prendre |  |
| 16 | Appels manqués, rappels tenus | `appels-manques` | 1 | `taches` | automatisation-whatsapp |  | À prendre |  |
| 17 | Statuts qui vendent | `statuts` | 1 | `taches` | automatisation-whatsapp |  | À prendre |  |
| 18 | Réveil des dormants | `reveil-dormants` | 2 | `crm`, `commandes`, `garde-compte` | automatisation-whatsapp |  | À prendre |  |
| 19 | Ring d'entraînement | `ring-entrainement` | 3 | `agents` | aucun |  | À prendre |  |

**Dépend de** liste les entrées `dependances` du catalogue : une fonctionnalité éteinte éteint celles qui en dépendent. Une dépendance facultative (09 lit le journal vocal s'il est allumé) n'y figure pas.

## Ordre et dépendances

```mermaid
flowchart LR
  subgraph V0["Vague 0 · le socle, en premier"]
    direction TB
    T03["03 · Garde du compte"]
  end
  subgraph V1["Vague 1 · démarrent tout de suite"]
    direction TB
    T02["02 · Journal vocal de tournée"]
    T04["04 · Affiches qui parlent"]
    T06["06 · Tournée du jour"]
    T08["08 · Thermomètre d'intention"]
    T11["11 · Coach de négociation"]
    T13["13 · Détecteur de promesses"]
    T14["14 · Rapprochement Mobile Money"]
    T16["16 · Appels manqués"]
    T17["17 · Statuts qui vendent"]
  end
  subgraph V2["Vague 2 · attendent la file de 03"]
    direction TB
    T05["05 · Radar de groupes"]
    T07["07 · Fenêtre d'or"]
    T10["10 · Devis en 30 secondes"]
    T15["15 · Relances d'impayés"]
    T18["18 · Réveil des dormants"]
  end
  subgraph V3["Vague 3 · lisent la vague 1"]
    direction TB
    T09["09 · Fiche vivante"]
    T12["12 · Stock de poche"]
    T19["19 · Ring d'entraînement"]
  end
  T03 -->|file d'actions| V2
  T02 --> T09
  T13 --> T09
  T08 --> T12
  T08 --> T19
  T11 --> T19
```

Les vagues 0 et 1 démarrent en parallèle. Les cinq outils de la vague 2 ouvrent des conversations : ils attendent la file d'actions de 03. La vague 3 lit les données d'outils de la vague 1 : 09 lit 02 et 13, 12 lit 08, 19 lit 08 et 11.

## Configurer un outil

Les 18 outils suivent les mêmes neuf étapes. L'app 01 (`backend/telecommande/`, `src/pages/Telecommande.jsx`) sert de modèle complet. Les chemins partent de `whatsapp-ai-saas/`.

1. **Branche.** Depuis `main` à jour, créer `arsenal/NN-nom` (par exemple `arsenal/02-journal-vocal`). Un outil, une branche, une PR. Ne pas changer la version : `bump_version.sh` reste au mainteneur.
2. **Mesurer avant de coder.** Tout ce que l'outil lit dans WhatsApp Web se relève d'abord sur une session connectée, avec un profil jetable, et se date. Un repère non mesuré ne se code pas.
3. **Entrée du catalogue** dans `features/catalogue.json`, sur le modèle de `telecommande` :

```json
{
  "id": "journal-vocal",
  "labelKey": "featureJournalVocal",
  "descriptionKey": "featureJournalVocalDesc",
  "categorie": "whatsapp",
  "defaut": false,
  "noyau": false,
  "dependances": ["telecommande", "notes-vocales"],
  "risques": ["automatisation-whatsapp"],
  "surfaces": {
    "routes": ["/journal-vocal"],
    "menu": ["journal-vocal"],
    "api": ["GET /api/journal-vocal/entrees"],
    "mcp": [],
    "cli": []
  }
}
```

- **`defaut: false` pour 17 outils sur 18 (la page de 03 fait exception, voir sa fiche).** Une fonctionnalité ajoutée au catalogue reçoit sa valeur `defaut` chez l'utilisateur qui met à jour (lu dans `backend/db.js`, `synchroniserFonctionnalites`). À `true`, elle s'allumerait chez tout le monde sans confirmation.
- **`risques: ["automatisation-whatsapp"]`** dès que l'outil lit ou actionne WhatsApp Web, même en lecture seule. C'est la règle préventive du mainteneur du 30/11 : WaCopilote est en bêta, et un compte banni serait très préjudiciable.
- **Catégories existantes** : `noyau`, `whatsapp`, `ventes`, `ia`, `outils`, `acces-externes`.
- **`surfaces`** liste toutes les routes d'API, outils MCP, commandes CLI, routes et entrées de menu de l'outil, et rien d'autre. `backend/__tests__/featuresCatalogue.test.js` confronte le catalogue au code dans les deux sens.

4. **Backend.**
   - Un service (`backend/<outil>/` ou `backend/services/`) et un routeur `backend/routes/<outil>.js`, qui ne sert que les routes de sa fonctionnalité.
   - Montage à la demande dans `backend/server.js` : `app.use('/api/<outil>', routeurParesseux('<id>', () => require('./routes/<outil>')));`
   - Les données passent par une nouvelle migration SQLite. On ne modifie jamais une migration déjà jouée : on en ajoute une.
   - Les tâches de fond (relevé, minuteur) ne démarrent que si la fonctionnalité est active. Elles s'arrêtent par `features.quandDesactivee('<id>', arreter)`, avec en plus une garde `features.estActive('<id>')` à l'entrée du traitement.
5. **WhatsApp Web.**
   - **Lire** : chaque repère devient une clé du registre `backend/wa/waSelectors.js`, avec ses valeurs par défaut. Jamais de sélecteur écrit en dur. Les scripts de page suivent `backend/telecommande/inPage.js`.
   - **Agir** (ouvrir une conversation, déposer un brouillon, réagir) : toujours après un clic humain, et par la file de la Garde du compte (03) dès qu'elle est fusionnée.
   - Aucune nouvelle opération du pilote (`electron/waDriverHost.cjs`) sans relecture du mainteneur. C'est la surface fermée en v1.52.0.
6. **Interface.**
   - La page se charge en `React.lazy` dans `src/App.jsx`. L'entrée de menu passe par `filtrerMenu`.
   - Tout composant hors de la page qui appelle l'API de l'outil se garde par `useFonctionnalite('<id>')`. Le hook rend `true`, `false`, ou `null` pendant le chargement : ne rien appeler tant qu'il ne rend pas `true`.
   - Les textes existent dans les quatre langues : `src/locales/fr.json`, `en.json`, `es.json`, `ar.json`. Le test `i18nParity.test.js` vérifie la parité.
   - Si la phrase de risque par défaut ne décrit pas l'outil, il faut une phrase propre : `PHRASE_PROPRE` dans `src/constants/marketplace.js`, et sa clé dans les quatre langues.
   - Poids de la page : 150 Ko compressés au plus (règle §5 de `docs/MARKETPLACE_ETUDE_DEPOTS.md`).
7. **Tests.**
   - Des tests unitaires de l'outil, dont un qui éteint la fonctionnalité et vérifie que plus rien ne tourne.
   - Les listes figées se mettent à jour volontairement (détail à la section suivante).
   - La preuve que les tests protègent vient des mutations avec témoin. On retire une garde, et le test doit échouer. Le fichier de test doit d'abord passer sans mutation : c'est le témoin.
   - Pendant le travail, lancer un fichier de test à la fois (`npx vitest run <fichier>`). La suite complète se garde pour la fin, et une seule suite tourne à la fois sur une machine.
8. **Sonde sur l'application construite**, avec un profil jetable. Allumer l'outil au Marketplace, l'utiliser, l'éteindre, puis vérifier qu'éteint, il ne lit plus rien dans la page.
9. **PR vers `main`.**
   - La fiche des quatre questions en tête, des faits datés, des captures de l'application construite, et la CI verte.
   - Le collaborateur ne fusionne pas : Claude vérifie, puis le mainteneur fusionne.

## Travailler à plusieurs

Les branches parallèles se heurtent sur sept points partagés. Chacun a sa règle ; en cas de conflit, on garde les deux côtés, sauf mention contraire.

| Point partagé | Règle |
| --- | --- |
| Numéro de migration (dernier sur `main` : v17) | Aucun numéro n'est réservé. La branche prend un numéro provisoire. Juste avant la vérification, elle se met à jour sur `main` et prend le numéro libre suivant. Une migration fusionnée ne change plus. Une base locale qui a joué un numéro provisoire se jette (profil jetable). |
| `features/catalogue.json` | Ajouter son entrée à la fin du tableau. |
| Listes figées des tests | Ajouter sa ligne dans chacune des cinq listes suivantes : carte des risques et routeurs paresseux (`backend/__tests__/featuresCatalogue.test.js`), table `PROPRIETAIRE` (`src/__tests__/marketplaceAppelsCroises.test.js`), fonctionnalités à risque (`marketplacePage.test.jsx`), pages simulées (`marketplaceApplication.test.jsx`). Une ligne retirée s'explique dans la PR. |
| Traductions (4 fichiers de `src/locales/`) | Toutes les clés d'un outil commencent par un même préfixe, propre à l'outil (comme `tlc` pour la télécommande), et restent groupées. Après une résolution de conflit, relancer `i18nParity.test.js`. |
| `src/App.jsx`, `backend/server.js`, menu | Une ligne par outil. |
| Version, journal des versions (`Support.jsx`), README | Ne pas y toucher. Le mainteneur les écrit à la sortie de version, à partir des PR fusionnées. |
| File de la Garde du compte (03) | Un outil de vague 2 peut se développer avant elle, mais sa PR attend sa fusion pour s'y brancher. |

L'ordre de fusion suit les vagues, puis le numéro de l'outil à l'intérieur d'une vague. Avant de demander la vérification, la branche se met à jour sur `main` et la CI repasse au vert.

## Leçons de l'app 01

Les essais de l'app 01 ont révélé dix défauts que les tests ne voyaient pas. Chacun donne une règle pour les 18 outils suivants. Tous ont été mesurés : sur une session connectée, dans le journal de l'application ou en relançant les tests.

| Date | Ce qui s'est passé | Règle |
| --- | --- | --- |
| 30/11 | Sur l'application construite, éteindre la fonctionnalité n'arrêtait pas le relevé déjà injecté dans la page. | Arrêt par `features.quandDesactivee`, garde `estActive` à l'entrée du traitement, et un test d'extinction. |
| 30/11 | 53 mutations annoncées détectées, en partie à tort : sous Windows, un chemin court (`ECRABE~1`) empêchait le chargement des tests jsdom, qui échouaient pour cette raison. | Toujours un témoin : le fichier de test passe sans mutation avant toute mutation. Lancer depuis le chemin réel du dossier. |
| 29/11 | Boucle : la réponse « ❌ /elamp » a été relue comme deux commandes. WhatsApp affiche l'emoji en `<img>`, absente du texte lu. | Tester le texte que la page **renvoie**, pas celui qu'on envoie. Lire l'`alt` des emoji. Ignorer ses propres messages. |
| 29/11 | Titres de tâche amputés (« pour ce lundi » devenait « pour ce »). | Ne jamais retirer de mots à ce que l'utilisateur a écrit. |
| 29/11 | Les retours à la ligne de l'aperçu étaient aplatis par notre lecture, alors que le DOM les garde. | Lire les nœuds de texte de la page, pas un texte déjà aplati. |
| 28/11 | Chaque commande était exécutée deux fois à la même milliseconde, par l'aperçu et par le rattrapage. | Une seule file de traitement par outil. Les doublons se jugent sur le message entier. |
| 28/11 | `/t` créait un rappel que la page Tâches ne montrait pas : les tâches vivent dans le store de l'interface (IndexedDB). | Passer par la boîte de dépôt `rappels` (migration v16) : le backend dépose, l'interface importe, puis acquitte après le rechargement du store. Elle sert aussi aux outils 13 et 16. |
| 28/11 | La migration v14 était déjà jouée sur le profil d'essai quand il a fallu la changer. | Ne jamais modifier une migration jouée : en ajouter une. |
| 28/11 | La liste des conversations est virtualisée (18 lignes dans le DOM), et l'ordre du DOM n'est pas l'ordre affiché. | Retrouver une ligne par son marqueur, jamais par sa position. |
| 28/11 | Les montants « 1M500 » et « 1.500.000 CFA » étaient refusés. | Accepter les écritures réelles des commerciaux (k, M, mille, devise). Refuser l'ambigu (« 1 million 500 ») plutôt que deviner. |

## Lignes rouges

Aucun outil ne fait ce qui suit, même si c'est faisable. Ces fonctions font bannir le compte, ou trahissent la confiance des contacts. Une PR qui en franchit une n'est pas vérifiée plus loin.

- Envoyer automatiquement, ou en masse. Chaque message part par le clic de l'humain sur « Envoyer ».
- Ouvrir la conversation d'un client sans clic humain : les coches bleues partiraient.
- Rejoindre des groupes, ou en extraire les membres pour démarcher.
- Capturer les messages supprimés, éphémères ou à vue unique.
- Regarder automatiquement les statuts des autres, pour apparaître dans leurs vues.
- Parcourir l'historique des conversations à la place de l'humain : ni navigation, ni défilement automatique.
- Faire sortir les données des contacts du poste sans une action explicite, y compris vers un fournisseur d'IA en ligne.

Les messages de prospection relèvent aussi de la loi ivoirienne n° 2013-450 sur les données personnelles, sous le contrôle de l'ARTCI. Le consentement et le droit d'opposition restent à faire valider par un juriste.

## Fiches 02 et 03 : partout

Chaque fiche donne la configuration du catalogue, ce qui existe déjà, ce qu'il reste à construire et le critère de fin. Sauf mention contraire, chaque outil a `defaut: false`. Les scènes sont des exemples situés à Abidjan.

### 02 · Journal vocal de tournée

*Entre deux visites, Awa se dicte 40 secondes. Le soir, la fiche du client, la prochaine étape et le montant sont à jour.*

- **Catalogue** : `journal-vocal`, catégorie `whatsapp`, dépend de `telecommande` et `notes-vocales`, risque `automatisation-whatsapp`.
- **Existe** : la lecture de la conversation avec soi-même (01), la transcription des vocaux en v1.50.0 (whisper-local ou Gemini), et le lecteur de montants et de dates de 01 (`backend/telecommande/syntaxe.js`).
- **À construire** :
  - repérer une note vocale dans la conversation avec soi-même, puis la transcrire ;
  - découper la transcription en champs : client, besoin, montant, date de rappel ;
  - afficher ces champs à valider. Rien n'écrase une fiche client sans clic, et le rappel passe par la boîte de dépôt `rappels`.
- **À mesurer d'abord** : l'apparence d'un vocal envoyé à soi-même, dans l'aperçu et dans la conversation ouverte.
- **Fini quand** :
  - trois vocaux réels du mainteneur donnent les bons champs ;
  - rien n'est transcrit quand `notes-vocales` est éteint ;
  - éteint, l'outil ne lit plus rien.

### 03 · Garde du compte

*L'indicateur passe à l'orange : trop de conversations ouvertes en une heure. L'application ralentit d'elle-même.*

C'est le socle des outils qui agissent dans WhatsApp : il se construit en premier (vague 0).

- **Catalogue** (à confirmer par le mainteneur) :
  - la file d'actions est du **noyau**, toujours active : l'éteindre retirerait la protection des autres ;
  - seule la page d'indicateur est une fonctionnalité, `garde-compte`, de catégorie `whatsapp`, sans risque et allumée par défaut.
- **Existe** : deux automatisations, chacune avec sa propre borne ou sans borne :
  - la vérification des numéros (`POST /api/wa/verify-contact`, appelée en boucle par l'analyse de `Contacts.jsx`) ;
  - le retour sur le téléphone de 01 (`MAX_PAR_HEURE = 20` dans `backend/telecommande/retour.js`).
- **À construire** :
  - **une file unique** côté backend. Toute action sur WhatsApp Web y passe : ouvrir une conversation, déposer un brouillon, réagir, vérifier un numéro.
  - Elle applique des plafonds par heure et par jour, des délais irréguliers et des heures calmes.
  - Elle expose un état (vert, orange, rouge) et la liste en attente, que la page affiche.
  - Les deux automatisations existantes y passent aussi.
- **Plafonds** : WhatsApp ne publie aucun seuil. Les valeurs sont des réglages, prudents au départ. Aucune PR ne les présente comme « sûrs ».
- **Fini quand** :
  - un test envoie 100 demandes d'un coup et vérifie qu'elles s'étalent selon les plafonds ;
  - un test de garde échoue si un module appelle une action du pilote sans passer par la file, à la manière de `featuresCatalogue.test.js` ;
  - la page montre l'état réel de l'application construite.

## Fiches 04 à 06 : prospecter

### 04 · Affiches qui parlent

*Mille flyers à Yopougon, mille à Cocody, chacun avec son code QR. Une semaine plus tard : 34 contacts pour Yopougon, 6 pour Cocody.*

- **Catalogue** : `affiches-qr`, catégorie `ventes`, dépend de `commandes`, risque `automatisation-whatsapp` (l'observateur lit le premier message).
- **Existe** : l'observateur des commandes, qui lit les messages entrants, et le CRM.
- **À construire** :
  - des campagnes : un code court (« YOP-12 »), un emplacement, une date ;
  - le lien `wa.me/<numéro>?text=<texte portant le code>` et son QR, générés sur le poste, sans service en ligne ;
  - la reconnaissance du code dans le premier message d'un nouveau contact, qui range ce contact dans sa campagne ;
  - un tableau des contacts par campagne.
- **Lu le 28/11** : `wa.me` pré-remplit le premier message, y compris sur WhatsApp Web (FAQ WhatsApp « Click to chat »).
- **Fini quand** :
  - un QR imprimé, scanné par un autre téléphone, range le contact dans la bonne campagne, sur l'application construite ;
  - un client qui efface le code avant d'envoyer arrive sans campagne, sans erreur.

### 05 · Radar de groupes

*Dans un groupe de quartier dont Awa est déjà membre : « Qui vend des pagnes pour un mariage samedi ? ». Une alerte, et la conversation s'ouvre d'un clic.*

- **Catalogue** : `radar-groupes`, catégorie `whatsapp`, dépend de `commandes` et `garde-compte`, risque `automatisation-whatsapp`.
- **Existe** : la classification des intentions de l'observateur de commandes, et la lecture des aperçus de la liste des conversations.
- **À construire** :
  - la lecture des aperçus des groupes, limitée à ce qui s'affiche ;
  - une liste de produits suivis, réglable ;
  - une alerte, puis l'ouverture du groupe sur clic, par la file de 03.
- **À mesurer d'abord** : comment l'aperçu d'un groupe montre l'auteur et le texte.
- **Lignes rouges propres** : ne jamais lire la liste des membres, ne rejoindre aucun groupe, n'écrire à personne automatiquement.
- **Fini quand** :
  - sur une session réelle, un message de groupe pertinent crée une alerte, et un message hors sujet n'en crée pas ;
  - un test échoue si un script lit les membres d'un groupe.

### 06 · Tournée du jour

*Neuf clients à voir, de Treichville à Marcory. L'ordre de passage est calculé, et l'itinéraire s'ouvre sur le téléphone par un code QR.*

- **Catalogue** : `tournee`, catégorie `ventes`, dépend de `crm`, sans risque : il ne touche pas WhatsApp.
- **Existe** : les adresses des fiches clients et de la prospection.
- **À construire** :
  - le choix des clients du jour ;
  - un ordre de passage calculé sur le poste ;
  - un lien d'itinéraire Google Maps, sans clé (`google.com/maps/dir/?api=1`), et son QR. Si 04 est fusionné, on reprend son générateur de QR.
- **Lu le 28/11** (Google, « Maps URLs ») : 9 étapes au plus sur ordinateur et 3 sur mobile, mode deux-roues possible. Au-delà de 3 étapes, l'itinéraire mobile se découpe en tronçons.
- **À mesurer d'abord** : quelles fiches portent des coordonnées. Sans coordonnées, pas de calcul de distance : l'ordre se saisit à la main.
- **Fini quand** :
  - sur un jeu fixe de 9 clients, l'ordre calculé est plus court que l'ordre de saisie (test) ;
  - le QR ouvre l'itinéraire sur un vrai téléphone.

## Fiches 07 à 09 : contacter et qualifier

### 07 · Fenêtre d'or

*Mme Bamba répond en 4 minutes le soir et en 6 heures le matin. Sa relance remonte en tête de liste à 19 h, pas à 9 h.*

- **Catalogue** : `fenetre-or`, catégorie `ventes`, dépend de `crm` et `garde-compte`, risque `automatisation-whatsapp`.
- **Existe** : la lecture de la conversation ouverte. L'heure de chaque message se lirait dans l'attribut `data-pre-plain-text` des bulles : à mesurer sur une session connectée avant de coder.
- **À construire** :
  - relever l'heure et le sens des messages, seulement dans les conversations que l'humain ouvre lui-même ;
  - calculer, par contact, ses heures de réponse rapide, sur le poste ;
  - trier la liste du jour sur la probabilité d'une réponse maintenant ;
  - au clic, ouvrir la conversation avec un brouillon, par la file de 03.
- **Pour le sens des messages**, reprendre `sel.sens()` (PR #40) : pointe de bulle, puis héritage du message précédent, puis coche. Mesuré le 28/11.
- **Fini quand** :
  - sur un jeu fixe d'horaires, le tri place en tête le contact attendu (test) ;
  - aucune conversation ne s'ouvre sans clic ;
  - un contact sans historique suffisant est signalé « pas assez de données », pas classé au hasard.

### 08 · Thermomètre d'intention

*« C'est combien ? Vous livrez à Bingerville ? » : chaud. « Je vais voir » : tiède. Le portefeuille s'affiche comme une carte de chaleur.*

- **Catalogue** : `thermometre`, catégorie `ia`, dépend de `commandes`, risque `automatisation-whatsapp`.
- **Existe** : l'observateur de commandes, qui classe déjà un message à partir des aperçus.
- **À construire** :
  - six classes de plus : prix, disponibilité, livraison, objection, plainte, urgence ;
  - une température par contact ;
  - une carte de chaleur du portefeuille ;
  - les objections relevées, gardées pour les outils 11 et 19.
- **Coût** : un appel d'IA par message classé. Afficher le coût estimé avant l'allumage, et proposer un classement local par mots-clés comme premier niveau.
- **Question ouverte** : l'envoi des aperçus à un fournisseur d'IA en ligne touche la ligne rouge sur la sortie des données (voir les questions au mainteneur).
- **Fini quand** :
  - un jeu de 60 messages réels anonymisés, étiquetés par le mainteneur, donne au moins le taux d'accord fixé avec lui ;
  - éteint, plus aucun appel d'IA n'a lieu.

### 09 · Fiche vivante

*Avant d'écrire à M. Kouassi : préfère les livraisons le samedi, a demandé du bleu deux fois, devis de mars resté sans suite.*

- **Catalogue** : `fiche-vivante`, catégorie `ventes`, dépend de `crm`, risque `automatisation-whatsapp`.
- **Existe** : les fiches CRM, les devis et factures, les commandes ; puis les vocaux transcrits (02) et les promesses (13), s'ils sont allumés.
- **À construire** :
  - une vue par client qui rassemble ces sources ;
  - un résumé tenu à jour, sur le modèle des salles de contexte d'EverRoom (étude, proposition G) ;
  - les sources facultatives lues seulement si leur fonctionnalité est active (`features.estActive`).
- **Données personnelles** : tout reste sur le poste. Aucun export sans action de l'utilisateur.
- **Fini quand** :
  - avec 02 et 13 éteints, la fiche s'affiche sans erreur ni appel vers eux ;
  - chaque ligne du résumé renvoie à sa source (devis, message, vocal).

## Fiches 10 à 12 : proposer

### 10 · Devis en 30 secondes

*Le client a décrit son besoin en trois messages. Un clic : les lignes du devis sont remplies, le PDF est prêt, Awa le glisse dans la conversation.*

- **Catalogue** : `devis-express`, catégorie `ventes`, dépend de `devis-factures` et `garde-compte`, risque `automatisation-whatsapp`.
- **Existe** :
  - les devis et leur PDF produit par Edge (v1.52.2) ;
  - le copilote, qui lit les 8 derniers messages ;
  - le lecteur de lignes de devis de 01 (`backend/telecommande/syntaxe.js`).
- **À construire** :
  - au clic, extraire les besoins des derniers messages de la conversation ouverte ;
  - remplir un devis brouillon, à relire, avec les prix du catalogue de produits ;
  - envoyer par glisser-déposer natif (méthode 5, `webContents.startDrag` vers la webview WhatsApp).
- **Prototype d'abord** : le glisser-déposer se prouve sur une page de dépôt de test, puis dans une vraie conversation, avant tout le reste. Le fichier doit arriver comme un dépôt humain, et l'humain appuie sur « Envoyer ».
- **Fini quand** :
  - sur 5 conversations réelles, les lignes sont justes ou signalées incertaines ;
  - le PDF glissé arrive dans la conversation (mesuré sur une session réelle), sans être envoyé automatiquement.

### 11 · Coach de négociation

*« C'est trop cher. » Le panneau propose trois réponses : la valeur, une alternative moins chère, un paiement en deux fois. Il rappelle aussi le prix plancher.*

- **Catalogue** : `coach-negociation`, catégorie `ia`, dépend de `agents`, risque `automatisation-whatsapp`.
- **Existe** : le copilote, qui lit les 8 derniers messages de la conversation ouverte.
- **À construire** :
  - une bibliothèque d'objections, enrichie par 08 s'il est allumé ;
  - trois réponses proposées, insérées en brouillon au clic, jamais envoyées ;
  - un prix plancher par produit, et un avertissement quand une remise passe dessous.
- **Règle de sécurité (v1.51.1)** : les messages des contacts ne vont jamais aux assistants CLI locaux, seulement au fournisseur d'IA en ligne configuré.
- **Fini quand** :
  - une remise sous le plancher déclenche l'avertissement (test) ;
  - les trois propositions apparaissent sur une conversation réelle, et rien n'est envoyé.

### 12 · Stock de poche

*« Vous l'avez en rouge, taille 42 ? » La réponse affiche le stock réel, deux alternatives proches et le délai de réassort.*

- **Catalogue** : `stock`, catégorie `ventes`, dépend de `devis-factures`, sans risque : la page ne lit pas WhatsApp. C'est le copilote de 11 qui consulte le stock.
- **À mesurer d'abord** : où vivent aujourd'hui les produits et leurs prix. Un catalogue de produits existe-t-il en dehors des lignes de devis ?
- **À construire** :
  - des produits avec variantes (couleur, taille), stock et délai de réassort ;
  - une recherche rapide qui propose deux alternatives proches ;
  - un outil de consultation pour le copilote, si 11 est allumé ;
  - les articles les plus demandés, venus de 08, pour orienter les achats.
- **À décider avec le mainteneur** : le stock baisse-t-il à la facture, ou à la main ?
- **Fini quand** : « rouge, taille 42 » trouve l'article, ou deux alternatives s'il est épuisé (test).

## Fiches 13 à 15 : conclure

### 13 · Détecteur de promesses

*Mardi, Awa a écrit « je vous envoie les photos demain ». Mercredi matin, la promesse est en tête de sa liste.*

- **Catalogue** : `promesses`, catégorie `ventes`, dépend de `taches`, risque `automatisation-whatsapp`.
- **Existe** :
  - la lecture de la conversation ouverte ;
  - le sens des messages, `sel.sens()` (PR #40, mesuré le 28/11) ;
  - la boîte de dépôt `rappels` (v16) et le lecteur de dates de 01.
- **À construire** :
  - lire les messages **envoyés par le commercial**, seulement dans les conversations qu'il ouvre ;
  - repérer les engagements datés : « demain », « jeudi », « je vous rappelle », « je vous envoie » ;
  - en faire une tâche à échéance, par la boîte de dépôt ;
  - reconnaître un message déjà traité quand la conversation est rouverte.
- **Fini quand** :
  - sur au moins 30 phrases réelles, avec et sans engagement, le taux de bonnes détections atteint le seuil fixé avec le mainteneur ;
  - rouvrir une conversation ne crée pas de tâche en double ;
  - les messages du client sont ignorés.

### 14 · Rapprochement Mobile Money

*Le client envoie la capture de son paiement Wave : 45 000 FCFA. La facture 118 passe « payée », et l'écart est signalé s'il y en a un.*

- **Catalogue** : `mobile-money`, catégorie `ventes`, dépend de `devis-factures`, risque `automatisation-whatsapp`.
- **Mesuré le 28/11** : une image reçue se lit depuis la page, sans clic (blob de 574 × 1020, JPEG de 46 Ko). L'extraction suit la méthode des vocaux.
- **À construire** :
  - sur clic de l'utilisateur sur une capture, lire le montant, la référence, la date et l'opérateur (Wave, Orange Money, MTN MoMo, Moov), par la vision du fournisseur d'IA configuré ;
  - rapprocher le paiement des factures ouvertes du contact ;
  - proposer « payée », ou signaler l'écart. L'utilisateur valide.
- **Données financières** : elles restent sur le poste. L'image ne part au fournisseur d'IA que sur clic. La lecture locale (OCR) est possible, mais lourde : en option.
- **Fini quand** :
  - 10 captures réelles anonymisées, d'au moins trois opérateurs, donnent le montant exact ;
  - aucune facture ne passe « payée » sans clic, et un écart de montant est toujours signalé.

### 15 · Relances d'impayés graduées

*J+1 : un rappel aimable avec la facture. J+7 : plus ferme. J+15 : une proposition d'échéancier. Chaque message attend le clic d'Awa.*

- **Catalogue** : `relances-impayes`, catégorie `ventes`, dépend de `devis-factures` et `garde-compte`, risque `automatisation-whatsapp`.
- **Existe** : les factures, avec leur statut et leur échéance.
- **À construire** :
  - un calendrier de relance par facture, réglable (par défaut J+1, J+7, J+15) ;
  - des brouillons dans le ton choisi ;
  - chaque jour, la liste des relances dues ;
  - au clic, la conversation s'ouvre avec le brouillon, par la file de 03. La facture se joint par glisser-déposer, une fois le prototype de 10 prouvé.
- **Fini quand** :
  - les dates de relance sont justes (test, mois courts et fin d'année compris) ;
  - une facture payée sort de la liste ;
  - rien n'est envoyé sans clic.

## Fiches 16 à 19 : livrer et fidéliser

### 16 · Appels manqués, rappels tenus

*Trois appels manqués pendant la livraison. Ils deviennent trois tâches « rappeler », la plus ancienne en premier.*

- **Catalogue** : `appels-manques`, catégorie `whatsapp`, dépend de `taches`, risque `automatisation-whatsapp`.
- **Non mesuré** : on ne sait pas encore si WhatsApp Web affiche les avis d'appel manqué. La première tâche est de le mesurer quand un appel manqué arrive naturellement. S'il n'est pas visible, l'outil s'arrête là : la PR rapporte la mesure, sans code.
- **À construire** :
  - lire les avis d'appel manqué affichés ;
  - en faire des tâches « rappeler », par la boîte de dépôt `rappels`, la plus ancienne en premier ;
  - ne pas créer de doublon.
- **Fini quand** : un appel manqué réel devient une tâche, une seule, sur l'application construite.

### 17 · Statuts qui vendent

*La nouvelle collection en statut, publiée à 20 h, l'heure où les réponses arrivent. Le lendemain, on sait quel statut a ouvert des conversations.*

- **Catalogue** : `statuts`, catégorie `ventes`, dépend de `taches`, risque `automatisation-whatsapp`.
- **Mesuré le 28/11**, sur son propre statut, ouvert par l'utilisateur :
  - le nombre de vues se lit par `[data-testid="status_seen_count_container"]` (aria-label « 23 vues ») ;
  - la fenêtre « Vu par » est `[role=dialog] [data-testid="confirm-popup"]`, avec une ligne par spectateur : `cell-frame-title` pour le nom, `cell-frame-secondary` pour l'heure ;
  - cette fenêtre est virtualisée (17 lignes sur 23 dans le DOM). Pour la lire en entier, c'est l'utilisateur qui fait défiler.
- **À construire** :
  - un calendrier de statuts et un rappel de publication. La publication reste manuelle ;
  - le compte des réponses reçues par statut (à mesurer : comment une réponse à un statut apparaît dans la conversation) ;
  - les curieux : ceux qui ont vu sans écrire, lus quand l'utilisateur ouvre lui-même la liste.
- **Lignes rouges propres** : ne jamais regarder les statuts des autres automatiquement, ni faire défiler à la place de l'utilisateur.
- **Fini quand** :
  - le rappel arrive à l'heure prévue ;
  - une réponse réelle à un statut est comptée au bon statut ;
  - un test échoue si un script fait défiler la fenêtre « Vu par ».

### 18 · Réveil des dormants

*Mme Touré commandait tous les mois, et rien depuis 50 jours. Un message lui est préparé, avec la nouveauté qui ressemble à ses achats.*

- **Catalogue** : `reveil-dormants`, catégorie `ventes`, dépend de `crm`, `commandes` et `garde-compte`, risque `automatisation-whatsapp`.
- **Existe** : les commandes, les factures et les contacts.
- **À construire** :
  - la récence, la fréquence et le montant, par client ;
  - un seuil de dormance qui suit le rythme habituel de chaque client, pas une valeur fixe ;
  - un brouillon avec la nouveauté la plus proche de ses achats (stock de 12, s'il est allumé) ;
  - au clic, l'ouverture de la conversation par la file de 03.
- **Fini quand** :
  - sur un jeu fixe, un client mensuel silencieux depuis 50 jours est dormant, et un client trimestriel silencieux depuis 50 jours ne l'est pas (test) ;
  - rien n'est envoyé sans clic.

### 19 · Ring d'entraînement

*Avant le salon, l'équipe s'entraîne contre une cliente difficile, jouée par l'IA, qui reprend les objections réellement entendues.*

- **Catalogue** : `ring-entrainement`, catégorie `ia`, dépend de `agents`, sans risque : il ne touche pas WhatsApp.
- **Existe** : les agents de WaCopilote. Un agent CLI local peut servir si `agents-cli-locaux` est allumé ; le risque `execution-locale` reste porté par cette fonctionnalité-là.
- **À construire** :
  - des personnages construits à partir des objections relevées par 08 et 11, **anonymisées** avant tout usage ;
  - une séance de jeu de rôle ;
  - une note sur la reformulation et sur la marge tenue (prix plancher de 11).
- **Fini quand** :
  - un test échoue si un nom, un numéro ou un montant lié à un contact entre dans un prompt ;
  - une séance complète est notée sur l'application construite.

## Vérification finale

Après la remise à zéro des limites du mainteneur, Claude reprend chaque PR au statut « PR ouverte », dans l'ordre des vagues. Il rend un commentaire sur la PR : ce qui est vérifié, ce qui est mesuré, ce qui manque. Le mainteneur décide ensuite de la fusion. Les dix points contrôlés :

- [ ] La fiche des quatre questions ouvre la PR. Chaque fait est daté (mesuré) ou lié (lu).
- [ ] L'entrée du catalogue respecte la règle : `defaut: false` (sauf la page de 03), le risque préventif, les dépendances, des surfaces complètes.
- [ ] Aucune ligne rouge n'est franchie. Claude relit les scripts de page et chaque appel au pilote.
- [ ] Toute action dans WhatsApp part d'un clic et passe par la file de 03.
- [ ] Les tests protègent vraiment : Claude rejoue des mutations avec témoin sur les gardes de l'outil.
- [ ] Sur l'application construite, éteindre l'outil arrête tout, y compris ce qui est injecté dans la page.
- [ ] Les textes existent dans les quatre langues, et la parité est verte.
- [ ] La migration est nouvelle, et aucune migration existante n'a changé (diff de `backend/db.js`).
- [ ] La branche est à jour sur `main`, et la CI est verte sur son dernier commit.
- [ ] Le poids de la page et le temps de démarrage sont mesurés, avant et après.

Ce qui demande un vrai téléphone ou une vraie clientèle (un QR scanné, une capture Wave, un appel manqué) reste à l'essai du mainteneur. Une vérification de Claude seule ne ferme pas un outil.

## Questions ouvertes pour le mainteneur

Ces neuf décisions changent le travail des collaborateurs. Chacune porte une proposition : la colonne Réponse est à remplir par le mainteneur, et une question sans réponse suit la proposition.

| # | Question | Proposition | Réponse |
| --- | --- | --- | --- |
| 1 | L'ordre « de 1 à 19 » (décision du 28/11) devient-il un ordre par vagues, pour travailler en parallèle ? | Oui : vagues 0 à 3, puis le numéro de l'outil à l'intérieur d'une vague. |  |
| 2 | La file d'actions de 03 rejoint-elle le noyau, toujours active ? | Oui. Seule la page `garde-compte` est une fonctionnalité, allumée par défaut. |  |
| 3 | Quels plafonds de départ pour la file de 03 ? | Des réglages prudents, fixés avec le mainteneur avant la PR. WhatsApp ne publie aucun seuil. |  |
| 4 | Les 17 autres outils arrivent-ils éteints (`defaut: false`) ? | Oui, y compris chez ceux qui mettent à jour. |  |
| 5 | Allumer un outil au Marketplace vaut-il l'« action explicite » de la ligne rouge, quand des données de contacts partent vers un fournisseur d'IA en ligne (08 automatiquement, 14 sur clic) ? | Non pour 08 : un consentement à part, et un classement local par mots-clés par défaut. Oui pour 14, puisque chaque envoi part d'un clic. |  |
| 6 | Faut-il un nouveau risque, `donnees-personnelles` ou `donnees-financieres`, pour 09 et 14 ? | À trancher. Il demande sa phrase dans les quatre langues et une ligne de plus dans la carte des risques. |  |
| 7 | Le stock de 12 baisse-t-il à la facture, ou à la main ? | À la facture payée, avec une correction manuelle possible. |  |
| 8 | Quels seuils de réussite pour 08 (classement) et 13 (promesses) ? | Fixés sur un jeu étiqueté par le mainteneur, avant le début du travail. |  |
| 9 | Qui fait valider la loi n° 2013-450 (ARTCI) pour les outils qui préparent des messages de prospection (04, 07, 15, 18) ? | Un juriste, avant la sortie publique de ces outils. |  |

## Sources

- [L'arsenal du commercial](https://claude.ai/artifact/JgBe9iHZ8JuMVXRABYPnYg) : la page du 28/11 avec les 19 logiciels, les cinq méthodes et les lignes rouges. Elle est privée : le mainteneur la partage aux collaborateurs.
- [Catalogue des fonctionnalités](https://github.com/auceps-dev-team/lunar-nova/blob/main/whatsapp-ai-saas/features/catalogue.json) et [tests de garde du catalogue](https://github.com/auceps-dev-team/lunar-nova/blob/main/whatsapp-ai-saas/backend/__tests__/featuresCatalogue.test.js), lus le 30/11 au commit `cdbe902`.
- [Étude des dépôts du Marketplace](https://github.com/auceps-dev-team/lunar-nova/blob/main/whatsapp-ai-saas/docs/MARKETPLACE_ETUDE_DEPOTS.md) : règles de poids (§5) et méthode d'intégration (§7).
- [CONTRIBUTING](https://github.com/auceps-dev-team/lunar-nova/blob/main/CONTRIBUTING.md) : processus de version.
- [Issue #30](https://github.com/auceps-dev-team/lunar-nova/issues/30) : le Marketplace et ses cinq voies de contrôle.
- [PR #40](https://github.com/auceps-dev-team/lunar-nova/pull/40) : le sens des messages, `sel.sens()`.
- [PR #46](https://github.com/auceps-dev-team/lunar-nova/pull/46) : l'app 01, modèle complet d'un outil.
- [WaCopilote v1.53.0, pré-version](https://github.com/auceps-dev-team/wacopilote-releases/releases/tag/v1.53.0) : la base de départ de tous les outils.
- [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) : itinéraires sans clé (outil 06).
- FAQ WhatsApp « Click to chat » : les liens `wa.me` avec texte pré-rempli (outil 04), lue le 28/11 et citée dans la page de l'arsenal.
