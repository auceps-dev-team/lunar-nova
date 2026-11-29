import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../config';
import useAppStore from '../store';
import { messageCommande } from '../utils/telecommande';

/**
 * Télécommande de poche (arsenal 01). Le commercial écrit une commande depuis
 * son téléphone dans sa conversation WhatsApp avec lui-même ; WaCopilote la
 * lit et l'exécute. Rien n'est envoyé à personne : le résultat s'affiche ici.
 */
const RAFRAICHISSEMENT_MS = 4000;

const Carte = ({ titre, children }) => (
    <section className="bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm">
        {titre && <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-4">{titre}</h2>}
        {children}
    </section>
);

const Telecommande = ({ activeId }) => {
    const { t, i18n } = useTranslation();
    const [actives, setActives] = useState([]);
    const [aide, setAide] = useState([]);
    const [antiseche, setAntiseche] = useState('');
    const showAppNotification = useAppStore((s) => s.showAppNotification);
    const [journal, setJournal] = useState([]);
    const [desactivee, setDesactivee] = useState(false);
    const [essai, setEssai] = useState('');
    const [resultatEssai, setResultatEssai] = useState(null);
    const [occupe, setOccupe] = useState(false);
    const [erreur, setErreur] = useState(null);
    const [retour, setRetour] = useState(false);

    const charger = useCallback(async () => {
        const etat = await fetch(`${API_BASE_URL}/api/telecommande/etat`);
        if (etat.status === 403) {
            setDesactivee(true);
            return;
        }
        const e = await etat.json();
        setDesactivee(false);
        setActives(e.data?.actives || []);
        setAide(e.data?.aide || []);
        setAntiseche(e.data?.antiseche || '');
        setRetour(Boolean(e.data?.retourTelephone));
        const j = await (await fetch(`${API_BASE_URL}/api/telecommande/commandes?limite=30`)).json();
        setJournal(j.data || []);
    }, []);

    useEffect(() => {
        let vivant = true;
        const tour = () => charger().catch(() => { if (vivant) setErreur(t('tlcEchec')); });
        tour();
        const id = setInterval(tour, RAFRAICHISSEMENT_MS);
        return () => { vivant = false; clearInterval(id); };
    }, [charger, t]);

    const active = activeId ? actives.includes(activeId) : false;

    const basculer = async () => {
        if (!activeId) return;
        setOccupe(true);
        setErreur(null);
        try {
            const res = await fetch(`${API_BASE_URL}/api/telecommande/${active ? 'arreter' : 'demarrer'}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ instance_id: activeId }),
            });
            if (!res.ok) {
                const corps = await res.json().catch(() => ({}));
                throw new Error(corps.error || `HTTP ${res.status}`);
            }
            await charger();
        } catch (e) {
            setErreur(e.message || t('tlcEchec'));
        } finally {
            setOccupe(false);
        }
    };

    const verifier = async (e) => {
        e.preventDefault();
        if (!essai.trim()) return;
        const res = await fetch(`${API_BASE_URL}/api/telecommande/essayer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ texte: essai }),
        });
        setResultatEssai(res.ok ? (await res.json()).data : { ok: false, erreur: t('tlcEchec') });
    };

    const date = (iso) => (iso ? new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }) : t('tlcSansDate'));

    const resultat = (c) => messageCommande(c, t, i18n.language);

    const basculerRetour = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/telecommande/retour`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ actif: !retour }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            await charger();
        } catch {
            showAppNotification(t('tlcEchec'), 'error');
        }
    };

    const copierAntiseche = async () => {
        try {
            await navigator.clipboard.writeText(antiseche);
            showAppNotification(t('tlcCopie'), 'success');
        } catch {
            showAppNotification(t('tlcEchec'), 'error');
        }
    };

    if (desactivee) {
        return (
            <div className="max-w-4xl mx-auto py-8 px-4">
                <Carte titre={t('tlcTitre')}><p className="text-sm text-gray-600 dark:text-gray-300">{t('tlcDesactivee')}</p></Carte>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
            <header>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t('tlcTitre')}</h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">{t('tlcIntro')}</p>
            </header>

            <Carte>
                {activeId ? (
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <p className="text-sm font-medium flex items-center gap-2 text-gray-800 dark:text-gray-200">
                            <span className={`inline-block w-2.5 h-2.5 rounded-full ${active ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'}`} aria-hidden="true"></span>
                            {active ? t('tlcActive') : t('tlcInactive')}
                        </p>
                        <button type="button" onClick={basculer} disabled={occupe}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 ${active ? 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600' : 'bg-primary text-white hover:opacity-90'}`}>
                            {active ? t('tlcArreter') : t('tlcDemarrer')}
                        </button>
                    </div>
                ) : (
                    <p className="text-sm text-gray-600 dark:text-gray-300">{t('tlcAucuneInstance')}</p>
                )}
                {activeId && <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{t('tlcRepriseInfo')}</p>}
                {erreur && <p role="alert" className="mt-3 text-sm text-red-600">{erreur}</p>}
            </Carte>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Carte titre={t('tlcSyntaxe')}>
                    <ul className="space-y-3">
                        {aide.map((a) => (
                            <li key={a.commande}>
                                <code className="text-xs bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-700 rounded px-2 py-1 text-gray-800 dark:text-gray-200">{a.exemple}</code>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{a.syntaxe} · {t('tlcRaccourci', { raccourci: a.raccourci })}</p>
                            </li>
                        ))}
                    </ul>
                </Carte>

                <Carte titre={t('tlcEssayer')}>
                    <form onSubmit={verifier} className="space-y-3">
                        <label htmlFor="tlc-essai" className="block text-xs text-gray-500 dark:text-gray-400">{t('tlcEssayerAide')}</label>
                        <div className="flex gap-2">
                            <input id="tlc-essai" value={essai} onChange={(e) => setEssai(e.target.value)} placeholder="/devis Koné 3 pagnes wax 45000"
                                className="flex-1 min-w-0 border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary" />
                            <button type="submit" className="px-3 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90">{t('tlcEssayerBouton')}</button>
                        </div>
                        {resultatEssai && (
                            <p className={`text-sm ${resultatEssai.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600'}`}>
                                {resultatEssai.ok ? t('tlcEssaiValide', { commande: resultatEssai.commande }) : resultatEssai.erreur}
                            </p>
                        )}
                    </form>
                </Carte>
            </div>

            <Carte titre={t('tlcAntisecheTitre')}>
                <ol className="text-sm text-gray-600 dark:text-gray-300 list-decimal pl-5 space-y-1 mb-4">
                    <li>{t('tlcAntisecheEtape1')}</li>
                    <li>{t('tlcAntisecheEtape2')}</li>
                    <li>{t('tlcAntisecheEtape3')}</li>
                </ol>
                <pre className="text-xs whitespace-pre-wrap bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-700 rounded-lg p-3 text-gray-800 dark:text-gray-200 mb-3">{antiseche}</pre>
                <button type="button" onClick={copierAntiseche} disabled={!antiseche} className="px-3 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-50">{t('tlcCopier')}</button>
            </Carte>

            {/* Retour sur le téléphone (décision du 29/11/2026) : éteint par défaut. */}
            <Carte titre={t('tlcRetourTitre')}>
                <p className="text-sm text-gray-600 dark:text-gray-300">{t('tlcRetourInfo')}</p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-2">{t('tlcRetourAvertissement')}</p>
                <label className="mt-3 flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200 cursor-pointer">
                    <input type="checkbox" checked={retour} onChange={basculerRetour} className="h-4 w-4 accent-primary" />
                    {t('tlcRetourActiver')}
                </label>
            </Carte>

            {/* Une seule liste de tâches : la page Tâches (retour d'essai du 28/11/2026). */}
            <Carte titre={t('tlcTachesTitre')}>
                <p className="text-sm text-gray-600 dark:text-gray-300">{t('tlcTachesInfo')}</p>
                <Link to="/tasks" className="inline-block mt-3 text-sm font-medium text-primary hover:underline">{t('tlcOuvrirTaches')}</Link>
            </Carte>

            <Carte titre={t('tlcJournal')}>
                {journal.length === 0 ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">{t('tlcJournalVide')}</p>
                ) : (
                    <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                        {journal.map((c) => (
                            <li key={c.id} className="py-3">
                                <div className="flex items-center justify-between gap-4">
                                    <code className="text-xs text-gray-800 dark:text-gray-200 truncate">{c.texte}</code>
                                    <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded ${c.statut === 'ok' ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>
                                        {c.statut === 'ok' ? t('tlcOk') : t('tlcErreur')}
                                    </span>
                                </div>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{date(c.recuLe)} · {resultat(c)}</p>
                            </li>
                        ))}
                    </ul>
                )}
            </Carte>
        </div>
    );
};

export default Telecommande;
