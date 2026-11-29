// @vitest-environment node
//
// Télécommande (arsenal 01) : retour sur le téléphone (décision du 29/11/2026).
// Fausse page WhatsApp : elle répond aux repères et enregistre chaque geste.
//
// Convention du projet : require, jamais import, pour partager l'instance de db.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

const db = require('../db');
const retour = require('../telecommande/retour');
const { extraireCommande, analyser } = require('../telecommande/syntaxe');

const POS = { ligneSoi: { x: 200, y: 260 }, message: { x: 600, y: 500, id: '3EB0A' }, reagir: { x: 480, y: 500 }, emoji: { x: 470, y: 440 }, composeur: { x: 650, y: 640 }, envoyer: { x: 800, y: 640 } };

function fausseePage({ soiOuverte = false, focus = false, composeurVideApresEntree = true, sans = [] } = {}) {
    const etat = { soiOuverte, focus, composeurVide: true };
    const page = {
        gestes: [],
        reperes: [],
        async evaluateWithSelectors(_fn, _paquet, demande, arg) {
            page.reperes.push([demande, arg]);
            if (demande === 'etat') return { ...etat, convOuverte: etat.soiOuverte };
            if (sans.includes(demande)) return null;
            return POS[demande] || null;
        },
        async souris(geste, x, y) {
            page.gestes.push(['souris', geste, x, y]);
            // Un clic sur la ligne « à soi-même » ouvre la conversation.
            if (geste === 'relacher' && Math.abs(x - POS.ligneSoi.x) < 10 && Math.abs(y - POS.ligneSoi.y) < 10) etat.soiOuverte = true;
        },
        async saisir(texte) { page.gestes.push(['saisir', texte]); etat.composeurVide = false; },
        async touche(t) {
            page.gestes.push(['touche', t]);
            if (t === 'Entree' && composeurVideApresEntree) etat.composeurVide = true;
        },
    };
    return page;
}

const options = (page, extra = {}) => ({
    driver: { findPages: async () => [page] },
    registry: { forPage: () => ({}) },
    attendre: async () => {},
    hasard: () => 0.5,
    ...extra,
});
const clics = (page) => page.gestes.filter((g) => g[0] === 'souris' && g[1] === 'appuyer').map((g) => [g[2], g[3]]);
const saisi = (page) => page.gestes.filter((g) => g[0] === 'saisir').map((g) => g[1]).join('');
const touches = (page) => page.gestes.filter((g) => g[0] === 'touche').map((g) => g[1]);

const OK = [{ statut: 'ok', texte: '/d Koné 2 robes 10000' }];
const ERREUR = [{ statut: 'erreur', texte: '/Elamp groupe 1 site 1M', erreur: 'Commande inconnue : /Elamp. Vouliez-vous écrire « /d Elamp groupe 1 site 1M » ?' }];
const job = (entrees, extra = {}) => ({ instanceId: 'wa-1', message: entrees.map((e) => e.texte).join('\n'), messageId: null, entrees, ...extra });

beforeAll(async () => {
    db.__setDbFileForTests(':memory:');
    expect(await db.initDB()).toBe(true);
});
beforeEach(async () => {
    retour.__reinitialiserPourTests();
    await retour.definirActif(true);
});

describe('retour sur le téléphone — texte de la réponse', () => {
    // Mesuré le 29/11/2026 à 21:53 : WhatsApp affiche l'emoji en image, absente
    // du texte relu ; « ❌ /elamp : … » a été relue « /elamp : … » et exécutée
    // comme deux commandes. La réponse doit rester sans « / » en tête, emoji ou pas.
    it('rien si tout a réussi ; sinon « ❌ » puis des MOTS : avec ou sans l\'emoji, jamais une commande', () => {
        expect(retour.texteReponse(OK)).toBeNull();
        const t = retour.texteReponse(ERREUR);
        expect(t).toBe('❌ Commande refusée. /Elamp : Commande inconnue : /Elamp. Vouliez-vous écrire « /d Elamp groupe 1 site 1M » ?');
        for (const relue of [t, t.replace('❌', ''), t.replace('❌', ' ')]) {
            expect(extraireCommande(relue)).toBeNull();
            expect(analyser(relue).ok).toBe(false);
        }
        const plusieurs = retour.texteReponse([...OK, ...ERREUR, { statut: 'erreur', texte: '/d Koffi 1 offre', erreur: 'Montant introuvable' }]);
        expect(plusieurs).toMatch(/^❌ 2 commandes sur 3 refusées\. \/Elamp : .* · \/d : Montant introuvable$/);
        expect(extraireCommande(plusieurs.replace('❌', ''))).toBeNull();
        expect(retour.texteReponse([{ statut: 'erreur', texte: '/d x', erreur: 'y'.repeat(1000) }]).length).toBeLessThanOrEqual(400);
    });

    it('une réponse envoyée est reconnue une heure, avec ou sans son emoji', () => {
        const t = retour.texteReponse(ERREUR);
        retour.noterEnvoi(t, 1000);
        expect(retour.estUneReponse(t, 2000)).toBe(true);
        expect(retour.estUneReponse(t.replace('❌', ''), 2000)).toBe(true);
        expect(retour.estUneReponse('/d Koné 2 robes 10000', 2000)).toBe(false);
        expect(retour.estUneReponse(t, 1000 + 3_600_001)).toBe(false);
    });
});

describe('retour sur le téléphone — gestes', () => {
    it('éteint par défaut, et éteint : aucun geste', async () => {
        await db.pool.query('DELETE FROM app_settings WHERE setting_key = $1', [retour.CLE_RETOUR]);
        expect(await retour.actif()).toBe(false);
        await retour.definirActif(false);
        const page = fausseePage();
        expect(await retour.planifier(job(OK), options(page))).toEqual({ ignore: 'désactivé' });
        expect(page.gestes).toEqual([]);
        expect(await db.getSetting(retour.CLE_RETOUR, 'off')).toBe('off');
    });

    it('commandes réussies : ouvre la conversation avec soi-même, réagit 👍 sur le message, puis la referme', async () => {
        const page = fausseePage();
        expect(await retour.planifier(job(OK), options(page))).toEqual({ fait: 'réaction' });
        expect(clics(page)).toHaveLength(3); // ligne « à soi-même », « Réagir », 👍
        expect(page.reperes).toContainEqual(['emoji', '👍']);
        expect(page.reperes).toContainEqual(['message', { id: null, cle: '/d Koné 2 robes 10000' }]);
        expect(saisi(page)).toBe('');
        expect(touches(page)).toEqual(['Echap']);
        // Une main : plusieurs déplacements de souris avant chaque clic.
        expect(page.gestes.filter((g) => g[1] === 'deplacer').length).toBeGreaterThanOrEqual(9);
    });

    it('commande refusée : tape la réponse par petits morceaux, l\'envoie par Entrée, et s\'en souvient', async () => {
        const page = fausseePage();
        expect(await retour.planifier(job(ERREUR), options(page))).toEqual({ fait: 'réponse' });
        expect(retour.estUneReponse(retour.texteReponse(ERREUR))).toBe(true);
        expect(saisi(page)).toBe(retour.texteReponse(ERREUR));
        const morceaux = page.gestes.filter((g) => g[0] === 'saisir').map((g) => g[1]);
        expect(morceaux.length).toBeGreaterThan(10);
        expect(Math.max(...morceaux.map((m) => Array.from(m).length))).toBeLessThanOrEqual(4);
        expect(touches(page)).toEqual(['Entree', 'Echap']);
        expect(page.reperes.map((r) => r[0])).not.toContain('envoyer');
    });

    it('Entrée sans effet : le bouton d\'envoi est cliqué', async () => {
        const page = fausseePage({ composeurVideApresEntree: false });
        await retour.planifier(job(ERREUR), options(page));
        expect(clics(page).at(-1)).toEqual([POS.envoyer.x, POS.envoyer.y]);
    });

    it('l\'utilisateur tape dans WhatsApp : rien', async () => {
        const page = fausseePage({ focus: true });
        expect(await retour.planifier(job(OK), options(page))).toEqual({ ignore: 'utilisateur dans WhatsApp' });
        expect(page.gestes).toEqual([]);
    });

    it('conversation avec soi-même déjà ouverte : ni clic pour l\'ouvrir, ni Échap à la fin', async () => {
        const page = fausseePage({ soiOuverte: true });
        await retour.planifier(job(OK, { messageId: '3EB0A' }), options(page));
        expect(clics(page)).toHaveLength(2);
        expect(page.reperes).toContainEqual(['message', { id: '3EB0A', cle: '/d Koné 2 robes 10000' }]);
        expect(touches(page)).toEqual([]);
    });

    it('message introuvable : pas de réaction, et la conversation est refermée', async () => {
        const page = fausseePage({ sans: ['message'] });
        expect(await retour.planifier(job(OK), options(page))).toEqual({ ignore: 'message introuvable' });
        expect(clics(page)).toHaveLength(1);
        expect(touches(page)).toEqual(['Echap']);
    });

    it('au plus 20 retours par heure ; la file ne rejette jamais', async () => {
        const maintenant = () => 1_000_000;
        for (let k = 0; k < retour.MAX_PAR_HEURE; k++) {
            expect(await retour.planifier(job(OK), options(fausseePage(), { maintenant }))).toEqual({ fait: 'réaction' });
        }
        const page = fausseePage();
        expect(await retour.planifier(job(OK), options(page, { maintenant }))).toEqual({ ignore: 'plafond horaire' });
        expect(page.gestes).toEqual([]);
        // Une heure plus tard, de nouveau possible.
        expect(await retour.planifier(job(OK), options(fausseePage(), { maintenant: () => 1_000_000 + 3_600_001 }))).toEqual({ fait: 'réaction' });

        const panne = { ...fausseePage(), evaluateWithSelectors: async () => { throw new Error('page fermée'); } };
        expect(await retour.planifier(job(OK), options(panne))).toEqual({ echec: 'page fermée' });
    });
});
