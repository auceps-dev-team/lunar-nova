// Page Télécommande, refonte du 29/11/2026 (retour d'essai : réglages perdus
// au fond de la page, journal long impossible à nettoyer). Faux backend ;
// sans i18n initialisé, t() rend la clé.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import useAppStore from '../store';
import Telecommande from '../pages/Telecommande';
import { TELECOMMANDE_VIDE } from '../state/telecommandeSlice';

const AIDE = [
    { commande: '/devis', raccourci: '/d', exemple: '/devis Koné 15 pagnes wax 30000 - 4 robes 15000' },
    { commande: '/tache', raccourci: '/t', exemple: '/tache appeler le fournisseur demain 10h' },
];
const commande = (id, statut = 'ok') => ({ id, texte: `/t tâche ${id}`, statut, recuLe: '2026-11-29T21:00:00.000Z', resultat: statut === 'ok' ? { type: 'rappel', echeance: null } : null, erreur: statut === 'ok' ? null : 'Texte manquant' });

let serveur;
const fauxBackend = () => {
    serveur = { journal: Array.from({ length: 35 }, (_, k) => commande(35 - k, k % 4 === 0 ? 'erreur' : 'ok')), masque: 0, appels: [], retour: false, actives: [] };
    return vi.fn(async (url, options = {}) => {
        const chemin = url.replace(/^.*\/api/, '/api');
        const methode = options.method || 'GET';
        serveur.appels.push(`${methode} ${chemin}`);
        const repondre = (corps) => ({ ok: true, status: 200, json: async () => corps });
        if (chemin === '/api/telecommande/etat') return repondre({ data: { actives: serveur.actives, aide: AIDE, retourTelephone: serveur.retour } });
        if (chemin.startsWith('/api/telecommande/commandes') && methode === 'GET') {
            const limite = Number(new URL(`http://x${chemin}`).searchParams.get('limite'));
            const visibles = serveur.journal.filter((c) => c.id > serveur.masque);
            return repondre({ data: visibles.slice(0, limite), total: visibles.length });
        }
        if (chemin === '/api/telecommande/commandes' && methode === 'DELETE') {
            const n = serveur.journal.filter((c) => c.id > serveur.masque).length;
            serveur.masque = 35;
            return repondre({ data: { masquees: n } });
        }
        if (chemin === '/api/telecommande/retour') { serveur.retour = JSON.parse(options.body).actif; return repondre({}); }
        if (chemin === '/api/telecommande/demarrer') { serveur.actives = ['wa-1']; return repondre({}); }
        return { ok: false, status: 404, json: async () => ({}) };
    });
};

let fetchAvant;
beforeEach(() => {
    fetchAvant = globalThis.fetch;
    globalThis.fetch = fauxBackend();
    useAppStore.setState({ telecommande: TELECOMMANDE_VIDE });
});
afterEach(() => {
    globalThis.fetch = fetchAvant;
    vi.restoreAllMocks();
});

const afficher = (activeId = 'wa-1') => render(<MemoryRouter><Telecommande activeId={activeId} /></MemoryRouter>);

describe('page Télécommande', () => {
    it('les deux réglages en tête, en interrupteurs ; chacun appelle le backend', async () => {
        afficher();
        const ecoute = await screen.findByRole('switch', { name: 'tlcEcouteTitre' });
        const retour = screen.getByRole('switch', { name: 'tlcRetourTitre' });
        expect(ecoute).toHaveAttribute('aria-checked', 'false');
        fireEvent.click(ecoute);
        await waitFor(() => expect(ecoute).toHaveAttribute('aria-checked', 'true'));
        fireEvent.click(retour);
        await waitFor(() => expect(retour).toHaveAttribute('aria-checked', 'true'));
        expect(serveur.appels).toEqual(expect.arrayContaining(['POST /api/telecommande/demarrer', 'PUT /api/telecommande/retour']));
        expect(serveur.retour).toBe(true);
    });

    it('sans instance active, l\'écoute est désactivée et le dit', async () => {
        afficher(null);
        expect(await screen.findByRole('switch', { name: 'tlcEcouteTitre' })).toBeDisabled();
        expect(screen.getByText('tlcAucuneInstance')).toBeInTheDocument();
    });

    it('trois onglets ; « Commandes » : une carte par commande, dans la langue de l\'interface, avec son exemple', async () => {
        afficher();
        const onglets = await screen.findAllByRole('tab');
        expect(onglets.map((o) => o.textContent)).toEqual(['tlcOngletCommandes', 'tlcOngletJournal (35)', 'tlcOngletTelephone']);
        expect(await screen.findByText('tlcCmd_devis')).toBeInTheDocument();
        expect(screen.getByText('tlcCmdAide_tache')).toBeInTheDocument();
        expect(screen.getByText('/tache appeler le fournisseur demain 10h')).toBeInTheDocument();
    });

    it('« Journal » : 10 commandes, « Afficher plus », filtre des refusées', async () => {
        afficher();
        fireEvent.click(await screen.findByRole('tab', { name: 'tlcOngletJournal (35)' }));
        const liste = await screen.findByRole('list');
        expect(within(liste).getAllByRole('listitem')).toHaveLength(10);
        fireEvent.click(screen.getByRole('button', { name: 'tlcAfficherPlus' }));
        await waitFor(() => expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(30));
        fireEvent.click(screen.getByRole('button', { name: 'tlcFiltreRefusees' }));
        const refusees = within(screen.getByRole('list')).getAllByRole('listitem');
        expect(refusees.length).toBeGreaterThan(0);
        expect(refusees.every((li) => li.textContent.includes('Texte manquant'))).toBe(true);
    });

    it('« Effacer le journal » demande confirmation, masque tout, et le journal est vide', async () => {
        const confirmer = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        afficher();
        fireEvent.click(await screen.findByRole('tab', { name: 'tlcOngletJournal (35)' }));
        await screen.findByRole('list');
        fireEvent.click(screen.getByRole('button', { name: 'tlcEffacerJournal' }));
        expect(serveur.appels).not.toContain('DELETE /api/telecommande/commandes');
        fireEvent.click(screen.getByRole('button', { name: 'tlcEffacerJournal' }));
        await waitFor(() => expect(screen.getByText('tlcJournalVide')).toBeInTheDocument());
        expect(confirmer).toHaveBeenCalledTimes(2);
        expect(serveur.appels).toContain('DELETE /api/telecommande/commandes');
        expect(screen.getByRole('tab', { name: 'tlcOngletJournal' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'tlcEffacerJournal' })).toBeDisabled();
    });

    it('« Sur le téléphone » : l\'antisèche à copier', async () => {
        afficher();
        fireEvent.click(await screen.findByRole('tab', { name: 'tlcOngletTelephone' }));
        expect(await screen.findByText(/tlcAntisecheEntete/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'tlcCopier' })).toBeInTheDocument();
    });
});
