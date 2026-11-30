import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useAppStore from '../store';
import { estActive, fonctionnaliteDeRoute } from '../utils/fonctionnalites';

/**
 * Garde des routes (Marketplace, ticket #30, PR 4).
 *
 * La route d'une fonctionnalité éteinte renvoie au Marketplace, qui dit
 * pourquoi. Tant que l'état n'est pas connu, la page n'est pas rendue : son
 * morceau de code (React.lazy) n'est chargé qu'une fois la fonctionnalité
 * connue comme active (règle 5.2 de docs/MARKETPLACE_ETUDE_DEPOTS.md). Les
 * routes du noyau et les adresses inconnues passent sans attendre.
 *
 * Le contrôle qui fait foi reste celui du backend (403 FEATURE_DISABLED).
 */
export default function GardeFonctionnalites({ children, attente }) {
    const { pathname } = useLocation();
    const { t } = useTranslation();
    const etat = useAppStore((s) => s.fonctionnalites);
    const erreur = useAppStore((s) => s.fonctionnalitesErreur);
    const charger = useAppStore((s) => s.chargerFonctionnalites);

    const f = fonctionnaliteDeRoute(pathname);
    if (!f || f.noyau) return children;

    const active = estActive(etat, f.id);
    if (active === true) return children;
    if (active === false) {
        return <Navigate to="/marketplace" replace state={{ fonctionnaliteEteinte: f.id, depuis: pathname }} />;
    }
    if (erreur) {
        return (
            <div role="alert" className="max-w-lg mx-auto mt-16 p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-900 dark:text-red-100">
                <p>{t('marketplaceEtatIndisponible')}</p>
                <button type="button" onClick={() => charger()} className="mt-4 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold">
                    {t('marketplaceReessayer')}
                </button>
            </div>
        );
    }
    return attente;
}
