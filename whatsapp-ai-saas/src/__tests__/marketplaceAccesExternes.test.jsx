// Accès externes dans les Réglages (Marketplace, ticket #30, PR 5) :
// « Agents CLI locaux » et « MCP externe » éteintes, la page le dit au lieu
// de montrer les canaux comme absents, signale une stratégie d'appel sans
// effet, et le panneau CLI/MCP ne propose plus ce qui serait refusé.
//
// Les pages sont les vraies, avec les textes français réels ; le backend est
// simulé (aides/marketplace.js) et renvoie la stratégie choisie.
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import useAppStore from '../store';
import Settings from '../pages/Settings';
import CliAgentBridgeSettings from '../components/CliAgentBridgeSettings';
import { initI18nFr, simulerBackend, etatAvec, nomFr } from './aides/marketplace';

initI18nFr();

const json = (corps) => new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } });
const pause = () => new Promise((r) => setTimeout(r, 200));

// État des canaux tel que le backend le renvoie : CLI détectés seulement si
// agents-cli-locaux est active, MCP disponible seulement si mcp-externe l'est.
function canaux(eteintes, strategy) {
    const cli = !eteintes.includes('agents-cli-locaux');
    return {
        strategy,
        autoFallback: true,
        channels: { geminiCli: cli, claudeCli: cli, ollamaCli: cli, mcpServer: !eteintes.includes('mcp-externe') },
        installedClis: cli ? [{ command: 'claude', installed: true, version: '2.1.0' }] : []
    };
}

function afficher(Page, eteintes, { strategy = 'auto', status } = {}) {
    const etat = etatAvec(eteintes);
    const journal = simulerBackend({
        etat,
        intercepter: ({ methode, chemin }) => {
            if (chemin === '/api/settings' && methode === 'GET') return json({ status: 'success', settings: { ai_execution_strategy: strategy } });
            if (chemin === '/api/settings/channels-status') return json({ status: 'success', data: canaux(eteintes, strategy) });
            if (chemin === '/api/cli/status' && status) return json(status);
            return undefined;
        }
    });
    useAppStore.setState({ fonctionnalites: etat, fonctionnalitesErreur: null });
    render(<MemoryRouter><Page /></MemoryRouter>);
    return journal;
}

const badgesEteints = () => [...document.querySelectorAll('[data-canal-eteint]')].map((b) => b.getAttribute('data-canal-eteint'));

describe('Réglages : canaux des accès externes', () => {
    beforeEach(() => {
        useAppStore.setState({ fonctionnalites: null });
    });

    it('agents-cli-locaux éteinte : les trois canaux CLI sont dits éteints, avec le lien vers le Marketplace', async () => {
        afficher(Settings, ['agents-cli-locaux']);
        await waitFor(() => expect(badgesEteints()).toEqual(['agents-cli-locaux', 'agents-cli-locaux', 'agents-cli-locaux']));
        const claude = document.querySelectorAll('[data-canal-eteint]')[1];
        expect(claude.textContent).toBe('⚪ Claude Code CLI — éteint');
        expect(claude.className).not.toContain('line-through');
        expect(claude.getAttribute('title')).toBe(`« ${nomFr('agents-cli-locaux')} » est éteinte.`);
        expect(screen.getAllByRole('link', { name: 'Ouvrir le Marketplace' }).length).toBeGreaterThan(0);
    });

    it('mcp-externe éteinte : seul le canal MCP est dit éteint', async () => {
        afficher(Settings, ['mcp-externe']);
        await waitFor(() => expect(badgesEteints()).toEqual(['mcp-externe']));
        expect(screen.getByText(/Claude Code CLI \(2\.1\.0\)/)).toBeInTheDocument();
    });

    it('tout activé : aucun canal dit éteint (témoin)', async () => {
        afficher(Settings, []);
        await screen.findByText(/Claude Code CLI \(2\.1\.0\)/);
        expect(badgesEteints()).toEqual([]);
    });

    it('stratégie « cli » et agents-cli-locaux éteinte : la page dit que la stratégie est sans effet', async () => {
        afficher(Settings, ['agents-cli-locaux'], { strategy: 'cli' });
        // Deux avis : la section « Stratégie d'appel » (avec le lien) et le
        // panneau CLI/MCP, plus bas sur la même page.
        await waitFor(() => expect(document.querySelectorAll('[data-strategie-sans-effet="agents-cli-locaux"]').length).toBe(2));
        const note = document.querySelector('[data-strategie-sans-effet="agents-cli-locaux"]');
        expect(note.getAttribute('role')).toBe('note');
        expect(note.textContent).toContain(`« ${nomFr('agents-cli-locaux')} » est éteinte : cette stratégie est sans effet, et les appels passent par votre fournisseur d'API par défaut.`);
        expect(within(note).getByRole('link', { name: 'Ouvrir le Marketplace' })).toHaveAttribute('href', '/marketplace');
    });

    it('stratégie « mcp » et mcp-externe éteinte : même avis, pour le MCP', async () => {
        afficher(Settings, ['mcp-externe'], { strategy: 'mcp' });
        await waitFor(() => expect(document.querySelector('[data-strategie-sans-effet="mcp-externe"]')).not.toBeNull());
    });

    it('le choix de la stratégie dit quelles options sont éteintes', async () => {
        afficher(Settings, ['agents-cli-locaux', 'mcp-externe']);
        fireEvent.click(await screen.findByRole('button', { name: /Auto-Fallback \(Recommandé\)/ }));
        expect(screen.getByText(`Éteinte dans le Marketplace (${nomFr('agents-cli-locaux')})`)).toBeInTheDocument();
        expect(screen.getByText(`Éteinte dans le Marketplace (${nomFr('mcp-externe')})`)).toBeInTheDocument();
        expect(screen.queryByText('Google Gemini CLI, Claude Code, Ollama')).toBeNull();
    });

    it('le choix de la stratégie, tout activé : descriptions d\'origine (témoin)', async () => {
        afficher(Settings, []);
        fireEvent.click(await screen.findByRole('button', { name: /Auto-Fallback \(Recommandé\)/ }));
        expect(screen.getByText('Google Gemini CLI, Claude Code, Ollama')).toBeInTheDocument();
        expect(screen.queryByText(/Éteinte dans le Marketplace/)).toBeNull();
    });

    it('stratégie « cli » avec agents-cli-locaux active : aucun avis (témoin)', async () => {
        afficher(Settings, [], { strategy: 'cli' });
        await screen.findByText(/Claude Code CLI \(2\.1\.0\)/);
        await pause();
        expect(document.querySelector('[data-strategie-sans-effet]')).toBeNull();
    });
});

describe('panneau CLI/MCP', () => {
    beforeEach(() => {
        useAppStore.setState({ fonctionnalites: null });
    });

    const STATUS = {
        success: true,
        version: '1.53.0',
        allowedCommands: ['gemini', 'gemini-cli', 'claude', 'aider', 'ollama'],
        installedClis: [
            { command: 'gemini', installed: false, version: null },
            { command: 'claude', installed: true, version: '2.1.0' }
        ]
    };

    it('agents-cli-locaux éteinte : pas de version figée, avis de stratégie sans effet', async () => {
        const journal = afficher(CliAgentBridgeSettings, ['agents-cli-locaux'], { strategy: 'cli' });
        await waitFor(() => expect(document.querySelector('[data-strategie-sans-effet="agents-cli-locaux"]')).not.toBeNull());
        expect(journal.requetes.some((r) => r.chemin === '/api/cli/status')).toBe(false);
        expect(screen.queryByText(/^v\d/)).toBeNull();
    });

    it('mcp-externe éteinte : la commande « wacopilote mcp » n\'est plus proposée', async () => {
        afficher(CliAgentBridgeSettings, ['mcp-externe'], { status: STATUS });
        await screen.findByText('v1.53.0');
        expect(screen.queryByText('node bin/wacopilote.cjs mcp')).toBeNull();
        expect(screen.getByText('node bin/wacopilote.cjs list-agents')).toBeInTheDocument();
    });

    it('agents éteinte : les commandes d\'agents ne sont plus proposées, la commande MCP reste', async () => {
        afficher(CliAgentBridgeSettings, ['pipeline', 'redaction', 'agents', 'agents-cli-locaux']);
        await waitFor(() => expect(screen.getByText('node bin/wacopilote.cjs mcp')).toBeInTheDocument());
        expect(screen.queryByText('node bin/wacopilote.cjs list-agents')).toBeNull();
        expect(screen.queryByText(/wacopilote\.cjs run/)).toBeNull();
    });

    it('agents-cli-locaux active : la liste vient du backend, sans outils fictifs pendant le chargement', async () => {
        let repondre;
        const attente = new Promise((r) => { repondre = r; });
        const etat = etatAvec([]);
        simulerBackend({
            etat,
            intercepter: async ({ chemin }) => {
                if (chemin === '/api/cli/status') { await attente; return json(STATUS); }
                return undefined;
            }
        });
        useAppStore.setState({ fonctionnalites: etat, fonctionnalitesErreur: null });
        render(<MemoryRouter><CliAgentBridgeSettings /></MemoryRouter>);

        expect(await screen.findByText('Inspection…')).toBeInTheDocument();
        expect(screen.queryByText('node')).toBeNull();
        expect(screen.queryByText('git')).toBeNull();

        repondre();
        expect(await screen.findByText('v1.53.0')).toBeInTheDocument();
        expect(screen.getByText('claude')).toBeInTheDocument();
        expect(screen.getByText('2.1.0')).toBeInTheDocument();
        expect(screen.queryByText('Inspection…')).toBeNull();
    });
});
