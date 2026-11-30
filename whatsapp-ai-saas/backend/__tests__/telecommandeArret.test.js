// @vitest-environment node
//
// Télécommande (arsenal 01) : éteindre la fonctionnalité dans le Marketplace
// arrête les relevés en cours (§4.5 du ticket #30). Trou trouvé le 30/11/2026
// sur l'application construite : les routes et l'interface suivaient, mais le
// relevé injecté dans la page appelait encore traiter par sa liaison privée.
//
// Fausse page WhatsApp (`__setWaDriverForTests`) : aucun navigateur.
// Convention du projet : require, jamais import, pour partager les instances.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const db = require('../db');
const features = require('../features');
const waDriver = require('../wa/waDriver');
const telecommande = require('../telecommande/service');

function faussePage() {
    const page = {
        exposees: {},
        evaluations: [],
        exposeFunction: vi.fn(async (nom, fn) => { page.exposees[nom] = fn; }),
        evaluateWithSelectors: vi.fn(async () => undefined),
        evaluate: vi.fn(async (fn) => { page.evaluations.push(String(fn)); }),
        onClose: vi.fn(),
    };
    return page;
}

describe('télécommande — arrêt à la désactivation', () => {
    const page = faussePage();

    beforeAll(async () => {
        db.__setDbFileForTests(':memory:');
        expect(await db.initDB()).toBe(true);
        waDriver.__setWaDriverForTests({ kind: 'test', findPages: async () => [page] });
    });
    afterAll(async () => {
        await features.definir('telecommande', true);
    });

    it('éteinte : relevé arrêté dans la page, plus aucune commande exécutée ; la reprise est gardée', async () => {
        await telecommande.demarrer('wa-1');
        expect((await telecommande.etat()).actives).toEqual(['wa-1']);

        await features.definir('telecommande', false);
        expect((await telecommande.etat())).toMatchObject({ actives: [], aReprendre: ['wa-1'] });
        expect(page.evaluations.some((s) => s.includes('clearInterval'))).toBe(true);
        // Un message déjà en route par la liaison de la page : ignoré.
        expect(await telecommande.traiter('wa-1', '/t pendant l\'extinction')).toEqual({ ignoree: 'fonctionnalité éteinte' });
        expect(await telecommande.journal()).toEqual([]);

        // Rallumée : l'interface la relance (aReprendre), et elle exécute de nouveau.
        await features.definir('telecommande', true);
        await telecommande.demarrer('wa-1');
        expect(await telecommande.traiter('wa-1', '/t après le rallumage')).toMatchObject({ statut: 'ok', commande: 'tache' });
    });
});
