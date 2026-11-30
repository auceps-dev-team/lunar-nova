import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import useAppStore from '../store';
import { API_BASE_URL } from '../config';
import useFonctionnalite from './useFonctionnalite';
import { transfererRappels } from '../utils/rappelsVersTaches';

// 3 s : une tâche envoyée du téléphone est dans la page Tâches presque
// aussitôt (ajoutée au premier tour, acquittée au suivant). Refus du
// backend : 60 s.
const RYTHME_MS = 3000;
const RYTHME_ETEINT_MS = 60000;
const RYTHME_HYDRATATION_MS = 500;

/**
 * Importe dans la page Tâches les rappels déposés par le backend. Monté une
 * fois dans AppContent. Rien n'est demandé au backend tant que `taches`
 * n'est pas sue active dans le Marketplace (règle de la PR 4, #45).
 */
export default function useRappelsVersTaches() {
    const { t, i18n } = useTranslation();
    const actif = useFonctionnalite('taches');

    useEffect(() => {
        if (actif !== true) return undefined;
        let vivant = true;
        let minuteur = null;
        const tour = async () => {
            let delai = RYTHME_MS;
            try {
                const r = await transfererRappels({ base: API_BASE_URL, store: useAppStore, t, langue: i18n.language });
                if (r.desactive) delai = RYTHME_ETEINT_MS;
                else if (r.attente) delai = RYTHME_HYDRATATION_MS;
            } catch {
                // Backend en redémarrage : on réessaie au tour suivant.
            }
            if (vivant) minuteur = setTimeout(tour, delai);
        };
        tour();
        return () => { vivant = false; if (minuteur) clearTimeout(minuteur); };
    }, [actif, t, i18n.language]);
}
