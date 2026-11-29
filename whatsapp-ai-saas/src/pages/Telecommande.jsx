import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../config';
import useAppStore from '../store';
import Interrupteur from '../components/Interrupteur';
import useTelecommandeReglages from '../hooks/useTelecommandeReglages';
import { messageCommande, antisecheTexte } from '../utils/telecommande';

/**
 * Télécommande de poche (arsenal 01). Le commercial écrit une commande depuis
 * son téléphone dans sa conversation WhatsApp avec lui-même ; WaCopilote la
 * lit et l'exécute.
 *
 * Refonte du 29/11/2026 (retour d'essai : réglages perdus au fond de la page,
 * journal long impossible à nettoyer) :
 *   - les deux réglages en tête, en interrupteurs (aussi dans le menu de la
 *     barre du haut) ;
 *   - trois onglets : Commandes, Journal, Sur le téléphone ;
 *   - journal : 10 commandes, « Afficher plus », filtre des refusées, et
 *     « Effacer », qui masque sans rien supprimer.
 */
const RAFRAICHISSEMENT_MS = 4000;
const PAGE = 10;
const ONGLETS = ['commandes', 'journal', 'telephone'];

const Carte = ({ titre, children, className = '' }) => (
    <section className={`bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm ${className}`}>
        {titre && <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-4">{titre}</h2>}
        {children}
    </section>
);

const LigneReglage = ({ titre, description, children, details }) => (
    <div className="flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0">
        <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{titre}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{description}</p>
            {details}
        </div>
        <div className="shrink-0 pt-0.5">{children}</div>
    </div>
);

const Telecommande = ({ activeId }) => {
    const { t, i18n } = useTranslation();
    const showAppNotification = useAppStore((s) => s.showAppNotification);
    const setTelecommande = useAppStore((s) => s.setTelecommande);
    const reglages = useTelecommandeReglages(activeId);
    const [onglet, setOnglet] = useState('commandes');
    const [aide, setAide] = useState([]);
    const [journal, setJournal] = useState([]);
    const [total, setTotal] = useState(0);
    const [limite, setLimite] = useState(PAGE);
    const [filtre, setFiltre] = useState('toutes');
    const [desactivee, setDesactivee] = useState(false);
    const [essai, setEssai] = useState('');
    const [resultatEssai, setResultatEssai] = useState(null);
    const [erreurChargement, setErreurChargement] = useState(null);

    const charger = useCallback(async () => {
        const etat = await fetch(`${API_BASE_URL}/api/telecommande/etat`);
        if (etat.status === 403) {
            setDesactivee(true);
            return;
        }
        const e = (await etat.json()).data || {};
        setDesactivee(false);
        setErreurChargement(null);
        setAide(e.aide || []);
        setTelecommande({ disponible: true, actives: e.actives || [], retourTelephone: Boolean(e.retourTelephone) });
        const j = await (await fetch(`${API_BASE_URL}/api/telecommande/commandes?limite=${limite}`)).json();
        setJournal(j.data || []);
        setTotal(typeof j.total === 'number' ? j.total : (j.data || []).length);
    }, [limite, setTelecommande]);

    useEffect(() => {
        let vivant = true;
        const tour = () => charger().catch(() => { if (vivant) setErreurChargement(t('tlcEchec')); });
        tour();
        const id = setInterval(tour, RAFRAICHISSEMENT_MS);
        return () => { vivant = false; clearInterval(id); };
    }, [charger, t]);

    const copier = async (texte, message) => {
        try {
            await navigator.clipboard.writeText(texte);
            showAppNotification(message, 'success');
        } catch {
            showAppNotification(t('tlcEchec'), 'error');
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

    const effacerJournal = async () => {
        if (!total || !window.confirm(t('tlcEffacerConfirmer', { n: total }))) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/telecommande/commandes`, { method: 'DELETE' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            showAppNotification(t('tlcJournalEfface', { n: (await res.json()).data.masquees }), 'success');
            setLimite(PAGE);
            await charger();
        } catch {
            showAppNotification(t('tlcEchec'), 'error');
        }
    };

    const date = (iso) => new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
    const visibles = filtre === 'refusees' ? journal.filter((c) => c.statut !== 'ok') : journal;
    const antiseche = antisecheTexte(aide, t);

    if (desactivee) {
        return (
            <div className="max-w-4xl mx-auto py-8 px-4">
                <Carte titre={t('tlcTitre')}><p className="text-sm text-gray-600 dark:text-gray-300">{t('tlcDesactivee')}</p></Carte>
            </div>
        );
    }

    const libelleOnglet = {
        commandes: t('tlcOngletCommandes'),
        journal: `${t('tlcOngletJournal')}${total ? ` (${total})` : ''}`,
        telephone: t('tlcOngletTelephone'),
    };

    return (
        <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
            <header>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t('tlcTitre')}</h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">{t('tlcIntro')}</p>
            </header>

            {/* Réglages, en tête (retour d'essai du 29/11/2026). */}
            <Carte className="divide-y divide-gray-100 dark:divide-gray-700">
                <LigneReglage
                    titre={t('tlcEcouteTitre')}
                    description={activeId ? (reglages.ecoute ? t('tlcActive') : t('tlcInactive')) : t('tlcAucuneInstance')}
                    details={activeId && <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{t('tlcRepriseInfo')}</p>}
                >
                    <Interrupteur actif={reglages.ecoute} onChange={reglages.basculerEcoute} disabled={!activeId || reglages.occupe} label={t('tlcEcouteTitre')} />
                </LigneReglage>
                <LigneReglage
                    titre={t('tlcRetourTitre')}
                    description={t('tlcRetourCourt')}
                    details={(
                        <details className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            <summary className="cursor-pointer text-primary">{t('tlcEnSavoirPlus')}</summary>
                            <p className="mt-1">{t('tlcRetourInfo')}</p>
                            <p className="mt-1 text-amber-700 dark:text-amber-400">{t('tlcRetourAvertissement')}</p>
                        </details>
                    )}
                >
                    <Interrupteur actif={reglages.retour} onChange={reglages.basculerRetour} disabled={reglages.occupe} label={t('tlcRetourTitre')} />
                </LigneReglage>
                {(reglages.erreur || erreurChargement) && <p role="alert" className="pt-3 text-sm text-red-600">{reglages.erreur || erreurChargement}</p>}
            </Carte>

            <div>
                <div role="tablist" aria-label={t('tlcTitre')} className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
                    {ONGLETS.map((o) => (
                        <button key={o} type="button" role="tab" aria-selected={onglet === o} onClick={() => setOnglet(o)}
                            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors ${onglet === o ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}>
                            {libelleOnglet[o]}
                        </button>
                    ))}
                </div>

                <div role="tabpanel" className="pt-6 space-y-6">
                    {onglet === 'commandes' && (
                        <>
                            <Carte titre={t('tlcEssayer')}>
                                <form onSubmit={verifier} className="space-y-2">
                                    <label htmlFor="tlc-essai" className="block text-xs text-gray-500 dark:text-gray-400">{t('tlcEssayerAide')}</label>
                                    <div className="flex gap-2">
                                        <textarea id="tlc-essai" rows={2} value={essai} onChange={(e) => setEssai(e.target.value)} placeholder="/d Koné 15 pagnes wax 30000 - 4 robes 15000"
                                            className="flex-1 min-w-0 border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm font-mono resize-y focus:outline-none focus:ring-1 focus:ring-primary" />
                                        <button type="submit" className="self-start px-4 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90">{t('tlcEssayerBouton')}</button>
                                    </div>
                                    {resultatEssai && (
                                        <p className={`text-sm ${resultatEssai.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600'}`}>
                                            {resultatEssai.ok ? t('tlcEssaiValide', { commande: resultatEssai.commande }) : resultatEssai.erreur}
                                        </p>
                                    )}
                                </form>
                            </Carte>

                            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {aide.map((a) => {
                                    const nom = a.commande.slice(1);
                                    return (
                                        <li key={a.commande} className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm flex flex-col">
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{t(`tlcCmd_${nom}`)}</p>
                                                <span className="text-xs font-mono px-2 py-0.5 rounded bg-primary/10 text-primary">{a.raccourci} · {a.commande}</span>
                                            </div>
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex-1">{t(`tlcCmdAide_${nom}`)}</p>
                                            <div className="mt-3 flex items-center gap-2">
                                                <code className="flex-1 min-w-0 truncate text-xs bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-700 rounded px-2 py-1.5 text-gray-800 dark:text-gray-200" title={a.exemple}>{a.exemple}</code>
                                                <button type="button" onClick={() => copier(a.exemple, t('tlcExempleCopie'))} className="shrink-0 text-xs font-medium text-primary hover:underline">{t('tlcCopierExemple')}</button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>

                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                {t('tlcTachesInfo')} <Link to="/tasks" className="font-medium text-primary hover:underline">{t('tlcOuvrirTaches')}</Link>
                            </p>
                        </>
                    )}

                    {onglet === 'journal' && (
                        <Carte>
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                                <div className="flex gap-1" role="group" aria-label={t('tlcOngletJournal')}>
                                    {['toutes', 'refusees'].map((f) => (
                                        <button key={f} type="button" aria-pressed={filtre === f} onClick={() => setFiltre(f)}
                                            className={`px-3 py-1 text-xs font-medium rounded-full border ${filtre === f ? 'bg-primary text-white border-primary' : 'border-gray-200 text-gray-600 dark:border-gray-600 dark:text-gray-300'}`}>
                                            {f === 'toutes' ? t('tlcFiltreToutes') : t('tlcFiltreRefusees')}
                                        </button>
                                    ))}
                                </div>
                                <button type="button" onClick={effacerJournal} disabled={!total}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40">
                                    {t('tlcEffacerJournal')}
                                </button>
                            </div>
                            {visibles.length === 0 ? (
                                <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">{t('tlcJournalVide')}</p>
                            ) : (
                                <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {visibles.map((c) => (
                                        <li key={c.id} className="py-3 flex items-start gap-3">
                                            <span className={`mt-1.5 inline-block w-2 h-2 rounded-full shrink-0 ${c.statut === 'ok' ? 'bg-green-500' : 'bg-red-500'}`} aria-label={c.statut === 'ok' ? t('tlcOk') : t('tlcErreur')}></span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-baseline justify-between gap-3">
                                                    <code className="text-xs text-gray-800 dark:text-gray-200 truncate" title={c.texte}>{c.texte}</code>
                                                    <span className="shrink-0 text-xs text-gray-400">{date(c.recuLe)}</span>
                                                </div>
                                                <p className={`text-xs mt-1 ${c.statut === 'ok' ? 'text-gray-500 dark:text-gray-400' : 'text-red-600'}`}>{messageCommande(c, t, i18n.language)}</p>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {journal.length < total && (
                                <div className="pt-4 text-center">
                                    <button type="button" onClick={() => setLimite((l) => Math.min(l + 20, 200))} className="text-sm font-medium text-primary hover:underline">{t('tlcAfficherPlus')}</button>
                                </div>
                            )}
                        </Carte>
                    )}

                    {onglet === 'telephone' && (
                        <Carte titre={t('tlcAntisecheTitre')}>
                            <ol className="text-sm text-gray-600 dark:text-gray-300 list-decimal pl-5 space-y-1 mb-4">
                                <li>{t('tlcAntisecheEtape1')}</li>
                                <li>{t('tlcAntisecheEtape2')}</li>
                                <li>{t('tlcAntisecheEtape3')}</li>
                            </ol>
                            <pre className="text-xs whitespace-pre-wrap bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-700 rounded-lg p-3 text-gray-800 dark:text-gray-200 mb-3">{antiseche}</pre>
                            <button type="button" onClick={() => copier(antiseche, t('tlcCopie'))} className="px-3 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90">{t('tlcCopier')}</button>
                        </Carte>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Telecommande;
