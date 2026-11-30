// Télécommande (arsenal 01) : repères du retour sur le téléphone, lus dans la page.
// DOM SYNTHÉTIQUE reproduisant la structure mesurée le 29/11/2026 sur une
// session réelle (marqueurs seulement, textes inventés). jsdom ne calcule pas
// de mise en page : chaque élément reçoit un rectangle factice.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const { reperesRetour } = require('../telecommande/reperesInPage');
const sel = require('../wa/waSelectors');

const paquet = () => ({
    lists: sel.defaultSelectors(),
    defaults: Object.fromEntries(Object.entries(sel.KEYS).map(([k, d]) => [k, d.defaults])),
    modes: Object.fromEntries(Object.entries(sel.KEYS).map(([k, d]) => [k, d.mode])),
});
const voir = (demande, arg = null) => reperesRetour(sel.inPageSelectors(paquet()), demande, arg);

const message = (id, html, sortant = true) => `
    <div role="row"><div data-id="${id}"><div data-virtualized="false">
      ${sortant ? '<span data-testid="tail-out" data-icon="tail-out"></span>' : '<span data-testid="tail-in" data-icon="tail-in"></span>'}
      <div data-testid="msg-container" id="bulle-${id}">
        <div class="copyable-text" data-pre-plain-text="[21:40, 29/11/2026] Awa: "><span class="selectable-text copyable-text">${html}</span></div>
        <div data-testid="msg-meta"><span>21:40</span>${sortant ? '<span><svg><title>wds-ic-read</title></svg></span>' : ''}</div>
      </div>
    </div></div></div>`;

let original;
beforeEach(() => {
    original = Element.prototype.getBoundingClientRect;
    // Rectangle factice : un élément marqué data-cache="1" n'a pas de surface.
    Element.prototype.getBoundingClientRect = function rect() {
        return this.closest('[data-cache="1"]') ? { x: 0, y: 0, width: 0, height: 0 } : { x: 100, y: 200, width: 40, height: 20 };
    };
    document.body.innerHTML = `
        <div id="pane-side"><div role="row"><div data-testid="message-yourself-row"></div><div data-testid="cell-frame-secondary">x</div></div></div>
        <div id="main"><header><span data-testid="you-label">(vous)</span></header>
          ${message('3EB0A', '/d Koné 2 robes 10000')}
          ${message('3EB0B', '/d Elamp 1 offre 75k<br>Jelotia 1 site 1M500')}
          ${message('3EB0C', '/d Koné 2 robes 10000', false)}
          <div data-testid="reaction-entry-point" role="button" aria-label="Réagir"></div>
          <footer><div contenteditable="true" role="textbox" data-tab="10" data-testid="conversation-compose-box-input"></div></footer>
        </div>
        <div role="dialog"><div role="button"><img alt="👍"></div><div role="button"><img alt="❤️"></div><div role="button" aria-label="Réagir au message">+</div></div>`;
});
afterEach(() => {
    Element.prototype.getBoundingClientRect = original;
    document.body.innerHTML = '';
});

describe('repères du retour sur le téléphone', () => {
    it('état : conversation avec soi-même ouverte, composeur vide, focus lu', () => {
        expect(voir('etat')).toEqual({ focus: document.hasFocus(), convOuverte: true, soiOuverte: true, composeurVide: true });
        document.querySelector('#main header').innerHTML = '<span title="Kouassi">Kouassi</span>';
        expect(voir('etat')).toMatchObject({ convOuverte: true, soiOuverte: false });
    });

    it('message ENVOYÉ, par identifiant ou par texte (retours à la ligne comme des espaces) ; jamais un message reçu', () => {
        expect(voir('message', { id: '3EB0A', cle: null })).toEqual({ x: 120, y: 210, id: '3EB0A' });
        expect(voir('message', { id: null, cle: '/d Elamp 1 offre 75k Jelotia 1 site 1M500' })).toMatchObject({ id: '3EB0B' });
        // Le même texte existe en message reçu (3EB0C) : c'est l'envoyé qui est rendu.
        expect(voir('message', { id: null, cle: '/d Koné 2 robes 10000' })).toMatchObject({ id: '3EB0A' });
        expect(voir('message', { id: '3EB0C', cle: null })).toBeNull();
        // Conversation d'un client ouverte : aucun message n'est désigné.
        document.querySelector('#main header').innerHTML = '<span title="Kouassi">Kouassi</span>';
        expect(voir('message', { id: '3EB0A', cle: null })).toBeNull();
    });

    it('bouton « Réagir », emoji du panneau, composeur, ligne « à soi-même »', () => {
        expect(voir('reagir')).toEqual({ x: 120, y: 210 });
        expect(voir('emoji', '👍')).toEqual({ x: 120, y: 210 });
        expect(voir('emoji', '✅')).toBeNull();
        expect(voir('composeur')).toEqual({ x: 120, y: 210 });
        expect(voir('ligneSoi')).toEqual({ x: 120, y: 210 });
        expect(voir('envoyer')).toBeNull();
    });

    it('un élément sans surface (masqué) ne donne pas de coordonnées', () => {
        document.querySelector('[data-testid="reaction-entry-point"]').setAttribute('data-cache', '1');
        expect(voir('reagir')).toBeNull();
    });
});
