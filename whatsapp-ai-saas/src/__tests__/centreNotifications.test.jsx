// Historique des notifications (28/11/2026) : la cloche de la barre du haut
// ne montrait que les tâches dues. Chaque notification de l'application est
// désormais gardée, lue depuis la cloche, et persistée avec le store.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import useAppStore from '../store';
import CentreNotifications from '../components/CentreNotifications';
import { ilYa } from '../utils/temps';
import { createNotificationsSlice, HISTORIQUE_MAX } from '../state/notificationsSlice';

describe('historique des notifications — store', () => {
    let etat;
    beforeEach(() => {
        vi.useFakeTimers();
        etat = {};
        const set = (p) => Object.assign(etat, typeof p === 'function' ? p(etat) : p);
        Object.assign(etat, createNotificationsSlice(set, () => etat));
    });
    afterEach(() => vi.useRealTimers());

    it('chaque notification affichée est inscrite, la plus récente en tête, avec sa source et son lien', () => {
        etat.showAppNotification('Contact ajouté');
        etat.showAppNotification('Échec de la copie', 'error', { source: 'telecommande', lien: '/telecommande' });
        expect(etat.appNotification).toEqual({ msg: 'Échec de la copie', type: 'error' });
        expect(etat.notificationsHistorique.map(({ msg, type, lu, source, lien }) => ({ msg, type, lu, source, lien }))).toEqual([
            { msg: 'Échec de la copie', type: 'error', lu: false, source: 'telecommande', lien: '/telecommande' },
            { msg: 'Contact ajouté', type: 'success', lu: false, source: null, lien: null },
        ]);
        expect(new Set(etat.notificationsHistorique.map((n) => n.id)).size).toBe(2);
    });

    it('noterNotification inscrit sans afficher ; marquer comme lu, effacer', () => {
        etat.noterNotification('Commande détectée : Awa', 'info', { source: 'commandes' });
        expect(etat.appNotification).toBeNull();
        expect(etat.notificationsHistorique[0]).toMatchObject({ msg: 'Commande détectée : Awa', type: 'info', lu: false });
        etat.marquerNotificationsLues();
        expect(etat.notificationsHistorique.every((n) => n.lu)).toBe(true);
        etat.effacerNotifications();
        expect(etat.notificationsHistorique).toEqual([]);
    });

    it(`au-delà de ${HISTORIQUE_MAX} entrées, les plus anciennes sortent`, () => {
        for (let i = 0; i < HISTORIQUE_MAX + 5; i++) etat.noterNotification(`n${i}`);
        expect(etat.notificationsHistorique).toHaveLength(HISTORIQUE_MAX);
        expect(etat.notificationsHistorique[0].msg).toBe(`n${HISTORIQUE_MAX + 4}`);
        expect(etat.notificationsHistorique.at(-1).msg).toBe('n5');
    });
});

describe('cloche de la barre du haut', () => {
    const maintenant = new Date().toISOString();
    beforeEach(() => {
        useAppStore.setState({
            notificationsHistorique: [
                { id: 'a', msg: 'Devis n° 3 créé', type: 'success', ts: maintenant, lu: false, source: 'telecommande', lien: '/invoice-builder' },
                { id: 'b', msg: 'Ancienne notification', type: 'info', ts: maintenant, lu: true, source: null, lien: null },
            ],
        });
    });
    afterEach(() => useAppStore.setState({ notificationsHistorique: [] }));

    const afficher = (dueTasks = []) => render(
        <MemoryRouter initialEntries={['/']}>
            <Routes>
                <Route path="/" element={<CentreNotifications dueTasks={dueTasks} />} />
                <Route path="/invoice-builder" element={<p>page des devis</p>} />
            </Routes>
        </MemoryRouter>
    );

    it('badge : notifications non lues plus tâches dues', () => {
        afficher([{ id: 't1', title: 'Relancer', date: '2026-11-28' }]);
        expect(screen.getByTestId('notif-badge')).toHaveTextContent('2');
    });

    it('ouvrir la cloche affiche l\'historique, signale les nouvelles et les marque comme lues', () => {
        afficher();
        fireEvent.click(screen.getByRole('button', { name: 'notifTitre' }));
        expect(screen.getByText('Devis n° 3 créé')).toBeInTheDocument();
        expect(screen.getByText('Ancienne notification')).toBeInTheDocument();
        expect(screen.getAllByText('notifNouvelle')).toHaveLength(1);
        expect(useAppStore.getState().notificationsHistorique.every((n) => n.lu)).toBe(true);
        expect(screen.queryByTestId('notif-badge')).toBeNull();
    });

    it('une notification avec lien ouvre la page concernée ; effacer vide l\'historique', () => {
        afficher();
        fireEvent.click(screen.getByRole('button', { name: 'notifTitre' }));
        fireEvent.click(screen.getByText('Devis n° 3 créé'));
        expect(screen.getByText('page des devis')).toBeInTheDocument();
    });

    it('effacer l\'historique', () => {
        afficher();
        fireEvent.click(screen.getByRole('button', { name: 'notifTitre' }));
        fireEvent.click(screen.getByText('notifEffacer'));
        expect(useAppStore.getState().notificationsHistorique).toEqual([]);
        expect(screen.getByText('notifVide')).toBeInTheDocument();
    });

    it('sans notification non lue mais avec des tâches dues, la cloche s\'ouvre sur les tâches', () => {
        useAppStore.setState({ notificationsHistorique: [] });
        afficher([{ id: 't1', title: 'Relancer Awa', date: '2026-11-28' }]);
        fireEvent.click(screen.getByRole('button', { name: 'notifTitre' }));
        expect(screen.getByText('Relancer Awa')).toBeInTheDocument();
    });

    // Relevé par #45 : `taches` éteinte, l'onglet des tâches dues renvoyait à
    // une page devenue inaccessible (redirigée vers le Marketplace).
    it('Tâches éteintes dans le Marketplace : ni onglet des tâches dues, ni tâches dans le badge', () => {
        const avant = useAppStore.getState().fonctionnalites;
        useAppStore.setState({ fonctionnalites: [{ id: 'taches', enabled: false }], notificationsHistorique: [] });
        try {
            afficher([{ id: 't1', title: 'Relancer Awa', date: '2026-11-28' }]);
            expect(screen.queryByTestId('notif-badge')).toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'notifTitre' }));
            expect(screen.queryByText('Relancer Awa')).toBeNull();
            expect(screen.getAllByRole('tab')).toHaveLength(1);
            expect(screen.getByText('notifVide')).toBeInTheDocument();
        } finally {
            useAppStore.setState({ fonctionnalites: avant });
        }
    });
});

describe('ilYa', () => {
    it('temps écoulé dans la langue donnée', () => {
        const maintenant = Date.parse('2026-11-28T22:00:00Z');
        expect(ilYa('2026-11-28T21:57:00Z', 'fr', maintenant)).toBe('il y a 3 minutes');
        expect(ilYa('2026-11-27T22:00:00Z', 'fr', maintenant)).toBe('hier');
        expect(ilYa('2026-11-28T21:57:00Z', 'en', maintenant)).toBe('3 minutes ago');
    });
});
