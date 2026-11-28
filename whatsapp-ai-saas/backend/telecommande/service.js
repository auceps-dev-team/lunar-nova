/**
 * Télécommande de poche (arsenal 01) : branchement sur la page WhatsApp,
 * exécution des commandes et journal.
 *
 * Le commercial écrit, depuis son téléphone, dans sa conversation avec
 * lui-même (« /devis Koné 3 pagnes wax 45000 »). WhatsApp Web la synchronise ;
 * le relevé dans la page (inPage.js) la voit dans la liste des conversations
 * et la transmet ici par la liaison `onSelfCommand`. Rien n'est envoyé à
 * personne : le résultat s'affiche dans l'application.
 *
 * Chaque commande vérifie que la fonctionnalité qu'elle touche est active
 * dans le Marketplace (devis-factures, crm, taches).
 */
const db = require('../db');
const features = require('../features');
const invoiceService = require('../services/invoiceService');
const rappels = require('../rappels');
const { analyser, COMMANDES } = require('./syntaxe');
const { telecommandeInPage } = require('./inPage');
const { getWaDriver } = require('../wa/waDriver');
const { getSelectorRegistry } = require('../wa/waSelectors');

// Même texte reçu deux fois en moins de 90 s : une seule exécution (deux pages
// de la même instance, ou une relance du relevé).
const DOUBLON_MS = 90 * 1000;
const LONGUEUR_MAX = 2000;

const actives = new Map(); // instanceId -> pages

function erreur(message, statusCode) {
    const e = new Error(message);
    e.statusCode = statusCode;
    return e;
}

async function exigerActive(id, libelle) {
    if (!(await features.estActive(id))) {
        throw new Error(`${libelle} : la fonctionnalité « ${id} » est désactivée dans le Marketplace.`);
    }
}

// Une entrée par commande : syntaxe, raccourci et exemple. Servie à l'interface
// (antisèche permanente) et reprise dans le texte à épingler sur le téléphone.
const AIDE = [
    { commande: '/devis', raccourci: '/d', syntaxe: '/devis <client> <quantité> <article> <montant total>', exemple: '/devis Koné 3 pagnes wax 45000' },
    { commande: '/client', raccourci: '/c', syntaxe: '/client <nom> <téléphone>', exemple: '/client "Mme Bamba" 07 07 07 07 07' },
    { commande: '/rdv', raccourci: '/r', syntaxe: '/rdv <client> <quand> [objet]', exemple: '/rdv Koné jeudi 15h livraison' },
    { commande: '/tache', raccourci: '/t', syntaxe: '/tache <texte> [quand]', exemple: '/tache appeler le fournisseur demain 10h' },
    { commande: '/aide', raccourci: '/?', syntaxe: '/aide', exemple: '/aide' },
];

// Texte au format WhatsApp, que le commercial colle et envoie lui-même dans sa
// conversation avec lui-même, puis épingle : l'antisèche est alors sur son
// téléphone. Aucune ligne ne commence par « / » : renvoyée, elle ne déclenche
// aucune commande (une commande doit ouvrir le message).
const ANTISECHE = [
    '*📱 Télécommande WaCopilote*',
    'Écrivez ici, depuis votre téléphone :',
    ...AIDE.filter((a) => a.commande !== '/aide').map((a) => `• ${a.exemple}  _(ou ${a.raccourci})_`),
    '• Un nom de plusieurs mots s\'écrit entre guillemets : "Mme Bamba"',
    '• Quand : aujourd\'hui, demain, jeudi, 28/11, avec ou sans heure (15h, 15h30)',
].join('\n');

const JOUR_MS = 24 * 60 * 60 * 1000;
const isoJour = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function executer(a, maintenant) {
    switch (a.commande) {
    case 'devis': {
        await exigerActive('devis-factures', 'Devis');
        // Mêmes champs qu'un devis créé dans l'éditeur (freshInvoice,
        // src/components/invoice/helpers.js) : sans dates, numéro ni
        // identifiant de ligne, le brouillon s'ouvrait mal dans l'éditeur.
        const devis = await invoiceService.createInvoice({
            invoiceNumber: `DEV-${maintenant.getFullYear()}-${String(maintenant.getTime()).slice(-5)}`,
            clientName: a.client,
            issueDate: isoJour(maintenant),
            dueDate: isoJour(new Date(maintenant.getTime() + 30 * JOUR_MS)),
            items: [{ id: `li-${maintenant.getTime()}`, ...a.ligne }],
            taxRate: 0,
            currency: 'XOF',
            template: 'clean',
            notes: '',
            status: 'draft',
            source: 'telecommande',
        });
        return { type: 'devis', id: devis.id, client: a.client, total: devis.totalAmount };
    }
    case 'client': {
        await exigerActive('crm', 'CRM');
        await db.initDB();
        const existant = await db.pool.query('SELECT id FROM wa_contacts WHERE phone = $1', [a.telephone]);
        if (existant.rows.length) return { type: 'client', id: existant.rows[0].id, existant: true };
        const { rows } = await db.pool.query('INSERT INTO wa_contacts (name, phone) VALUES ($1, $2) RETURNING id', [a.nom, a.telephone]);
        return { type: 'client', id: rows[0].id, existant: false };
    }
    case 'rdv': {
        await exigerActive('taches', 'Tâches');
        const r = await rappels.creer({
            titre: a.objet ? `RDV ${a.client} : ${a.objet}` : `RDV ${a.client}`,
            client: a.client, echeance: a.echeance, source: 'telecommande',
        });
        return { type: 'rappel', id: r.id, echeance: r.echeance };
    }
    case 'tache': {
        await exigerActive('taches', 'Tâches');
        const r = await rappels.creer({ titre: a.texte, echeance: a.echeance, source: 'telecommande' });
        return { type: 'rappel', id: r.id, echeance: r.echeance };
    }
    case 'aide':
        return { type: 'aide', syntaxe: AIDE };
    default:
        throw new Error(`Commande non prise en charge : ${a.commande}.`);
    }
}

function versCommande(row) {
    let resultat = null;
    try { resultat = row.resultat ? JSON.parse(row.resultat) : null; } catch { resultat = null; }
    return {
        id: row.id, instanceId: row.instance_id, recuLe: row.recu_le, texte: row.texte,
        commande: row.commande, statut: row.statut, resultat, erreur: row.erreur,
    };
}

/**
 * Analyse, exécute et journalise une commande. Ne lève pas d'exception pour
 * une erreur de l'utilisateur : elle est inscrite au journal.
 * @returns {Promise<object>} l'entrée du journal, ou { doublon: true }
 */
async function traiter(instanceId, texte, maintenant = new Date()) {
    const brut = String(texte || '').trim().slice(0, LONGUEUR_MAX);
    await db.initDB();
    const precedent = await db.pool.query(
        'SELECT recu_le FROM telecommande_commandes WHERE texte = $1 ORDER BY id DESC LIMIT 1', [brut]
    );
    if (precedent.rows.length && maintenant - new Date(precedent.rows[0].recu_le) < DOUBLON_MS) {
        return { doublon: true };
    }

    const analyse = analyser(brut, maintenant);
    let statut = 'ok';
    let resultat = null;
    let message = null;
    if (!analyse.ok) {
        statut = 'erreur';
        message = analyse.erreur;
    } else {
        try {
            resultat = await executer(analyse, maintenant);
        } catch (e) {
            statut = 'erreur';
            message = e.message;
        }
    }
    const { rows } = await db.pool.query(
        `INSERT INTO telecommande_commandes (instance_id, recu_le, texte, commande, statut, resultat, erreur)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [instanceId || null, maintenant.toISOString(), brut, analyse.commande || null, statut,
            resultat ? JSON.stringify(resultat) : null, message]
    );
    // Journal du processus : la commande et son issue, jamais son contenu.
    console.error(`[Télécommande] /${analyse.commande || '?'} : ${statut}`);
    return versCommande(rows[0]);
}

async function journal(limite = 50) {
    await db.initDB();
    const n = Math.min(Math.max(Number(limite) || 50, 1), 200);
    const { rows } = await db.pool.query('SELECT * FROM telecommande_commandes ORDER BY id DESC LIMIT $1', [n]);
    return rows.map(versCommande);
}

async function demarrer(instanceId) {
    if (actives.has(instanceId)) return { deja: true };
    const pages = await getWaDriver().findPages(instanceId);
    if (!pages.length) {
        throw erreur(`Aucune page WhatsApp trouvée pour l'instance ${instanceId}. Connectez-la (QR code scanné) avant de démarrer la télécommande.`, 404);
    }
    const paquet = getSelectorRegistry().forPage();
    for (const page of pages) {
        await page.exposeFunction('onSelfCommand', (texte) => {
            traiter(instanceId, texte).catch((e) => console.error('[Télécommande] Échec :', e.message));
        });
        await page.evaluateWithSelectors(telecommandeInPage, paquet);
        page.onClose(() => actives.delete(instanceId));
    }
    actives.set(instanceId, pages);
    return { deja: false };
}

async function arreter(instanceId) {
    for (const page of actives.get(instanceId) || []) {
        try {
            /* eslint-disable no-undef */
            await page.evaluate(() => {
                if (window.__tlc_poller) {
                    clearInterval(window.__tlc_poller);
                    window.__tlc_poller = null;
                }
            });
            /* eslint-enable no-undef */
        } catch { /* page fermée ou en navigation */ }
    }
    actives.delete(instanceId);
}

const instancesActives = () => [...actives.keys()];

module.exports = { traiter, journal, demarrer, arreter, instancesActives, analyser, COMMANDES, AIDE, ANTISECHE };
