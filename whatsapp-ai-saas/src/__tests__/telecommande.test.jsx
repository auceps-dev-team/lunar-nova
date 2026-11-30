// Télécommande de poche (arsenal 01), côté interface : messages, détection des
// nouvelles commandes, notification système, bouton de la barre du haut, et
// devis créés hors de l'éditeur (retour du 28/11/2026 : un devis créé par la
// télécommande était en base mais absent de la liste des devis).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import useAppStore from '../store';
import InvoiceBuilder from '../pages/InvoiceBuilder';
import TelecommandeBouton from '../components/TelecommandeBouton';
import { TELECOMMANDE_VIDE } from '../state/telecommandeSlice';
import { messageCommande, nouvellesCommandes, notifierSysteme, antisecheTexte } from '../utils/telecommande';
import { invoiceForEditing } from '../components/invoice/helpers';

// Traduction factice : la clé et ses paramètres, pour vérifier ce qui est demandé.
const t = (cle, p) => (p ? `${cle}:${JSON.stringify(p)}` : cle);

describe('télécommande — messages et nouvelles commandes', () => {
    it('messageCommande : devis, client, rappel, aide, erreur', () => {
        const fr = (n) => n.toLocaleString('fr');
        // Le détail de ce qui a été compris suit le total : une lecture fausse se voit.
        expect(messageCommande({ statut: 'ok', resultat: { type: 'devis', id: 7, numero: 'DEV-2026-0007', total: 45000, lignes: 2,
            articles: [{ d: 'pagnes wax', q: 15, t: 30000 }, { d: 'robes', q: 4, t: 15000 }] } }, t, 'fr'))
            .toBe(`tlcResultatDevis:${JSON.stringify({ numero: 'DEV-2026-0007', total: fr(45000), lignes: 2 })} — 15 × pagnes wax : ${fr(30000)} ; 4 × robes : ${fr(15000)}`);
        // Journal d'avant le 29/11/2026 : ni numéro ni détail.
        expect(messageCommande({ statut: 'ok', resultat: { type: 'devis', id: 3, total: 1000, lignes: 1 } }, t, 'fr'))
            .toBe(`tlcResultatDevis:${JSON.stringify({ numero: 'n° 3', total: fr(1000), lignes: 1 })}`);
        expect(messageCommande({ statut: 'ok', rattrapee: true, resultat: { type: 'client', existant: false } }, t, 'fr'))
            .toBe('tlcResultatClient tlcRattrapee');
        expect(messageCommande({ statut: 'ok', resultat: { type: 'client', existant: true } }, t, 'fr')).toBe('tlcResultatClientExistant');
        expect(messageCommande({ statut: 'ok', resultat: { type: 'rappel', echeance: null } }, t, 'fr')).toBe('tlcResultatRappel:{"date":"tlcSansDate"}');
        expect(messageCommande({ statut: 'ok', resultat: { type: 'aide' } }, t, 'fr')).toBe('tlcResultatAide');
        expect(messageCommande({ statut: 'erreur', erreur: 'Quantité introuvable' }, t, 'fr')).toBe('Quantité introuvable');
    });

    it('nouvellesCommandes : rien au premier relevé, puis les nouvelles de la plus ancienne à la plus récente', () => {
        const premier = nouvellesCommandes([{ id: 5 }, { id: 4 }], null);
        expect(premier).toEqual({ nouvelles: [], dernierId: 5 });
        const suite = nouvellesCommandes([{ id: 8 }, { id: 7 }, { id: 6 }, { id: 5 }], premier.dernierId);
        expect(suite.nouvelles.map((c) => c.id)).toEqual([6, 7, 8]);
        expect(suite.dernierId).toBe(8);
        expect(nouvellesCommandes([], 8)).toEqual({ nouvelles: [], dernierId: 8 });
    });
});

describe('télécommande — notification système', () => {
    let crees;
    beforeEach(() => {
        crees = [];
        globalThis.Notification = function Notification(titre, options) { crees.push({ titre, corps: options.body }); };
        globalThis.Notification.permission = 'granted';
    });
    afterEach(() => { delete globalThis.Notification; });

    it('application au premier plan : rien ; en arrière-plan : une notification', () => {
        expect(notifierSysteme('T', 'corps', { visibilityState: 'visible', hasFocus: () => true })).toBe(false);
        expect(notifierSysteme('T', 'corps', { visibilityState: 'hidden', hasFocus: () => false })).toBe(true);
        expect(notifierSysteme('T', 'corps', { visibilityState: 'visible', hasFocus: () => false })).toBe(true);
        expect(crees).toEqual([{ titre: 'T', corps: 'corps' }, { titre: 'T', corps: 'corps' }]);
    });

    it('notifications refusées : rien', () => {
        globalThis.Notification.permission = 'denied';
        expect(notifierSysteme('T', 'corps', { visibilityState: 'hidden', hasFocus: () => false })).toBe(false);
    });
});

describe('télécommande — bouton de la barre du haut', () => {
    afterEach(() => useAppStore.setState({ telecommande: TELECOMMANDE_VIDE }));

    it('fonctionnalité éteinte : rien n\'est affiché', () => {
        const { container } = render(<MemoryRouter><TelecommandeBouton /></MemoryRouter>);
        expect(container.innerHTML).toBe('');
    });

    it('ouvert : un exemple par commande avec son raccourci, et les dernières commandes', () => {
        useAppStore.setState({
            telecommande: {
                disponible: true,
                actives: ['wa-1'],
                antiseche: '',
                aide: [{ commande: '/devis', raccourci: '/d', syntaxe: '/devis …', exemple: '/devis Koné 3 pagnes wax 45000' }],
                derniers: [{ id: 1, texte: '/client fofana 0719679300', statut: 'ok', resultat: { type: 'client', existant: false } }],
            },
        });
        render(<MemoryRouter><TelecommandeBouton /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { expanded: false }));
        expect(screen.getByText('/devis Koné 3 pagnes wax 45000')).toBeInTheDocument();
        expect(screen.getByText('/client')).toBeInTheDocument();
        expect(screen.getByRole('link')).toHaveAttribute('href', '/telecommande');
    });

    // Retour d'essai du 29/11/2026 : les réglages n'étaient accessibles que
    // dans la page. Le menu les porte, sur toutes les pages.
    it('les deux réglages sont dans le menu : écoute de l\'instance active, réponse sur le téléphone', async () => {
        const appels = [];
        const avant = globalThis.fetch;
        globalThis.fetch = vi.fn(async (url, options) => { appels.push([url.replace(/^.*\/api/, '/api'), options.method, JSON.parse(options.body)]); return { ok: true, json: async () => ({}) }; });
        useAppStore.setState({ telecommande: { ...TELECOMMANDE_VIDE, disponible: true, actives: [], retourTelephone: false } });
        try {
            render(<MemoryRouter><TelecommandeBouton activeId="wa-1" /></MemoryRouter>);
            fireEvent.click(screen.getByRole('button', { expanded: false }));
            fireEvent.click(screen.getByRole('switch', { name: 'tlcEcouteTitre' }));
            await waitFor(() => expect(screen.getByRole('switch', { name: 'tlcEcouteTitre' })).toHaveAttribute('aria-checked', 'true'));
            fireEvent.click(screen.getByRole('switch', { name: 'tlcRetourTitre' }));
            await waitFor(() => expect(screen.getByRole('switch', { name: 'tlcRetourTitre' })).toHaveAttribute('aria-checked', 'true'));
            expect(appels).toEqual([
                ['/api/telecommande/demarrer', 'POST', { instance_id: 'wa-1' }],
                ['/api/telecommande/retour', 'PUT', { actif: true }],
            ]);
        } finally {
            globalThis.fetch = avant;
        }
    });

    it('sans instance active, l\'écoute ne peut pas être allumée depuis le menu', () => {
        useAppStore.setState({ telecommande: { ...TELECOMMANDE_VIDE, disponible: true } });
        render(<MemoryRouter><TelecommandeBouton /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { expanded: false }));
        expect(screen.getByRole('switch', { name: 'tlcEcouteTitre' })).toBeDisabled();
        expect(screen.getByRole('switch', { name: 'tlcRetourTitre' })).toBeEnabled();
    });
});

describe('télécommande — antisèche dans la langue de l\'interface', () => {
    const AIDE = [
        { commande: '/devis', raccourci: '/d', exemple: '/devis Koné 15 pagnes wax 30000 - 4 robes 15000' },
        { commande: '/tache', raccourci: '/t', exemple: '/tache appeler le fournisseur demain 10h' },
        { commande: '/aide', raccourci: '/?', exemple: '/aide' },
    ];
    it.each(['fr', 'en', 'es', 'ar'])('%s : aucune ligne ne commence par « / » (renvoyée, elle ne déclenche rien)', async (langue) => {
        const traductions = (await import(`../locales/${langue}.json`)).default;
        const tl = (cle, p) => String(traductions[cle] ?? cle).replace(/\{\{(\w+)\}\}/g, (_, k) => p[k]);
        const texte = antisecheTexte(AIDE, tl);
        expect(texte.split('\n').filter((l) => l.trimStart().startsWith('/'))).toEqual([]);
        expect(texte).toContain('/devis Koné 15 pagnes wax 30000 - 4 robes 15000');
        expect(texte).not.toContain('/aide');
        expect(texte).toContain(traductions.tlcAstuceMontants);
    });
});

describe('devis créés hors de l\'éditeur', () => {
    it('InvoiceBuilder recharge les devis à son ouverture', () => {
        const fetchInvoices = vi.fn();
        const avant = useAppStore.getState().fetchInvoices;
        useAppStore.setState({ fetchInvoices, invoiceDraft: null });
        try {
            render(<MemoryRouter><InvoiceBuilder /></MemoryRouter>);
            expect(fetchInvoices).toHaveBeenCalledTimes(1);
        } finally {
            useAppStore.setState({ fetchInvoices: avant });
        }
    });

    it('invoiceForEditing : champs manquants complétés, lignes identifiées, valeurs du devis gardées', () => {
        const devis = invoiceForEditing(
            { id: 3, clientName: 'kone', status: 'draft', taxRate: 0, items: [{ description: 'pagnes wax', qty: 3, price: 1000 }] },
            { companyName: 'Boutique Awa' }
        );
        expect(devis).toMatchObject({ id: 3, clientName: 'kone', taxRate: 0, companyName: 'Boutique Awa', currency: 'XOF', template: 'clean' });
        expect(devis.issueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(devis.items).toEqual([{ id: 'li-3-0', description: 'pagnes wax', qty: 3, price: 1000 }]);
    });
});
