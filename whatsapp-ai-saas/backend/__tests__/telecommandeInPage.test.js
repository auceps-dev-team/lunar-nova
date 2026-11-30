// Télécommande de poche (arsenal 01) : relevé exécuté dans la page WhatsApp.
// DOM SYNTHÉTIQUE reproduisant la structure mesurée le 28/11/2026 sur une
// session réelle (marqueurs seulement, textes inventés) : la ligne
// « message à soi-même » porte data-testid="message-yourself-row", son aperçu
// cell-frame-secondary (avec la coche, dont le <title> fait partie du texte),
// et son heure chat-list-timestamp.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const { telecommandeInPage } = require('../telecommande/inPage');
const sel = require('../wa/waSelectors');

const paquetLivre = () => ({
    lists: sel.defaultSelectors(),
    defaults: Object.fromEntries(Object.entries(sel.KEYS).map(([k, d]) => [k, d.defaults])),
    modes: Object.fromEntries(Object.entries(sel.KEYS).map(([k, d]) => [k, d.mode])),
});

const ligneSoi = (apercu, heure) => `
    <div role="row" data-ligne="soi">
      <div data-testid="message-yourself-row"></div>
      <div data-testid="cell-frame-title"><span title="Awa" dir="auto">Awa</span><span data-testid="you-label">(Vous)</span></div>
      <div data-testid="cell-frame-secondary"><span data-testid="last-msg-status"><svg><title>wds-ic-read</title></svg></span><span dir="ltr">${apercu}</span></div>
      <div data-testid="chat-list-timestamp">${heure}</div>
    </div>`;
const autreLigne = `
    <div role="row"><div data-testid="cell-frame-container">
      <div data-testid="cell-frame-title"><span title="Kouassi" dir="auto">Kouassi</span></div>
      <div data-testid="cell-frame-secondary"><span dir="ltr">/devis piège dans une autre conversation 1000</span></div>
    </div></div>`;
const afficher = (lignes) => { document.getElementById('pane-side').innerHTML = lignes; };
const changerSoi = (apercu, heure) => {
    const l = document.querySelector('[data-ligne="soi"]');
    l.querySelector('[dir="ltr"]').textContent = apercu;
    l.querySelector('[data-testid="chat-list-timestamp"]').textContent = heure;
};

let recues;
beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 14, 0));
    recues = [];
    window.onSelfCommand = (texte) => recues.push(texte);
    document.body.innerHTML = '<div id="pane-side"></div>';
});
afterEach(() => {
    if (window.__tlc_poller) clearInterval(window.__tlc_poller);
    delete window.__tlc_poller;
    document.body.innerHTML = '';
    vi.useRealTimers();
});

const lancer = () => telecommandeInPage(sel.inPageSelectors(paquetLivre()));

describe('télécommande — relevé dans la page', () => {
    it('la commande déjà présente au démarrage n\'est pas rejouée ; une nouvelle l\'est, sans le titre de la coche', async () => {
        afficher(ligneSoi('/devis Ancien 1 pagne 1000', 'Hier') + autreLigne);
        lancer();
        await vi.advanceTimersByTimeAsync(4000);
        expect(recues).toEqual([]);

        changerSoi('/devis Koné 3 pagnes wax 45000', '14:00');
        await vi.advanceTimersByTimeAsync(2000);
        await vi.advanceTimersByTimeAsync(2000);
        expect(recues).toEqual(['/devis Koné 3 pagnes wax 45000']);
    });

    it('un message sans commande, ou un « / » dans une URL, ne déclenche rien ; les autres conversations sont ignorées', async () => {
        afficher(ligneSoi('rien', 'Hier') + autreLigne);
        lancer();
        changerSoi('penser au fournisseur', '14:00');
        await vi.advanceTimersByTimeAsync(2000);
        changerSoi('voir https://exemple.ci/devis', '14:01');
        await vi.advanceTimersByTimeAsync(2000);
        expect(recues).toEqual([]);
    });

    it('ligne absente au démarrage (liste virtualisée) : une apparition ancienne est ignorée, une apparition récente est exécutée', async () => {
        afficher(autreLigne);
        lancer();
        afficher(ligneSoi('/tache vieille tâche', '27/11/2026') + autreLigne);
        await vi.advanceTimersByTimeAsync(2000);
        expect(recues).toEqual([]);

        clearInterval(window.__tlc_poller); delete window.__tlc_poller;
        afficher(autreLigne);
        lancer();
        afficher(ligneSoi('/rdv Koné demain 10h', '13:59') + autreLigne);
        await vi.advanceTimersByTimeAsync(2000);
        expect(recues).toEqual(['/rdv Koné demain 10h']);
    });

    it('ne s\'attache pas deux fois', () => {
        lancer();
        const premier = window.__tlc_poller;
        lancer();
        expect(window.__tlc_poller).toBe(premier);
    });

    it('référence au démarrage : le dernier message est signalé au backend, sans être exécuté', () => {
        const references = [];
        window.onSelfBaseline = (texte) => references.push(texte);
        afficher(ligneSoi('/devis Ancien 1 pagne 1000', 'Hier'));
        lancer();
        expect(references).toEqual(['/devis Ancien 1 pagne 1000']);
        expect(recues).toEqual([]);
        delete window.onSelfBaseline;
    });
});

// Conversation avec soi-même OUVERTE : structure mesurée le 28/11/2026
// (en-tête avec you-label, messages div[role=row] > div[data-id] sans préfixe).
const message2026 = (id, texte, heure, pointe) => `
    <div role="row"><div data-id="${id}" data-testid="conv-msg-${id}"><div data-virtualized="false">
      ${pointe ? '<span data-testid="tail-out" data-icon="tail-out"></span>' : ''}
      <div data-testid="msg-container">
        <div class="copyable-text" data-pre-plain-text="[${heure}, 28/11/2026] Awa: "><span class="selectable-text copyable-text">${texte}</span></div>
        <div data-testid="msg-meta"><span>${heure}</span><span><svg><title>wds-ic-read</title></svg></span></div>
      </div>
    </div></div></div>`;

describe('télécommande — rattrapage dans la conversation ouverte', () => {
    it('conversation avec soi-même ouverte : chaque commande affichée est transmise une fois, avec identifiant et horodatage', async () => {
        const transmises = [];
        window.onSelfCommand = (texte, meta) => transmises.push({ texte, meta });
        afficher(ligneSoi('rien', 'Hier'));
        document.body.insertAdjacentHTML('beforeend', `<div id="main"><header><span title="Awa">Awa</span><span data-testid="you-label">(vous)</span></header>
            ${message2026('3EB0R1', '/t rappeler Awa', '21:40', true)}
            ${message2026('3EB0R2', 'note sans commande', '21:41', false)}
            ${message2026('3EB0R3', '/d kone 15 pagnes wax 30000 - 4 robes 15000', '21:48', false)}</div>`);
        lancer();
        await vi.advanceTimersByTimeAsync(2000);
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises).toEqual([
            { texte: '/t rappeler Awa', meta: { id: '3EB0R1', quand: '[21:40, 28/11/2026] Awa: ' } },
            { texte: '/d kone 15 pagnes wax 30000 - 4 robes 15000', meta: { id: '3EB0R3', quand: '[21:48, 28/11/2026] Awa: ' } },
        ]);
    });

    // Mesuré le 28/11/2026 : conversation ouverte, le même message partait par
    // le rattrapage ET par l'aperçu de la liste, au même tick.
    it('conversation ouverte : l\'aperçu se tait, chaque message n\'est transmis qu\'une fois ; refermée, l\'aperçu reprend sans rien rejouer', async () => {
        const transmises = [];
        window.onSelfCommand = (texte, meta) => transmises.push({ texte, meta: meta || null });
        afficher(ligneSoi('rien', 'Hier'));
        document.body.insertAdjacentHTML('beforeend', `<div id="main"><header><span title="Awa">Awa</span><span data-testid="you-label">(vous)</span></header><div id="fil"></div></div>`);
        lancer();
        await vi.advanceTimersByTimeAsync(2000);

        const texte = '/d Fofana 15 pagnes wax 30000 - 4 robes 15000';
        document.getElementById('fil').insertAdjacentHTML('beforeend', message2026('3EB0N1', texte, '14:00', true));
        changerSoi(texte, '14:00');
        await vi.advanceTimersByTimeAsync(2000);
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises).toEqual([{ texte, meta: { id: '3EB0N1', quand: '[14:00, 28/11/2026] Awa: ' } }]);

        document.getElementById('main').remove();
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises).toHaveLength(1);
        changerSoi('/t nouvelle tâche', '14:01');
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises).toEqual([
            { texte, meta: { id: '3EB0N1', quand: '[14:00, 28/11/2026] Awa: ' } },
            { texte: '/t nouvelle tâche', meta: null },
        ]);
    });

    // Mesuré le 29/11/2026 : l'aperçu d'un message de plusieurs lignes est un
    // nœud de texte avec ses « \n », affiché en nowrap ; le message ouvert peut
    // porter des <br>. Les retours à la ligne doivent arriver jusqu'au backend.
    it('retours à la ligne gardés : dans l\'aperçu (nœud de texte) et dans la conversation ouverte (<br>)', async () => {
        const transmises = [];
        window.onSelfCommand = (texte, meta) => transmises.push({ texte, id: meta ? meta.id : null });
        afficher(ligneSoi('rien', 'Hier'));
        lancer();
        changerSoi('/d Elamp 1 offre 75k\nJelotia 1 site 1M500', '14:00');
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises).toEqual([{ texte: '/d Elamp 1 offre 75k\nJelotia 1 site 1M500', id: null }]);

        document.body.insertAdjacentHTML('beforeend', `<div id="main"><header><span data-testid="you-label">(vous)</span></header>
            ${message2026('3EB0BR', '/d Koffi 1 offre 25k<br>/t relancer Koffi', '14:01', true)}</div>`);
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises[1]).toEqual({ texte: '/d Koffi 1 offre 25k\n/t relancer Koffi', id: '3EB0BR' });
    });

    // Mesuré le 29/11/2026 à 21:53 : la réponse « ❌ /elamp : … » de
    // WaCopilote, dont l'emoji est une IMAGE, a été relue « /elamp : … » et
    // exécutée comme deux commandes. L'emoji est maintenant lu (alt).
    it('un message qui commence par un emoji en image n\'est pas une commande, ni dans l\'aperçu ni ouvert', async () => {
        const transmises = [];
        window.onSelfCommand = (texte) => transmises.push(texte);
        afficher(ligneSoi('rien', 'Hier'));
        lancer();
        document.querySelector('[data-ligne="soi"] [dir="ltr"]').innerHTML = '<img alt="❌" class="emoji" src="data:,"> /elamp : Commande inconnue : /elamp. Vouliez-vous écrire « /d elamp 1 offre 160.000 » ?';
        document.querySelector('[data-testid="chat-list-timestamp"]').textContent = '14:00';
        await vi.advanceTimersByTimeAsync(2000);
        document.body.insertAdjacentHTML('beforeend', `<div id="main"><header><span data-testid="you-label">(vous)</span></header>
            ${message2026('3EB0REP', '<img alt="❌" class="emoji" src="data:,"> /elamp : Commande inconnue', '14:00', true)}</div>`);
        await vi.advanceTimersByTimeAsync(2000);
        expect(transmises).toEqual([]);
    });

    it('rien si la conversation ouverte n\'est pas celle avec soi-même', async () => {
        const transmises = [];
        window.onSelfCommand = (texte, meta) => transmises.push(meta);
        afficher(ligneSoi('rien', 'Hier'));
        document.body.insertAdjacentHTML('beforeend', `<div id="main"><header><span title="Kouassi">Kouassi</span></header>
            ${message2026('3EB0K1', '/d piège 1 pagne 1000', '21:40', true)}</div>`);
        lancer();
        await vi.advanceTimersByTimeAsync(4000);
        expect(transmises).toEqual([]);
    });
});
