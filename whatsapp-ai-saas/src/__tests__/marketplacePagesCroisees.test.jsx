// Pages qui appellent une fonctionnalité dont elles ne dépendent pas
// (Marketplace, ticket #30, PR 4) : sans elle, la page s'ouvre, n'envoie
// aucune requête vers elle et retire ce qui en dépend ; avec elle, rien ne
// change. Les pages sont les vraies, rendues comme dans l'application : la
// garde des routes ne les affiche qu'une fois l'état connu.
//
// marketplaceAppelsCroises.test.js relève ces appels dans le code ; ce
// fichier vérifie qu'ils sont bien retenus à l'exécution.
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import useAppStore from '../store';
import Prospection from '../pages/whatsapp/Prospection';
import InvoiceBuilder from '../pages/InvoiceBuilder';
import TasksMap from '../pages/TasksMap';
import { initI18nFr, simulerBackend, etatAvec, fonctionnaliteDeRequete } from './aides/marketplace';

initI18nFr();

globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

// Une facture ouverte depuis une commande : l'éditeur, où se trouve la
// recherche de contact (cf. invoiceFromOrder.test.jsx).
const BROUILLON = { clientName: 'Fatou Diallo', notes: '', rawMessage: '2 pagnes', confidence: 0.9 };

const vers = (journal, id) => journal.requetes.filter((r) => fonctionnaliteDeRequete(r.methode, r.chemin) === id);
const pause = () => new Promise((r) => setTimeout(r, 200));

function afficher(Page, eteintes, etatStore = {}) {
    const etat = etatAvec(eteintes);
    const journal = simulerBackend({ etat });
    useAppStore.setState({ fonctionnalites: etat, fonctionnalitesErreur: null, tasks: [], invoiceDraft: null, ...etatStore });
    render(<MemoryRouter><Page /></MemoryRouter>);
    return journal;
}

describe('pages croisées', () => {
    beforeEach(() => {
        useAppStore.setState({ fonctionnalites: null });
    });

    it('Prospection sans crm : ni listes ni segments demandés, pas d\'import dans le CRM', async () => {
        const journal = afficher(Prospection, ['pipeline', 'crm']);
        await waitFor(() => expect(journal.requetes.some((r) => r.chemin === '/api/prospection/goafrica-metadata')).toBe(true));
        await pause();
        expect(vers(journal, 'crm')).toEqual([]);
        expect(screen.queryByRole('button', { name: /Importer dans le CRM/ })).toBeNull();
    });

    it('Prospection avec crm : listes et segments demandés (témoin)', async () => {
        const journal = afficher(Prospection, []);
        await waitFor(() => expect(vers(journal, 'crm').map((r) => r.chemin).sort()).toEqual(['/api/wa/contact-lists', '/api/wa/segments']));
    });

    it('Devis sans crm : aucun contact demandé, pas de recherche de contact', async () => {
        const journal = afficher(InvoiceBuilder, ['pipeline', 'crm'], { invoiceDraft: BROUILLON });
        expect(await screen.findByDisplayValue('Fatou Diallo')).toBeInTheDocument();
        await pause();
        expect(vers(journal, 'crm')).toEqual([]);
        expect(screen.queryByTitle('Rechercher un contact')).toBeNull();
    });

    it('Devis avec crm : les contacts sont demandés, la recherche est là (témoin)', async () => {
        const journal = afficher(InvoiceBuilder, [], { invoiceDraft: BROUILLON });
        await waitFor(() => expect(vers(journal, 'crm').map((r) => r.chemin)).toEqual(['/api/wa/contacts']));
        expect(screen.getByTitle('Rechercher un contact')).toBeInTheDocument();
    });

    it('Tâches sans agents : ni assistante Ella ni reformulation IA', async () => {
        afficher(TasksMap, ['pipeline', 'redaction', 'agents', 'agents-cli-locaux']);
        await pause();
        expect(screen.queryByTitle('Parler à Ella')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /Nouvelle Tâche/ }));
        expect(screen.queryByRole('button', { name: /AI Refine/ })).toBeNull();
    });

    it('Tâches avec agents : l\'assistante Ella est proposée (témoin)', async () => {
        afficher(TasksMap, []);
        expect(await screen.findByTitle('Parler à Ella')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Nouvelle Tâche/ }));
        expect(screen.getByRole('button', { name: /AI Refine/ })).toBeInTheDocument();
    });
});

describe('état des fonctionnalités', () => {
    it('n\'est jamais persisté : il vient du backend à chaque démarrage', () => {
        const { partialize } = useAppStore.persist.getOptions();
        const persiste = partialize({ ...useAppStore.getState(), fonctionnalites: etatAvec(), fonctionnalitesErreur: 'x' });
        expect(persiste).not.toHaveProperty('fonctionnalites');
        expect(persiste).not.toHaveProperty('fonctionnalitesErreur');
        expect(persiste).toHaveProperty('appSettings');
    });
});
