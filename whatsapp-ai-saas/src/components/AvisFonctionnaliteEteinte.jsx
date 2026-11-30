import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { fonctionnalite } from '../utils/fonctionnalites';

/**
 * À la place d'une partie de page qui dépend d'une fonctionnalité éteinte :
 * dit laquelle, et mène au Marketplace pour la rallumer.
 */
export default function AvisFonctionnaliteEteinte({ id, className = '' }) {
    const { t } = useTranslation();
    const f = fonctionnalite(id);
    return (
        <div role="note" data-fonctionnalite-eteinte={id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 text-sm text-gray-600 dark:text-gray-300 ${className}`}>
            <span>{t('marketplaceAvisEteinte', { nom: f ? t(f.labelKey) : id })}</span>
            <Link to="/marketplace" className="font-semibold text-primary hover:underline">{t('marketplaceOuvrir')}</Link>
        </div>
    );
}
