import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useAppStore from '../store';
import Interrupteur from './Interrupteur';
import useTelecommandeReglages from '../hooks/useTelecommandeReglages';
import { messageCommande } from '../utils/telecommande';

/**
 * Antisèche permanente de la télécommande (arsenal 01), dans la barre du
 * haut, sur toutes les pages : les deux réglages (écoute de l'instance
 * active, réponse sur le téléphone), les commandes avec un exemple, et les
 * dernières reçues. Masqué si la fonctionnalité est éteinte.
 */
const TelecommandeBouton = ({ activeId = null }) => {
    const { t, i18n } = useTranslation();
    const telecommande = useAppStore((s) => s.telecommande);
    const reglages = useTelecommandeReglages(activeId);
    const [ouvert, setOuvert] = useState(false);
    if (!telecommande || !telecommande.disponible) return null;
    const active = telecommande.actives.length > 0;

    return (
        <div className="relative">
            <button type="button" onClick={() => setOuvert(!ouvert)} aria-expanded={ouvert}
                title={active ? t('tlcBoutonActive') : t('tlcBoutonArretee')}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm hover:text-gray-900 dark:hover:text-white transition-colors">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>
                <span className="hidden md:inline">{t('telecommande')}</span>
                <span className={`inline-block w-2 h-2 rounded-full ${active ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'}`} aria-hidden="true"></span>
            </button>

            {ouvert && (
                <div className="absolute right-0 mt-2 w-96 max-w-[90vw] bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-100 dark:border-gray-700 z-50 overflow-hidden">
                    <div className="p-3 border-b border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{t('tlcEcouteTitre')}</p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">{activeId ? (reglages.ecoute ? t('tlcActive') : t('tlcInactive')) : t('tlcAucuneInstance')}</p>
                            </div>
                            <Interrupteur petit actif={reglages.ecoute} onChange={reglages.basculerEcoute} disabled={!activeId || reglages.occupe} label={t('tlcEcouteTitre')} />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{t('tlcRetourTitre')}</p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">{t('tlcRetourCourt')}</p>
                            </div>
                            <Interrupteur petit actif={reglages.retour} onChange={reglages.basculerRetour} disabled={reglages.occupe} label={t('tlcRetourTitre')} />
                        </div>
                        {reglages.erreur && <p role="alert" className="text-xs text-red-600">{reglages.erreur}</p>}
                    </div>
                    <ul className="p-3 space-y-2">
                        {telecommande.aide.map((a) => (
                            <li key={a.commande} className="text-xs">
                                <code className="text-gray-900 dark:text-gray-100">{a.exemple}</code>
                                <span className="text-gray-500 dark:text-gray-400"> · {t('tlcRaccourci', { raccourci: a.raccourci })}</span>
                            </li>
                        ))}
                    </ul>
                    {telecommande.derniers.length > 0 && (
                        <div className="px-3 pb-3">
                            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">{t('tlcDernieres')}</p>
                            <ul className="space-y-1">
                                {telecommande.derniers.slice(0, 3).map((c) => (
                                    <li key={c.id} className="text-xs flex items-start gap-2">
                                        <span className={`mt-1 inline-block w-1.5 h-1.5 rounded-full shrink-0 ${c.statut === 'ok' ? 'bg-green-500' : 'bg-red-500'}`} aria-hidden="true"></span>
                                        <span className="text-gray-700 dark:text-gray-300"><code>{c.texte.split(/\s+/)[0]}</code> — {messageCommande(c, t, i18n.language)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <Link to="/telecommande" onClick={() => setOuvert(false)} className="block p-3 text-center text-sm font-medium text-primary hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border-t border-gray-100 dark:border-gray-700">
                        {t('tlcOuvrirPage')}
                    </Link>
                </div>
            )}
        </div>
    );
};

export default TelecommandeBouton;
