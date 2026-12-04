// Sonde du Marketplace sur l'application construite (ticket #30, §6).
//
// Comme smoke.spec.js, elle lance la vraie application : renderer de dist/,
// backend forké, et un dossier de données jetable (--user-data-dir), jamais le
// profil réel. Le CLI et le serveur MCP sont lancés en processus réels sur le
// même dossier de données que l'application.
//
// Deux installations :
//   - neuve : valeurs par défaut, « prospection » éteinte puis rallumée par la
//     page Marketplace, et les deux accès externes (« Agents CLI locaux »,
//     « MCP externe ») ;
//   - mise à jour d'une base 1.52.5 (e2e/fixtures/base-1.52.5.sql).
//
// Langue : l'assistant d'accueil est passé sans rien choisir, donc en
// français, sa langue par défaut. Les textes vérifiés sont ceux de fr.json.
//
// Prérequis : ceux de smoke.spec.js (npx install-electron, npm run build).
// Sous Linux sans affichage : xvfb-run -a npm run test:e2e.
import { test, expect } from '@playwright/test';
import { _electron } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(__dirname, '..');
const MAIN_CJS = path.join(RACINE, 'electron', 'main.cjs');
const BIN = path.join(RACINE, 'bin', 'wacopilote.cjs');
const API = 'http://127.0.0.1:3000';
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(RACINE, 'features', 'catalogue.json'), 'utf8')).fonctionnalites;

// Liste fermée des agents CLI, lue dans le code qui la tient.
const LISTE_FERMEE = JSON.parse(fs.readFileSync(path.join(RACINE, 'backend', 'services', 'externalAgentRunner.js'), 'utf8')
    .match(/ALLOWED_COMMANDS\s*=\s*(?:Object\.freeze\()?(\[[^\]]*\])/)[1].replace(/'/g, '"').replace(/,\s*\]$/, ']'));

// Fonctionnalités que la migration v13 a trouvées en place (FONCTIONNALITES_V13,
// backend/db.js) : une installation mise à jour les garde toutes actives, sauf
// notes-vocales, qui reprend son réglage.
const FONCTIONNALITES_V13 = ['noyau', 'crm', 'commandes', 'notes-vocales', 'prospection', 'pipeline', 'agents',
    'redaction', 'devis-factures', 'analyses', 'taches', 'mcp-externe', 'agents-cli-locaux'];

const CLE_PATH = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';

// Ports fixes de l'application : l'API locale et le CDP (electron/main.cjs).
// Si l'un répond déjà, l'application installée tourne sans doute sur ce
// poste : la sonde parlerait alors à son backend, donc à ses vraies données.
const PORTS_DE_L_APPLICATION = [3000, 8315];

function portOccupe(port) {
    return new Promise((resolve) => {
        const s = net.connect({ host: '127.0.0.1', port });
        s.setTimeout(2000, () => { s.destroy(); resolve(false); });
        s.once('connect', () => { s.destroy(); resolve(true); });
        s.once('error', () => resolve(false));
    });
}

async function exigerPortsLibres() {
    for (const port of PORTS_DE_L_APPLICATION) {
        if (await portOccupe(port)) throw new Error(`Port ${port} déjà pris : l'application installée tourne-t-elle ? La sonde ne se lance pas à côté d'elle.`);
    }
}

/**
 * Environnement sans rien qui désigne une base ou une clé réelle, puis les
 * variables propres au lancement. L'ordre compte : retirer USER_DATA_PATH
 * après l'avoir posé ferait ouvrir au CLI la base réelle de l'application
 * installée (%APPDATA%/WaCopilote).
 */
function environnementPropre(extra = {}) {
    const env = { ...process.env };
    for (const k of ['USER_DATA_PATH', 'WACOPILOTE_MASTER_KEY', 'WACOPILOTE_LOCAL_DB']) delete env[k];
    return { ...env, ...extra };
}

/** Environnement du CLI et du serveur MCP : le dossier de données du test, rien d'autre. */
function environnementCli(userDataDir) {
    const env = environnementPropre({ USER_DATA_PATH: userDataDir });
    delete env.PORT;
    delete env.BACKEND_PORT;
    if (env.USER_DATA_PATH !== userDataDir || !userDataDir.startsWith(os.tmpdir())) {
        throw new Error(`dossier de données du CLI hors du dossier temporaire : ${env.USER_DATA_PATH}`);
    }
    return env;
}

async function lancerApplication(userDataDir, env = {}) {
    const app = await _electron.launch({
        args: [`--user-data-dir=${userDataDir}`, MAIN_CJS],
        // NODE_ENV absent : mode production, comme chez l'utilisateur.
        env: environnementPropre({ NODE_ENV: '', ...env }),
    });
    const page = await app.firstWindow();
    page.on('crash', () => { throw new Error('Le processus renderer a planté'); });
    await page.waitForLoadState('domcontentloaded');
    return { app, page };
}

/** Appels à l'API locale avec le jeton du dossier de données. */
function clientApi(userDataDir) {
    return async (methode, chemin, corps) => {
        const jeton = fs.readFileSync(path.join(userDataDir, 'api-token'), 'utf8').trim();
        const r = await fetch(`${API}${chemin}`, {
            method: methode,
            headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
            body: corps === undefined ? undefined : JSON.stringify(corps),
        });
        const texte = await r.text();
        let json = null;
        try { json = JSON.parse(texte); } catch { /* corps non JSON */ }
        return { status: r.status, json, texte };
    };
}

async function attendreBackend(api) {
    await expect.poll(async () => {
        try { return (await api('GET', '/api/features')).status; } catch { return 0; }
    }, { timeout: 60_000 }).toBe(200);
}

const etatDe = async (api) => Object.fromEntries((await api('GET', '/api/features')).json.data.map((f) => [f.id, f.enabled]));

/** Le CLI, en processus réel, sur le dossier de données de l'application. */
function cli(userDataDir, args) {
    return spawnSync(process.execPath, [BIN, ...args], { env: environnementCli(userDataDir), encoding: 'utf8', timeout: 60_000, input: '' });
}

/** Refus du CLI avec --json : l'objet écrit sur stderr. */
function refusJson(r) {
    try { return JSON.parse(r.stderr.slice(r.stderr.indexOf('{'), r.stderr.lastIndexOf('}') + 1)); } catch { return null; }
}

/** Noms des outils listés par une vraie session `wacopilote mcp`. */
function outilsMcp(userDataDir) {
    return new Promise((resolve, reject) => {
        const proc = spawn(process.execPath, [BIN, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'], env: environnementCli(userDataDir) });
        const rl = readline.createInterface({ input: proc.stdout, terminal: false });
        const minuteur = setTimeout(() => { proc.kill(); reject(new Error('délai MCP dépassé')); }, 30_000);
        proc.on('exit', (code) => { clearTimeout(minuteur); reject(new Error(`wacopilote mcp terminé (code ${code})`)); });
        rl.on('line', (ligne) => {
            let msg;
            try { msg = JSON.parse(ligne); } catch { return; }
            if (msg.id !== 2) return;
            clearTimeout(minuteur);
            proc.removeAllListeners('exit');
            rl.close();
            proc.kill();
            resolve(msg.result ? msg.result.tools.map((t) => t.name) : []);
        });
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
    });
}

/**
 * Faux programmes placés en tête du PATH de l'application : les agents de la
 * liste fermée, et les programmes que la détection essayait avant la PR 5
 * (#49). Chacun note son nom dans un journal : la sonde voit ce que
 * l'application lance vraiment, et non ce qu'elle en dit.
 */
function fauxProgrammes(dossier) {
    const journal = path.join(dossier, 'lances.txt');
    for (const nom of [...LISTE_FERMEE, 'python', 'git', 'gh', 'gcloud']) {
        if (process.platform === 'win32') {
            fs.writeFileSync(path.join(dossier, `${nom}.cmd`), `@echo off\r\necho ${nom}>>"${journal}"\r\necho ${nom} 0.0.0-sonde\r\n`);
        } else {
            const p = path.join(dossier, nom);
            fs.writeFileSync(p, `#!/bin/sh\necho ${nom} >> '${journal}'\necho ${nom} 0.0.0-sonde\n`);
            fs.chmodSync(p, 0o755);
        }
    }
    return () => (fs.existsSync(journal) ? fs.readFileSync(journal, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : []);
}

/**
 * Passe l'assistant d'accueil d'un profil neuf en choisissant le français
 * (son nom s'affiche dans sa propre langue, quelle que soit celle du poste),
 * sans rien remplir d'autre.
 */
async function passerAccueil(page) {
    const accueil = page.locator('div[class*="z-[200]"]');
    await accueil.waitFor({ timeout: 15_000 });
    await accueil.locator('button', { hasText: 'Français' }).click();
    for (let k = 0; k < 8 && await accueil.count(); k++) {
        await accueil.locator('button.flex-1').click();
        await page.waitForTimeout(300);
    }
    await expect(accueil).toHaveCount(0);
}

const aller = (page, hash) => page.evaluate((h) => { window.location.hash = h; }, hash);
const interrupteur = (page, id) => page.locator(`[data-fonctionnalite="${id}"] [role="switch"]`);
const lienDuMenu = (page, hash) => page.locator(`aside nav a[href="${hash}"]`);

async function basculer(page, id, valeur, { confirmer = false } = {}) {
    await aller(page, '#/marketplace');
    await interrupteur(page, id).click();
    if (confirmer) await page.locator('[role="alertdialog"] button').last().click();
    await expect(interrupteur(page, id)).toHaveAttribute('aria-checked', String(valeur), { timeout: 15_000 });
}

test.describe.serial('Marketplace, installation neuve', () => {
    let dossier;
    let userDataDir;
    let app;
    let page;
    let api;
    let lances;
    const scripts = [];
    let execution;

    test.beforeAll(async () => {
        test.setTimeout(120_000);
        await exigerPortsLibres();
        dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'wacopilote-sonde-'));
        userDataDir = path.join(dossier, 'donnees');
        const programmes = path.join(dossier, 'programmes');
        fs.mkdirSync(userDataDir);
        fs.mkdirSync(programmes);
        lances = fauxProgrammes(programmes);
        ({ app, page } = await lancerApplication(userDataDir, { [CLE_PATH]: `${programmes}${path.delimiter}${process.env[CLE_PATH]}` }));
        // Scripts chargés par le renderer, vus par le journal réseau de
        // Chromium : le Resource Timing ne liste pas les scripts en file://.
        const cdp = await page.context().newCDPSession(page);
        cdp.on('Network.requestWillBeSent', (e) => scripts.push(decodeURIComponent(e.request.url.split('/').pop())));
        await cdp.send('Network.enable');
        api = clientApi(userDataDir);
        await attendreBackend(api);
    });

    test.afterAll(async () => {
        if (app) await app.close();
        if (dossier) fs.rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    });

    test("l'application utilise le dossier de données du test", async () => {
        const actuel = await app.evaluate(({ app: a }) => a.getPath('userData'));
        expect(path.resolve(actuel)).toBe(path.resolve(userDataDir));
    });

    test('chaque fonctionnalité prend sa valeur par défaut, et l\'API exige le jeton', async () => {
        const attendu = Object.fromEntries(CATALOGUE.map((f) => [f.id, Boolean(f.noyau || f.defaut)]));
        expect(await etatDe(api)).toEqual(attendu);
        expect((await fetch(`${API}/api/features`)).status).toBe(401);
    });

    test('après l\'assistant d\'accueil, le menu mène au Marketplace', async () => {
        await passerAccueil(page);
        await expect(lienDuMenu(page, '#/marketplace')).toHaveCount(1, { timeout: 15_000 });
        await aller(page, '#/marketplace');
        await expect(page.locator('article[data-fonctionnalite]')).toHaveCount(CATALOGUE.length, { timeout: 20_000 });
    });

    test('prospection éteinte : ni page, ni API, ni CLI, ni outil MCP', async () => {
        const cree = await api('POST', '/api/pipeline/runs', { name: 'Exécution de la sonde', brief: 'Boutiques de pagnes à Treichville' });
        expect(cree.status).toBe(200);
        execution = cree.json.run;
        expect(await outilsMcp(userDataDir)).toContain('prospect_leads');

        // Pipeline d'abord : elle exige la prospection.
        await basculer(page, 'pipeline', false);
        await basculer(page, 'prospection', false);
        const etat = await etatDe(api);
        expect([etat.pipeline, etat.prospection]).toEqual([false, false]);

        // Interface : plus d'entrée au menu, la route renvoie au Marketplace,
        // et le code de la page n'est jamais chargé.
        await expect(lienDuMenu(page, '#/wa/prospection')).toHaveCount(0);
        await aller(page, '#/wa/prospection');
        await expect.poll(() => page.evaluate(() => window.location.hash), { timeout: 15_000 }).toBe('#/marketplace');
        await expect(page.locator('main [role="status"]')).toContainText('Prospection');
        expect(scripts.some((n) => /^Prospection-.*\.js$/.test(n))).toBe(false);

        // API : refus nommé, avant tout traitement de la requête.
        const recherche = await api('POST', '/api/prospection/search-stream', { query: 'boulangerie', location: 'Abidjan' });
        expect(recherche.status).toBe(403);
        expect(recherche.json).toMatchObject({ code: 'FEATURE_DISABLED', feature: 'prospection' });
        expect((await api('GET', '/api/pipeline/runs')).json).toMatchObject({ code: 'FEATURE_DISABLED', feature: 'pipeline' });

        // CLI : code 1, et la fonctionnalité nommée.
        const prospect = cli(userDataDir, ['prospect', 'search', '--query', 'boulangerie', '--zone', 'Abidjan', '--json']);
        expect(prospect.status).toBe(1);
        expect(refusJson(prospect)).toMatchObject({ code: 'FEATURE_DISABLED', feature: 'prospection' });
        const cartes = cli(userDataDir, ['pipeline', 'cards', '--json']);
        expect(cartes.status).toBe(1);
        expect(refusJson(cartes)).toMatchObject({ code: 'FEATURE_DISABLED', feature: 'pipeline' });

        // MCP : les outils des deux fonctionnalités disparaissent, pas les autres.
        const outils = await outilsMcp(userDataDir);
        expect(outils).not.toContain('prospect_leads');
        expect(outils).not.toContain('run_pipeline');
        expect(outils).toContain('list_contacts');
    });

    test('prospection rallumée : tout revient, données comprises', async () => {
        await basculer(page, 'prospection', true);
        await basculer(page, 'pipeline', true);
        const etat = await etatDe(api);
        expect([etat.prospection, etat.pipeline]).toEqual([true, true]);

        await expect(lienDuMenu(page, '#/wa/prospection')).toHaveCount(1);
        await aller(page, '#/wa/prospection');
        await expect.poll(() => scripts.some((n) => /^Prospection-.*\.js$/.test(n)), { timeout: 15_000 }).toBe(true);
        expect(await page.evaluate(() => window.location.hash)).toBe('#/wa/prospection');

        expect((await api('GET', '/api/prospection/goafrica-metadata')).status).toBe(200);
        const runs = await api('GET', '/api/pipeline/runs');
        expect(runs.status).toBe(200);
        expect(runs.json.runs.map((r) => r.id)).toContain(execution.id);
        expect(cli(userDataDir, ['pipeline', 'cards', '--json']).status).toBe(0);
        const outils = await outilsMcp(userDataDir);
        expect(outils).toContain('prospect_leads');
        expect(outils).toContain('run_pipeline');
    });

    test('« Agents CLI locaux » éteinte : aucun programme du poste n\'est lancé', async () => {
        // L'état des canaux est lu à chaque ouverture des Réglages : avant la
        // PR 5 (#49), il lançait la détection, fonctionnalité éteinte.
        const canaux = await api('GET', '/api/settings/channels-status');
        expect(lances()).toEqual([]);
        expect(canaux.json.data.installedClis).toEqual([]);
        expect(canaux.json.data.channels).toMatchObject({ geminiCli: false, claudeCli: false });
        expect((await api('GET', '/api/cli/status')).status).toBe(403);

        await aller(page, '#/settings');
        await expect(page.locator('[data-canal-eteint="agents-cli-locaux"]')).toHaveCount(3, { timeout: 20_000 });
        expect(lances()).toEqual([]);
    });

    test('« Agents CLI locaux » : confirmation, puis seule la liste fermée est lancée', async () => {
        await aller(page, '#/marketplace');
        await interrupteur(page, 'agents-cli-locaux').click();
        const dialogue = page.locator('[role="alertdialog"]');
        await expect(dialogue).toContainText('Gemini CLI');
        await expect(dialogue).toContainText('Claude Code');
        expect((await etatDe(api))['agents-cli-locaux']).toBe(false);
        await dialogue.locator('button').last().click();
        await expect(interrupteur(page, 'agents-cli-locaux')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });

        const canaux = await api('GET', '/api/settings/channels-status');
        expect(canaux.json.data.installedClis.map((c) => c.command)).toEqual(LISTE_FERMEE);
        expect(canaux.json.data.installedClis.every((c) => c.installed)).toBe(true);
        const statut = await api('GET', '/api/cli/status');
        expect(statut.status).toBe(200);
        expect(statut.json.installedClis.map((c) => c.command)).toEqual(LISTE_FERMEE);
        expect([...new Set(lances())].sort()).toEqual([...LISTE_FERMEE].sort());

        // Éteinte de nouveau, sans confirmation : la détection s'arrête.
        await basculer(page, 'agents-cli-locaux', false);
        const avant = lances().length;
        expect((await api('GET', '/api/settings/channels-status')).json.data.installedClis).toEqual([]);
        expect(lances()).toHaveLength(avant);
    });

    test('« MCP externe » éteinte : le serveur MCP ne démarre pas, rallumée il répond', async () => {
        await basculer(page, 'mcp-externe', false);
        const mcp = cli(userDataDir, ['mcp']);
        expect(mcp.status).toBe(1);
        expect(mcp.stderr).toContain('« mcp-externe » est désactivée');
        expect((await api('GET', '/api/settings/channels-status')).json.data.channels.mcpServer).toBe(false);
        await aller(page, '#/settings');
        await expect(page.locator('[data-canal-eteint="mcp-externe"]')).toHaveCount(1, { timeout: 20_000 });

        await basculer(page, 'mcp-externe', true, { confirmer: true });
        expect(await outilsMcp(userDataDir)).toContain('list_contacts');
    });
});

test.describe.serial('Marketplace, mise à jour d\'une base 1.52.5', () => {
    let dossier;
    let userDataDir;
    let app;
    let api;

    test.beforeAll(async () => {
        test.setTimeout(120_000);
        await exigerPortsLibres();
        dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'wacopilote-sonde-1525-'));
        userDataDir = path.join(dossier, 'donnees');
        fs.mkdirSync(userDataDir);
        const sqlite3 = createRequire(path.join(RACINE, 'backend', 'package.json'))('sqlite3');
        await new Promise((ok, ko) => {
            const db = new sqlite3.Database(path.join(userDataDir, 'database.sqlite'));
            db.exec(fs.readFileSync(path.join(__dirname, 'fixtures', 'base-1.52.5.sql'), 'utf8'), (err) => db.close(() => (err ? ko(err) : ok())));
        });
        ({ app } = await lancerApplication(userDataDir));
        api = clientApi(userDataDir);
        await attendreBackend(api);
    });

    test.afterAll(async () => {
        if (app) await app.close();
        if (dossier) fs.rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    });

    test("l'application utilise le dossier de données du test", async () => {
        const actuel = await app.evaluate(({ app: a }) => a.getPath('userData'));
        expect(path.resolve(actuel)).toBe(path.resolve(userDataDir));
    });

    test('rien n\'est éteint : notes vocales reprises du réglage, agents CLI gardés', async () => {
        const attendu = Object.fromEntries(CATALOGUE.map((f) => [f.id, FONCTIONNALITES_V13.includes(f.id) || Boolean(f.noyau || f.defaut)]));
        expect(Object.values(attendu).every(Boolean)).toBe(true);
        expect(await etatDe(api)).toEqual(attendu);
    });

    test('les données de la 1.52.5 sont toujours là', async () => {
        const contacts = await api('GET', '/api/wa/contacts');
        expect(contacts.status).toBe(200);
        expect(contacts.json.data.map((c) => c.name)).toContain('Cliente de la 1.52.5');
    });
});
