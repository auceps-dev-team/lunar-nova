/**
 * Store — Notifications et mise à jour disponible.
 *
 * Slice extraite de src/store.js (constat R5 de l’audit du 29/09/2026), à
 * l’identique. Le store reste unique et persisté sous le même nom : voir
 * src/store.js, qui assemble les slices et porte la persistance.
 *
 * Historique (28/11/2026) : chaque notification affichée par
 * showAppNotification est aussi inscrite dans `notificationsHistorique`,
 * persisté avec le store. Toute l'interface passe par cette fonction
 * (17 fichiers, environ 110 appels relevés ce jour-là) : l'historique est
 * complet sans toucher aux pages. La cloche de la barre du haut l'affiche.
 */

/** Durée d'affichage d'une notification, comptée depuis SON affichage. */
export const APP_NOTIFICATION_MS = 4000;

/** Entrées gardées dans l'historique : les plus anciennes sortent. */
export const HISTORIQUE_MAX = 300;

const TYPES = ['success', 'error', 'info'];

export const createNotificationsSlice = (set, get) => {
    // Jusqu'au 26/11/2026, chaque notification lançait son minuteur sans
    // annuler le précédent : le minuteur d'une notification antérieure
    // effaçait la suivante avant l'heure. Mesuré dans l'application
    // construite : « le texte réécrit est dans le presse-papiers » restait
    // affiché 0,3 s, effacé par le minuteur de « Réécriture en cours ».
    let minuteur = null;
    let compteur = 0;
    const arreter = () => {
        if (minuteur) clearTimeout(minuteur);
        minuteur = null;
    };
    const historique = () => (typeof get === 'function' && get().notificationsHistorique) || [];

    /**
     * @param {string} msg
     * @param {'success'|'error'|'info'} type
     * @param {{ source?: string, lien?: string }} options source : origine
     *   (« telecommande », « commandes »…) ; lien : route à ouvrir au clic.
     */
    const inscrire = (msg, type, options = {}) => {
        if (!msg) return;
        compteur += 1;
        const entree = {
            id: `${Date.now()}-${compteur}`,
            msg: String(msg),
            type: TYPES.includes(type) ? type : 'info',
            ts: new Date().toISOString(),
            lu: false,
            source: options.source || null,
            lien: options.lien || null,
        };
        set({ notificationsHistorique: [entree, ...historique()].slice(0, HISTORIQUE_MAX) });
    };

    return {
        copilotNotification: null,
        appNotification: null,
        notificationsHistorique: [],
        updateAvailable: null, // Stores update object if available
        setUpdateAvailable: (status) => set({ updateAvailable: status }),

        setCopilotNotification: (msg) => set({ copilotNotification: msg }),
        clearCopilotNotification: () => set({ copilotNotification: null }),

        showAppNotification: (msg, type = 'success', options = {}) => {
            arreter();
            set({ appNotification: { msg, type } });
            minuteur = setTimeout(() => {
                minuteur = null;
                set({ appNotification: null });
            }, APP_NOTIFICATION_MS);
            inscrire(msg, type, options);
        },
        clearAppNotification: () => {
            arreter();
            set({ appNotification: null });
        },

        /** Inscrit sans afficher : un évènement à garder, sans interrompre l'utilisateur. */
        noterNotification: (msg, type = 'info', options = {}) => inscrire(msg, type, options),
        marquerNotificationsLues: () => {
            if (historique().some((n) => !n.lu)) {
                set({ notificationsHistorique: historique().map((n) => (n.lu ? n : { ...n, lu: true })) });
            }
        },
        effacerNotifications: () => set({ notificationsHistorique: [] }),
    };
};
