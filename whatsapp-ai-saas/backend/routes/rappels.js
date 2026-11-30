/**
 * Rappels datés (fonctionnalité `taches` du Marketplace).
 *
 * GET    /api/rappels                 ?statut=a-faire|fait, ou ?a_transferer=1
 * PUT    /api/rappels/:id             { statut: 'a-faire' | 'fait' }
 * POST   /api/rappels/:id/transfere   remis à la page Tâches (voir rappels.js)
 * DELETE /api/rappels/:id
 *
 * Les rappels sont créés par les logiciels qui en produisent (télécommande,
 * promesses, appels manqués), pas par cette route.
 */
const express = require('express');
const router = express.Router();
const features = require('../features');
const rappels = require('../rappels');

const FONCTIONNALITE = 'taches';

router.use(async (req, res, next) => {
    try {
        if (await features.estActive(FONCTIONNALITE)) return next();
        res.status(403).json({ error: 'Les tâches sont désactivées dans le Marketplace.', code: 'FEATURE_DISABLED', feature: FONCTIONNALITE });
    } catch (e) {
        next(e);
    }
});

router.get('/', async (req, res) => {
    try {
        const data = req.query.a_transferer ? await rappels.aTransferer() : await rappels.lister({ statut: req.query.statut });
        res.json({ status: 'success', data });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message });
    }
});

router.post('/:id/transfere', async (req, res) => {
    try {
        res.json({ status: 'success', data: await rappels.marquerTransfere(Number(req.params.id)) });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message });
    }
});

router.put('/:id', async (req, res) => {
    try {
        res.json({ status: 'success', data: await rappels.changerStatut(Number(req.params.id), req.body && req.body.statut) });
    } catch (e) {
        res.status(e.statusCode || 500).json({ error: e.message });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        await rappels.supprimer(Number(req.params.id));
        res.json({ status: 'success' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
