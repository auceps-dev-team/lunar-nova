import { useState, useCallback } from 'react';
import useAppStore from '../store';
import { API_BASE_URL } from '../config';

/**
 * Les deux réglages de la télécommande, partagés par la page et le menu de
 * la barre du haut (retour d'essai du 29/11/2026 : ils n'étaient accessibles
 * qu'au fond de la page) :
 *   - l'écoute de la conversation avec soi-même, pour l'instance active ;
 *   - la réponse sur le téléphone (réaction 👍, réponse « ❌ … »).
 * L'état vient du store, tenu à jour par la veille ; un changement y est
 * reporté aussitôt, sans attendre son prochain passage.
 */
export default function useTelecommandeReglages(activeId) {
    const telecommande = useAppStore((s) => s.telecommande);
    const setTelecommande = useAppStore((s) => s.setTelecommande);
    const [occupe, setOccupe] = useState(false);
    const [erreur, setErreur] = useState(null);

    // Adresses écrites en entier : le test des appels croisés
    // (marketplaceAppelsCroises) les lit dans le code et les rattache au catalogue.
    const appeler = useCallback(async (url, methode, corps) => {
        const res = await fetch(url, {
            method: methode,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(corps),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        return json;
    }, []);

    const executer = useCallback(async (action) => {
        setOccupe(true);
        setErreur(null);
        try {
            await action();
        } catch (e) {
            setErreur(e.message);
        } finally {
            setOccupe(false);
        }
    }, []);

    const basculerEcoute = useCallback((on) => executer(async () => {
        if (!activeId) return;
        await appeler(on ? `${API_BASE_URL}/api/telecommande/demarrer` : `${API_BASE_URL}/api/telecommande/arreter`, 'POST', { instance_id: activeId });
        const courantes = useAppStore.getState().telecommande.actives || [];
        setTelecommande({ actives: on ? [...new Set([...courantes, activeId])] : courantes.filter((id) => id !== activeId) });
    }), [activeId, appeler, executer, setTelecommande]);

    const basculerRetour = useCallback((on) => executer(async () => {
        await appeler(`${API_BASE_URL}/api/telecommande/retour`, 'PUT', { actif: on });
        setTelecommande({ retourTelephone: on });
    }), [appeler, executer, setTelecommande]);

    return {
        disponible: Boolean(telecommande.disponible),
        ecoute: Boolean(activeId && (telecommande.actives || []).includes(activeId)),
        retour: Boolean(telecommande.retourTelephone),
        basculerEcoute,
        basculerRetour,
        occupe,
        erreur,
    };
}
