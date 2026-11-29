/**
 * Store — état de la télécommande de poche (arsenal 01), tenu à jour par la
 * veille (src/hooks/useTelecommandeVeille.js) et lu par le bouton de la barre
 * du haut. Jamais persisté : il reflète le backend (voir partialize, store.js).
 */
export const TELECOMMANDE_VIDE = { disponible: false, actives: [], derniers: [], aide: [], antiseche: '', retourTelephone: false };

export const createTelecommandeSlice = (set) => ({
    telecommande: TELECOMMANDE_VIDE,
    setTelecommande: (partiel) => set((s) => ({ telecommande: { ...s.telecommande, ...partiel } })),
});
