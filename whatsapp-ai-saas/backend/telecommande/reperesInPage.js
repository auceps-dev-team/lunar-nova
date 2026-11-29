/**
 * Télécommande (arsenal 01) : repères du retour sur le téléphone, lus DANS la
 * page WhatsApp. Rend un état, ou le centre d'un élément en coordonnées de la
 * page ; ne clique sur rien et n'écrit rien. Les gestes eux-mêmes sont faits
 * par Electron (waDriver : souris, saisir, touche), voir retour.js.
 *
 * Mesuré le 29/11/2026 sur une session réelle, structure seulement :
 *   - un clic sur la ligne « message à soi-même » ouvre la conversation ;
 *   - le survol d'une bulle fait apparaître [data-testid="reaction-entry-point"]
 *     (« Réagir ») ;
 *   - son clic ouvre un [role="dialog"] de six emoji (👍 ❤️ 😂 😮 😢 🙏) et
 *     un bouton « Réagir au message » ;
 *   - le composeur est un éditeur Lexical, footer
 *     [data-testid="conversation-compose-box-input"] ;
 *   - Échap referme la conversation ouverte.
 *
 * Reçoit `sel`, préparé dans la page par inPageSelectors (wa/waSelectors.js).
 * Module sans dépendance, comme inPage.js.
 */
/* eslint-disable no-undef */
function reperesRetour(sel, demande, arg) {
    const centre = (e) => {
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    };
    // Texte d'une bulle, blancs et retours à la ligne réduits à un espace :
    // la même clé que celle du journal (service.js, cle()).
    const cleDe = (el) => {
        if (!el) return '';
        const morceaux = [];
        const marcheur = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
            if (n.nodeType === 1) {
                if (n.tagName === 'BR') morceaux.push(' ');
                // Emoji en image : même lecture que le relevé (inPage.js).
                else if (n.tagName === 'IMG' && n.getAttribute('alt')) morceaux.push(n.getAttribute('alt'));
                continue;
            }
            if (n.parentElement && n.parentElement.closest('svg')) continue;
            morceaux.push(n.nodeValue);
        }
        return morceaux.join(' ').replace(/\s+/g, ' ').trim();
    };
    const panneau = sel.first(document, 'copilotMainPanel');
    const soiOuverte = Boolean(panneau && sel.first(panneau, 'selfChatHeader'));

    switch (demande) {
    case 'etat': {
        const composeur = sel.first(document, 'composeBox');
        return {
            // L'utilisateur tape dans WhatsApp : on ne touche à rien.
            focus: document.hasFocus(),
            convOuverte: Boolean(panneau),
            soiOuverte,
            composeurVide: composeur ? !(composeur.textContent || '').trim() : null,
        };
    }
    case 'ligneSoi': {
        const marque = sel.first(document, 'selfChatRow');
        return centre(marque && ((sel.S.messageRow && marque.closest(sel.S.messageRow)) || marque));
    }
    case 'message': {
        // Le dernier message ENVOYÉ qui porte l'identifiant `arg.id`, ou dont
        // le texte a la clé `arg.cle` (commande lue par l'aperçu, sans identifiant).
        if (!panneau || !soiOuverte || !sel.S.messageRow) return null;
        const lignes = Array.from(panneau.querySelectorAll(sel.S.messageRow)).reverse();
        for (const ligne of lignes) {
            if (sel.sens(ligne) !== 'out') continue;
            const porteur = ligne.querySelector('[data-id]');
            const id = porteur ? porteur.getAttribute('data-id') : null;
            const correspond = arg && arg.id ? id === arg.id : cleDe(sel.first(ligne, 'copilotMessageText')) === (arg && arg.cle);
            if (!correspond) continue;
            const c = centre(ligne.querySelector('[data-testid="msg-container"]') || ligne);
            return c ? { x: c.x, y: c.y, id } : null;
        }
        return null;
    }
    case 'reagir':
        return centre(sel.first(document, 'reactionEntry'));
    case 'emoji': {
        // Bouton du panneau des réactions dont l'emoji vaut `arg`.
        for (const d of document.querySelectorAll('[role="dialog"]')) {
            for (const b of d.querySelectorAll('[role="button"], button')) {
                const img = b.querySelector('img[alt]');
                const emoji = img ? img.getAttribute('alt') : (b.textContent || '').trim();
                if (emoji === arg) return centre(b);
            }
        }
        return null;
    }
    case 'composeur':
        return centre(sel.first(document, 'composeBox'));
    case 'envoyer':
        return centre(sel.first(document, 'sendButton'));
    default:
        return null;
    }
}
/* eslint-enable no-undef */

module.exports = { reperesRetour };
