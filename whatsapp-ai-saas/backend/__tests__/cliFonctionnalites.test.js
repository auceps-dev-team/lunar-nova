// @vitest-environment node
//
// Marketplace (ticket #30, PR 3) : le CLI et le serveur MCP respectent l'état
// des fonctionnalités. Processus réels, comme cliSortie.test.js et
// cliMcpFlow.test.js : `node bin/wacopilote.cjs …` et une vraie session
// `wacopilote mcp` en JSON-RPC sur stdio.
//
// L'état est écrit par ce test dans la base du dossier jetable, avec
// features.definir, pendant que le CLI ou le serveur MCP tournent dans un
// autre processus : c'est le cas réel, où l'utilisateur bascule une
// fonctionnalité dans l'application pendant qu'un client MCP est connecté.
//
// Isolation : dossier créé par mkdtemp, jamais la base réelle. Aucune
// commande ni aucun outil appelé ici ne contacte le backend (port 3000).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const db = require('../db');
const features = require('../features');

const ROOT = path.resolve(__dirname, '..', '..');
const BIN = path.join(ROOT, 'bin', 'wacopilote.cjs');
const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT, 'features/catalogue.json'), 'utf8'));
const outilsDe = (id) => catalogue.fonctionnalites.find((f) => f.id === id).surfaces.mcp;

let dossier;
let env;

beforeAll(async () => {
    dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'wacopilote-cli-fonctionnalites-'));
    env = { ...process.env, USER_DATA_PATH: dossier };
    // La base que le CLI ouvrira (USER_DATA_PATH/database.sqlite), créée ici.
    db.__setDbFileForTests(path.join(dossier, 'database.sqlite'));
    expect(await db.initDB()).toBe(true);
}, 30000);

afterAll(() => {
    try { fs.rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); } catch { /* base encore ouverte */ }
});

// Préchargé dans le CLI : consigne chaque module de commande chargé.
function espionDesCommandes() {
    const espion = path.join(dossier, 'espion-commandes.cjs');
    fs.writeFileSync(espion, `
const fs = require('fs');
const Module = require('module');
const charger = Module._load;
Module._load = function (requete, parent, ...reste) {
    if (/commands[\\\\/][\\w-]+\\.cjs$/.test(requete)) fs.appendFileSync(process.env.JOURNAL_COMMANDES, requete + '\\n');
    return charger.call(this, requete, parent, ...reste);
};
`);
    return espion;
}

function cli(args, { journal } = {}) {
    const prechargement = journal ? ['-r', espionDesCommandes()] : [];
    const r = spawnSync(process.execPath, [...prechargement, BIN, ...args], {
        env: { ...env, ...(journal ? { JOURNAL_COMMANDES: journal } : {}) },
        encoding: 'utf8',
        timeout: 30000,
    });
    const charges = journal && fs.existsSync(journal)
        ? fs.readFileSync(journal, 'utf8').split('\n').filter(Boolean).map((l) => path.basename(l))
        : [];
    return { code: r.status, stdout: r.stdout, stderr: r.stderr, charges };
}

describe('CLI — commandes d\'une fonctionnalité éteinte', { timeout: 60000 }, () => {
    it('active : la commande s\'exécute, et seul son module est chargé', async () => {
        await features.definir('redaction', true);
        const journal = path.join(dossier, 'charges-active.log');
        const r = cli(['documents', 'list', '--json'], { journal });
        expect(r.code, r.stderr).toBe(0);
        expect(JSON.parse(r.stdout.slice(r.stdout.indexOf('{')))).toMatchObject({ success: true });
        expect(r.charges).toEqual(['documents.cjs']);
    });

    it('éteinte : code 1, message qui nomme la fonctionnalité, et aucun module de commande chargé', async () => {
        await features.definir('redaction', false);
        const journal = path.join(dossier, 'charges-eteinte.log');
        const r = cli(['documents', 'list'], { journal });
        expect(r.code).toBe(1);
        expect(r.stderr).toContain('La fonctionnalité « redaction » est désactivée : la commande « documents » n\'est pas disponible.');
        expect(r.stdout).toBe('');
        expect(r.charges).toEqual([]);
    });

    it('éteinte, avec --json : l\'erreur est un objet JSON sur stderr, comme les autres erreurs du CLI', async () => {
        await features.definir('redaction', false);
        const r = cli(['documents', 'list', '--json']);
        expect(r.code).toBe(1);
        expect(JSON.parse(r.stderr.slice(r.stderr.indexOf('{')))).toEqual({
            success: false,
            error: 'La fonctionnalité « redaction » est désactivée : la commande « documents » n\'est pas disponible.',
            code: 'FEATURE_DISABLED',
            feature: 'redaction',
            command: 'documents',
        });
        await features.definir('redaction', true);
    });

    it('les alias suivent leur fonctionnalité : list et chat sont des commandes d\'agents', async () => {
        // agents est requise par pipeline et redaction : on les éteint d'abord.
        await features.definir('pipeline', false);
        await features.definir('redaction', false);
        await features.definir('agents', false);
        try {
            for (const alias of ['list', 'chat', 'list-agents', 'run']) {
                const r = cli([alias]);
                expect(r.code, alias).toBe(1);
                expect(r.stderr, alias).toContain('« agents » est désactivée');
            }
        } finally {
            await features.definir('agents', true);
            await features.definir('redaction', true);
            await features.definir('pipeline', true);
        }
    });

    it('le noyau répond même si tout le reste est éteint', async () => {
        await features.definir('pipeline', false);
        await features.definir('prospection', false);
        try {
            const r = cli(['--version']);
            expect(r.code).toBe(0);
            expect(r.stdout).toMatch(/^WaCopilote v\d/);
            expect(cli(['help']).code).toBe(0);
        } finally {
            await features.definir('prospection', true);
            await features.definir('pipeline', true);
        }
    });
});

describe('wacopilote mcp — refus de démarrer', { timeout: 60000 }, () => {
    it('mcp-externe éteinte : le serveur ne démarre pas, code 1 et message clair', async () => {
        await features.definir('mcp-externe', false);
        try {
            const r = cli(['mcp']);
            expect(r.code).toBe(1);
            expect(r.stderr).toContain('La fonctionnalité « mcp-externe » est désactivée : le serveur MCP de WaCopilote ne démarre pas.');
            expect(r.stdout).toBe('');
        } finally {
            await features.definir('mcp-externe', true);
        }
    });

    // Le CLI refuse avant d'appeler le serveur : cette garde couvre un autre
    // appelant de startMcpServer.
    it('startMcpServer appelé directement refuse aussi de démarrer', async () => {
        const { startMcpServer, OutilDesactive } = require('../mcp/wacopiloteMcpServer');
        await features.definir('mcp-externe', false);
        try {
            await expect(startMcpServer()).rejects.toBeInstanceOf(OutilDesactive);
        } finally {
            await features.definir('mcp-externe', true);
        }
    });
});

function sessionMcp() {
    const proc = spawn(process.execPath, [BIN, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'], env });
    const rl = readline.createInterface({ input: proc.stdout, terminal: false });
    const attente = new Map();
    let prochain = 1;
    rl.on('line', (ligne) => {
        let msg;
        try { msg = JSON.parse(ligne); } catch { return; }
        if (msg.id != null && attente.has(msg.id)) {
            attente.get(msg.id)(msg);
            attente.delete(msg.id);
        }
    });
    return {
        appel(method, params = {}) {
            const id = prochain++;
            return new Promise((resolve, reject) => {
                const minuteur = setTimeout(() => reject(new Error(`délai MCP dépassé sur ${method}`)), 30000);
                attente.set(id, (msg) => { clearTimeout(minuteur); resolve(msg); });
                proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
            });
        },
        async noms() {
            return (await this.appel('tools/list')).result.tools.map((t) => t.name);
        },
        arreter() { rl.close(); proc.kill(); },
    };
}

describe('wacopilote mcp — outils selon l\'état, relu à chaque liste et à chaque appel', { timeout: 60000 }, () => {
    let session;

    beforeAll(async () => {
        await features.definir('redaction', false);
        session = sessionMcp();
        await session.appel('initialize');
    });

    afterAll(async () => {
        session.arreter();
        await features.definir('mcp-externe', true);
        await features.definir('redaction', true);
    });

    it('une fonctionnalité éteinte disparaît de tools/list, les autres restent', async () => {
        const noms = await session.noms();
        for (const outil of outilsDe('redaction')) expect(noms, outil).not.toContain(outil);
        for (const outil of [...outilsDe('crm'), ...outilsDe('agents'), ...outilsDe('noyau')]) expect(noms, outil).toContain(outil);
    });

    it('l\'appel d\'un outil éteint est refusé, avec le motif lisible par programme', async () => {
        const r = await session.appel('tools/call', { name: 'list_documents', arguments: {} });
        expect(r.error).toMatchObject({
            code: -32000,
            message: 'La fonctionnalité « redaction » est désactivée : l\'outil « list_documents » n\'est pas disponible.',
            data: { code: 'FEATURE_DISABLED', feature: 'redaction' },
        });
    });

    it('rallumée pendant la session, la fonctionnalité revient sans redémarrer le serveur', async () => {
        await features.definir('redaction', true);
        expect(await session.noms()).toEqual(expect.arrayContaining(outilsDe('redaction')));
        const r = await session.appel('tools/call', { name: 'list_documents', arguments: {} });
        expect(r.error).toBeUndefined();
        expect(JSON.parse(r.result.content[0].text)).toMatchObject({ documents: [], count: 0 });
    });

    it('mcp-externe éteinte pendant la session : plus aucun outil, et tout appel est refusé', async () => {
        await features.definir('mcp-externe', false);
        expect(await session.noms()).toEqual([]);
        const r = await session.appel('tools/call', { name: 'list_documents', arguments: {} });
        expect(r.error.data).toEqual({ code: 'FEATURE_DISABLED', feature: 'mcp-externe' });
        expect(r.error.message).toBe('La fonctionnalité « mcp-externe » est désactivée : le serveur MCP de WaCopilote n\'est pas disponible.');
    });
});
