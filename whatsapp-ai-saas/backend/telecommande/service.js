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
const { analyser, extraireCommande, lireHorodatage, COMMANDES } = require('./syntaxe');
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
    { commande: '/devis', raccourci: '/d', syntaxe: '/devis <client> <quantité> <article> <montant>, articles répétés au besoin', exemple: '/devis Koné 15 pagnes wax 30000 - 4 robes 15000' },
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
            items: a.lignes.map((l, k) => ({ id: `li-${maintenant.getTime()}-${k}`, ...l })),
            taxRate: 0,
            currency: 'XOF',
            template: 'clean',
            notes: '',
            status: 'draft',
            source: 'telecommande',
        });
        return { type: 'devis', id: devis.id, client: a.client, total: devis.totalAmount, lignes: a.lignes.length };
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
        envoyeLe: row.envoye_le || null, rattrapee: Boolean(row.envoye_le && row.message_id),
    };
}

// Rattrapage : jamais au-delà de 7 jours, ni avant la première mise en route
// de la télécommande sur ce poste (de vieilles commandes de test ne sont pas
// rejouées). Une commande déjà traitée par l'aperçu est reconnue à son texte,
// reçu à moins de 10 minutes de l'heure du message.
const RATTRAPAGE_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const RAPPROCHEMENT_MS = 10 * 60 * 1000;
const CLE_REPRISE = 'telecommande_reprise';
const CLE_DEPUIS = 'telecommande_depuis';

/**
 * Commande vue dans la conversation ouverte, avec son identifiant de message
 * et son horodatage : rattrapage d'un arrêt, ou de plusieurs commandes
 * envoyées coup sur coup (l'aperçu de la liste n'en montre qu'une).
 * @returns {Promise<{ passer: object|null, quand: Date|null }>}
 */
async function filtrerRattrapage(brut, meta, maintenant) {
    const deja = await db.pool.query('SELECT id FROM telecommande_commandes WHERE message_id = $1', [meta.id]);
    if (deja.rows.length) return { passer: { doublon: true } };
    const quand = lireHorodatage(meta.quand);
    if (!quand) return { passer: { ignoree: 'horodatage illisible' } };
    const depuis = await db.getSetting(CLE_DEPUIS, null);
    const seuil = Math.max(depuis ? Date.parse(depuis) : maintenant.getTime(), maintenant.getTime() - RATTRAPAGE_MAX_MS);
    // Une minute de marge : l'horodatage de WhatsApp est à la minute près.
    if (quand.getTime() < seuil - 60 * 1000) return { passer: { ignoree: 'antérieure' } };
    const memeTexte = await db.pool.query(
        'SELECT id, recu_le FROM telecommande_commandes WHERE texte = $1 AND message_id IS NULL ORDER BY id DESC LIMIT 1', [brut]
    );
    const r = memeTexte.rows[0];
    if (r && Math.abs(new Date(r.recu_le) - quand) <= RAPPROCHEMENT_MS) {
        await db.pool.query('UPDATE telecommande_commandes SET message_id = $1, envoye_le = $2 WHERE id = $3', [meta.id, quand.toISOString(), r.id]);
        return { passer: { doublon: true } };
    }
    return { passer: null, quand };
}

/**
 * Analyse, exécute et journalise une commande. Ne lève pas d'exception pour
 * une erreur de l'utilisateur : elle est inscrite au journal.
 * @param {{ id: string, quand: string }} [meta] commande lue dans la conversation
 *   ouverte : identifiant du message et texte de data-pre-plain-text.
 * @returns {Promise<object>} l'entrée du journal, ou { doublon | ignoree }
 */
async function traiter(instanceId, texte, maintenant = new Date(), meta = null) {
    const brut = String(texte || '').trim().slice(0, LONGUEUR_MAX);
    await db.initDB();
    let envoyeLe = null;
    if (meta && meta.id) {
        const r = await filtrerRattrapage(brut, meta, maintenant);
        if (r.passer) return r.passer;
        envoyeLe = r.quand.toISOString();
        rattrapages.delete(instanceId);
    } else {
        const precedent = await db.pool.query(
            'SELECT recu_le FROM telecommande_commandes WHERE texte = $1 ORDER BY id DESC LIMIT 1', [brut]
        );
        if (precedent.rows.length && maintenant - new Date(precedent.rows[0].recu_le) < DOUBLON_MS) {
            return { doublon: true };
        }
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
        `INSERT INTO telecommande_commandes (instance_id, recu_le, texte, commande, statut, resultat, erreur, message_id, envoye_le)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [instanceId || null, maintenant.toISOString(), brut, analyse.commande || null, statut,
            resultat ? JSON.stringify(resultat) : null, message, meta && meta.id ? meta.id : null, envoyeLe]
    );
    // Journal du processus : la commande et son issue, jamais son contenu.
    console.error(`[Télécommande] /${analyse.commande || '?'} : ${statut}${envoyeLe ? ' (rattrapée)' : ''}`);
    return versCommande(rows[0]);
}

// Instances dont le dernier message, au démarrage, était une commande absente
// du journal : elle a pu arriver pendant un arrêt. L'interface le signale.
const rattrapages = new Set();

/** Dernier message de la conversation avec soi-même, vu au démarrage du relevé. */
async function noterReference(instanceId, texte) {
    const cmd = extraireCommande(texte);
    if (!cmd) return false;
    await db.initDB();
    const { rows } = await db.pool.query('SELECT id FROM telecommande_commandes WHERE texte = $1 LIMIT 1', [cmd.slice(0, LONGUEUR_MAX)]);
    if (rows.length) return false;
    rattrapages.add(instanceId);
    return true;
}

async function lireReprise() {
    try {
        const v = JSON.parse(await db.getSetting(CLE_REPRISE, '[]'));
        return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
        return [];
    }
}

async function ecrireReprise(liste) {
    await db.setSetting(CLE_REPRISE, JSON.stringify([...new Set(liste)]));
}

/** État lu par l'interface : écoutes actives, à reprendre, rattrapages à signaler. */
async function etat() {
    const reprise = await lireReprise();
    return {
        actives: [...actives.keys()],
        aReprendre: reprise.filter((id) => !actives.has(id)),
        rattrapage: [...rattrapages],
    };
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
        await page.exposeFunction('onSelfCommand', (texte, meta) => {
            traiter(instanceId, texte, new Date(), meta && typeof meta === 'object' ? meta : null)
                .catch((e) => console.error('[Télécommande] Échec :', e.message));
        });
        await page.exposeFunction('onSelfBaseline', (texte) => {
            noterReference(instanceId, texte).catch((e) => console.error('[Télécommande] Échec :', e.message));
        });
        await page.evaluateWithSelectors(telecommandeInPage, paquet);
        page.onClose(() => actives.delete(instanceId));
    }
    actives.set(instanceId, pages);
    // Reprise au prochain démarrage, et point de départ du rattrapage.
    await ecrireReprise([...(await lireReprise()), instanceId]);
    if (!(await db.getSetting(CLE_DEPUIS, null))) await db.setSetting(CLE_DEPUIS, new Date().toISOString());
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
    rattrapages.delete(instanceId);
    // Arrêt demandé : pas de reprise au prochain démarrage.
    await ecrireReprise((await lireReprise()).filter((id) => id !== instanceId));
}

const instancesActives = () => [...actives.keys()];

module.exports = {
    traiter, journal, demarrer, arreter, etat, noterReference, instancesActives,
    analyser, COMMANDES, AIDE, ANTISECHE, CLE_REPRISE, CLE_DEPUIS,
};
