// Page Marketplace (ticket #30, PR 4) : l'état affiché vient du backend, les
// règles du backend sont montrées avant le clic, et une fonctionnalité à
// risque demande une confirmation qui dit ce qu'elle permet.
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import useAppStore from '../store';
import Marketplace from '../pages/Marketplace';
import fr from '../locales/fr.json';
import { initI18nFr, simulerBackend, etatAvec, nomFr, CATALOGUE } from './aides/marketplace';

initI18nFr();

const carte = (id) => document.querySelector(`[data-fonctionnalite="${id}"]`);
const interrupteur = (id) => within(carte(id)).getByRole('switch');
const puts = (journal) => journal.requetes.filter((r) => r.methode === 'PUT');

function ouvrir(etat, { state } = {}) {
    const journal = simulerBackend({ etat });
    render(
        <MemoryRouter initialEntries={[{ pathname: '/marketplace', state }]}>
            <Marketplace />
        </MemoryRouter>
    );
    return journal;
}

describe('Marketplace — affichage', () => {
    beforeEach(() => {
        useAppStore.setState({ fonctionnalites: null, fonctionnalitesErreur: null, appNotification: null });
    });

    it('une carte par fonctionnalité, rangées par catégorie dans l\'ordre du catalogue, avec l\'état lu dans le backend', async () => {
        const journal = ouvrir(etatAvec(['notes-vocales', 'agents-cli-locaux']));
        await waitFor(() => expect(carte('noyau')).not.toBeNull());

        expect(journal.requetes).toContainEqual(expect.objectContaining({ methode: 'GET', chemin: '/api/features' }));
        const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
        expect(titres).toEqual(['Noyau', 'WhatsApp', 'Ventes', 'Intelligence artificielle', 'Outils', 'Accès externes']);
        expect(document.querySelectorAll('[data-fonctionnalite]')).toHaveLength(CATALOGUE.length);
        for (const f of CATALOGUE) {
            expect(within(carte(f.id)).getByRole('heading', { level: 3 })).toHaveTextContent(fr[f.labelKey]);
            expect(carte(f.id)).toHaveTextContent(fr[f.descriptionKey]);
        }
        expect(interrupteur('notes-vocales')).toHaveAttribute('aria-checked', 'false');
        expect(interrupteur('agents-cli-locaux')).toHaveAttribute('aria-checked', 'false');
        expect(interrupteur('prospection')).toHaveAttribute('aria-checked', 'true');
    });

    it('le noyau ne s\'éteint pas : interrupteur bloqué, « Toujours active »', async () => {
        ouvrir(etatAvec());
        await waitFor(() => expect(carte('noyau')).not.toBeNull());
        expect(interrupteur('noyau')).toBeDisabled();
        expect(carte('noyau')).toHaveTextContent('Toujours active');
    });

    it('dépendances et dépendantes affichées, badges de risque', async () => {
        ouvrir(etatAvec());
        await waitFor(() => expect(carte('pipeline')).not.toBeNull());
        expect(carte('pipeline')).toHaveTextContent(`Nécessite :${nomFr('prospection')}, ${nomFr('crm')}, ${nomFr('agents')}`);
        expect(carte('crm')).toHaveTextContent(`Requise par :${nomFr('pipeline')}`);
        expect(carte('commandes')).toHaveTextContent('Automatise WhatsApp Web');
        expect(carte('mcp-externe')).toHaveTextContent('Accès externe');
        expect(carte('agents-cli-locaux')).toHaveTextContent('Exécute des programmes');
        // Décision du 30/11/2026, à titre préventif : la vérification des numéros
        // du CRM interroge WhatsApp pour chaque contact.
        expect(carte('crm')).toHaveTextContent('Automatise WhatsApp Web');
        expect(carte('prospection')).not.toHaveTextContent('Automatise WhatsApp Web');
    });

    it('arrivée par la garde des routes : message, carte signalée, puis lien vers la page une fois rallumée', async () => {
        const etat = etatAvec(['pipeline', 'prospection']);
        const journal = ouvrir(etat, { state: { fonctionnaliteEteinte: 'prospection', depuis: '/wa/prospection' } });
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(`La page demandée fait partie de « ${nomFr('prospection')} », qui est éteinte.`));
        expect(carte('prospection').className).toContain('ring-amber');

        fireEvent.click(interrupteur('prospection'));
        await waitFor(() => expect(puts(journal)).toHaveLength(1));
        const lien = await screen.findByRole('link', { name: new RegExp(`Ouvrir la page de « ${nomFr('prospection')} »`) });
        expect(lien).toHaveAttribute('href', '/wa/prospection');
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('état illisible : message et bouton « Réessayer », qui relit le backend', async () => {
        let echecs = 1;
        const journal = simulerBackend({
            etat: etatAvec(),
            intercepter: ({ chemin }) => (chemin === '/api/features' && echecs-- > 0 ? new Response('{}', { status: 500 }) : undefined),
        });
        render(<MemoryRouter><Marketplace /></MemoryRouter>);
        const bouton = await screen.findByRole('button', { name: 'Réessayer' });
        expect(screen.getByRole('alert')).toHaveTextContent("L'état des fonctionnalités n'a pas pu être lu.");
        fireEvent.click(bouton);
        await waitFor(() => expect(carte('noyau')).not.toBeNull());
        expect(journal.requetes.filter((r) => r.chemin === '/api/features')).toHaveLength(2);
    });
});

describe('Marketplace — bascules', () => {
    beforeEach(() => {
        useAppStore.setState({ fonctionnalites: null, fonctionnalitesErreur: null, appNotification: null });
    });

    it('éteindre une fonctionnalité sans risque : PUT, état relu, notification', async () => {
        const journal = ouvrir(etatAvec());
        await waitFor(() => expect(carte('analyses')).not.toBeNull());

        fireEvent.click(interrupteur('analyses'));
        await waitFor(() => expect(interrupteur('analyses')).toHaveAttribute('aria-checked', 'false'));
        expect(puts(journal)).toEqual([{ methode: 'PUT', chemin: '/api/features/analyses', corps: { enabled: false } }]);
        // Relu dans le backend après la bascule : c'est lui qui fait foi.
        expect(journal.requetes.at(-1)).toMatchObject({ methode: 'GET', chemin: '/api/features' });
        expect(useAppStore.getState().fonctionnalites.find((f) => f.id === 'analyses').enabled).toBe(false);
        expect(useAppStore.getState().appNotification).toEqual({ msg: `« ${nomFr('analyses')} » est éteinte.`, type: 'success' });
    });

    it('une dépendance éteinte bloque l\'activation, une dépendante active bloque l\'extinction, avec la raison', async () => {
        ouvrir(etatAvec(['pipeline', 'redaction', 'agents', 'agents-cli-locaux']));
        await waitFor(() => expect(carte('redaction')).not.toBeNull());

        expect(interrupteur('redaction')).toBeDisabled();
        expect(carte('redaction')).toHaveTextContent(`Activez d'abord : ${nomFr('agents')}.`);
        expect(interrupteur('agents')).toBeEnabled();

        // notes-vocales, active ici, dépend de commandes : commandes est bloquée,
        // notes-vocales reste libre (rien n'en dépend).
        expect(carte('commandes')).toHaveTextContent(`Éteignez d'abord : ${nomFr('notes-vocales')}.`);
        expect(interrupteur('commandes')).toBeDisabled();
        expect(interrupteur('notes-vocales')).toBeEnabled();
    });

    it('refus du backend (état changé entre-temps) : raison traduite, et état relu', async () => {
        const journal = simulerBackend({
            etat: etatAvec(),
            intercepter: ({ methode, chemin }) => (methode === 'PUT' && chemin === '/api/features/taches'
                ? new Response(JSON.stringify({ error: '« taches » est requise par : x.', code: 'FEATURE_REQUIRED_BY', feature: 'taches', dependantes: ['pipeline'] }), { status: 409 })
                : undefined),
        });
        render(<MemoryRouter><Marketplace /></MemoryRouter>);
        await waitFor(() => expect(carte('taches')).not.toBeNull());

        fireEvent.click(interrupteur('taches'));
        expect(await within(carte('taches')).findByRole('alert')).toHaveTextContent(`Éteignez d'abord : ${nomFr('pipeline')}.`);
        expect(journal.requetes.at(-1)).toMatchObject({ methode: 'GET', chemin: '/api/features' });
        expect(interrupteur('taches')).toHaveAttribute('aria-checked', 'true');
    });
});

describe('Marketplace — confirmation des fonctionnalités à risque', () => {
    beforeEach(() => {
        useAppStore.setState({ fonctionnalites: null, fonctionnalitesErreur: null, appNotification: null });
    });

    it('activer agents-cli-locaux : la confirmation dit ce qui est permis ; Annuler n\'envoie rien, Activer envoie le PUT', async () => {
        const journal = ouvrir(etatAvec(['agents-cli-locaux']));
        await waitFor(() => expect(carte('agents-cli-locaux')).not.toBeNull());

        fireEvent.click(interrupteur('agents-cli-locaux'));
        const dialogue = screen.getByRole('alertdialog', { name: `Activer « ${nomFr('agents-cli-locaux')} » ?` });
        expect(dialogue).toHaveTextContent(fr.marketplaceRisqueExecutionLocalePhrase);
        expect(within(dialogue).getByRole('button', { name: 'Annuler' })).toHaveFocus();

        fireEvent.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(puts(journal)).toEqual([]);

        fireEvent.click(interrupteur('agents-cli-locaux'));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Activer' }));
        await waitFor(() => expect(interrupteur('agents-cli-locaux')).toHaveAttribute('aria-checked', 'true'));
        expect(puts(journal)).toEqual([{ methode: 'PUT', chemin: '/api/features/agents-cli-locaux', corps: { enabled: true } }]);
    });

    it('Échap ferme la confirmation sans rien activer', async () => {
        const journal = ouvrir(etatAvec(['mcp-externe']));
        await waitFor(() => expect(carte('mcp-externe')).not.toBeNull());
        fireEvent.click(interrupteur('mcp-externe'));
        expect(screen.getByRole('alertdialog')).toHaveTextContent(fr.marketplaceRisqueAccesExternePhrase);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(puts(journal)).toEqual([]);
    });

    it('chaque risque du catalogue passe par la confirmation ; éteindre n\'en demande pas', async () => {
        const risquees = CATALOGUE.filter((f) => f.risques.length).map((f) => f.id);
        // telecommande et crm : à titre préventif (décisions du 30/11/2026, logiciel en bêta).
        expect(risquees.sort()).toEqual(['agents-cli-locaux', 'commandes', 'crm', 'mcp-externe', 'telecommande']);
        const journal = ouvrir(etatAvec(['commandes', 'notes-vocales', 'telecommande', 'crm', 'pipeline']));
        await waitFor(() => expect(carte('commandes')).not.toBeNull());

        fireEvent.click(interrupteur('commandes'));
        expect(screen.getByRole('alertdialog')).toHaveTextContent(fr.marketplaceRisqueAutomatisationPhrase);
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Activer' }));
        await waitFor(() => expect(interrupteur('commandes')).toHaveAttribute('aria-checked', 'true'));

        // Même risque, phrase propre : la télécommande ne lit que la conversation avec soi-même.
        fireEvent.click(interrupteur('telecommande'));
        expect(screen.getByRole('alertdialog')).toHaveTextContent(fr.marketplaceRisqueAutomatisationPhraseTelecommande);
        expect(screen.getByRole('alertdialog')).not.toHaveTextContent(fr.marketplaceRisqueAutomatisationPhrase);
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Activer' }));
        await waitFor(() => expect(interrupteur('telecommande')).toHaveAttribute('aria-checked', 'true'));

        // Le CRM : sa phrase parle de la vérification des numéros.
        fireEvent.click(interrupteur('crm'));
        expect(screen.getByRole('alertdialog')).toHaveTextContent(fr.marketplaceRisqueAutomatisationPhraseCrm);
        expect(screen.getByRole('alertdialog')).not.toHaveTextContent(fr.marketplaceRisqueAutomatisationPhrase);
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Activer' }));
        await waitFor(() => expect(interrupteur('crm')).toHaveAttribute('aria-checked', 'true'));

        fireEvent.click(interrupteur('mcp-externe'));
        expect(screen.queryByRole('alertdialog')).toBeNull();
        await waitFor(() => expect(interrupteur('mcp-externe')).toHaveAttribute('aria-checked', 'false'));
        expect(puts(journal).map((r) => [r.chemin, r.corps.enabled])).toEqual([
            ['/api/features/commandes', true],
            ['/api/features/telecommande', true],
            ['/api/features/crm', true],
            ['/api/features/mcp-externe', false],
        ]);
    });
});
