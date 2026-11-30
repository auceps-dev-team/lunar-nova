import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useAppStore from '../store';
import useFonctionnalite from '../hooks/useFonctionnalite';
import { ilYa } from '../utils/temps';

const COULEUR = {
    success: 'bg-green-500',
    error: 'bg-red-500',
    info: 'bg-blue-500',
};

/**
 * Cloche de la barre du haut : l'historique des notifications de
 * l'application (notificationsHistorique, state/notificationsSlice.js) et les
 * tâches dues. Le badge compte les notifications non lues et les tâches dues ;
 * ouvrir le panneau marque les notifications comme lues.
 *
 * `taches` éteinte dans le Marketplace (relevé par #45) : ni onglet des tâches
 * dues, ni tâches dans le badge, ni lien vers une page qui renverrait au
 * Marketplace. Tant que l'état n'est pas connu, l'onglet reste (il ne charge rien).
 */
const CentreNotifications = ({ dueTasks: tachesDues = [] }) => {
    const { t, i18n } = useTranslation();
    const tachesActives = useFonctionnalite('taches') !== false;
    const dueTasks = tachesActives ? tachesDues : [];
    const navigate = useNavigate();
    const historique = useAppStore((s) => s.notificationsHistorique) || [];
    const marquerNotificationsLues = useAppStore((s) => s.marquerNotificationsLues);
    const effacerNotifications = useAppStore((s) => s.effacerNotifications);
    const [ouvert, setOuvert] = useState(false);
    const [onglet, setOnglet] = useState('notifications');
    // Non lues au moment de l'ouverture : elles restent signalées tant que le
    // panneau est ouvert, même une fois marquées comme lues.
    const [nouvelles, setNouvelles] = useState(() => new Set());

    const nonLues = historique.filter((n) => !n.lu).length;
    const badge = nonLues + dueTasks.length;

    const basculer = () => {
        if (!ouvert) {
            setNouvelles(new Set(historique.filter((n) => !n.lu).map((n) => n.id)));
            setOnglet(nonLues > 0 || dueTasks.length === 0 ? 'notifications' : 'taches');
            if (nonLues > 0) marquerNotificationsLues();
        }
        setOuvert(!ouvert);
    };

    const ouvrir = (n) => {
        if (!n.lien) return;
        setOuvert(false);
        navigate(n.lien);
    };

    const ongletClasse = (id) => `flex-1 py-2 text-xs font-semibold border-b-2 transition-colors ${onglet === id ? 'border-primary text-primary' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`;

    return (
        <div className="relative">
            <button
                type="button"
                onClick={basculer}
                aria-label={t('notifTitre')}
                aria-expanded={ouvert}
                className="p-2 relative text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm"
            >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                {badge > 0 && (
                    <span data-testid="notif-badge" className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white border border-white dark:border-gray-900">
                        {badge > 9 ? '9+' : badge}
                    </span>
                )}
            </button>

            {ouvert && (
                <div className="absolute right-0 mt-2 w-96 max-w-[90vw] bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-100 dark:border-gray-700 z-50 overflow-hidden">
                    <div className="flex border-b border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50" role="tablist">
                        <button type="button" role="tab" aria-selected={onglet === 'notifications'} className={ongletClasse('notifications')} onClick={() => setOnglet('notifications')}>
                            {t('notifOngletNotifications')} ({historique.length})
                        </button>
                        {tachesActives && (
                            <button type="button" role="tab" aria-selected={onglet === 'taches'} className={ongletClasse('taches')} onClick={() => setOnglet('taches')}>
                                {t('pendingTasksDue')} ({dueTasks.length})
                            </button>
                        )}
                    </div>

                    {onglet === 'notifications' || !tachesActives ? (
                        <>
                            <ul className="max-h-80 overflow-y-auto custom-scrollbar">
                                {historique.length === 0 ? (
                                    <li className="p-4 text-center text-sm text-gray-500 dark:text-gray-400">{t('notifVide')}</li>
                                ) : historique.map((n) => {
                                    const source = n.source ? t(`notifSource_${n.source}`, { defaultValue: '' }) : '';
                                    const contenu = (
                                        <>
                                            <span className={`mt-1.5 inline-block w-2 h-2 rounded-full shrink-0 ${COULEUR[n.type] || COULEUR.info}`} aria-hidden="true"></span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-sm text-gray-800 dark:text-gray-200 break-words">{n.msg}</span>
                                                <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                                    {[source, ilYa(n.ts, i18n.language)].filter(Boolean).join(' · ')}
                                                    {nouvelles.has(n.id) && <span className="ml-2 font-semibold text-primary">{t('notifNouvelle')}</span>}
                                                </span>
                                            </span>
                                        </>
                                    );
                                    return (
                                        <li key={n.id} className={`border-b border-gray-50 dark:border-gray-700/50 ${nouvelles.has(n.id) ? 'bg-primary/5' : ''}`}>
                                            {n.lien ? (
                                                <button type="button" onClick={() => ouvrir(n)} className="w-full text-left p-3 flex items-start gap-2 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">{contenu}</button>
                                            ) : (
                                                <div className="p-3 flex items-start gap-2">{contenu}</div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                            {historique.length > 0 && (
                                <button type="button" onClick={effacerNotifications} className="block w-full p-3 text-center text-sm font-medium text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border-t border-gray-100 dark:border-gray-700">
                                    {t('notifEffacer')}
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <div className="max-h-80 overflow-y-auto custom-scrollbar">
                                {dueTasks.length > 0 ? (
                                    dueTasks.map((task) => (
                                        <div key={task.id} className="p-3 border-b border-gray-50 dark:border-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
                                            <div className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate" title={task.title}>{task.title}</div>
                                            <div className="text-xs text-red-500 font-medium mt-1 inline-block px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-900/30 border border-red-100 dark:border-red-800/50">Due: {task.date}</div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="p-4 text-center text-sm text-gray-500 dark:text-gray-400">{t('noPendingTasksDue')}</div>
                                )}
                            </div>
                            <Link to="/tasks" onClick={() => setOuvert(false)} className="block p-3 text-center text-sm font-medium text-primary hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border-t border-gray-100 dark:border-gray-700">
                                {t('viewAllTasks')}
                            </Link>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

export default CentreNotifications;
