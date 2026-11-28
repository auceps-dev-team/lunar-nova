#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
let dotenv;
try {
    dotenv = require('dotenv');
} catch {
    dotenv = require('../backend/node_modules/dotenv');
}

// Chargement de l'environnement backend en mode silencieux (anti-pollution de stdout pour le format JSON)
const backendEnvPath = path.join(__dirname, '../backend/.env');
if (fs.existsSync(backendEnvPath)) {
    dotenv.config({ path: backendEnvPath, quiet: true });
}
dotenv.config({ quiet: true });

const pkg = require('../package.json');
const { terminerCommande } = require('./lib/helpers.cjs');
const { fonctionnalites } = require('../backend/featuresCatalogue');

// Commandes (constat R10 de l’audit du 29/09/2026). Marketplace (ticket #30,
// PR 3) : le module d'une commande n'est chargé qu'après le contrôle de sa
// fonctionnalité, après l'amorçage de l'environnement ci-dessus. Une
// fonctionnalité éteinte ne charge donc aucun code (règle 5.2 de l'étude).
const COMMANDES = {
    'list-agents': () => require('./commands/agents.cjs').handleListAgents,
    'list': () => require('./commands/agents.cjs').handleListAgents,
    'run': () => require('./commands/agents.cjs').handleRun,
    'chat': () => require('./commands/agents.cjs').handleRun,
    'status': () => require('./commands/status.cjs').handleStatus,
    'pipeline': () => require('./commands/pipeline.cjs').handlePipeline,
    'prospect': () => require('./commands/prospect.cjs').handleProspect,
    'documents': () => require('./commands/documents.cjs').handleDocuments,
    'quotes': () => require('./commands/quotes.cjs').handleQuotes,
    'instances': () => require('./commands/instances.cjs').handleInstances,
    'contacts': () => require('./commands/contacts.cjs').handleContacts,
    'segments': () => require('./commands/segments.cjs').handleSegments,
};

// Fonctionnalité de chaque commande, lue dans le catalogue
// (featuresCatalogue.test.js vérifie que chaque commande y figure).
const FONCTIONNALITE_DE_LA_COMMANDE = new Map(fonctionnalites.flatMap((f) => f.surfaces.cli.map((c) => [c, f])));

// Valeur de retour de main() quand le serveur MCP tourne : le processus vit
// tant que le client reste connecté, il ne faut pas le terminer.
const SERVEUR_DEMARRE = Symbol('serveur MCP démarré');

/**
 * Commande d'une fonctionnalité éteinte : message sur stderr (JSON avec
 * --json, comme les autres erreurs du CLI), code de sortie 1.
 */
function refuserCommande(command, feature, json) {
    const message = feature === 'mcp-externe'
        ? 'La fonctionnalité « mcp-externe » est désactivée : le serveur MCP de WaCopilote ne démarre pas.'
        : `La fonctionnalité « ${feature} » est désactivée : la commande « ${command} » n'est pas disponible.`;
    if (json) {
        console.error(JSON.stringify({ success: false, error: message, code: 'FEATURE_DISABLED', feature, command }, null, 2));
    } else {
        console.error(`\x1b[31m${message}\x1b[0m\nElle s'active depuis l'application WaCopilote.`);
    }
    return 1;
}

/**
 * Affiche l'aide et la documentation de la CLI.
 */
function printHelp() {
    console.log(`
\x1b[1m\x1b[32mWaCopilote CLI\x1b[0m \x1b[90mv${pkg.version}\x1b[0m — Interface en ligne de commande pour le pilotage d'agents IA

\x1b[1mUSAGE :\x1b[0m
  wacopilote <commande> [options]
  node bin/wacopilote.cjs <commande> [options]

\x1b[1mCOMMANDES DISPONIBLES :\x1b[0m
  \x1b[36mlist-agents\x1b[0m                      Lister les 26 personas IA configurés
  \x1b[36mrun\x1b[0m                              Exécuter un agent IA avec un prompt
  \x1b[36mprospect search\x1b[0m                  Recherche de leads ad-hoc (Google Maps, GoAfrica, Annuaire CI)
  \x1b[36mpipeline create|prospect|save-contacts|generate-messages|organize|cards|run\x1b[0m
                                   Wizard de prospection -> liste -> messages -> planning
  \x1b[36mdocuments list|get|create|update|delete\x1b[0m
                                   Gérer les documents texte générés par l'IA
  \x1b[36mquotes list|get|create|update|delete|export-pdf\x1b[0m
                                   Gérer les devis (export PDF autonome, via Chromium headless)
  \x1b[36mcontacts list|get|create|update|delete|assign\x1b[0m
                                   Gérer les contacts CRM (filtres segment/liste, assignation)
  \x1b[36msegments list|create|delete\x1b[0m
                                   Gérer les segments de contacts
  \x1b[36minstances list|open-chat\x1b[0m        Lister/piloter les instances WhatsApp déjà connectées
  \x1b[36mmcp\x1b[0m                              Démarrer le serveur MCP (Model Context Protocol stdio)
  \x1b[36mstatus\x1b[0m                           Vérifier la configuration locale (DB, clés, API)
  \x1b[36mversion\x1b[0m, \x1b[36m-v\x1b[0m, \x1b[36m--version\x1b[0m         Afficher la version de WaCopilote
  \x1b[36mhelp\x1b[0m, \x1b[36m-h\x1b[0m, \x1b[36m--help\x1b[0m               Afficher cette aide

\x1b[1mOPTIONS POUR 'run' :\x1b[0m
  \x1b[33m--agent <id>\x1b[0m                     Identifiant de l'agent (ex: copywriter, ella, seo_specialist)
  \x1b[33m--prompt <texte>\x1b[0m                 Message ou prompt à envoyer à l'agent
  \x1b[33m--file <chemin>\x1b[0m                  Chemin vers un fichier texte contenant le prompt
  \x1b[33m--provider <nom>\x1b[0m                 Fournisseur IA forcé (gemini, openrouter, nvidia, ollama)
  \x1b[33m--model <id>\x1b[0m                     Modèle IA forcé (ex: gemini-2.5-flash, meta/llama-3.3-70b-instruct)
  \x1b[33m--format <text|json>\x1b[0m             Format de sortie souhaité (défaut: text)
  \x1b[33m--json\x1b[0m                           Renvoyer le résultat complet sous forme d'objet JSON

\x1b[1mOPTIONS POUR 'pipeline run --auto' :\x1b[0m
  \x1b[33m--brief <texte>\x1b[0m                  Brief de prospection en langage naturel
  \x1b[33m--list-name <nom>\x1b[0m                Crée une nouvelle liste de contacts pour les leads trouvés
  \x1b[33m--list-id <id>\x1b[0m                   Utilise une liste de contacts existante
  \x1b[33m--segment-name <nom>\x1b[0m             Crée ou utilise un segment de contacts nommé
  \x1b[33m--segment-id <id>\x1b[0m                Utilise un segment de contacts existant

\x1b[1mEXEMPLES :\x1b[0m
  $ wacopilote list-agents
  $ wacopilote run --agent copywriter --prompt "Rédige une accroche WhatsApp pour une boulangerie"
  $ cat brief.txt | wacopilote run --agent outbound_strategist --json
  $ wacopilote run --agent seo_specialist --file ./keywords.txt --provider openrouter
  $ wacopilote prospect search --query "institut de beauté" --zone "Abidjan" --json
  $ wacopilote pipeline run --brief "10 boutiques de vêtements à Abidjan" --auto --list-name "Prospects Abidjan" --segment-name "Mode"
  $ wacopilote pipeline cards --run-id 3 --json
  $ wacopilote documents create --title "Argumentaire" --content "..." --json
  $ wacopilote quotes create --client-name "Boutique X" --data '{"items":[{"description":"Robe","qty":2,"price":15000}]}'
  $ wacopilote quotes export-pdf 5 --out ./devis-5.pdf
  $ wacopilote instances list --json
  $ wacopilote instances open-chat --instance wa-tab-123 --phone 2250700000000 --message "Bonjour !"
  $ wacopilote mcp
`);
}

/**
 * Point d'entrée principal de la CLI.
 */
async function main() {
    const rawArgs = process.argv.slice(2);
    const command = rawArgs[0] ? rawArgs[0].toLowerCase() : '';

    if (!command || command === 'help' || command === '-h' || command === '--help') {
        printHelp();
        return;
    }

    if (command === 'version' || command === '-v' || command === '--version') {
        console.log(`WaCopilote v${pkg.version}`);
        return;
    }

    if (!Object.hasOwn(COMMANDES, command) && command !== 'mcp') {
        console.error(`\x1b[31mCommande inconnue : '${command}'. Tapez 'wacopilote help' pour voir la liste des commandes.\x1b[0m`);
        process.exit(1);
    }

    // Contrôle de la fonctionnalité, relu dans la base à chaque commande. Le
    // noyau n'en a pas besoin. Une commande hors catalogue est refusée.
    const fonctionnalite = FONCTIONNALITE_DE_LA_COMMANDE.get(command);
    if (!fonctionnalite) return refuserCommande(command, 'inconnue', rawArgs.includes('--json'));
    if (!fonctionnalite.noyau && !(await require('../backend/features').estActive(fonctionnalite.id))) {
        return refuserCommande(command, fonctionnalite.id, rawArgs.includes('--json'));
    }

    if (command === 'mcp') {
        // Lance le serveur MCP sur stdio
        const { startMcpServer } = require('../backend/mcp/wacopiloteMcpServer');
        await startMcpServer();
        return SERVEUR_DEMARRE;
    }

    await COMMANDES[command]()(rawArgs.slice(1));
}

// Sortie naturelle, stdout vidé : voir terminerCommande (lib/helpers.cjs).
main().then((code) => {
    if (code !== SERVEUR_DEMARRE) terminerCommande(code || 0);
}).catch((err) => {
    console.error(`\x1b[31mErreur inattendue : ${err.message}\x1b[0m`);
    terminerCommande(1);
});
