const readline = require('readline');
const pkg = require('../../package.json');

// Outils regroupés par domaine (constat R9 de l’audit du 29/09/2026). L’ordre
// des domaines reproduit l’ordre d’origine de la liste. Le domaine « photo »
// (generate_photo) a été retiré avec la génération d'image.
const DOMAINS = [
    require('./tools/agents'),
    require('./tools/orders'),
    require('./tools/pipeline'),
    require('./tools/documents'),
    require('./tools/quotes'),
    require('./tools/whatsapp'),
    require('./tools/crm')
];

const MCP_TOOLS = DOMAINS.flatMap((d) => d.definitions);

// Objet sans prototype : un nom comme « constructor » ou « toString » doit
// donner « Outil inconnu », comme le faisait le `switch`, et non une méthode
// héritée d’Object.
const HANDLERS = Object.assign(Object.create(null), ...DOMAINS.map((d) => d.handlers));

// ── Marketplace (ticket #30, PR 3) ─────────────────────────────────────────
// Un outil n'est listé et appelable que si sa fonctionnalité est active, et
// aucun ne l'est si mcp-externe est éteinte. L'état est relu à chaque liste
// et à chaque appel : ce serveur tourne dans un autre processus que
// l'application, et l'utilisateur peut basculer pendant qu'un client est
// connecté. La fonctionnalité de chaque outil vient du catalogue
// (featuresCatalogue.test.js vérifie que chaque outil y figure).
const features = require('../features');
const { fonctionnalites } = require('../featuresCatalogue');

const FONCTIONNALITE_DE_L_OUTIL = new Map(fonctionnalites.flatMap((f) => f.surfaces.mcp.map((outil) => [outil, f.id])));

class OutilDesactive extends Error {
    constructor(outil, feature) {
        super(feature === 'mcp-externe'
            ? 'La fonctionnalité « mcp-externe » est désactivée : le serveur MCP de WaCopilote n\'est pas disponible.'
            : `La fonctionnalité « ${feature} » est désactivée : l'outil « ${outil} » n'est pas disponible.`);
        this.code = 'FEATURE_DISABLED';
        this.feature = feature;
    }
}

const activesMaintenant = async () => new Set((await features.etat()).filter((f) => f.enabled).map((f) => f.id));

/**
 * Outils disponibles maintenant : ceux des fonctionnalités actives, aucun si
 * mcp-externe est éteinte. Un outil absent du catalogue n'est jamais listé.
 */
async function outilsDisponibles() {
    const actives = await activesMaintenant();
    if (!actives.has('mcp-externe')) return [];
    return MCP_TOOLS.filter((outil) => actives.has(FONCTIONNALITE_DE_L_OUTIL.get(outil.name)));
}

/**
 * Traite l'exécution d'un outil MCP.
 * @throws {OutilDesactive} si mcp-externe ou la fonctionnalité de l'outil est éteinte
 */
async function handleToolCall(name, args) {
    const handler = HANDLERS[name];
    if (!handler) {
        throw new Error(`Outil inconnu : '${name}'`);
    }
    const actives = await activesMaintenant();
    if (!actives.has('mcp-externe')) throw new OutilDesactive(name, 'mcp-externe');
    // Un outil hors catalogue est refusé : on ne sait pas quelle fonctionnalité l'ouvre.
    const feature = FONCTIONNALITE_DE_L_OUTIL.get(name);
    if (!actives.has(feature)) throw new OutilDesactive(name, feature || 'inconnue');
    return handler(args);
}

/**
 * Démarre le serveur MCP en écoute sur stdio selon la spécification JSON-RPC 2.0.
 */
async function startMcpServer() {
    // mcp-externe éteinte : le serveur ne démarre pas (le CLI le vérifie déjà
    // avant de l'appeler ; ceci couvre un autre appelant).
    if (!(await features.estActive('mcp-externe'))) throw new OutilDesactive(null, 'mcp-externe');

    // Redirection stricte de console.log vers stderr pendant toute l'exécution du serveur MCP.
    // Garantit l'immunité absolue contre la pollution du canal JSON-RPC sur stdout.
    console.log = (...args) => {
        console.error(...args);
    };

    const rl = readline.createInterface({
        input: process.stdin,
        output: null,
        terminal: false
    });

    const sendResponse = (id, result = null, error = null) => {
        const payload = { jsonrpc: '2.0', id };
        if (error) {
            payload.error = {
                code: error.code || -32000,
                message: error.message || 'Erreur interne MCP'
            };
            if (error.data) payload.error.data = error.data;
        } else {
            payload.result = result;
        }
        process.stdout.write(JSON.stringify(payload) + '\n');
    };

    rl.on('line', async (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;

        let request;
        try {
            request = JSON.parse(trimmed);
        } catch {
            sendResponse(null, null, { code: -32700, message: 'Parse error: JSON invalide' });
            return;
        }

        const { id, method, params } = request;

        try {
            switch (method) {
                case 'initialize':
                    sendResponse(id, {
                        protocolVersion: '2024-11-05',
                        serverInfo: {
                            name: 'wacopilote-mcp-server',
                            version: pkg.version
                        },
                        capabilities: {
                            tools: {}
                        }
                    });
                    break;

                case 'notifications/initialized':
                    // Notification client sans id de réponse
                    break;

                case 'ping':
                    sendResponse(id, {});
                    break;

                case 'tools/list':
                    sendResponse(id, { tools: await outilsDisponibles() });
                    break;

                case 'tools/call': {
                    const toolName = params && params.name;
                    const toolArgs = (params && params.arguments) || {};
                    const data = await handleToolCall(toolName, toolArgs);
                    sendResponse(id, {
                        content: [
                            {
                                type: 'text',
                                text: typeof data === 'string' ? data : JSON.stringify(data, null, 2)
                            }
                        ]
                    });
                    break;
                }

                default:
                    if (id !== undefined && id !== null) {
                        sendResponse(id, null, { code: -32601, message: `Méthode non supportée: ${method}` });
                    }
                    break;
            }
        } catch (err) {
            if (id !== undefined && id !== null) {
                // Outil éteint : le client reçoit le motif lisible par programme.
                const data = err instanceof OutilDesactive ? { code: err.code, feature: err.feature } : undefined;
                sendResponse(id, null, { code: -32000, message: err.message, data });
            }
        }
    });

    // Journalisation de démarrage sur stderr (pour ne pas perturber le protocole JSON-RPC sur stdout)
    console.error(`[WaCopilote MCP] Serveur démarré sur stdio (v${pkg.version})`);
}

module.exports = {
    MCP_TOOLS,
    outilsDisponibles,
    handleToolCall,
    startMcpServer,
    OutilDesactive
};
