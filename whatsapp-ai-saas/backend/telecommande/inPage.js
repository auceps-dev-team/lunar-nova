/**
 * Télécommande de poche (arsenal 01) : relevé exécuté DANS la page WhatsApp.
 *
 * Il lit, toutes les 2 secondes, l'aperçu de la conversation avec soi-même
 * dans la liste des conversations. Il ne clique sur rien, n'ouvre aucune
 * conversation et n'envoie rien. Mesuré le 28/11/2026 sur une session réelle :
 * cette ligne porte `data-testid="message-yourself-row"`, et son aperçu comme
 * son heure changent dès qu'un message y arrive, sans qu'on l'ouvre. Son
 * compteur de non-lus reste à 0 : on surveille donc l'aperçu, pas le badge.
 *
 * Reçoit `sel`, préparé dans la page par inPageSelectors (wa/waSelectors.js).
 * Module sans dépendance, comme orderObserverInPage.js.
 */
/* eslint-disable no-undef */
function telecommandeInPage(sel) {
    if (window.__tlc_poller) return;

    // Texte affiché, sans les titres des pictogrammes : l'aperçu d'un message
    // envoyé contient la coche, dont le <title> (« wds-ic-read ») fait partie
    // du textContent.
    const texteVisible = (el) => {
        if (!el) return '';
        const morceaux = [];
        const marcheur = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
            if (n.parentElement && n.parentElement.closest('svg')) continue;
            morceaux.push(n.nodeValue);
        }
        return morceaux.join(' ').replace(/\s+/g, ' ').trim();
    };

    const lire = () => {
        const marque = sel.first(document, 'selfChatRow');
        if (!marque) return null;
        const ligne = (sel.S.messageRow && marque.closest(sel.S.messageRow)) || marque;
        return {
            texte: texteVisible(sel.first(ligne, 'chatItemPreview')),
            heure: texteVisible(sel.first(ligne, 'chatItemTime')),
        };
    };

    // Une heure « HH:MM » à moins de 3 minutes de maintenant.
    const recente = (heure) => {
        const m = /^(\d{1,2}):(\d{2})$/.exec(heure || '');
        if (!m) return false;
        const maintenant = new Date();
        const ecart = Math.abs((maintenant.getHours() * 60 + maintenant.getMinutes()) - (Number(m[1]) * 60 + Number(m[2])));
        return Math.min(ecart, 1440 - ecart) <= 3;
    };

    const commande = (texte) => {
        // La commande OUVRE le message (même règle que syntaxe.extraireCommande) :
        // l'antisèche collée dans la conversation, avec ses « (ou /d) », ne
        // déclenche rien.
        const m = /^\s*(\/(?:\?|[a-zà-ÿ]+)(?![a-zà-ÿ])[\s\S]*)$/i.exec(texte || '');
        return m ? m[1].trim() : null;
    };

    // Référence au démarrage : la dernière commande déjà présente n'est pas
    // rejouée. Si la ligne n'est pas encore affichée (liste virtualisée), la
    // première apparition n'est exécutée que si son heure est récente : un
    // nouveau message fait remonter la ligne en tête de liste.
    let dernier = lire();
    window.__tlc_poller = setInterval(() => {
        const etat = lire();
        if (!etat) return;
        if (dernier && etat.texte === dernier.texte && etat.heure === dernier.heure) return;
        const premiereApparition = !dernier;
        dernier = etat;
        if (premiereApparition && !recente(etat.heure)) return;
        const cmd = commande(etat.texte);
        if (cmd && typeof window.onSelfCommand === 'function') window.onSelfCommand(cmd);
    }, 2000);
}
/* eslint-enable no-undef */

module.exports = { telecommandeInPage };
