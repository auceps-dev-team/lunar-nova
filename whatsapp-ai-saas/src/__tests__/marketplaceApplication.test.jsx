// Marketplace côté interface, sur l'application entière (ticket #30, PR 4).
//
// Les pages du noyau sont les vraies. Chaque page d'une fonctionnalité
// désactivable est remplacée par un enregistreur, noté à son rendu. Règle 5.2
// de docs/MARKETPLACE_ETUDE_DEPOTS.md : une fonctionnalité éteinte ne charge
// pas son code. React.lazy n'importe le module qu'au premier rendu du
// composant : une page jamais rendue n'est jamais chargée, pourvu qu'aucun
// fichier ne l'importe autrement, ce que vérifie le premier test.
//
// Noter l'import lui-même ne vaudrait que pour le premier test du fichier :
// Vitest ne rejoue pas la fabrique d'un vi.mock après vi.resetModules
// (mesuré le 29/11/2026), et les tests suivants ne verraient plus rien.
//
// Vérifié :
// - chaque route d'une fonctionnalité éteinte renvoie au Marketplace sans
//   charger sa page ; allumée, la page se charge ;
// - tant que l'état n'est pas connu, aucune page de fonctionnalité n'est chargée ;
// - le menu ne montre pas une fonctionnalité éteinte, quel que soit hiddenMenuItems ;
// - tout éteint, la coque et les pages du noyau n'appellent que le noyau
//   (aucune tâche de fond, aucune requête vouée au 403) ;
// - commandes éteinte : pas d'écoute, et l'interface cesse de se croire à l'écoute.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import fr from '../locales/fr.json';
import { simulerBackend, etatAvec, nomFr, NON_NOYAU, CATALOGUE, fonctionnaliteDeRequete } from './aides/marketplace';

const { rendues, page } = vi.hoisted(() => {
    const pagesRendues = new Set();
    return {
        rendues: pagesRendues,
        page: (nom) => () => ({
            default: () => {
                pagesRendues.add(nom);
                return `PAGE:${nom}`;
            },
        }),
    };
});
vi.mock('../pages/AdvancedAnalytics', page('AdvancedAnalytics'));
vi.mock('../pages/AgentPipeline', page('AgentPipeline'));
vi.mock('../pages/TasksMap', page('TasksMap'));
vi.mock('../pages/InvoiceBuilder', page('InvoiceBuilder'));
vi.mock('../pages/AgentManager', page('AgentManager'));
vi.mock('../pages/AiChat', page('AiChat'));
vi.mock('../pages/AiWriter', page('AiWriter'));
vi.mock('../pages/MyDocuments', page('MyDocuments'));
vi.mock('../pages/whatsapp/ContactLists', page('ContactLists'));
vi.mock('../pages/whatsapp/Prospection', page('Prospection'));
vi.mock('../pages/whatsapp/Segments', page('Segments'));
vi.mock('../pages/whatsapp/Contacts', page('Contacts'));
vi.mock('../pages/whatsapp/Orders', page('Orders'));
vi.mock('../pages/whatsapp/ContactAdd', page('ContactAdd'));
vi.mock('../pages/whatsapp/ContactImport', page('ContactImport'));
vi.mock('../pages/Telecommande', page('Telecommande'));
const PAGES_SIMULEES = ['AdvancedAnalytics', 'AgentPipeline', 'TasksMap', 'InvoiceBuilder', 'AgentManager', 'AiChat', 'AiWriter', 'MyDocuments',
    'ContactLists', 'Prospection', 'Segments', 'Contacts', 'Orders', 'ContactAdd', 'ContactImport', 'Telecommande'];

// Route de l'interface → composant de page, lu dans App.jsx.
const APP = fs.readFileSync(path.resolve(__dirname, '../App.jsx'), 'utf8');
const MODULE_DE = new Map([...APP.matchAll(/const (\w+) = React\.lazy\(\(\) => import\('\.\/pages\/(?:whatsapp\/)?(\w+)'\)\)/g)].map((m) => [m[1], m[2]]));
const PAGE_DE_ROUTE = new Map([...APP.matchAll(/<Route path="([^"]+)" element={<(\w+)/g)].map((m) => [m[1], MODULE_DE.get(m[2])]));
const ROUTES_DE = (id) => CATALOGUE.find((f) => f.id === id).surfaces.routes;
const concret = (route) => route.replace(/:\w+/g, '1');

// Une instance WhatsApp : sans elle, l'espace WhatsApp n'affiche pas le copilote.
const INSTANCES = [{ id: 'wa-1', name: 'Instance 1', status: 'offline' }];

globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };

let journal;
let store;

async function lancer({ etat, intercepter, chemin = '/dashboard', etatStore = {} }) {
    journal = simulerBackend({ etat, intercepter });
    window.history.replaceState(null, '', `/#${chemin}`);
    const { initI18nFr } = await import('./aides/marketplace');
    initI18nFr();
    store = (await import('../store')).default;
    store.setState((s) => ({ ...etatStore, appSettings: { ...s.appSettings, language: 'fr', hasCompletedOnboarding: true, ...(etatStore.appSettings || {}) } }));
    const { default: App } = await import('../App');
    render(<App />);
}

const aller = (chemin) => act(() => {
    window.history.pushState(null, '', `/#${chemin}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
});
const etatConnu = () => waitFor(() => expect(store.getState().fonctionnalites).not.toBeNull());
const menu = () => document.querySelector('aside nav');

beforeEach(() => {
    vi.resetModules();
    rendues.clear();
});

describe('garde des routes', () => {
    it('chaque page de fonctionnalité de App.jsx est simulée ici, et n\'est importée que par React.lazy', () => {
        const pagesDesactivables = [...PAGE_DE_ROUTE].filter(([route]) => CATALOGUE.some((f) => !f.noyau && f.surfaces.routes.includes(route))).map(([, p]) => p);
        expect(pagesDesactivables.length).toBeGreaterThan(10);
        expect([...new Set(pagesDesactivables)].sort()).toEqual([...PAGES_SIMULEES].sort());
        // Un import statique, ou un import() hors de React.lazy, chargerait la
        // page sans qu'elle soit rendue : l'enregistreur ne le verrait pas.
        const src = path.resolve(__dirname, '..');
        const fichiers = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
            const p = path.join(d, e.name);
            if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiers(p);
            return /\.jsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
        });
        const imports = [];
        for (const p of fichiers(src)) {
            for (const ligne of fs.readFileSync(p, 'utf8').split('\n')) {
                if (!/\bimport\b/.test(ligne)) continue;
                const parLazy = path.basename(p) === 'App.jsx' && /^const \w+ = React\.lazy\(\(\) => import\('\.\/pages\//.test(ligne.trim());
                for (const nom of PAGES_SIMULEES) {
                    if (new RegExp(`['"][^'"]*/${nom}(\\.jsx)?['"]`).test(ligne) && !parLazy) imports.push(`${path.relative(src, p)} : ${ligne.trim()}`);
                }
            }
        }
        expect(imports).toEqual([]);
    });

    it('tout éteint : chaque route d\'une fonctionnalité renvoie au Marketplace, qui la nomme, sans charger sa page', async () => {
        await lancer({ etat: etatAvec(NON_NOYAU) });
        await etatConnu();
        let routes = 0;
        for (const id of NON_NOYAU) {
            for (const route of ROUTES_DE(id)) {
                await aller(concret(route));
                await waitFor(() => expect(window.location.hash).toBe('#/marketplace'));
                // Bannière du Marketplace (dnd-kit pose aussi des role="status" dans le menu).
                await waitFor(() => expect(screen.getAllByRole('status').map((e) => e.textContent))
                    .toContain(fr.marketplaceRedirection.replace('{{nom}}', nomFr(id))), { timeout: 5000 });
                routes++;
            }
        }
        expect(routes).toBeGreaterThan(15);
        expect([...rendues]).toEqual([]);
    });

    it('tout allumé : chaque route charge sa page, et elle seule', async () => {
        await lancer({ etat: etatAvec() });
        await etatConnu();
        for (const id of NON_NOYAU) {
            for (const route of ROUTES_DE(id)) {
                await aller(concret(route));
                expect(await screen.findByText(`PAGE:${PAGE_DE_ROUTE.get(route)}`, {}, { timeout: 5000 })).toBeInTheDocument();
                expect(window.location.hash).toBe(`#${concret(route)}`);
            }
        }
        expect([...rendues].sort()).toEqual([...PAGES_SIMULEES].sort());
    });

    it('une seule fonctionnalité éteinte : ses pages renvoient, les autres se chargent', async () => {
        await lancer({ etat: etatAvec(['pipeline', 'prospection']), chemin: '/wa/prospection' });
        await waitFor(() => expect(window.location.hash).toBe('#/marketplace'));
        await aller('/wa/contacts');
        expect(await screen.findByText('PAGE:Contacts')).toBeInTheDocument();
        expect(rendues.has('Prospection')).toBe(false);
        expect(rendues.has('AgentPipeline')).toBe(false);
    });

    it('état pas encore connu : attente, aucune page chargée ; le noyau s\'affiche sans attendre', async () => {
        let repondre;
        const reponse = new Promise((r) => { repondre = r; });
        await lancer({
            etat: etatAvec(),
            chemin: '/wa/prospection',
            intercepter: ({ methode, chemin }) => (methode === 'GET' && chemin === '/api/features' ? reponse : undefined),
        });
        await waitFor(() => expect(document.querySelector('.animate-spin')).not.toBeNull());
        // Au-delà des 300 ms pendant lesquelles React 19 garde l'attente d'un
        // Suspense avant d'afficher son contenu.
        await new Promise((r) => setTimeout(r, 700));
        expect([...rendues]).toEqual([]);
        expect(screen.queryByText('PAGE:Prospection')).toBeNull();

        await aller('/support');
        await waitFor(() => expect(document.body).toHaveTextContent('v1.')); // notes de version de Support
        await aller('/wa/prospection');

        await act(async () => repondre(new Response(JSON.stringify({ status: 'success', data: etatAvec() }), { status: 200 })));
        expect(await screen.findByText('PAGE:Prospection')).toBeInTheDocument();
    });

    it('état illisible : message et « Réessayer » à la place de la page, qui se charge après une lecture réussie', async () => {
        let echecs = 1;
        await lancer({
            etat: etatAvec(),
            chemin: '/wa/prospection',
            intercepter: ({ chemin }) => (chemin === '/api/features' && echecs-- > 0 ? new Response('{"error":"x"}', { status: 500 }) : undefined),
        });
        const bouton = await screen.findByRole('button', { name: 'Réessayer' });
        expect(rendues.has('Prospection')).toBe(false);
        fireEvent.click(bouton);
        expect(await screen.findByText('PAGE:Prospection')).toBeInTheDocument();
    });
});

describe('menu', () => {
    it('une entrée éteinte disparaît, même si hiddenMenuItems ne la masque pas ; le menu déroulant garde les autres', async () => {
        await lancer({ etat: etatAvec(['pipeline', 'prospection']), etatStore: { appSettings: { hiddenMenuItems: [] } } });
        await etatConnu();
        await waitFor(() => expect(within(menu()).queryByRole('link', { name: fr.Prospection })).toBeNull());
        expect(within(menu()).queryByRole('link', { name: fr.agentPipeline })).toBeNull();
        expect(within(menu()).getByRole('link', { name: fr.contacts })).toBeInTheDocument();
        expect(within(menu()).getByRole('link', { name: fr.marketplace })).toHaveAttribute('href', '#/marketplace');
    });

    it('tout éteint : seules les entrées du noyau restent, et le menu déroulant WhatsApp disparaît', async () => {
        await lancer({ etat: etatAvec(NON_NOYAU) });
        await etatConnu();
        await waitFor(() => expect(within(menu()).queryByRole('button', { name: new RegExp(fr.whatsapp) })).toBeNull());
        const liens = within(menu()).getAllByRole('link').map((a) => a.getAttribute('href'));
        expect(liens).toEqual(['#/dashboard', '#/whatsapp-hub', '#/support', '#/marketplace']);
    });

    it('état pas encore connu : le menu reste celui d\'avant (il ne se vide pas au démarrage)', async () => {
        await lancer({
            etat: etatAvec(NON_NOYAU),
            intercepter: ({ methode, chemin }) => (methode === 'GET' && chemin === '/api/features' ? new Promise(() => {}) : undefined),
        });
        await waitFor(() => expect(within(menu()).getByRole('link', { name: fr.Prospection })).toBeInTheDocument());
        expect(within(menu()).getByRole('link', { name: fr.analytics })).toBeInTheDocument();
    });

    it('Réglages : les onglets des fonctionnalités éteintes ne sont plus proposés au masquage', async () => {
        await lancer({ etat: etatAvec(['analyses', 'taches']), chemin: '/settings' });
        await etatConnu();
        const carte = (await screen.findByText(fr.visibleTabsTitle)).closest('div.mt-6');
        await waitFor(() => expect(within(carte).queryByText(fr.analytics)).toBeNull());
        expect(within(carte).queryByText(fr.tasks)).toBeNull();
        expect(within(carte).getByText(fr.invoiceBuilder)).toBeInTheDocument();
        expect(within(carte).getByRole('link', { name: fr.marketplaceOuvrir })).toHaveAttribute('href', '#/marketplace');
    });
});

describe('appels de la coque et des pages du noyau', () => {
    const visiterLeNoyau = async () => {
        await etatConnu();
        for (const chemin of ['/dashboard', '/settings', '/support', '/profile', '/marketplace', '/whatsapp-hub']) {
            await aller(chemin);
            await new Promise((r) => setTimeout(r, 150));
        }
        await screen.findByText(fr.marketplaceIntro).catch(() => {});
        await new Promise((r) => setTimeout(r, 300));
    };

    it('tout éteint : chaque requête vise le noyau, aucun flux, aucune page chargée, pas de copilote', async () => {
        await lancer({ etat: etatAvec(NON_NOYAU), etatStore: { instances: INSTANCES, iolInstanceId: 'wa-1', isIolActive: true } });
        await visiterLeNoyau();
        const horsNoyau = journal.requetes
            .map((r) => `${r.methode} ${r.chemin} → ${fonctionnaliteDeRequete(r.methode, r.chemin)}`)
            .filter((l) => !l.endsWith('→ noyau'));
        expect(horsNoyau).toEqual([]);
        expect(journal.requetes.length).toBeGreaterThan(5);
        expect(journal.flux).toEqual([]);
        expect([...rendues]).toEqual([]);
        expect(document.body).not.toHaveTextContent('WhatCopilote');
        // commandes éteinte : l'écoute reprise du stockage local est oubliée.
        expect(store.getState().isIolActive).toBe(false);
        // Tableau de bord : « — » au lieu de chiffres inventés.
        await aller('/dashboard');
        await waitFor(() => expect(screen.getByText(fr.totalContacts).parentElement).toHaveTextContent('—'));
    });

    it('témoin, tout allumé : les mêmes visites appellent bien ces fonctionnalités (le test n\'est pas aveugle)', async () => {
        await lancer({ etat: etatAvec(), etatStore: { instances: INSTANCES, iolInstanceId: 'wa-1', isIolActive: true } });
        await visiterLeNoyau();
        const vues = new Set(journal.requetes.map((r) => fonctionnaliteDeRequete(r.methode, r.chemin)));
        for (const id of ['analyses', 'devis-factures', 'commandes', 'agents-cli-locaux', 'mcp-externe']) expect(vues, id).toContain(id);
        expect(journal.flux).toEqual(['/api/orders/stream/wa-1']);
        expect(document.body).toHaveTextContent('WhatCopilote');
        expect(store.getState().isIolActive).toBe(true);
    });

    it('Réglages, agents-cli-locaux et mcp-externe éteintes : avis à la place des sections, sans requête vers elles', async () => {
        await lancer({ etat: etatAvec(['agents-cli-locaux', 'mcp-externe']), chemin: '/settings' });
        await etatConnu();
        await waitFor(() => expect(document.querySelectorAll('[data-fonctionnalite-eteinte="agents-cli-locaux"]')).toHaveLength(2));
        expect(document.querySelectorAll('[data-fonctionnalite-eteinte="mcp-externe"]')).toHaveLength(1);
        expect(screen.getAllByText(`« ${nomFr('agents-cli-locaux')} » est éteinte.`)).toHaveLength(2);
        expect(journal.requetes.filter((r) => r.chemin.startsWith('/api/cli/'))).toEqual([]);
    });
});
