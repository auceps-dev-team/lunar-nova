import { API_BASE_URL } from '../config';

/**
 * Store — État des fonctionnalités (Marketplace, ticket #30, PR 4).
 *
 * Reflet de GET /api/features. Le backend fait foi : cet état n'est jamais
 * persisté (voir partialize dans src/store.js), il est relu à chaque
 * démarrage et après chaque bascule. `fonctionnalites` vaut null tant que le
 * backend n'a pas répondu.
 */
export const createFeaturesSlice = (set, get) => ({
    fonctionnalites: null,
    // Message de la dernière lecture en échec, null après une lecture réussie.
    fonctionnalitesErreur: null,

    /** @returns {Promise<boolean>} vrai si l'état a été lu. */
    chargerFonctionnalites: async () => {
        try {
            const res = await fetch(API_BASE_URL + '/api/features');
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.status !== 'success' || !Array.isArray(json.data)) {
                throw new Error(json?.error || `HTTP ${res.status}`);
            }
            set({ fonctionnalites: json.data, fonctionnalitesErreur: null });
            return true;
        } catch (err) {
            // L'état déjà connu est gardé : il vient du backend, et une
            // lecture manquée ne le rend pas faux.
            set({ fonctionnalitesErreur: err?.message || String(err) });
            return false;
        }
    },

    /**
     * Active ou éteint une fonctionnalité (PUT /api/features/:id), puis relit
     * l'état complet, même après un refus : il a pu changer entre-temps.
     * @returns {Promise<{ok: true} | {ok: false, code: string, message: string, dependances: string[], dependantes: string[]}>}
     */
    definirFonctionnalite: async (id, enabled) => {
        let res;
        let json = null;
        try {
            res = await fetch(`${API_BASE_URL}/api/features/${encodeURIComponent(id)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled })
            });
            json = await res.json().catch(() => null);
        } catch (err) {
            return { ok: false, code: 'NETWORK', message: err?.message || String(err), dependances: [], dependantes: [] };
        }
        await get().chargerFonctionnalites();
        if (res.ok) return { ok: true };
        return {
            ok: false,
            code: json?.code || `HTTP_${res.status}`,
            message: json?.error || `HTTP ${res.status}`,
            dependances: json?.dependances || [],
            dependantes: json?.dependantes || []
        };
    },
});
