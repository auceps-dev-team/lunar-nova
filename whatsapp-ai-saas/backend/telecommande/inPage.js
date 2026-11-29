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

    // Texte affiché, avec ses retours à la ligne, sans les titres des
    // pictogrammes : l'aperçu d'un message envoyé contient la coche, dont le
    // <title> (« wds-ic-read ») fait partie du textContent.
    // Mesuré le 29/11/2026 : l'aperçu d'un message de plusieurs lignes est UN
    // nœud de texte qui garde ses « \n », affiché en white-space: nowrap
    // (innerText les perd). Les remplacer par des espaces fondait plusieurs
    // commandes en une seule. Un <br> compte aussi pour un retour à la ligne.
    const texteAvecLignes = (el) => {
        if (!el) return '';
        const morceaux = [];
        const marcheur = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
            if (n.nodeType === 1) {
                if (n.tagName === 'BR') morceaux.push('\n');
                // Un emoji est une image (mesuré le 29/11/2026 : la réponse
                // « ❌ /elamp … » était relue « /elamp … », donc comme une commande).
                else if (n.tagName === 'IMG' && n.getAttribute('alt')) morceaux.push(n.getAttribute('alt'));
                continue;
            }
            if (n.parentElement && n.parentElement.closest('svg')) continue;
            morceaux.push(n.nodeValue);
        }
        return morceaux.join(' ').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    };

    const lire = () => {
        const marque = sel.first(document, 'selfChatRow');
        if (!marque) return null;
        const ligne = (sel.S.messageRow && marque.closest(sel.S.messageRow)) || marque;
        return {
            texte: texteAvecLignes(sel.first(ligne, 'chatItemPreview')),
            heure: texteAvecLignes(sel.first(ligne, 'chatItemTime')),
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

    // Rattrapage : quand l'utilisateur ouvre lui-même sa conversation avec
    // lui-même, chaque message-commande affiché est transmis avec son
    // identifiant et son horodatage. Le backend n'exécute que ce qu'il ne
    // connaît pas, et rien d'antérieur à la mise en route de la télécommande.
    // Couvre les commandes envoyées pendant un arrêt, et les rafales que
    // l'aperçu de la liste, qui ne montre que le dernier message, ne voit pas.
    // Rend vrai quand la conversation avec soi-même est ouverte.
    const transmis = new Set();
    const rattraper = () => {
        const panneau = sel.first(document, 'copilotMainPanel');
        if (!panneau || !sel.first(panneau, 'selfChatHeader') || !sel.S.messageRow) return false;
        for (const ligne of panneau.querySelectorAll(sel.S.messageRow)) {
            const porteur = ligne.querySelector('[data-id]');
            const id = porteur && porteur.getAttribute('data-id');
            if (!id || transmis.has(id) || sel.sens(ligne) !== 'out') continue;
            const pre = ligne.querySelector(sel.S.prePlainText);
            const corps = sel.first(ligne, 'copilotMessageText');
            if (!pre || !corps) continue;
            transmis.add(id);
            // Retours à la ligne gardés : un message peut porter plusieurs commandes.
            const cmd = commande(texteAvecLignes(corps));
            if (cmd && typeof window.onSelfCommand === 'function') {
                window.onSelfCommand(cmd, { id, quand: pre.getAttribute('data-pre-plain-text') });
            }
        }
        return true;
    };

    // Référence au démarrage : la dernière commande déjà présente n'est pas
    // rejouée, mais elle est signalée au backend, qui prévient l'utilisateur si
    // elle n'est pas au journal (arrivée pendant un arrêt). Si la ligne n'est
    // pas encore affichée (liste virtualisée), la première apparition n'est
    // exécutée que si son heure est récente : un nouveau message fait remonter
    // la ligne en tête de liste.
    let dernier = lire();
    if (dernier && typeof window.onSelfBaseline === 'function') window.onSelfBaseline(dernier.texte);
    window.__tlc_poller = setInterval(() => {
        const ouverte = rattraper();
        const etat = lire();
        if (!etat) return;
        if (dernier && etat.texte === dernier.texte && etat.heure === dernier.heure) return;
        const premiereApparition = !dernier;
        dernier = etat;
        // Conversation ouverte : le rattrapage voit chaque message, avec son
        // identifiant ; l'aperçu se tait. Mesuré le 28/11/2026 : les deux
        // transmettaient le même message au même tick. L'aperçu reste suivi,
        // pour ne rien rejouer une fois la conversation refermée.
        if (ouverte) return;
        if (premiereApparition && !recente(etat.heure)) {
            if (typeof window.onSelfBaseline === 'function') window.onSelfBaseline(etat.texte);
            return;
        }
        const cmd = commande(etat.texte);
        if (cmd && typeof window.onSelfCommand === 'function') window.onSelfCommand(cmd);
    }, 2000);
}
/* eslint-enable no-undef */

module.exports = { telecommandeInPage };
