/**
 * Télécommande de poche (arsenal 01) : logique d'affichage partagée par la
 * page, le bouton de la barre du haut et la veille qui notifie.
 * Fonctions pures, testées dans src/__tests__/telecommande.test.js.
 */

/** Phrase courte décrivant le résultat d'une commande du journal. */
export function messageCommande(c, t, langue) {
    if (!c) return '';
    if (c.statut !== 'ok') return c.erreur || t('tlcErreur');
    const r = c.resultat || {};
    const date = (iso) => (iso ? new Date(iso).toLocaleString(langue, { dateStyle: 'short', timeStyle: 'short' }) : t('tlcSansDate'));
    const suffixe = c.rattrapee ? ` ${t('tlcRattrapee')}` : '';
    if (r.type === 'devis') return t('tlcResultatDevis', { id: r.id, total: Number(r.total || 0).toLocaleString(langue), lignes: r.lignes || 1 }) + suffixe;
    if (r.type === 'client') return (r.existant ? t('tlcResultatClientExistant') : t('tlcResultatClient')) + suffixe;
    if (r.type === 'rappel') return t('tlcResultatRappel', { date: date(r.echeance) }) + suffixe;
    return t('tlcResultatAide');
}

/**
 * Entrées du journal plus récentes que `dernierId`, de la plus ancienne à la
 * plus récente. Au premier relevé (`dernierId` null), rien n'est « nouveau » :
 * on ne rejoue pas les notifications d'avant l'ouverture de l'application.
 * @param {Array<{id:number}>} journal du plus récent au plus ancien
 * @returns {{ nouvelles: Array, dernierId: number }}
 */
export function nouvellesCommandes(journal, dernierId) {
    const liste = Array.isArray(journal) ? journal : [];
    const plusHaut = liste.reduce((m, c) => Math.max(m, Number(c.id) || 0), 0);
    if (dernierId === null || dernierId === undefined) return { nouvelles: [], dernierId: plusHaut };
    const nouvelles = liste.filter((c) => Number(c.id) > dernierId).sort((a, b) => a.id - b.id);
    return { nouvelles, dernierId: Math.max(dernierId, plusHaut) };
}

/**
 * Notification système quand l'application n'est pas au premier plan : le
 * commercial est sur la route, l'ordinateur au bureau. Sans effet si l'API
 * Notification est absente ou refusée.
 */
export function notifierSysteme(titre, corps, doc = typeof document !== 'undefined' ? document : null) {
    if (typeof Notification === 'undefined' || Notification.permission === 'denied') return false;
    const auPremierPlan = doc && doc.visibilityState === 'visible' && (!doc.hasFocus || doc.hasFocus());
    if (auPremierPlan) return false;
    try {
        new Notification(titre, { body: corps, silent: false });
        return true;
    } catch {
        return false;
    }
}
