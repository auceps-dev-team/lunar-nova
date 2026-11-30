/**
 * Télécommande (arsenal 01) : retour sur le téléphone.
 *
 * Décision du mainteneur du 29/11/2026 (option 1) : WaCopilote réagit 👍 à
 * un message dont les commandes ont réussi, et répond par un message qui
 * commence par « ❌ » quand une commande est refusée, avec la raison et la
 * suggestion. Sans cela, une faute de frappe ne se voyait que sur le PC.
 *
 * C'est une exception à la ligne rouge « pas d'envoi automatique ». Bornes :
 *   - la conversation avec soi-même SEULEMENT, jamais celle d'un client ;
 *   - éteint par défaut (réglage telecommande_retour_telephone) ;
 *   - rien quand l'utilisateur a le focus dans WhatsApp (il tape) ;
 *   - 20 retours par heure au plus, un à la fois ;
 *   - gestes de confiance (Electron : waDriver souris / saisir / touche), au
 *     rythme d'une main : délai de lecture, trajet de souris, frappe par
 *     petits morceaux ;
 *   - aucune conversation de client n'est rouverte ensuite : la rouvrir
 *     marquerait ses nouveaux messages comme lus. La conversation avec
 *     soi-même est refermée (Échap) si elle n'était pas ouverte avant ;
 *   - la réponse ne commence jamais par « / » : relue par le relevé, elle
 *     n'est pas une commande (pas de boucle).
 * Aucune de ces bornes ne garantit que WhatsApp ne repère rien.
 */
const db = require('../db');
const { getWaDriver } = require('../wa/waDriver');
const { getSelectorRegistry } = require('../wa/waSelectors');
const { reperesRetour } = require('./reperesInPage');

const CLE_RETOUR = 'telecommande_retour_telephone';
const MAX_PAR_HEURE = 20;
const HEURE_MS = 60 * 60 * 1000;
const EMOJI_OK = '👍';
const REPONSE_MAX = 400;

const cle = (t) => String(t || '').replace(/\s+/g, ' ').trim();

async function actif() {
    await db.initDB();
    return (await db.getSetting(CLE_RETOUR, 'off')) === 'on';
}

async function definirActif(on) {
    await db.initDB();
    await db.setSetting(CLE_RETOUR, on ? 'on' : 'off');
}

/**
 * Texte de la réponse, ou null si toutes les commandes du message ont réussi.
 *
 * Mesuré le 29/11/2026 à 21:53 : WhatsApp affiche un emoji en image
 * (<img alt="❌">), absente du texte relu. La réponse « ❌ /elamp : … » a été
 * relue « /elamp : … », donc comme une commande, et découpée en deux. Après
 * l'emoji viennent donc toujours des MOTS : sans l'emoji, la réponse ne
 * commence pas par « / » non plus.
 */
function texteReponse(entrees) {
    const refusees = entrees.filter((e) => e.statut !== 'ok');
    if (!refusees.length) return null;
    const detail = refusees.map((e) => `${String(e.texte || '').split(/\s+/)[0]} : ${cle(e.erreur).slice(0, 220)}`).join(' · ');
    const tete = entrees.length > 1
        ? `❌ ${refusees.length} commandes sur ${entrees.length} refusées. `
        : '❌ Commande refusée. ';
    return cle(tete + detail).slice(0, REPONSE_MAX);
}

// Réponses envoyées dans l'heure : relues dans la conversation avec soi-même,
// elles ne sont jamais traitées comme des commandes (troisième garde, voir
// service.js), quelle que soit la façon dont WhatsApp affiche l'emoji.
const signature = (t) => cle(t).replace(/^[^\p{L}\p{N}/]+/u, '');
let envoyees = [];

function noterEnvoi(texte, t = Date.now()) {
    envoyees = [...envoyees.filter((e) => t - e.t < HEURE_MS), { s: signature(texte), t }].slice(-50);
}

/** Vrai si `texte` est une réponse envoyée par WaCopilote dans l'heure. */
function estUneReponse(texte, t = Date.now()) {
    const s = signature(texte);
    return envoyees.some((e) => t - e.t < HEURE_MS && e.s === s);
}

/** Rythme humain ; `attendre` et `hasard` sont remplacés dans les tests. */
function rythme({ attendre = (ms) => new Promise((r) => setTimeout(r, ms)), hasard = Math.random } = {}) {
    const entre = (a, b) => a + (b - a) * hasard();
    return { entre, pause: (a, b) => attendre(Math.round(entre(a, b))) };
}

const borne = (v) => Math.max(1, Math.round(v));

// Trajet de souris en quelques étapes, accéléré puis freiné, avec un léger
// tremblement : pas de téléportation sur la cible.
async function allerVers(page, pos, cible, r) {
    const etapes = 3 + Math.floor(r.entre(0, 3));
    const depart = pos.courante || { x: cible.x + r.entre(-120, 120), y: cible.y + r.entre(-80, 80) };
    for (let k = 1; k <= etapes; k++) {
        const t = k / etapes;
        const lisse = t * t * (3 - 2 * t);
        const tremble = k < etapes ? r.entre(-3, 3) : 0;
        await page.souris('deplacer', borne(depart.x + (cible.x - depart.x) * lisse + tremble), borne(depart.y + (cible.y - depart.y) * lisse + tremble));
        await r.pause(18, 45);
    }
    pos.courante = { x: cible.x, y: cible.y };
}

async function cliquer(page, pos, cible, r) {
    // Jamais exactement au centre, comme une main.
    const point = { x: cible.x + r.entre(-4, 4), y: cible.y + r.entre(-3, 3) };
    await allerVers(page, pos, point, r);
    await r.pause(60, 160);
    await page.souris('appuyer', borne(point.x), borne(point.y));
    await r.pause(50, 120);
    await page.souris('relacher', borne(point.x), borne(point.y));
}

// Frappe par morceaux de 1 à 4 caractères, avec des pauses plus longues
// après un espace ou une ponctuation.
async function taper(page, texte, r) {
    const caracteres = Array.from(texte);
    for (let i = 0; i < caracteres.length;) {
        const n = 1 + Math.floor(r.entre(0, 4));
        const morceau = caracteres.slice(i, i + n).join('');
        await page.saisir(morceau);
        i += n;
        await r.pause(45, 140);
        if (/[\s.,:;!?·]$/.test(morceau)) await r.pause(0, 220);
    }
}

async function executerRetour(job, { page, r, paquet }) {
    const voir = (demande, arg = null) => page.evaluateWithSelectors(reperesRetour, paquet, demande, arg);
    const pos = {};
    // Le temps de poser le téléphone et de regarder l'ordinateur.
    await r.pause(3000, 9000);
    const avant = await voir('etat');
    if (avant.focus) return { ignore: 'utilisateur dans WhatsApp' };

    if (!avant.soiOuverte) {
        const ligne = await voir('ligneSoi');
        if (!ligne) return { ignore: 'conversation avec soi-même introuvable' };
        await cliquer(page, pos, ligne, r);
        await r.pause(900, 1600);
    }
    let fait = 'rien';
    try {
        if (!(await voir('etat')).soiOuverte) return { ignore: 'conversation avec soi-même non ouverte' };
        const reponse = texteReponse(job.entrees);
        if (!reponse) {
            const bulle = await voir('message', { id: job.messageId || null, cle: cle(job.message) });
            if (!bulle) return { ignore: 'message introuvable' };
            await allerVers(page, pos, bulle, r);
            await r.pause(500, 1100);
            const bouton = await voir('reagir');
            if (!bouton) return { ignore: 'bouton « Réagir » absent' };
            await cliquer(page, pos, bouton, r);
            await r.pause(450, 900);
            const emoji = await voir('emoji', EMOJI_OK);
            if (!emoji) {
                await page.touche('Echap');
                return { ignore: `${EMOJI_OK} absent du panneau` };
            }
            await cliquer(page, pos, emoji, r);
            fait = 'réaction';
        } else {
            const composeur = await voir('composeur');
            if (!composeur) return { ignore: 'composeur absent' };
            await cliquer(page, pos, composeur, r);
            await r.pause(300, 700);
            // Noté AVANT l'envoi : le relevé peut la relire dès qu'elle part.
            noterEnvoi(reponse);
            await taper(page, reponse, r);
            await r.pause(400, 900);
            await page.touche('Entree');
            await r.pause(800, 1400);
            // Entrée sans effet : le bouton d'envoi, comme le ferait la main.
            if ((await voir('etat')).composeurVide === false) {
                const envoyer = await voir('envoyer');
                if (envoyer) await cliquer(page, pos, envoyer, r);
            }
            fait = 'réponse';
        }
        return { fait };
    } finally {
        if (!avant.soiOuverte) {
            await r.pause(1200, 2600);
            await page.touche('Echap');
        }
    }
}

let file = Promise.resolve();
let faits = [];

async function traiterRetour(job, { driver = getWaDriver(), registry = getSelectorRegistry(), maintenant = Date.now, ...options } = {}) {
    if (!(await actif())) return { ignore: 'désactivé' };
    const t = maintenant();
    faits = faits.filter((f) => t - f < HEURE_MS);
    if (faits.length >= MAX_PAR_HEURE) return { ignore: 'plafond horaire' };
    const pages = await driver.findPages(job.instanceId);
    if (!pages.length) return { ignore: 'page WhatsApp introuvable' };
    faits.push(t);
    return executerRetour(job, { page: pages[0], r: rythme(options), paquet: registry.forPage() });
}

/**
 * Met un retour en file : un à la fois, sans bloquer les commandes.
 * @param {{ instanceId: string, message: string, messageId: string|null, entrees: object[] }} job
 * @returns {Promise<{ fait?: string, ignore?: string, echec?: string }>} jamais rejetée
 */
function planifier(job, options) {
    const tour = file.then(() => traiterRetour(job, options)).then(
        (res) => {
            // Journal du processus : l'issue seulement, jamais le contenu.
            if (res.fait || res.ignore !== 'désactivé') console.error(`[Télécommande] Retour sur le téléphone : ${res.fait || res.ignore}`);
            return res;
        },
        (e) => {
            console.error(`[Télécommande] Retour sur le téléphone : échec (${e.message})`);
            return { echec: e.message };
        }
    );
    file = tour;
    return tour;
}

const __reinitialiserPourTests = () => { file = Promise.resolve(); faits = []; envoyees = []; };

module.exports = { planifier, actif, definirActif, texteReponse, estUneReponse, noterEnvoi, CLE_RETOUR, MAX_PAR_HEURE, __reinitialiserPourTests };
