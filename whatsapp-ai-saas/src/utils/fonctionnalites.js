import { matchPath } from 'react-router-dom';
import catalogue from '../../features/catalogue.json';

/**
 * Catalogue des fonctionnalités, côté interface (Marketplace, ticket #30, PR 4).
 *
 * C'est le fichier que lit aussi le backend (features/catalogue.json). Il dit,
 * sans attendre le backend, à quelle fonctionnalité appartient une route ou
 * une entrée de menu. L'ÉTAT, lui, vient toujours de GET /api/features
 * (state/featuresSlice.js) : le backend fait foi, et rien n'est lu dans le
 * stockage local.
 */
export const FONCTIONNALITES = catalogue.fonctionnalites;

const PAR_ID = new Map(FONCTIONNALITES.map((f) => [f.id, f]));

export const fonctionnalite = (id) => PAR_ID.get(id) || null;

/** Catégories, dans l'ordre où le catalogue les cite. */
export const CATEGORIES = [...new Set(FONCTIONNALITES.map((f) => f.categorie))];

/** Les fonctionnalités qui dépendent directement de `id`. */
export const dependantesDe = (id) => FONCTIONNALITES.filter((f) => f.dependances.includes(id)).map((f) => f.id);

/**
 * La fonctionnalité d'une route de l'interface, ou null si la route n'est pas
 * au catalogue (adresse inconnue). Même correspondance que <Route> :
 * `:param` vaut un segment, la casse et la barre finale sont ignorées.
 * @param {string} chemin location.pathname
 */
export function fonctionnaliteDeRoute(chemin) {
    return FONCTIONNALITES.find((f) => f.surfaces.routes.some((motif) => matchPath({ path: motif, end: true }, chemin))) || null;
}

/**
 * Active, éteinte ou inconnue, d'après l'état lu dans le backend.
 * @param {Array<object>|null} etat la réponse de GET /api/features
 * @param {string} id
 * @returns {boolean|null} null tant que l'état n'est pas connu (le noyau est toujours actif)
 */
export function estActive(etat, id) {
    const f = PAR_ID.get(id);
    if (!f) return false;
    if (f.noyau) return true;
    if (!etat) return null;
    const lue = etat.find((x) => x.id === id);
    return lue ? lue.enabled === true : false;
}

/**
 * Entrées de menu des fonctionnalités éteintes. Tant que l'état n'est pas
 * connu, aucune : le menu reste celui d'avant, plutôt que de se vider au
 * démarrage le temps que le backend réponde.
 * @param {Array<object>|null} etat
 * @returns {Set<string>}
 */
export function menusEteints(etat) {
    if (!etat) return new Set();
    return new Set(FONCTIONNALITES.filter((f) => estActive(etat, f.id) === false).flatMap((f) => f.surfaces.menu));
}

/**
 * Le menu sans les entrées des fonctionnalités éteintes, sous-menus compris.
 * Un menu déroulant dont toutes les entrées sont éteintes disparaît aussi.
 * @param {Array<object>} entrees DEFAULT_MENU_ITEMS, ou une partie
 * @param {Array<object>|null} etat
 */
export function filtrerMenu(entrees, etat) {
    const eteints = menusEteints(etat);
    if (eteints.size === 0) return entrees;
    return entrees
        .filter((e) => !eteints.has(e.id))
        .map((e) => (e.children ? { ...e, children: e.children.filter((c) => !eteints.has(c.id)) } : e))
        .filter((e) => !e.children || e.children.length > 0);
}
