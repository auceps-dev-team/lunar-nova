// @vitest-environment node
// Budget de poids des fonctionnalités (règle 5.6) : correspondance des pages
// avec le catalogue, lue dans le vrai App.jsx, et calcul du poids à
// l'ouverture sur des manifestes de Vite construits pour l'occasion.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { BUDGET_OCTETS, depassements, evaluer, pagesParFonctionnalite, poidsALOuverture } from '../budget-poids.mjs';

const RACINE = path.resolve(__dirname, '..', '..');
const APP = fs.readFileSync(path.join(RACINE, 'src', 'App.jsx'), 'utf8');
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(RACINE, 'features', 'catalogue.json'), 'utf8')).fonctionnalites;

describe('pages de chaque fonctionnalité (App.jsx et catalogue réels)', () => {
    const pages = pagesParFonctionnalite(APP, CATALOGUE);

    it('chaque route du catalogue mène à une page chargée à la demande', () => {
        expect([...pages.keys()].sort()).toEqual(CATALOGUE.map((f) => f.id).sort());
        expect(pages.get('prospection')).toEqual(['pages/whatsapp/Prospection']);
        expect(pages.get('crm')).toContain('pages/whatsapp/Contacts');
        expect(pages.get('mcp-externe')).toEqual([]);
        for (const module of [...pages.values()].flat()) {
            expect(fs.existsSync(path.join(RACINE, 'src', `${module}.jsx`)), module).toBe(true);
        }
    });

    it('refuse une page importée au démarrage (règle 5.1)', () => {
        const app = "import Prospection from './pages/whatsapp/Prospection';\n<Route path=\"/wa/prospection\" element={<Prospection />} />";
        expect(() => pagesParFonctionnalite(app, CATALOGUE.filter((f) => f.id === 'prospection')))
            .toThrow(/non chargée à la demande/);
    });

    it('refuse une route du catalogue absente d\'App.jsx', () => {
        expect(() => pagesParFonctionnalite('', CATALOGUE.filter((f) => f.id === 'prospection'))).toThrow(/absente d'App.jsx/);
    });
});

// Manifeste minimal : l'entrée charge vendor ; la page A charge en plus son
// morceau, sa feuille de style et une bibliothèque ; la page B passe par le
// morceau partagé tiptap, qui tire une dépendance qui n'est qu'à lui.
const MANIFESTE = {
    'index.html': { file: 'assets/index.js', isEntry: true, imports: ['_vendor.js'], css: ['assets/index.css'] },
    '_vendor.js': { file: 'assets/vendor.js', name: 'vendor' },
    '_lib.js': { file: 'assets/lib.js', name: 'lib', imports: ['_vendor.js'] },
    '_tiptap.js': { file: 'assets/tiptap.js', name: 'tiptap', imports: ['_prosemirror.js'] },
    '_prosemirror.js': { file: 'assets/prosemirror.js', name: 'prosemirror' },
    'src/pages/A.jsx': { file: 'assets/A.js', isDynamicEntry: true, imports: ['index.html', '_vendor.js', '_lib.js'], css: ['assets/A.css'] },
    'src/pages/B.jsx': { file: 'assets/B.js', isDynamicEntry: true, imports: ['index.html', '_tiptap.js'] },
};
const TAILLES = {
    'assets/index.js': 50_000, 'assets/index.css': 10_000, 'assets/vendor.js': 60_000, 'assets/lib.js': 7_000,
    'assets/tiptap.js': 128_000, 'assets/prosemirror.js': 90_000, 'assets/A.js': 3_000, 'assets/A.css': 1_000, 'assets/B.js': 2_000,
};
const taille = (f) => TAILLES[f];

describe('poids à l\'ouverture d\'une page', () => {
    it('compte la page, sa feuille de style et ses imports, pas ce que l\'entrée a déjà chargé', () => {
        expect(poidsALOuverture(MANIFESTE, 'src/pages/A.jsx', taille))
            .toEqual({ fichiers: ['assets/A.css', 'assets/A.js', 'assets/lib.js'], octets: 11_000 });
    });

    it('ne compte ni le morceau partagé ni ce qu\'il est seul à importer', () => {
        expect(poidsALOuverture(MANIFESTE, 'src/pages/B.jsx', taille)).toEqual({ fichiers: ['assets/B.js'], octets: 2_000 });
    });

    it('signale une page au-delà du budget', () => {
        const app = "const A = React.lazy(() => import('./pages/A'));\nconst B = React.lazy(() => import('./pages/B'));\n"
            + '<Route path="/a" element={<A />} />\n<Route path="/b" element={<B />} />';
        const catalogue = [
            { id: 'legere', surfaces: { routes: ['/b'] } },
            { id: 'lourde', surfaces: { routes: ['/a'] } },
        ];
        const lourd = (f) => (f === 'assets/lib.js' ? BUDGET_OCTETS : taille(f));
        const lignes = evaluer({ manifest: MANIFESTE, catalogue, appJsx: app, taille: lourd });
        expect(depassements(lignes).map((l) => l.fonctionnalite)).toEqual(['lourde']);
        expect(depassements(lignes.map((l) => ({ ...l, octets: BUDGET_OCTETS })))).toEqual([]);
    });
});
