import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, Lock, ArrowRight } from 'lucide-react';
import useAppStore from '../store';
import { CATEGORIES, FONCTIONNALITES, dependantesDe, estActive, fonctionnalite } from '../utils/fonctionnalites';
import { CLE_CATEGORIE, CLE_RISQUE, clePhraseRisque } from '../constants/marketplace';

/**
 * Marketplace des fonctionnalités (ticket #30, PR 4).
 *
 * Chaque fonctionnalité du catalogue, par catégorie, avec un interrupteur.
 * L'état affiché est celui du backend (GET /api/features), relu à
 * l'ouverture et après chaque bascule. Les règles du backend sont montrées
 * avant le clic :
 * - le noyau ne s'éteint pas ;
 * - on n'active pas une fonctionnalité dont une dépendance est éteinte ;
 * - on n'éteint pas une fonctionnalité dont une autre, active, dépend.
 * Une fonctionnalité qui porte un risque demande une confirmation, qui dit ce
 * qu'elle permet, avant d'être activée.
 */
const Marketplace = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const etat = useAppStore((s) => s.fonctionnalites);
    const erreurLecture = useAppStore((s) => s.fonctionnalitesErreur);
    const charger = useAppStore((s) => s.chargerFonctionnalites);
    const definir = useAppStore((s) => s.definirFonctionnalite);
    const notifier = useAppStore((s) => s.showAppNotification);

    const [enCours, setEnCours] = useState(null);
    const [aConfirmer, setAConfirmer] = useState(null);
    const [erreur, setErreur] = useState(null);

    // Arrivée par la garde des routes : la page demandée et sa fonctionnalité.
    const eteinteDemandee = location.state?.fonctionnaliteEteinte || null;
    const pageDemandee = location.state?.depuis || null;

    useEffect(() => {
        charger();
    }, [charger]);

    const nom = (id) => t(fonctionnalite(id)?.labelKey || id);
    const liste = (ids) => ids.map(nom).join(', ');

    const basculer = async (f, enabled) => {
        setErreur(null);
        setEnCours(f.id);
        const r = await definir(f.id, enabled);
        setEnCours(null);
        if (r.ok) {
            notifier(t(enabled ? 'marketplaceActiveeMsg' : 'marketplaceEteinteMsg', { nom: nom(f.id) }), 'success');
            return;
        }
        // Les messages du backend sont en français : ceux qu'on sait décrire
        // sont reformulés dans la langue de l'interface.
        let texte;
        if (r.code === 'FEATURE_DEPENDENCIES_DISABLED') texte = t('marketplaceActiverDabord', { liste: liste(r.dependances) });
        else if (r.code === 'FEATURE_REQUIRED_BY') texte = t('marketplaceEteindreDabord', { liste: liste(r.dependantes) });
        else texte = t('marketplaceErreur', { message: r.message });
        setErreur({ id: f.id, texte });
    };

    const demander = (f, enabled) => {
        if (enabled && f.risques.length > 0) {
            setAConfirmer(f);
            return;
        }
        basculer(f, enabled);
    };

    const carte = (f) => {
        const active = estActive(etat, f.id);
        const depsEteintes = f.dependances.filter((d) => estActive(etat, d) === false);
        const dependantesActives = dependantesDe(f.id).filter((d) => estActive(etat, d) === true);
        let motif = null;
        if (f.noyau) motif = t('marketplaceToujoursActive');
        else if (active === false && depsEteintes.length) motif = t('marketplaceActiverDabord', { liste: liste(depsEteintes) });
        else if (active === true && dependantesActives.length) motif = t('marketplaceEteindreDabord', { liste: liste(dependantesActives) });
        const bloquee = f.noyau || motif !== null || active === null || enCours !== null;
        const idMotif = `marketplace-motif-${f.id}`;

        return (
            <article
                key={f.id}
                data-fonctionnalite={f.id}
                aria-labelledby={`marketplace-nom-${f.id}`}
                className={`p-5 rounded-xl bg-white dark:bg-gray-800 shadow-sm border ${f.id === eteinteDemandee ? 'border-amber-400 ring-2 ring-amber-300/60' : 'border-gray-100 dark:border-gray-700'}`}
            >
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h3 id={`marketplace-nom-${f.id}`} className="text-base font-semibold text-gray-900 dark:text-white">{nom(f.id)}</h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">{t(f.descriptionKey)}</p>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={active === true}
                        aria-label={t(active === true ? 'marketplaceEteindreNom' : 'marketplaceActiverNom', { nom: nom(f.id) })}
                        aria-describedby={motif ? idMotif : undefined}
                        disabled={bloquee}
                        onClick={() => demander(f, active !== true)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${active === true ? 'bg-primary' : 'bg-gray-200 dark:bg-gray-600'}`}
                    >
                        <span aria-hidden="true" className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${active === true ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0'}`} />
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
                    {f.noyau ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-medium"><Lock size={12} />{t('marketplaceToujoursActive')}</span>
                    ) : (
                        <span className={`px-2 py-0.5 rounded-full font-medium ${active === true ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'}`}>
                            {active === true ? t('marketplaceEtatActive') : t('marketplaceEtatEteinte')}
                        </span>
                    )}
                    {f.risques.map((r) => (
                        <span key={r} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 font-medium" title={t(clePhraseRisque(f.id, r))}>
                            <ShieldAlert size={12} />{t(CLE_RISQUE[r].badge)}
                        </span>
                    ))}
                </div>

                {(f.dependances.length > 0 || dependantesDe(f.id).length > 0) && (
                    <dl className="mt-3 space-y-1 text-xs text-gray-500 dark:text-gray-400">
                        {f.dependances.length > 0 && (
                            <div className="flex gap-1"><dt className="font-medium">{t('marketplaceNecessite')}</dt><dd>{liste(f.dependances)}</dd></div>
                        )}
                        {dependantesDe(f.id).length > 0 && (
                            <div className="flex gap-1"><dt className="font-medium">{t('marketplaceRequisePar')}</dt><dd>{liste(dependantesDe(f.id))}</dd></div>
                        )}
                    </dl>
                )}

                {motif && !f.noyau && <p id={idMotif} className="mt-3 text-xs text-gray-600 dark:text-gray-300">{motif}</p>}
                {erreur?.id === f.id && <p role="alert" className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{erreur.texte}</p>}
            </article>
        );
    };

    return (
        <div className="max-w-5xl mx-auto">
            <header className="mb-6">
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t('marketplace')}</h1>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-3xl leading-relaxed">{t('marketplaceIntro')}</p>
            </header>

            {eteinteDemandee && estActive(etat, eteinteDemandee) === false && (
                <div role="status" className="mb-6 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-100">
                    {t('marketplaceRedirection', { nom: nom(eteinteDemandee) })}
                </div>
            )}
            {eteinteDemandee && pageDemandee && estActive(etat, eteinteDemandee) === true && (
                <Link to={pageDemandee} className="mb-6 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary/90">
                    {t('marketplaceRetourPage', { nom: nom(eteinteDemandee) })}<ArrowRight size={16} className="rtl:rotate-180" />
                </Link>
            )}

            {!etat && (erreurLecture ? (
                <div role="alert" className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-900 dark:text-red-100">
                    <p>{t('marketplaceEtatIndisponible')}</p>
                    <button type="button" onClick={() => charger()} className="mt-4 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold">{t('marketplaceReessayer')}</button>
                </div>
            ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">{t('marketplaceChargement')}</p>
            ))}

            {etat && CATEGORIES.map((c) => (
                <section key={c} aria-labelledby={`marketplace-cat-${c}`} className="mb-8">
                    <h2 id={`marketplace-cat-${c}`} className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3">{t(CLE_CATEGORIE[c])}</h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {FONCTIONNALITES.filter((f) => f.categorie === c).map(carte)}
                    </div>
                </section>
            ))}

            {aConfirmer && (
                <Confirmation
                    f={aConfirmer}
                    nom={nom(aConfirmer.id)}
                    onAnnuler={() => setAConfirmer(null)}
                    onConfirmer={() => {
                        const f = aConfirmer;
                        setAConfirmer(null);
                        basculer(f, true);
                    }}
                />
            )}
        </div>
    );
};

/**
 * Confirmation avant d'activer une fonctionnalité à risque (ticket #30, §4) :
 * une phrase par risque dit ce que la fonctionnalité permet. Le focus va
 * d'abord sur « Annuler », et Échap ferme sans rien activer.
 */
function Confirmation({ f, nom, onAnnuler, onConfirmer }) {
    const { t } = useTranslation();
    const annuler = useRef(null);
    // Le rappel change à chaque rendu du parent : il est lu par une référence,
    // pour que le focus ne revienne pas sur « Annuler » à chaque rendu.
    const rappel = useRef(onAnnuler);
    useEffect(() => {
        rappel.current = onAnnuler;
    });
    useEffect(() => {
        annuler.current?.focus();
        const touche = (e) => { if (e.key === 'Escape') rappel.current(); };
        window.addEventListener('keydown', touche);
        return () => window.removeEventListener('keydown', touche);
    }, []);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div role="alertdialog" aria-modal="true" aria-labelledby="marketplace-confirmer-titre" aria-describedby="marketplace-confirmer-texte" className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-2xl shadow-2xl p-6 border border-gray-100 dark:border-gray-800">
                <h2 id="marketplace-confirmer-titre" className="flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-white">
                    <ShieldAlert size={20} className="text-amber-600 shrink-0" />{t('marketplaceConfirmerTitre', { nom })}
                </h2>
                <div id="marketplace-confirmer-texte" className="mt-4 text-sm text-gray-600 dark:text-gray-300 space-y-3">
                    <p>{t('marketplaceConfirmerIntro')}</p>
                    <ul className="space-y-2">
                        {f.risques.map((r) => (
                            <li key={r} className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                                <strong className="block text-amber-900 dark:text-amber-100">{t(CLE_RISQUE[r].badge)}</strong>
                                {t(clePhraseRisque(f.id, r))}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="flex justify-end gap-3 mt-6">
                    <button ref={annuler} type="button" onClick={onAnnuler} className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
                        {t('cancel')}
                    </button>
                    <button type="button" onClick={onConfirmer} className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold">
                        {t('marketplaceConfirmerOui')}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default Marketplace;
