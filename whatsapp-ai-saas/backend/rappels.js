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

module.exports = { creer, lister, changerStatut, supprimer, STATUTS, SOURCES };
