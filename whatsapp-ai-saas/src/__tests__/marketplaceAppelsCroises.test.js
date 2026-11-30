// Appels au backend depuis l'interface (Marketplace, ticket #30, PR 4).
//
// Chaque fichier de src/ qui appelle le backend appartient à une
// fonctionnalité : une page, par sa route (App.jsx et le catalogue) ; les
// autres fichiers, par la table ci-dessous. S'il appelle la route d'une
// AUTRE fonctionnalité, qui n'est ni le noyau ni l'une de ses dépendances,
// il doit consulter son état (useFonctionnalite('id')). Sinon, cette
// fonctionnalité éteinte, l'appel partirait quand même et recevrait un 403.
//
// Le code est lu comme du texte. Que la consultation protège bien chaque
// appel, marketplaceApplication.test.jsx le vérifie à l'exécution pour la
// coque et les pages du noyau.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import catalogue from '../../features/catalogue.json';

const SRC = path.resolve(__dirname, '..');
const lire = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const FONCTIONNALITES = catalogue.fonctionnalites;
const parId = new Map(FONCTIONNALITES.map((f) => [f.id, f]));

// Fichiers qui ne sont pas des pages : la fonctionnalité dont ils relèvent.
// Un fichier qui appelle le backend sans figurer ici ni être une page fait
// échouer le test : il faut le rattacher.
const PROPRIETAIRE = {
    'App.jsx': 'noyau',
    'components/WorkArea.jsx': 'noyau',
    'components/OnboardingModal.jsx': 'noyau',
    'components/CliAgentBridgeSettings.jsx': 'noyau', // affiché dans les Réglages
    'hooks/useGlobalOrderListener.js': 'commandes',
    'hooks/useOrderListener.js': 'commandes',
    'services/apiAuth.js': 'noyau',
    'state/settingsSlice.js': 'noyau',
    'state/featuresSlice.js': 'noyau',
    'state/invoicesSlice.js': 'devis-factures',
    'utils/whatsappContextScript.js': 'noyau',
    // Télécommande (arsenal 01) : veille et réglages, montés dans App.jsx et la barre du haut.
    'hooks/useTelecommandeVeille.js': 'telecommande',
    'hooks/useTelecommandeReglages.js': 'telecommande',
    // Rappels déposés par le backend, importés dans la page Tâches.
    'utils/rappelsVersTaches.js': 'taches',
};

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ROUTES = FONCTIONNALITES.flatMap((f) => f.surfaces.api.map((entree) => {
    const chemin = entree.split(' ')[1];
    const motif = chemin.split('/').map((s) => (s.startsWith(':') ? '[^/]+' : echapper(s))).join('/');
    return { feature: f.id, regex: new RegExp(`^${motif}/?$`, 'i') };
}));
// Toutes méthodes confondues : la méthode n'est pas toujours lisible dans le code.
// `'/api/x/' + id` est lu `/api/x/` : un segment variable suit.
const fonctionnalitesDuChemin = (chemin) => {
    const cible = chemin.endsWith('/') ? `${chemin}x` : chemin;
    return [...new Set(ROUTES.filter((r) => r.regex.test(cible)).map((r) => r.feature))];
};

const sansCommentaires = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
// '/api/…', "/api/…", `…/api/…` et `${API_BASE_URL}/api/…`, jusqu'à la fin du
// littéral, une expression ${…} ou une chaîne de requête.
const appelsDe = (code) => [...new Set([...sansCommentaires(code).matchAll(/(?:['"`]|\})(\/api\/[^'"`$?\s]*)/g)].map((m) => m[1]))];

function fichiersSrc(dossier = SRC) {
    return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dossier, e.name);
        if (e.isDirectory()) return ['__tests__', 'locales', 'assets'].includes(e.name) ? [] : fichiersSrc(p);
        return /\.(jsx?)$/.test(e.name) && !/\.test\./.test(e.name) ? [path.relative(SRC, p).replace(/\\/g, '/')] : [];
    });
}

// Pages : composant de App.jsx → route → fonctionnalité du catalogue.
function proprietairesDesPages() {
    const app = lire('App.jsx');
    const fichierDe = new Map([...app.matchAll(/const (\w+) = React\.lazy\(\(\) => import\('\.\/([^']+)'\)\)/g)].map((m) => [m[1], `${m[2]}.jsx`]));
    const pages = new Map();
    for (const [, route, composant] of app.matchAll(/<Route path="([^"]+)" element={<(\w+)/g)) {
        const f = FONCTIONNALITES.find((x) => x.surfaces.routes.includes(route));
        if (f && fichierDe.has(composant)) pages.set(fichierDe.get(composant), f.id);
    }
    return pages;
}

// Dépendances, transitivement : pipeline → crm, prospection, agents…
const dependancesDe = (id, vues = new Set()) => {
    for (const d of parId.get(id).dependances) {
        if (!vues.has(d)) { vues.add(d); dependancesDe(d, vues); }
    }
    return vues;
};

describe('interface — appels croisés entre fonctionnalités', () => {
    const pages = proprietairesDesPages();
    const fichiers = fichiersSrc().filter((rel) => appelsDe(lire(rel)).length > 0);

    it('la lecture du code trouve les appels (garde contre une recherche qui ne voit rien)', () => {
        expect(pages.get('pages/whatsapp/Prospection.jsx')).toBe('prospection');
        expect(pages.get('pages/Dashboard.jsx')).toBe('noyau');
        expect(appelsDe(lire('pages/whatsapp/Prospection.jsx'))).toEqual(expect.arrayContaining(['/api/wa/contact-lists', '/api/prospection/search-stream']));
        expect(appelsDe(lire('hooks/useGlobalOrderListener.js'))).toEqual(expect.arrayContaining(['/api/orders/stream/', '/api/orders']));
        expect(fichiers.length).toBeGreaterThan(20);
    });

    it('chaque fichier qui appelle le backend appartient à une fonctionnalité', () => {
        const orphelins = fichiers.filter((rel) => !pages.has(rel) && !(rel in PROPRIETAIRE));
        expect(orphelins).toEqual([]);
        for (const id of Object.values(PROPRIETAIRE)) expect(parId.has(id), id).toBe(true);
    });

    it('chaque appel vise une route du catalogue', () => {
        const inconnus = fichiers.flatMap((rel) => appelsDe(lire(rel))
            .filter((c) => fonctionnalitesDuChemin(c).length === 0)
            .map((c) => `${rel} : ${c}`));
        expect(inconnus).toEqual([]);
    });

    it('un appel vers une autre fonctionnalité (ni noyau, ni dépendance) consulte son état', () => {
        const nonProteges = [];
        const croises = [];
        for (const rel of fichiers) {
            const proprio = pages.get(rel) || PROPRIETAIRE[rel];
            const permises = new Set(['noyau', proprio, ...dependancesDe(proprio)]);
            const code = lire(rel);
            for (const chemin of appelsDe(code)) {
                for (const cible of fonctionnalitesDuChemin(chemin).filter((f) => !permises.has(f))) {
                    croises.push(`${rel} → ${cible}`);
                    if (!code.includes(`useFonctionnalite('${cible}')`)) nonProteges.push(`${rel} (${proprio}) : ${chemin} → ${cible}`);
                }
            }
        }
        expect(nonProteges).toEqual([]);
        // Relevé du 29/11/2026 : les appels croisés connus, tous consultés.
        expect([...new Set(croises)].sort()).toEqual([
            'components/CliAgentBridgeSettings.jsx → agents-cli-locaux',
            'components/CliAgentBridgeSettings.jsx → mcp-externe',
            'components/WorkArea.jsx → agents',
            'pages/Dashboard.jsx → analyses',
            'pages/InvoiceBuilder.jsx → crm',
            'pages/TasksMap.jsx → agents',
            'pages/whatsapp/Prospection.jsx → crm',
        ]);
    });
});
