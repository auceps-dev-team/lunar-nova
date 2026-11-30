/**
 * Rappels déposés par le backend → tâches de la page Tâches.
 *
 * Les tâches vivent dans le store de l'interface (state/tasksSlice.js,
 * persisté dans IndexedDB), que le backend ne peut pas écrire. Retour d'essai
 * du 28/11/2026 : /t créait un rappel que la page Tâches ne montrait pas.
 * Le backend dépose donc les rappels (télécommande /t et /r ; plus tard
 * promesses et appels manqués), et l'interface les importe ici.
 *
 * Deux temps, pour ne jamais perdre une tâche :
 *   1. un rappel sans tâche → la tâche est ajoutée ;
 *   2. au tour suivant, un rappel dont la tâche existe → il est acquitté.
 * Entre les deux, le store a eu le temps d'écrire dans IndexedDB : si
 * l'application se ferme juste après l'ajout, le rappel revient, et rien
 * n'est en double puisque la tâche porte `rappelId`.
 */

const deux = (n) => String(n).padStart(2, '0');
const jourLocal = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

/** Champs d'une tâche du formulaire de TasksMap.jsx, depuis un rappel du backend. */
export function tacheDepuisRappel(r, t, langue, maintenant = new Date()) {
    const echeance = r.echeance ? new Date(r.echeance) : null;
    const datee = echeance && !Number.isNaN(echeance.getTime());
    return {
        title: r.titre,
        tag: 'Sales',
        // Sans échéance : aujourd'hui, pour qu'elle figure dans les tâches dues.
        date: jourLocal(datee ? echeance : maintenant),
        status: 'todo',
        description: datee ? t('tacheRappelEcheance', { quand: echeance.toLocaleString(langue, { dateStyle: 'medium', timeStyle: 'short' }) }) : '',
        annotations: t(`tacheRappelSource_${r.source}`, { defaultValue: t('tacheRappelSource') }),
        rappelId: r.id,
    };
}

/**
 * Un tour d'import.
 * @param {{ base: string, store: object, t: Function, langue: string, fetchImpl?: Function }} o
 *   `store` : le store zustand (getState, et persist.hasHydrated quand il est persisté).
 * @returns {Promise<{ ajoutees: number, acquittes: number, attente?: true, desactive?: true }>}
 */
export async function transfererRappels({ base, store, t, langue, fetchImpl = fetch }) {
    // Store pas encore rechargé depuis IndexedDB : la réhydratation écraserait
    // une tâche ajoutée maintenant.
    if (store.persist && typeof store.persist.hasHydrated === 'function' && !store.persist.hasHydrated()) {
        return { ajoutees: 0, acquittes: 0, attente: true };
    }
    const res = await fetchImpl(`${base}/api/rappels?a_transferer=1`);
    if (res.status === 403) return { ajoutees: 0, acquittes: 0, desactive: true };
    if (!res.ok) return { ajoutees: 0, acquittes: 0 };
    const rappels = (await res.json()).data || [];
    let ajoutees = 0;
    let acquittes = 0;
    for (const r of rappels) {
        const etat = store.getState();
        if ((etat.tasks || []).some((x) => x.rappelId === r.id)) {
            const ack = await fetchImpl(`${base}/api/rappels/${r.id}/transfere`, { method: 'POST' });
            if (ack.ok) acquittes++;
        } else {
            etat.addTask(tacheDepuisRappel(r, t, langue));
            ajoutees++;
        }
    }
    return { ajoutees, acquittes };
}
