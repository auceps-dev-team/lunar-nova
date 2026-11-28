/**
 * Télécommande de poche (arsenal 01) : analyse des commandes écrites dans la
 * conversation WhatsApp avec soi-même.
 *
 * Module pur : aucune dépendance, aucune écriture. Il transforme un texte en
 * une commande structurée, ou en une erreur lisible par le commercial.
 *
 *   /devis <client> <quantité> <article…> <montant total>
 *   /client <nom…> <téléphone>
 *   /rdv <client> <quand> [objet…]
 *   /tache <texte…> [quand]
 *   /aide
 *
 * Un client de plusieurs mots s'écrit entre guillemets : /devis "Mme Bamba" 2 bazin 30000.
 * <quand> : aujourd'hui, demain, après-demain, un jour de la semaine, 28/11 ou
 * 28/11/2026, suivi ou non d'une heure (15h, 15h30, 15:30, « à 15h »).
 */

const COMMANDES = ['devis', 'client', 'rdv', 'tache', 'aide'];
// Raccourcis, plus faciles à retenir et à taper sur un téléphone.
const RACCOURCIS = { d: 'devis', c: 'client', r: 'rdv', t: 'tache', '?': 'aide' };

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const HEURE_PAR_DEFAUT = 9;

class ErreurSyntaxe extends Error {}

/** Découpe en mots, en gardant ensemble ce qui est entre guillemets droits ou typographiques. */
function decouper(texte) {
    const mots = [];
    const motif = /"([^"]*)"|«\s*([^»]*?)\s*»|“([^”]*)”|(\S+)/g;
    for (const m of texte.matchAll(motif)) {
        const mot = m[1] ?? m[2] ?? m[3] ?? m[4];
        if (mot !== undefined && mot !== '') mots.push(mot);
    }
    return mots;
}

/** 45000, 45.000, 45,000, 45k, 45000f, 45000fcfa → 45000 ; sinon null. */
function lireMontant(mot) {
    const m = /^(\d{1,3}(?:[.,]\d{3})+|\d+)(k)?(?:f|fcfa|cfa)?$/i.exec(mot);
    if (!m) return null;
    const base = Number(m[1].replace(/[.,]/g, ''));
    return m[2] ? base * 1000 : base;
}

function lireQuantite(mot) {
    return /^\d{1,4}$/.test(mot) ? Number(mot) : null;
}

/** 8 à 15 chiffres, indicatif « + » accepté, séparateurs ignorés. */
function lireTelephone(mot) {
    const chiffres = mot.replace(/[\s.\-()]/g, '');
    return /^\+?\d{8,15}$/.test(chiffres) ? chiffres : null;
}

/** « 15h », « 15h30 », « 15:30 » → { h, min } ; sinon null. */
function lireHeure(mot) {
    const m = /^([01]?\d|2[0-3])(?:h|:)([0-5]\d)?$/i.exec(mot) || /^([01]?\d|2[0-3])h$/i.exec(mot);
    if (!m) return null;
    return { h: Number(m[1]), min: m[2] ? Number(m[2]) : 0 };
}

/** Un mot de date → une date (minuit, heure locale) ; sinon null. */
function lireJour(mot, maintenant) {
    const base = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
    const plus = (n) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
    const bas = mot.toLowerCase().replace(/’/g, '\'');
    if (bas === 'aujourd\'hui' || bas === 'auj') return base;
    if (bas === 'demain') return plus(1);
    if (bas === 'après-demain' || bas === 'apres-demain') return plus(2);
    const jour = JOURS.indexOf(bas);
    if (jour >= 0) {
        // Toujours dans le futur : « lundi » dit un lundi, un lundi veut dire le prochain.
        const ecart = (jour - base.getDay() + 7) % 7 || 7;
        return plus(ecart);
    }
    const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(bas);
    if (m) {
        const j = Number(m[1]);
        const mois = Number(m[2]) - 1;
        let annee = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : base.getFullYear();
        let d = new Date(annee, mois, j);
        if (d.getMonth() !== mois || d.getDate() !== j) return null; // 31/02
        // Sans année, une date passée désigne l'an prochain.
        if (!m[3] && d < base) { annee += 1; d = new Date(annee, mois, j); }
        return d;
    }
    return null;
}

/**
 * Cherche une échéance au début de `mots` (rdv) ou à la fin (tâche).
 * @returns {{ date: Date, utilises: number } | null}
 */
function lireQuand(mots, maintenant, depuisLaFin) {
    const ordre = depuisLaFin ? [...mots].reverse() : mots;
    // Ordre naturel : <jour> [à] [heure]. Depuis la fin : [heure] [à] <jour>.
    let i = 0;
    let jour = null;
    let heure = null;
    if (!depuisLaFin) {
        jour = ordre[i] ? lireJour(ordre[i], maintenant) : null;
        if (!jour) return null;
        i++;
        if (ordre[i] && ordre[i].toLowerCase() === 'à') i++;
        heure = ordre[i] ? lireHeure(ordre[i]) : null;
        if (heure) i++;
        else if (ordre[i - 1] && ordre[i - 1].toLowerCase() === 'à') i--;
    } else {
        heure = ordre[i] ? lireHeure(ordre[i]) : null;
        if (heure) {
            i++;
            if (ordre[i] && ordre[i].toLowerCase() === 'à') i++;
        }
        jour = ordre[i] ? lireJour(ordre[i], maintenant) : null;
        if (jour) i++;
        else if (heure) {
            // Une heure seule : aujourd'hui, ou demain si elle est passée.
            jour = lireJour('aujourd\'hui', maintenant);
            const essai = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), heure.h, heure.min);
            if (essai <= maintenant) jour = lireJour('demain', maintenant);
            if (ordre[i - 1] && ordre[i - 1].toLowerCase() === 'à') i--;
        } else return null;
    }
    const h = heure ? heure.h : HEURE_PAR_DEFAUT;
    const min = heure ? heure.min : 0;
    return { date: new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), h, min), utilises: i };
}

function exiger(condition, message) {
    if (!condition) throw new ErreurSyntaxe(message);
}

const SEPARATEURS = new Set([';', '-', '–', '—', '+']);
const estSeparateur = (mot) => SEPARATEURS.has(mot);
// Un montant en FCFA : 100 ou plus, ou suffixé (45k, 500f). Un nombre plus
// petit dans un article (« 6 yards ») en fait partie.
const estMontant = (mot) => {
    const v = lireMontant(mot);
    return v !== null && (v >= 100 || /[kf]|cfa$/i.test(mot)) ? v : null;
};
// Une ligne commence par une quantité suivie d'un mot qui n'est pas un montant.
const debutDeLigne = (mots, i) => lireQuantite(mots[i] || '') !== null && i + 1 < mots.length
    && !estSeparateur(mots[i + 1]) && estMontant(mots[i + 1]) === null;

const EXEMPLE_DEVIS = 'Exemple : /devis Koné 15 pagnes wax 30000 - 4 robes 15000';

/**
 * Lignes d'un devis : <quantité> <article…> <montant de la ligne>, répétées.
 * Les séparateurs (- ; + retour à la ligne) sont facultatifs : l'aperçu de
 * WhatsApp remplace les retours à la ligne par des espaces. Une ligne se
 * termine sur un montant suivi de la fin, d'un séparateur ou d'une nouvelle
 * ligne. Retour d'essai du 28/11/2026 : « 15 pagnes wax 30000 - 4 robes 15000 »
 * donnait UN article « pagnes wax 30000 - 4 robes » à 15 000 FCFA, sans erreur.
 */
function lireLignes(mots) {
    const lignes = [];
    let i = 0;
    while (i < mots.length) {
        if (estSeparateur(mots[i])) { i++; continue; }
        const qte = lireQuantite(mots[i]);
        exiger(qte && qte > 0, `Quantité attendue au début de l'article ${lignes.length + 1}, trouvé « ${mots[i]} ». ${EXEMPLE_DEVIS}`);
        i++;
        const article = [];
        let montant = null;
        while (i < mots.length && !estSeparateur(mots[i])) {
            const v = estMontant(mots[i]);
            const fin = i + 1 >= mots.length || estSeparateur(mots[i + 1]) || debutDeLigne(mots, i + 1);
            if (v !== null && article.length && fin) { montant = v; i++; break; }
            article.push(mots[i]);
            i++;
        }
        exiger(article.length, `Article manquant après la quantité ${qte}. ${EXEMPLE_DEVIS}`);
        exiger(montant, `Montant introuvable pour « ${qte} ${article.join(' ')} » : terminez chaque article par son montant. ${EXEMPLE_DEVIS}`);
        // Un montant resté dans le nom de l'article : deux articles collés,
        // ou un montant mal placé. On refuse plutôt que de deviner.
        const suspect = article.find((m) => estMontant(m) !== null);
        exiger(!suspect, `« ${suspect} » ressemble à un montant au milieu de l'article « ${article.join(' ')} ». Séparez les articles par « - ». ${EXEMPLE_DEVIS}`);
        // Prix unitaire non arrondi : le total de la ligne reste le montant dicté.
        lignes.push({ description: article.join(' '), qty: qte, price: montant / qte });
    }
    return lignes;
}

const ANALYSEURS = {
    devis(mots) {
        exiger(mots.length >= 4, `Syntaxe : /devis <client> <quantité> <article> <montant>, articles répétés au besoin. ${EXEMPLE_DEVIS}`);
        // Le client s'arrête au premier début de ligne : « Mme Bamba 2 bazin 30000 ».
        let debut = 1;
        while (debut < mots.length && !debutDeLigne(mots, debut)) debut++;
        exiger(debut < mots.length, `Aucun article trouvé : il faut une quantité, un article et un montant. ${EXEMPLE_DEVIS}`);
        // Sans les séparateurs : « /devis kone⏎15 pagnes… » donne « kone ; 15 … ».
        const client = mots.slice(0, debut).filter((m) => !estSeparateur(m)).join(' ');
        exiger(client, `Client manquant avant le premier article. ${EXEMPLE_DEVIS}`);
        const lignes = lireLignes(mots.slice(debut));
        const total = lignes.reduce((s, l) => s + l.qty * l.price, 0);
        return { commande: 'devis', client, lignes, total: Math.round(total * 100) / 100 };
    },

    client(mots) {
        exiger(mots.length >= 2, 'Syntaxe : /client <nom> <téléphone>. Exemple : /client "Mme Bamba" 07 07 07 07 07');
        // Le numéro s'écrit souvent par groupes (07 07 07 07 07) : on rassemble
        // les derniers mots faits de chiffres, et on garde le PLUS LONG
        // regroupement valide (le plus court, 07 07 07 07, ferait du dernier
        // « 07 » restant une partie du nom).
        let telephone = null;
        let debut = mots.length;
        for (let i = mots.length - 1; i >= 1 && /^\+?[\d.\-()]+$/.test(mots[i]); i--) {
            const essai = lireTelephone(mots.slice(i).join(''));
            if (essai) { telephone = essai; debut = i; }
        }
        exiger(telephone, `Téléphone introuvable en fin de commande (8 à 15 chiffres) : « ${mots[mots.length - 1]} ».`);
        return { commande: 'client', nom: mots.slice(0, debut).join(' '), telephone };
    },

    rdv(mots, maintenant) {
        exiger(mots.length >= 2, 'Syntaxe : /rdv <client> <quand> [objet]. Exemple : /rdv Koné jeudi 15h livraison');
        const [client, ...reste] = mots;
        const quand = lireQuand(reste, maintenant, false);
        exiger(quand, `Date introuvable après le client : « ${reste[0]} ». Essayez demain, jeudi, 28/11, suivi d'une heure (15h).`);
        return {
            commande: 'rdv',
            client,
            echeance: quand.date.toISOString(),
            objet: reste.slice(quand.utilises).join(' ') || null,
        };
    },

    tache(mots, maintenant) {
        exiger(mots.length >= 1, 'Syntaxe : /tache <texte> [quand]. Exemple : /tache appeler le fournisseur demain 10h');
        const quand = lireQuand(mots, maintenant, true);
        const texte = (quand ? mots.slice(0, mots.length - quand.utilises) : mots).join(' ');
        exiger(texte, 'Texte de la tâche manquant.');
        return { commande: 'tache', texte, echeance: quand ? quand.date.toISOString() : null };
    },

    aide() {
        return { commande: 'aide' };
    },
};

/**
 * @param {string} texte le message, commençant par « / »
 * @param {Date} [maintenant]
 * @returns {{ ok: true, commande: string, [k: string]: any } | { ok: false, erreur: string }}
 */
function analyser(texte, maintenant = new Date()) {
    const brut = String(texte || '').trim();
    const m = /^\/(\?|[a-zà-ÿ]+)(?![a-zà-ÿ])\s*([\s\S]*)$/i.exec(brut);
    if (!m) return { ok: false, erreur: 'Une commande commence par « / », par exemple /devis ou /aide.' };
    const tape = m[1].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const nom = RACCOURCIS[tape] || tape;
    if (!COMMANDES.includes(nom)) {
        return { ok: false, erreur: `Commande inconnue : /${m[1]}. Commandes : ${COMMANDES.map((c) => '/' + c).join(', ')}.` };
    }
    // Devis : retours à la ligne, « ; » et « + » isolés deviennent des
    // séparateurs d'articles (un « + » suivi d'un chiffre reste un indicatif).
    const args = nom === 'devis' ? m[2].replace(/\r?\n|;|\+(?!\d)/g, ' ; ') : m[2];
    try {
        return { ok: true, ...ANALYSEURS[nom](decouper(args), maintenant) };
    } catch (e) {
        if (e instanceof ErreurSyntaxe) return { ok: false, commande: nom, erreur: e.message };
        throw e;
    }
}

/**
 * Une commande OUVRE le message. Un « / » plus loin (une URL, ou l'antisèche
 * une fois collée dans la conversation, avec ses « (ou /d) ») ne déclenche rien.
 */
function extraireCommande(texte) {
    const m = /^\s*(\/(?:\?|[a-zà-ÿ]+)(?![a-zà-ÿ])[\s\S]*)$/i.exec(String(texte || ''));
    return m ? m[1].trim() : null;
}

/**
 * Horodatage de `data-pre-plain-text`, en heure locale.
 * Mesuré le 28/11/2026 (interface française) : « [21:48, 28/11/2026] Nom : ».
 * Lu, non mesuré : en anglais américain, « [9:48 PM, 11/28/2026] ». Avec
 * AM/PM, le mois vient en premier ; sinon le jour, sauf si le premier nombre
 * dépasse 12. Rend null si le texte n'a pas cette forme.
 */
function lireHorodatage(prePlainText) {
    const m = /^\s*\[(\d{1,2}):(\d{2})(?:\s*([AaPp])\.?\s*[Mm]\.?)?,\s*(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\]/.exec(String(prePlainText || ''));
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2]);
    if (m[3]) {
        if (h > 12) return null;
        h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
    }
    const a = Number(m[4]);
    const b = Number(m[5]);
    let jour;
    let mois;
    if (m[3] && a <= 12) { mois = a; jour = b; } else { jour = a; mois = b; }
    if (jour > 31 || mois > 12) { [jour, mois] = [mois, jour]; }
    const annee = m[6].length === 2 ? 2000 + Number(m[6]) : Number(m[6]);
    const d = new Date(annee, mois - 1, jour, h, min);
    if (d.getDate() !== jour || d.getMonth() !== mois - 1 || h > 23 || min > 59) return null;
    return d;
}

module.exports = { analyser, extraireCommande, lireHorodatage, COMMANDES, RACCOURCIS };
