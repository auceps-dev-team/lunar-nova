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
    if (r.type === 'devis') {
        const montant = (v) => Number(v || 0).toLocaleString(langue);
        // Ce qui a été compris, article par article : une lecture fausse se voit tout de suite.
        const detail = Array.isArray(r.articles) && r.articles.length
            ? ` — ${r.articles.map((a) => `${a.q} × ${a.d} : ${montant(a.t)}`).join(' ; ')}`
            : '';
        // Les devis d'avant le 29/11/2026 n'ont pas de numéro au journal.
        return t('tlcResultatDevis', { numero: r.numero || `n° ${r.id}`, total: montant(r.total), lignes: r.lignes || 1 }) + detail + suffixe;
    }
    if (r.type === 'client') return (r.existant ? t('tlcResultatClientExistant') : t('tlcResultatClient')) + suffixe;
    if (r.type === 'rappel') return t('tlcResultatRappel', { date: date(r.echeance) }) + suffixe;
    return t('tlcResultatAide');
}

/**
 * Antisèche à épingler sur le téléphone, dans la langue de l'interface (la
 * syntaxe des commandes, elle, ne se traduit pas). Aucune ligne ne commence
 * par « / » : collée puis renvoyée dans la conversation avec soi-même, elle
 * ne déclenche aucune commande.
 */
export function antisecheTexte(aide, t) {
    return [
        `*📱 ${t('tlcAntisecheEntete')}*`,
        t('tlcAntisecheIntro'),
        ...(aide || []).filter((a) => a.commande !== '/aide').map((a) => `• ${a.exemple}  _(${t('tlcRaccourci', { raccourci: a.raccourci })})_`),
        ...['tlcAstuceMontants', 'tlcAstuceUnite', 'tlcAstucePlusieurs', 'tlcAstuceClients', 'tlcAstuceQuand'].map((k) => `• ${t(k)}`),
    ].join('\n');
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
