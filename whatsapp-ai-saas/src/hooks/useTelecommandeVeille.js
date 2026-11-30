import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import useAppStore from '../store';
import { API_BASE_URL } from '../config';
import useFonctionnalite from './useFonctionnalite';
import { estActive } from '../utils/fonctionnalites';
import { messageCommande, nouvellesCommandes, notifierSysteme } from '../utils/telecommande';

// Écoute active : 3 s, pour qu'une commande tapée sur le téléphone soit
// confirmée presque aussitôt. Sinon 10 s ; refus du backend : 30 s.
const RYTHME_ACTIF_MS = 3000;
const RYTHME_REPOS_MS = 10000;
const RYTHME_ETEINT_MS = 30000;

/**
 * Veille de la télécommande, montée une fois dans AppContent : tient à jour
 * l'état lu par la barre du haut, et notifie chaque commande reçue, sur
 * n'importe quelle page. Un devis créé recharge la liste des devis.
 *
 * Rien n'est demandé au backend tant que `telecommande` n'est pas sue
 * active dans le Marketplace (règle de la PR 4, #45) ; éteinte, le bouton
 * de la barre du haut disparaît.
 */
export default function useTelecommandeVeille() {
    const { t, i18n } = useTranslation();
    const actif = useFonctionnalite('telecommande');
    const setTelecommande = useAppStore((s) => s.setTelecommande);
    const showAppNotification = useAppStore((s) => s.showAppNotification);
    const fetchInvoices = useAppStore((s) => s.fetchInvoices);

    useEffect(() => {
        if (actif !== true) {
            if (actif === false) setTelecommande({ disponible: false, actives: [] });
            return undefined;
        }
        let vivant = true;
        let minuteur = null;
        let dernierId = null;
        const repriseEnCours = new Set();
        const rattrapagesSignales = new Set();

        // Écoute active au dernier arrêt : relancée dès que la page WhatsApp
        // de l'instance est prête (le backend répond 404 avant, on réessaie).
        const reprendre = (id) => {
            if (repriseEnCours.has(id)) return;
            repriseEnCours.add(id);
            fetch(`${API_BASE_URL}/api/telecommande/demarrer`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ instance_id: id }),
            }).catch(() => {}).finally(() => repriseEnCours.delete(id));
        };

        const tour = async () => {
            let delai = RYTHME_REPOS_MS;
            try {
                const etat = await fetch(`${API_BASE_URL}/api/telecommande/etat`);
                if (etat.status === 403) {
                    if (vivant) setTelecommande({ disponible: false, actives: [] });
                    delai = RYTHME_ETEINT_MS;
                } else if (etat.ok) {
                    const e = (await etat.json()).data || {};
                    const j = await fetch(`${API_BASE_URL}/api/telecommande/commandes?limite=20`);
                    const journal = j.ok ? ((await j.json()).data || []) : [];
                    if (!vivant) return;
                    setTelecommande({ disponible: true, actives: e.actives || [], aide: e.aide || [], antiseche: e.antiseche || '', derniers: journal.slice(0, 5), retourTelephone: Boolean(e.retourTelephone) });
                    (e.aReprendre || []).forEach(reprendre);
                    for (const id of e.rattrapage || []) {
                        if (rattrapagesSignales.has(id)) continue;
                        rattrapagesSignales.add(id);
                        showAppNotification(`📱 ${t('tlcRattrapage')}`, 'success', { source: 'telecommande', lien: '/telecommande' });
                        notifierSysteme(t('tlcNotifTitre'), t('tlcRattrapage'));
                    }
                    const suite = nouvellesCommandes(journal, dernierId);
                    dernierId = suite.dernierId;
                    for (const c of suite.nouvelles) {
                        const msg = messageCommande(c, t, i18n.language);
                        const type = c.statut === 'ok' && c.resultat ? c.resultat.type : null;
                        const devis = type === 'devis';
                        const lien = { devis: '/invoice-builder', rappel: '/tasks' }[type] || '/telecommande';
                        // Source et lien : lus par l'historique de la cloche (centre de
                        // notifications), ignorés par une version qui ne l'a pas.
                        showAppNotification(`📱 ${c.texte.split(/\s+/)[0]} — ${msg}`, c.statut === 'ok' ? 'success' : 'error',
                            { source: 'telecommande', lien });
                        notifierSysteme(t('tlcNotifTitre'), `${c.texte}\n${msg}`);
                        // Liste des devis relue seulement si `devis-factures` est active.
                        if (devis && estActive(useAppStore.getState().fonctionnalites, 'devis-factures') === true) fetchInvoices();
                    }
                    delai = (e.actives || []).length ? RYTHME_ACTIF_MS : RYTHME_REPOS_MS;
                }
            } catch {
                // Backend en redémarrage : on réessaie au tour suivant.
            }
            if (vivant) minuteur = setTimeout(tour, delai);
        };
        tour();
        return () => { vivant = false; if (minuteur) clearTimeout(minuteur); };
    }, [actif, t, i18n.language, setTelecommande, showAppNotification, fetchInvoices]);
}
