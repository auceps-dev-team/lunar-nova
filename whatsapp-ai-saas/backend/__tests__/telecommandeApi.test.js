// @vitest-environment node
//
// Télécommande de poche (arsenal 01) : exécution des commandes, journal,
// rappels, et refus quand une fonctionnalité est éteinte dans le Marketplace.
//
// Convention du projet : require, jamais import, pour partager l'instance de db.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import http from 'http';

const db = require('../db');
const features = require('../features');
const telecommande = require('../telecommande/service');
const retour = require('../telecommande/retour');

// Samedi 28/11/2026, 14 h (heure locale) ; chaque commande avance l'horloge
// pour ne pas tomber dans la fenêtre anti-doublon de 90 s.
let horloge = new Date(2026, 10, 28, 14, 0).getTime();
const suivant = () => { horloge += 5 * 60 * 1000; return new Date(horloge); };

describe('télécommande — exécution, journal et API', () => {
    let server;
    let baseUrl;

    beforeAll(async () => {
        db.__setDbFileForTests(':memory:');
        expect(await db.initDB()).toBe(true);
        const app = express();
        app.use(express.json());
        app.use('/api/telecommande', require('../routes/telecommande'));
        app.use('/api/rappels', require('../routes/rappels'));
        await new Promise((resolve) => {
            server = http.createServer(app);
            server.listen(0, '127.0.0.1', () => {
                baseUrl = `http://127.0.0.1:${server.address().port}`;
                resolve();
            });
        });
    }, 30000);

    afterAll(async () => {
        if (server) await new Promise((resolve) => server.close(resolve));
    });

    const appel = async (methode, chemin, corps) => {
        const res = await fetch(`${baseUrl}${chemin}`, {
            method: methode,
            headers: { 'Content-Type': 'application/json' },
            body: corps ? JSON.stringify(corps) : undefined,
        });
        return { status: res.status, json: await res.json() };
    };

    it('/devis crée un devis brouillon dont le total est le montant dicté', async () => {
        const c = await telecommande.traiter('wa-1', '/devis Koné 7 pagnes wax 45000', suivant());
        expect(c).toMatchObject({ statut: 'ok', commande: 'devis', resultat: { type: 'devis', client: 'Koné', total: 45000 } });
        const { rows } = await db.pool.query('SELECT client_name, total_amount, status FROM quotes WHERE id = $1', [c.resultat.id]);
        expect(rows[0]).toMatchObject({ client_name: 'Koné', status: 'draft' });
        expect(Number(rows[0].total_amount)).toBeCloseTo(45000, 6);
    });

    it('/client ajoute au CRM, puis reconnaît un numéro déjà présent', async () => {
        const a = await telecommande.traiter('wa-1', '/client Mme Bamba 07 07 07 07 07', suivant());
        expect(a).toMatchObject({ statut: 'ok', resultat: { type: 'client', existant: false } });
        const b = await telecommande.traiter('wa-1', '/client Bamba 0707070707', suivant());
        expect(b).toMatchObject({ statut: 'ok', resultat: { type: 'client', id: a.resultat.id, existant: true } });
        const { rows } = await db.pool.query('SELECT name FROM wa_contacts WHERE phone = $1', ['0707070707']);
        expect(rows).toEqual([{ name: 'Mme Bamba' }]);
    });

    it('/rdv et /tache créent des rappels, listés par échéance puis marqués faits', async () => {
        await telecommande.traiter('wa-1', '/tache ranger le stock', suivant());
        await telecommande.traiter('wa-1', '/rdv Koné lundi 10h livraison', suivant());
        const liste = await appel('GET', '/api/rappels?statut=a-faire');
        expect(liste.status).toBe(200);
        expect(liste.json.data.map((r) => r.titre)).toEqual(['RDV Koné : livraison', 'ranger le stock']);
        expect(liste.json.data[0]).toMatchObject({ source: 'telecommande', client: 'Koné' });

        const fait = await appel('PUT', `/api/rappels/${liste.json.data[0].id}`, { statut: 'fait' });
        expect(fait.json.data).toMatchObject({ statut: 'fait', fait_le: expect.any(String) });
        expect((await appel('PUT', `/api/rappels/${liste.json.data[0].id}`, { statut: 'oublié' })).status).toBe(400);
    });

    it('une commande invalide, ou dont la fonctionnalité est éteinte, est journalisée comme refusée', async () => {
        const invalide = await telecommande.traiter('wa-1', '/devis Koné belles pagnes 45000', suivant());
        expect(invalide).toMatchObject({ statut: 'erreur', commande: 'devis', erreur: expect.stringContaining('Aucun article') });

        await features.definir('devis-factures', false);
        const eteinte = await telecommande.traiter('wa-1', '/devis Koné 1 pagne 1000', suivant());
        expect(eteinte).toMatchObject({ statut: 'erreur', erreur: expect.stringContaining('devis-factures') });
        await features.definir('devis-factures', true);
    });

    it('le même texte reçu deux fois en moins de 90 s n\'est exécuté qu\'une fois', async () => {
        const t0 = suivant();
        const premier = await telecommande.traiter('wa-1', '/tache appeler Awa', t0);
        expect(premier.statut).toBe('ok');
        expect(await telecommande.traiter('wa-1', '/tache appeler Awa', new Date(t0.getTime() + 30 * 1000))).toEqual({ doublon: true });
        const { rows } = await db.pool.query('SELECT COUNT(*) AS n FROM rappels WHERE titre = $1', ['appeler Awa']);
        expect(Number(rows[0].n)).toBe(1);
    });

    it('API : journal du plus récent au plus ancien, essai sans exécution, instance obligatoire', async () => {
        const j = await appel('GET', '/api/telecommande/commandes?limite=2');
        expect(j.status).toBe(200);
        expect(j.json.data).toHaveLength(2);
        expect(j.json.data[0].id).toBeGreaterThan(j.json.data[1].id);

        const avant = await db.pool.query('SELECT COUNT(*) AS n FROM telecommande_commandes');
        const essai = await appel('POST', '/api/telecommande/essayer', { texte: '/devis Koné 3 pagnes 45000' });
        expect(essai.json.data).toMatchObject({ ok: true, commande: 'devis', total: 45000 });
        const apres = await db.pool.query('SELECT COUNT(*) AS n FROM telecommande_commandes');
        expect(Number(apres.rows[0].n)).toBe(Number(avant.rows[0].n));

        expect((await appel('POST', '/api/telecommande/demarrer', {})).status).toBe(400);
        const etat = await appel('GET', '/api/telecommande/etat');
        expect(etat.json.data).toMatchObject({ actives: [], aide: expect.arrayContaining([expect.objectContaining({ commande: '/devis', raccourci: '/d' })]) });
        // Collée puis renvoyée dans la conversation, l'antisèche ne doit rien déclencher.
        expect(telecommande.analyser(etat.json.data.antiseche).ok).toBe(false);
        expect(require('../telecommande/syntaxe').extraireCommande(etat.json.data.antiseche)).toBeNull();
    });

    it('le devis créé porte les champs d\'un devis de l\'éditeur : numéro, dates, devise, identifiant de ligne', async () => {
        const c = await telecommande.traiter('wa-1', '/d Awa 2 bazin 30000', new Date(2026, 10, 30, 9, 0));
        const { rows } = await db.pool.query('SELECT invoice_number, data FROM quotes WHERE id = $1', [c.resultat.id]);
        const brouillon = JSON.parse(rows[0].data);
        expect(rows[0].invoice_number).toMatch(/^DEV-2026-\d{4}$/);
        expect(c.resultat.numero).toBe(rows[0].invoice_number);
        expect(brouillon).toMatchObject({ issueDate: '2026-11-30', dueDate: '2026-12-30', currency: 'XOF', taxRate: 0, status: 'draft' });
        expect(brouillon.items).toEqual([{ id: expect.stringMatching(/^li-\d+-0$/), description: 'bazin', qty: 2, price: 15000 }]);
    });

    it('devis à plusieurs articles (essai réel du 28/11) : une ligne par article, total juste', async () => {
        const c = await telecommande.traiter('wa-1', '/devis Fofana 15 pagnes wax 30000 - 4 robes 15000', new Date(2026, 10, 30, 10, 0));
        expect(c.resultat).toMatchObject({ type: 'devis', client: 'Fofana', total: 45000, lignes: 2 });
        // Ce qui a été compris, pour la notification.
        expect(c.resultat.articles).toEqual([{ d: 'pagnes wax', q: 15, t: 30000 }, { d: 'robes', q: 4, t: 15000 }]);
        const { rows } = await db.pool.query('SELECT data FROM quotes WHERE id = $1', [c.resultat.id]);
        expect(JSON.parse(rows[0].data).items.map(({ description, qty, price }) => ({ description, qty, price }))).toEqual([
            { description: 'pagnes wax', qty: 15, price: 2000 },
            { description: 'robes', qty: 4, price: 3750 },
        ]);
    });

    it('montant abrégé (essai réel du 28/11) : « 1M500 » crée un devis à 1 500 000', async () => {
        const c = await telecommande.traiter('wa-1', '/d Belione groupe un site e-commerce de 1M500', new Date(2026, 10, 30, 10, 30));
        expect(c).toMatchObject({ statut: 'ok', resultat: { type: 'devis', client: 'Belione groupe', total: 1500000, articles: [{ d: 'site e-commerce', q: 1, t: 1500000 }] } });
    });

    it('numéros de devis qui se suivent dans l\'année, jamais deux fois le même (mesuré le 28/11 : deux devis au même numéro)', async () => {
        const a = await telecommande.traiter('wa-1', '/d Numéro 1 pagne 1000', suivant());
        const b = await telecommande.traiter('wa-1', '/d Numéro 1 pagne 2000', suivant());
        expect(a.resultat.numero).toMatch(/^DEV-2026-\d{4}$/);
        expect(b.resultat.numero).toBe(`DEV-2026-${String(Number(a.resultat.numero.slice(-4)) + 1).padStart(4, '0')}`);
        // Un numéro déjà pris (saisi à la main dans l'éditeur, par exemple) est sauté.
        const suivantAttendu = `DEV-2026-${String(Number(b.resultat.numero.slice(-4)) + 1).padStart(4, '0')}`;
        await db.pool.query('INSERT INTO quotes (invoice_number, client_name, total_amount, status, data) VALUES ($1, $2, $3, $4, $5)', [suivantAttendu, 'Manuel', 0, 'draft', '{}']);
        const c = await telecommande.traiter('wa-1', '/d Numéro 1 pagne 3000', suivant());
        expect(c.resultat.numero).not.toBe(suivantAttendu);
        // Numéro d'avant à cinq chiffres (DEV-2026-63274 sur le profil d'essai) : le suivant le dépasse.
        await db.pool.query('INSERT INTO quotes (invoice_number, client_name, total_amount, status, data) VALUES ($1, $2, $3, $4, $5)', ['DEV-2026-63274', 'Ancien', 0, 'draft', '{}']);
        expect((await telecommande.traiter('wa-1', '/d Numéro 1 pagne 4000', suivant())).resultat.numero).toBe('DEV-2026-63275');
        const { rows } = await db.pool.query('SELECT invoice_number, COUNT(*) AS n FROM quotes GROUP BY invoice_number HAVING COUNT(*) > 1');
        expect(rows).toEqual([]);
    });

    it('rappels remis à la page Tâches : proposés tant qu\'ils ne sont pas acquittés, puis plus jamais', async () => {
        await telecommande.traiter('wa-1', '/t préparer mon message pour demain', suivant());
        const avant = await appel('GET', '/api/rappels?a_transferer=1');
        expect(avant.status).toBe(200);
        const r = avant.json.data.find((x) => x.titre === 'préparer mon message pour demain');
        expect(r).toMatchObject({ source: 'telecommande', statut: 'a-faire', transfere_le: null });

        const ack = await appel('POST', `/api/rappels/${r.id}/transfere`);
        expect(ack.json.data.transfere_le).toEqual(expect.any(String));
        // Acquitter deux fois garde la première date.
        expect((await appel('POST', `/api/rappels/${r.id}/transfere`)).json.data.transfere_le).toBe(ack.json.data.transfere_le);
        const apres = await appel('GET', '/api/rappels?a_transferer=1');
        expect(apres.json.data.map((x) => x.id)).not.toContain(r.id);
        expect((await appel('POST', '/api/rappels/999999/transfere')).status).toBe(404);
    });

    it('fonctionnalité éteinte : toutes les routes répondent 403 FEATURE_DISABLED', async () => {
        await features.definir('telecommande', false);
        const r = await appel('GET', '/api/telecommande/commandes');
        expect(r).toMatchObject({ status: 403, json: { code: 'FEATURE_DISABLED', feature: 'telecommande' } });
        await features.definir('telecommande', true);

        await features.definir('taches', false);
        expect((await appel('GET', '/api/rappels')).json).toMatchObject({ code: 'FEATURE_DISABLED', feature: 'taches' });
        await features.definir('taches', true);
    });

    it('retour sur le téléphone : éteint par défaut, réglé par l\'API, planifié pour chaque message exécuté, jamais pour un doublon', async () => {
        expect((await appel('GET', '/api/telecommande/etat')).json.data.retourTelephone).toBe(false);
        expect((await appel('PUT', '/api/telecommande/retour', { actif: 'oui' })).status).toBe(400);
        expect((await appel('PUT', '/api/telecommande/retour', { actif: true })).json.data).toEqual({ retourTelephone: true });
        expect((await appel('GET', '/api/telecommande/etat')).json.data.retourTelephone).toBe(true);
        await appel('PUT', '/api/telecommande/retour', { actif: false });

        const espion = vi.spyOn(retour, 'planifier').mockResolvedValue({ ignore: 'test' });
        try {
            const t0 = suivant();
            const entrees = await telecommande.traiter('wa-1', '/d Retour 1 sac 5000\n/t appeler Retour', t0);
            expect(espion).toHaveBeenCalledTimes(1);
            expect(espion).toHaveBeenCalledWith({ instanceId: 'wa-1', message: '/d Retour 1 sac 5000\n/t appeler Retour', messageId: null, entrees });
            expect(await telecommande.traiter('wa-1', '/d Retour 1 sac 5000\n/t appeler Retour', new Date(t0.getTime() + 10000))).toEqual({ doublon: true });
            expect(espion).toHaveBeenCalledTimes(1);
        } finally {
            espion.mockRestore();
        }
    });

    it('une réponse de WaCopilote relue (même privée de son emoji) n\'est jamais exécutée (mesuré le 29/11 : elle l\'était)', async () => {
        const reponse = '❌ Commande refusée. /elamp : Commande inconnue : /elamp. Vouliez-vous écrire « /d elamp 1 offre 160.000 » ?';
        retour.noterEnvoi(reponse);
        const avant = await db.pool.query('SELECT COUNT(*) AS n FROM telecommande_commandes');
        expect(await telecommande.traiter('wa-1', reponse.replace('❌ ', ''), suivant())).toEqual({ ignoree: 'réponse de WaCopilote' });
        expect(await telecommande.traiter('wa-1', reponse, suivant(), { id: '3EB0REPONSE', quand: '[14:00, 28/11/2026] Awa: ' })).toEqual({ ignoree: 'réponse de WaCopilote' });
        const apres = await db.pool.query('SELECT COUNT(*) AS n FROM telecommande_commandes');
        expect(Number(apres.rows[0].n)).toBe(Number(avant.rows[0].n));
        retour.__reinitialiserPourTests();
    });

    it('effacer le journal le masque sans rien supprimer : une commande effacée n\'est jamais réexécutée', async () => {
        const t0 = suivant();
        await telecommande.traiter('wa-1', '/t effacée bientôt', t0);
        const avant = await appel('GET', '/api/telecommande/commandes?limite=5');
        expect(avant.json.total).toBeGreaterThan(0);
        const efface = await appel('DELETE', '/api/telecommande/commandes');
        expect(efface.json.data.masquees).toBe(avant.json.total);
        expect(await appel('GET', '/api/telecommande/commandes')).toMatchObject({ json: { data: [], total: 0 } });
        // Revue juste après (deux pages, ou l'aperçu) : toujours reconnue, pas réexécutée.
        expect(await telecommande.traiter('wa-1', '/t effacée bientôt', new Date(t0.getTime() + 20000))).toEqual({ doublon: true });
        const { rows } = await db.pool.query('SELECT COUNT(*) AS n FROM rappels WHERE titre = $1', ['effacée bientôt']);
        expect(Number(rows[0].n)).toBe(1);
        // Les suivantes réapparaissent.
        await telecommande.traiter('wa-1', '/t après effacement', suivant());
        expect((await appel('GET', '/api/telecommande/commandes')).json).toMatchObject({ total: 1, data: [expect.objectContaining({ texte: '/t après effacement' })] });
        // Effacer un journal vide ne fait rien.
        await appel('DELETE', '/api/telecommande/commandes');
        expect((await appel('DELETE', '/api/telecommande/commandes')).json.data.masquees).toBe(0);
    });

    describe('rattrapage et reprise', () => {
        // Mise en route de la télécommande : le 30/11/2026 à 20 h.
        const MISE_EN_ROUTE = new Date(2026, 10, 30, 20, 0);
        const plusTard = new Date(2026, 10, 30, 23, 0);

        it('une commande rattrapée est exécutée une seule fois, même revue plusieurs fois', async () => {
            await db.setSetting(telecommande.CLE_DEPUIS, MISE_EN_ROUTE.toISOString());
            const meta = { id: '3EB0RAT1', quand: '[21:40, 30/11/2026] Awa: ' };
            const c = await telecommande.traiter('wa-1', '/t relancer Bamba', plusTard, meta);
            expect(c).toMatchObject({ statut: 'ok', rattrapee: true, envoyeLe: new Date(2026, 10, 30, 21, 40).toISOString() });
            expect(await telecommande.traiter('wa-1', '/t relancer Bamba', plusTard, meta)).toEqual({ doublon: true });
            const { rows } = await db.pool.query('SELECT COUNT(*) AS n FROM rappels WHERE titre = $1', ['relancer Bamba']);
            expect(Number(rows[0].n)).toBe(1);
        });

        it('rien d\'antérieur à la mise en route, rien sans horodatage lisible', async () => {
            expect(await telecommande.traiter('wa-1', '/t vieux test', plusTard, { id: '3EB0OLD', quand: '[19:30, 30/11/2026] Awa: ' }))
                .toEqual({ ignoree: 'antérieure' });
            expect(await telecommande.traiter('wa-1', '/t sans heure', plusTard, { id: '3EB0NOH', quand: 'Awa: ' }))
                .toEqual({ ignoree: 'horodatage illisible' });
        });

        it('une commande déjà exécutée par l\'aperçu de la liste n\'est pas rejouée au rattrapage', async () => {
            const vueParLaListe = new Date(2026, 10, 30, 22, 0, 20);
            const premiere = await telecommande.traiter('wa-1', '/t appeler Kouassi', vueParLaListe);
            expect(premiere.statut).toBe('ok');
            expect(await telecommande.traiter('wa-1', '/t appeler Kouassi', plusTard, { id: '3EB0LIST', quand: '[22:00, 30/11/2026] Awa: ' }))
                .toEqual({ doublon: true });
            const { rows } = await db.pool.query('SELECT message_id FROM telecommande_commandes WHERE id = $1', [premiere.id]);
            expect(rows[0].message_id).toBe('3EB0LIST');
        });

        // Mesuré le 28/11/2026 sur le profil d'essai : cinq commandes exécutées
        // deux fois, par l'aperçu et le rattrapage, à la même milliseconde.
        it('aperçu et rattrapage du même message au même instant : une seule exécution', async () => {
            const texte = '/d Simultané 15 pagnes wax 30000 - 4 robes 15000';
            const instant = new Date(2026, 10, 30, 22, 30, 5);
            const resultats = await Promise.all([
                telecommande.traiter('wa-1', texte, instant, { id: '3EB0SIMUL', quand: '[22:30, 30/11/2026] Awa: ' }),
                telecommande.traiter('wa-1', texte, instant),
            ]);
            expect(resultats.filter((r) => r.statut === 'ok')).toHaveLength(1);
            expect(resultats.filter((r) => r.doublon)).toHaveLength(1);
            const { rows } = await db.pool.query('SELECT COUNT(*) AS n FROM quotes WHERE client_name = $1', ['Simultané']);
            expect(Number(rows[0].n)).toBe(1);
        });

        it('même commande aplatie par l\'aperçu puis lue avec ses retours à la ligne au rattrapage : une seule exécution', async () => {
            const instant = new Date(2026, 10, 30, 22, 40, 5);
            const resultats = await Promise.all([
                telecommande.traiter('wa-1', '/d Lignes 2 bazin 30000 1 pagne 5000', instant),
                telecommande.traiter('wa-1', '/d Lignes\n2 bazin 30000\n1 pagne 5000', instant, { id: '3EB0LIGNES', quand: '[22:40, 30/11/2026] Awa: ' }),
            ]);
            expect(resultats.filter((r) => r.statut === 'ok')).toHaveLength(1);
            const { rows } = await db.pool.query('SELECT COUNT(*) AS n FROM quotes WHERE client_name = $1', ['Lignes']);
            expect(Number(rows[0].n)).toBe(1);
        });

        // Essai réel du 29/11/2026 : un message portant plusieurs commandes
        // donnait un seul devis, refusé.
        it('un message, plusieurs commandes : une ligne du journal chacune ; revu au rattrapage, rien n\'est rejoué', async () => {
            const message = '/d Multi 2 robes 10000\n/t rappeler Multi demain 10h';
            const instant = new Date(2026, 10, 30, 22, 50, 5);
            const entrees = await telecommande.traiter('wa-1', message, instant);
            expect(entrees).toEqual([
                expect.objectContaining({ statut: 'ok', commande: 'devis', texte: '/d Multi 2 robes 10000' }),
                expect.objectContaining({ statut: 'ok', commande: 'tache', texte: '/t rappeler Multi demain 10h' }),
            ]);
            // La conversation ouverte relit le même message, à l'espacement près.
            expect(await telecommande.traiter('wa-1', message.replace('\n', '  \n'), new Date(2026, 10, 30, 22, 52), { id: '3EB0MULTI', quand: '[22:50, 30/11/2026] Awa: ' }))
                .toEqual({ doublon: true });
            const { rows } = await db.pool.query('SELECT message_id FROM telecommande_commandes WHERE id IN ($1, $2)', [entrees[0].id, entrees[1].id]);
            expect(rows.map((r) => r.message_id)).toEqual(['3EB0MULTI', '3EB0MULTI']);
            const devis = await db.pool.query('SELECT COUNT(*) AS n FROM quotes WHERE client_name = $1', ['Multi']);
            expect(Number(devis.rows[0].n)).toBe(1);
        });

        it('un devis par client, un client par ligne : trois devis (message exact du 29/11)', async () => {
            const message = '/d Elamp group 1 offre de community manager 75k\nJelotia 1 site e-commerce 1M500\nKoffi 1 Offre e-mail pro 25k';
            const entrees = await telecommande.traiter('wa-1', message, new Date(2026, 10, 30, 23, 0), { id: '3EB0CLIENTS', quand: '[23:00, 30/11/2026] Awa: ' });
            expect(entrees.map((e) => [e.statut, e.resultat.client, e.resultat.total, e.rattrapee])).toEqual([
                ['ok', 'Elamp group', 75000, true], ['ok', 'Jelotia', 1500000, true], ['ok', 'Koffi', 25000, true],
            ]);
            // Essai sans exécution : les trois sont vérifiées ; une faute de frappe est signalée avec sa correction.
            const essai = await appel('POST', '/api/telecommande/essayer', { texte: message });
            expect(essai.json.data).toMatchObject({ ok: true, commande: 'devis + /devis + /devis' });
            const faux = await appel('POST', '/api/telecommande/essayer', { texte: '/d Koné 1 sac 5000\n/Elamp 1 site 1M' });
            expect(faux.json.data).toMatchObject({ ok: false, erreur: expect.stringContaining('« /d Elamp 1 site 1M »') });
        });

        it('reprise : instances à relancer et rattrapage à signaler dans /etat ; l\'arrêt retire la reprise', async () => {
            await db.setSetting(telecommande.CLE_REPRISE, JSON.stringify(['wa-1', 'wa-2']));
            expect(await telecommande.noterReference('wa-2', '/d jamais vue 1 pagne 1000')).toBe(true);
            expect(await telecommande.noterReference('wa-2', 'une note')).toBe(false);
            expect(await telecommande.noterReference('wa-2', '/t relancer Bamba')).toBe(false); // déjà au journal
            const etat = await appel('GET', '/api/telecommande/etat');
            expect(etat.json.data).toMatchObject({ actives: [], aReprendre: ['wa-1', 'wa-2'], rattrapage: ['wa-2'] });

            await appel('POST', '/api/telecommande/arreter', { instance_id: 'wa-2' });
            const apres = await appel('GET', '/api/telecommande/etat');
            expect(apres.json.data).toMatchObject({ aReprendre: ['wa-1'], rattrapage: [] });
        });
    });
});
