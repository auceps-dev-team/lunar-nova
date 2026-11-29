import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import useAppStore from '../store';
import { API_BASE_URL } from '../config';
import { transfererRappels } from '../utils/rappelsVersTaches';

// 3 s : une tâche envoyée du téléphone est dans la page Tâches presque
// aussitôt (ajoutée au premier tour, acquittée au suivant). Tâches éteintes
// dans le Marketplace : 60 s.
const RYTHME_MS = 3000;
const RYTHME_ETEINT_MS = 60000;
const RYTHME_HYDRATATION_MS = 500;

/** Importe dans la page Tâches les rappels déposés par le backend. Monté une fois dans AppContent. */
export default function useRappelsVersTaches() {
    const { t, i18n } = useTranslation();

    useEffect(() => {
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
    }, [t, i18n.language]);
}
