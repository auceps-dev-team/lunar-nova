/**
 * Télécommande de poche (arsenal 01, fonctionnalité `telecommande`).
 *
 * GET  /api/telecommande/etat       instances où le relevé tourne
 * POST /api/telecommande/demarrer   { instance_id }
 * POST /api/telecommande/arreter    { instance_id }
 * GET  /api/telecommande/commandes  journal des commandes reçues (?limite=), et son total
 * DELETE /api/telecommande/commandes  efface le journal affiché (masque, ne supprime rien)
 * POST /api/telecommande/essayer    { texte } : analyse seule, rien n'est exécuté
 * PUT  /api/telecommande/retour     { actif } : retour sur le téléphone (voir telecommande/retour.js)
 *
 * Fonctionnalité désactivée dans le Marketplace : 403 FEATURE_DISABLED, comme
 * le prévoit le ticket #30 pour toutes les routes.
 */
const express = require('express');
const router = express.Router();
const features = require('../features');
// Par espace de noms, jamais déstructuré : les tests substituent ces fonctions.
const telecommande = require('../telecommande/service');

const FONCTIONNALITE = 'telecommande';

router.use(async (req, res, next) => {
    try {
        if (await features.estActive(FONCTIONNALITE)) return next();
        res.status(403).json({ error: 'La télécommande est désactivée dans le Marketplace.', code: 'FEATURE_DISABLED', feature: FONCTIONNALITE });
    } catch (e) {
        next(e);
    }
});

const instanceDe = (req, res) => {
    const id = req.body && req.body.instance_id;
    if (!id || typeof id !== 'string') {
        res.status(400).json({ error: 'instance_id manquant.' });
        return null;
    }
    return id;
};

// actives : écoutes en cours ; aReprendre : écoutes actives au dernier arrêt,
// que l'interface relance dès que la page WhatsApp est prête ; rattrapage :
// instances dont une commande a pu arriver pendant l'arrêt.
router.get('/etat', async (req, res) => {
    try {
        res.json({ status: 'success', data: { ...(await telecommande.etat()), aide: telecommande.AIDE, antiseche: telecommande.ANTISECHE } });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/demarrer', async (req, res) => {
    const id = instanceDe(req, res);
    if (!id) return;
    try {
        res.json({ status: 'success', data: await telecommande.demarrer(id) });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message });
    }
});

router.post('/arreter', async (req, res) => {
    const id = instanceDe(req, res);
    if (!id) return;
    await telecommande.arreter(id);
    res.json({ status: 'success' });
});

router.get('/commandes', async (req, res) => {
    try {
        res.json({ status: 'success', data: await telecommande.journal(req.query.limite), total: await telecommande.compterJournal() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Efface le journal affiché : les commandes sont masquées, pas supprimées
// (elles restent connues pour n'être jamais exécutées deux fois).
router.delete('/commandes', async (req, res) => {
    try {
        res.json({ status: 'success', data: await telecommande.effacerJournal() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/retour', async (req, res) => {
    const actif = req.body && req.body.actif;
    if (typeof actif !== 'boolean') return res.status(400).json({ error: 'actif (booléen) attendu.' });
    try {
        await telecommande.definirRetour(actif);
        res.json({ status: 'success', data: { retourTelephone: actif } });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/essayer', (req, res) => {
    const texte = req.body && req.body.texte;
    if (typeof texte !== 'string' || !texte.trim()) return res.status(400).json({ error: 'texte manquant.' });
    const brut = texte.slice(0, 2000);
    const commandes = telecommande.decouperMessage(brut);
    if (commandes.length <= 1) return res.json({ status: 'success', data: telecommande.analyser(commandes[0] || brut) });
    // Plusieurs commandes dans le message : chacune est vérifiée ; la première erreur est rendue.
    const analyses = commandes.map((c) => telecommande.analyser(c));
    const echec = analyses.find((a) => !a.ok);
    res.json({ status: 'success', data: {
        ok: !echec,
        commande: analyses.map((a) => a.commande || '?').join(' + /'),
        erreur: echec ? echec.erreur : undefined,
        commandes: analyses,
    } });
});

module.exports = router;
