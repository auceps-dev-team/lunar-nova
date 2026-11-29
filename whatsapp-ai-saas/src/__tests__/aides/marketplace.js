// Aides des tests du Marketplace côté interface (ticket #30, PR 4).
//
// - initI18nFr : les textes français réels, pour lire l'écran comme
//   l'utilisateur, variables comprises (aucun autre test n'initialise i18n) ;
// - simulerBackend : fetch et EventSource simulés, qui journalisent chaque
//   requête, et un GET/PUT /api/features qui applique les règles de
//   backend/features.js (noyau, dépendances, dépendantes) ;
// - fonctionnaliteDeRequete : même correspondance que
//   backend/controleFonctionnalites.js, sans charger le backend.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import catalogue from '../../../features/catalogue.json';
import fr from '../../locales/fr.json';

export const CATALOGUE = catalogue.fonctionnalites;
export const NON_NOYAU = CATALOGUE.filter((f) => !f.noyau).map((f) => f.id);

export function initI18nFr() {
    if (!i18n.isInitialized) {
        i18n.use(initReactI18next).init({ lng: 'fr', resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });
    }
    return i18n;
}

/** Libellé français d'une fonctionnalité, tel que la page l'affiche. */
export const nomFr = (id) => fr[CATALOGUE.find((f) => f.id === id).labelKey];

/** Le catalogue avec son état, comme GET /api/features. */
export function etatAvec(eteintes = []) {
    return CATALOGUE.map((f) => ({ ...f, enabled: f.noyau ? true : !eteintes.includes(f.id) }));
}

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ROUTES = CATALOGUE.flatMap((f) => f.surfaces.api.map((entree) => {
    const [methode, chemin] = entree.split(' ');
    const motif = chemin.split('/').map((s) => (s.startsWith(':') ? '[^/]+' : echapper(s))).join('/');
    return { feature: f.id, methode, regex: new RegExp(`^${motif}/?$`, 'i') };
}));

export function fonctionnaliteDeRequete(methode, chemin) {
    const m = methode === 'HEAD' ? 'GET' : methode;
    const r = ROUTES.find((x) => x.methode === m && x.regex.test(chemin));
    return r ? r.feature : null;
}

const json = (corps, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Installe fetch et EventSource simulés.
 * @param {object} options
 * @param {Array<object>} options.etat état initial (etatAvec)
 * @param {(requete: {methode, chemin}) => (Response|Promise<Response>|undefined)} [options.intercepter]
 *   réponse imposée à une requête ; undefined pour la réponse par défaut
 */
export function simulerBackend({ etat, intercepter } = {}) {
    const journal = { requetes: [], flux: [], etat: etat.map((f) => ({ ...f })) };

    const definir = (id, enabled) => {
        const f = journal.etat.find((x) => x.id === id);
        if (!f) return json({ error: 'inconnue', code: 'FEATURE_UNKNOWN', feature: id }, 404);
        const active = (x) => journal.etat.find((y) => y.id === x).enabled;
        if (f.noyau) {
            return enabled ? json({ status: 'success', data: f }) : json({ error: 'noyau', code: 'FEATURE_CORE', feature: id }, 409);
        }
        if (enabled) {
            const dependances = f.dependances.filter((d) => !active(d));
            if (dependances.length) return json({ error: `« ${id} » nécessite : ${dependances.join(', ')}.`, code: 'FEATURE_DEPENDENCIES_DISABLED', feature: id, dependances }, 409);
        } else {
            const dependantes = journal.etat.filter((x) => x.dependances.includes(id) && x.enabled).map((x) => x.id);
            if (dependantes.length) return json({ error: `« ${id} » est requise par : ${dependantes.join(', ')}.`, code: 'FEATURE_REQUIRED_BY', feature: id, dependantes }, 409);
        }
        f.enabled = enabled;
        return json({ status: 'success', data: f });
    };

    window.fetch = globalThis.fetch = async (entree, init = {}) => {
        const url = new URL(typeof entree === 'string' ? entree : entree.url, 'http://127.0.0.1:3000');
        const methode = (init.method || 'GET').toUpperCase();
        const requete = { methode, chemin: url.pathname, corps: init.body ? JSON.parse(init.body) : undefined };
        journal.requetes.push(requete);
        const imposee = intercepter && await intercepter(requete);
        if (imposee) return imposee;
        if (url.pathname === '/api/features' && methode === 'GET') return json({ status: 'success', data: journal.etat.map((f) => ({ ...f })) });
        const m = url.pathname.match(/^\/api\/features\/([^/]+)$/);
        if (m && methode === 'PUT') return definir(decodeURIComponent(m[1]), requete.corps?.enabled);
        // Formes attendues par les pages du noyau (Réglages lit data.channels).
        if (url.pathname === '/api/settings/channels-status') return json({ status: 'success', data: { channels: {}, strategy: 'auto', autoFallback: true } });
        if (url.pathname === '/api/settings' && methode === 'GET') return json({ status: 'success', settings: {} });
        return json({ status: 'success', data: [] });
    };

    globalThis.EventSource = class {
        constructor(url) {
            this.url = url;
            this.readyState = 0;
            journal.flux.push(new URL(url, 'http://127.0.0.1:3000').pathname);
        }

        close() { this.readyState = 2; }
    };

    return journal;
}
