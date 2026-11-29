/**
 * Rappels datés, rangés dans la fonctionnalité `taches` du Marketplace.
 *
 * Créés par la télécommande (arsenal 01 : /rdv, /tache), puis par les
 * logiciels qui transforment ce qu'ils lisent en tâches : promesses (13),
 * appels manqués (16). Table `rappels`, migration v14. Rien ne quitte le poste.
 */
const db = require('./db');

const STATUTS = ['a-faire', 'fait'];
const SOURCES = ['telecommande', 'promesse', 'appel-manque', 'manuel'];

function erreur(message, statusCode) {
    const e = new Error(message);
    e.statusCode = statusCode;
    return e;
}

/**
 * @param {{ titre: string, client?: string|null, echeance?: string|null, source: string }} r
 *   `echeance` : date ISO ou null.
 */
async function creer({ titre, client = null, echeance = null, source }) {
    if (!titre || !String(titre).trim()) throw erreur('Le titre du rappel est obligatoire.', 400);
    if (!SOURCES.includes(source)) throw erreur(`Source de rappel inconnue : ${source}.`, 400);
    if (echeance !== null && Number.isNaN(Date.parse(echeance))) throw erreur('Échéance invalide.', 400);
    await db.initDB();
    const { rows } = await db.pool.query(
        'INSERT INTO rappels (titre, client, echeance, source, statut, cree_le) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [String(titre).trim().slice(0, 500), client, echeance, source, 'a-faire', new Date().toISOString()]
    );
    return rows[0];
}

/** Les rappels, les échéances les plus proches d'abord, les rappels sans date à la fin. */
async function lister({ statut } = {}) {
    if (statut !== undefined && !STATUTS.includes(statut)) throw erreur(`Statut inconnu : ${statut}.`, 400);
    await db.initDB();
    const { rows } = await db.pool.query(
        `SELECT * FROM rappels ${statut ? 'WHERE statut = $1' : ''}
         ORDER BY CASE WHEN echeance IS NULL THEN 1 ELSE 0 END, echeance, id`,
        statut ? [statut] : []
    );
    return rows;
}

async function changerStatut(id, statut) {
    if (!STATUTS.includes(statut)) throw erreur(`Statut inconnu : ${statut}.`, 400);
    await db.initDB();
    const { rows } = await db.pool.query(
        'UPDATE rappels SET statut = $1, fait_le = $2 WHERE id = $3 RETURNING *',
        [statut, statut === 'fait' ? new Date().toISOString() : null, id]
    );
    if (!rows.length) throw erreur('Rappel introuvable.', 404);
    return rows[0];
}

async function supprimer(id) {
    await db.initDB();
    await db.pool.query('DELETE FROM rappels WHERE id = $1', [id]);
}

/*
 * Remise à la page Tâches. Les tâches vivent dans le store de l'interface
 * (src/state/tasksSlice.js, persisté dans IndexedDB), que le backend ne peut
 * pas écrire. Retour d'essai du 28/11/2026 : /t créait un rappel que la page
 * Tâches ne montrait pas. Le backend dépose donc ; l'interface importe chaque
 * rappel en tâche, puis acquitte. Un rappel acquitté ne revient plus, même si
 * l'utilisateur supprime la tâche.
 */

/** Rappels à faire pas encore remis à la page Tâches, du plus ancien au plus récent. */
async function aTransferer() {
    await db.initDB();
    const { rows } = await db.pool.query("SELECT * FROM rappels WHERE transfere_le IS NULL AND statut = 'a-faire' ORDER BY id");
    return rows;
}

async function marquerTransfere(id) {
    await db.initDB();
    const { rows } = await db.pool.query(
        'UPDATE rappels SET transfere_le = COALESCE(transfere_le, $1) WHERE id = $2 RETURNING *',
        [new Date().toISOString(), id]
    );
    if (!rows.length) throw erreur('Rappel introuvable.', 404);
    return rows[0];
}

module.exports = { creer, lister, changerStatut, supprimer, aTransferer, marquerTransfere, STATUTS, SOURCES };
