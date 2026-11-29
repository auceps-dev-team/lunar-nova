// Rappels déposés par le backend → page Tâches. Retour d'essai du 28/11/2026 :
// /t créait un rappel que la page Tâches ne montrait pas, parce que les tâches
// vivent dans le store de l'interface.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { tacheDepuisRappel, transfererRappels } from '../utils/rappelsVersTaches';
import { createTasksSlice } from '../state/tasksSlice';

const t = (cle, p) => (p && p.quand ? `${cle}:${p.quand}` : cle);

// Store minimal : la tranche Tâches réelle, et l'état d'hydratation.
const faireStore = (hydrate = true) => {
    let etat = {};
    const set = (f) => { etat = { ...etat, ...f(etat) }; };
    etat = createTasksSlice(set);
    return { getState: () => etat, persist: { hasHydrated: () => hydrate } };
};

// Faux backend : la liste des rappels à transférer, et les acquittements reçus.
const fauxBackend = (rappels, statut = 200) => {
    const acquittes = [];
    const fetchImpl = vi.fn(async (url, options) => {
        if (options && options.method === 'POST') {
            acquittes.push(Number(/rappels\/(\d+)\/transfere$/.exec(url)[1]));
            return { ok: true, status: 200 };
        }
        return { ok: statut === 200, status: statut, json: async () => ({ data: rappels.filter((r) => !acquittes.includes(r.id)) }) };
    });
    return { fetchImpl, acquittes };
};

const RAPPELS = [
    { id: 1, titre: 'faire les crea de madame Lea', echeance: null, source: 'telecommande' },
    { id: 3, titre: 'préparer mon message', echeance: new Date(2026, 10, 29, 9, 0).toISOString(), source: 'telecommande' },
];

afterEach(() => vi.restoreAllMocks());

describe('rappels → tâches', () => {
    it('tacheDepuisRappel : titre, jour de l\'échéance (aujourd\'hui sans échéance), à faire, origine', () => {
        const maintenant = new Date(2026, 10, 28, 23, 40);
        expect(tacheDepuisRappel(RAPPELS[0], t, 'fr', maintenant)).toEqual({
            title: 'faire les crea de madame Lea', tag: 'Sales', date: '2026-11-28', status: 'todo',
            description: '', annotations: 'tacheRappelSource_telecommande', rappelId: 1,
        });
        const datee = tacheDepuisRappel(RAPPELS[1], t, 'fr', maintenant);
        expect(datee).toMatchObject({ date: '2026-11-29', rappelId: 3 });
        expect(datee.description).toMatch(/^tacheRappelEcheance:/);
    });

    it('premier tour : les tâches sont ajoutées ; tour suivant : acquittées, sans doublon', async () => {
        const store = faireStore();
        const { fetchImpl, acquittes } = fauxBackend(RAPPELS);
        const tour1 = await transfererRappels({ base: '', store, t, langue: 'fr', fetchImpl });
        expect(tour1).toEqual({ ajoutees: 2, acquittes: 0 });
        expect(store.getState().tasks.map((x) => x.title)).toEqual(['faire les crea de madame Lea', 'préparer mon message']);
        expect(acquittes).toEqual([]);

        const tour2 = await transfererRappels({ base: '', store, t, langue: 'fr', fetchImpl });
        expect(tour2).toEqual({ ajoutees: 0, acquittes: 2 });
        expect(acquittes).toEqual([1, 3]);
        expect(store.getState().tasks).toHaveLength(2);

        // Acquittés : plus rien à faire, même si l'utilisateur supprime la tâche.
        store.getState().deleteTask(store.getState().tasks[0].id);
        expect(await transfererRappels({ base: '', store, t, langue: 'fr', fetchImpl })).toEqual({ ajoutees: 0, acquittes: 0 });
        expect(store.getState().tasks).toHaveLength(1);
    });

    it('store pas encore rechargé depuis IndexedDB : rien n\'est touché (la réhydratation écraserait l\'ajout)', async () => {
        const store = faireStore(false);
        const { fetchImpl } = fauxBackend(RAPPELS);
        expect(await transfererRappels({ base: '', store, t, langue: 'fr', fetchImpl })).toMatchObject({ attente: true, ajoutees: 0 });
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(store.getState().tasks).toEqual([]);
    });

    it('Tâches éteintes dans le Marketplace (403) : rien, et le signale', async () => {
        const store = faireStore();
        const { fetchImpl } = fauxBackend(RAPPELS, 403);
        expect(await transfererRappels({ base: '', store, t, langue: 'fr', fetchImpl })).toMatchObject({ desactive: true, ajoutees: 0 });
        expect(store.getState().tasks).toEqual([]);
    });
});

describe('tâches — identifiants', () => {
    it('plusieurs tâches ajoutées dans la même milliseconde ont des identifiants distincts', () => {
        vi.spyOn(Date, 'now').mockReturnValue(1764370000000);
        const store = faireStore();
        store.getState().addTask({ title: 'a' });
        store.getState().addTask({ title: 'b' });
        store.getState().addTask({ title: 'c' });
        const ids = store.getState().tasks.map((x) => x.id);
        expect(new Set(ids).size).toBe(3);
        expect(ids[0]).toBe('1764370000000');
    });
});
