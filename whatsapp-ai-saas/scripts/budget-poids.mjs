// Budget de poids des fonctionnalités (règle 5.6 de docs/MARKETPLACE_ETUDE_DEPOTS.md).
//
// Après `vite build`, lit le manifeste de Vite (dist/.vite/manifest.json) et
// mesure, pour chaque page d'une fonctionnalité du catalogue, ce que son
// ouverture charge : le morceau de la page et ses imports statiques (JS et
// CSS), compressés en gzip. Ne compte pas ce que l'entrée a déjà chargé au
// démarrage, ni les morceaux partagés (MORCEAUX_PARTAGES). Les import()
// dynamiques d'une page, chargés plus tard (règle 5.1), ne comptent pas non plus.
//
// Sort avec le code 1 si une page dépasse le budget.
//   node scripts/budget-poids.mjs [dossier dist]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BUDGET_OCTETS = 150 * 1024;

// Morceaux partagés par plusieurs fonctionnalités, hors budget d'une page :
// l'éditeur Tiptap prévu au §6-C de l'étude (nom de son morceau dans
// manualChunks, vite.config.js). Rien de ce qui n'est importé que par eux
// n'est compté non plus.
export const MORCEAUX_PARTAGES = ['tiptap'];

/**
 * Pages de chaque fonctionnalité : route du catalogue → composant de
 * App.jsx → module chargé par React.lazy (chemin sous src/, sans extension).
 * Une route sans page chargée à la demande est une erreur (règle 5.1).
 */
export function pagesParFonctionnalite(appJsx, catalogue) {
    const moduleDe = new Map([...appJsx.matchAll(/const (\w+) = React\.lazy\(\(\) => import\('\.\/([^']+)'\)\)/g)].map((m) => [m[1], m[2]]));
    const composantDe = new Map([...appJsx.matchAll(/<Route path="([^"]+)" element={<(\w+)/g)].map((m) => [m[1], m[2]]));
    const pages = new Map();
    for (const f of catalogue) {
        const modules = new Set();
        for (const route of f.surfaces.routes) {
            const composant = composantDe.get(route);
            if (!composant) throw new Error(`route ${route} de « ${f.id} » absente d'App.jsx`);
            const module = moduleDe.get(composant);
            if (!module) throw new Error(`page ${composant} (${route}, « ${f.id} ») non chargée à la demande (règle 5.1)`);
            modules.add(module);
        }
        pages.set(f.id, [...modules]);
    }
    return pages;
}

/** Clé du manifeste d'un module de src/ (« pages/whatsapp/Prospection »). */
export function cleDuModule(manifest, module) {
    const cle = Object.keys(manifest).find((k) => k.replace(/\.[jt]sx?$/, '') === `src/${module}`);
    if (!cle) throw new Error(`module src/${module} absent du manifeste de Vite`);
    return cle;
}

/** Entrées du manifeste chargées avec `cle` : elle et ses imports statiques, sans descendre dans un morceau partagé. */
export function fermeture(manifest, cle, vues = new Set()) {
    if (vues.has(cle) || MORCEAUX_PARTAGES.includes(manifest[cle].name)) return vues;
    vues.add(cle);
    for (const i of manifest[cle].imports || []) fermeture(manifest, i, vues);
    return vues;
}

const fichiersDe = (manifest, cles) => new Set([...cles].flatMap((k) => [manifest[k].file, ...(manifest[k].css || [])]));

/**
 * Poids à l'ouverture d'une page, en octets compressés : ses fichiers moins
 * ceux que l'entrée de l'application a déjà chargés.
 * @param taille fonction (fichier relatif à dist) → octets compressés
 */
export function poidsALOuverture(manifest, clePage, taille) {
    const entree = Object.keys(manifest).find((k) => manifest[k].isEntry);
    if (!entree) throw new Error('aucune entrée dans le manifeste de Vite');
    const deja = fichiersDe(manifest, fermeture(manifest, entree));
    const fichiers = [...fichiersDe(manifest, fermeture(manifest, clePage))].filter((f) => !deja.has(f)).sort();
    return { fichiers, octets: fichiers.reduce((t, f) => t + taille(f), 0) };
}

/** Une ligne par page de fonctionnalité : { fonctionnalite, page, fichiers, octets }. */
export function evaluer({ manifest, catalogue, appJsx, taille }) {
    const lignes = [];
    for (const [fonctionnalite, modules] of pagesParFonctionnalite(appJsx, catalogue)) {
        for (const page of modules) {
            lignes.push({ fonctionnalite, page, ...poidsALOuverture(manifest, cleDuModule(manifest, page), taille) });
        }
    }
    return lignes;
}

/** Pages au-delà du budget : leur présence fait échouer la CI. */
export const depassements = (lignes, budget = BUDGET_OCTETS) => lignes.filter((l) => l.octets > budget);

function principal() {
    const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const dist = path.resolve(process.argv[2] || path.join(racine, 'dist'));
    const fichierManifeste = path.join(dist, '.vite', 'manifest.json');
    if (!fs.existsSync(fichierManifeste)) {
        console.error(`Manifeste de Vite absent (${fichierManifeste}) : lancer d'abord vite build (build.manifest, vite.config.js).`);
        return 2;
    }
    const lignes = evaluer({
        manifest: JSON.parse(fs.readFileSync(fichierManifeste, 'utf8')),
        catalogue: JSON.parse(fs.readFileSync(path.join(racine, 'features', 'catalogue.json'), 'utf8')).fonctionnalites,
        appJsx: fs.readFileSync(path.join(racine, 'src', 'App.jsx'), 'utf8'),
        taille: (f) => zlib.gzipSync(fs.readFileSync(path.join(dist, f)), { level: 9 }).length,
    });
    const ko = (o) => (o / 1024).toFixed(1).padStart(6);
    console.log(`Poids à l'ouverture de chaque page, compressé (gzip), budget ${BUDGET_OCTETS / 1024} Ko (règle 5.6) :`);
    const hors = depassements(lignes);
    for (const l of [...lignes].sort((a, b) => b.octets - a.octets)) {
        console.log(`${hors.includes(l) ? 'DÉPASSE' : 'ok     '} ${l.fonctionnalite.padEnd(18)} ${l.page.padEnd(30)} ${ko(l.octets)} Ko  (${l.fichiers.length} fichier${l.fichiers.length > 1 ? 's' : ''})`);
    }
    if (hors.length) {
        console.error(`\n${hors.length} page(s) au-delà du budget : ${hors.map((l) => `${l.page} (« ${l.fonctionnalite} »)`).join(', ')}.`);
        console.error('Charger les blocs lourds par import() au moment où ils s\'affichent (règle 5.1), ou partager le morceau commun (MORCEAUX_PARTAGES).');
        return 1;
    }
    console.log(`\n${lignes.length} pages dans le budget.`);
    return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    process.exitCode = principal();
}
