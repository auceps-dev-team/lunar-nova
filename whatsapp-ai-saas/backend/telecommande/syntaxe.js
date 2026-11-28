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

const ANALYSEURS = {
    devis(mots) {
        exiger(mots.length >= 4, 'Syntaxe : /devis <client> <quantité> <article> <montant total>. Exemple : /devis Koné 3 pagnes wax 45000');
        const [client, motQuantite, ...reste] = mots;
        const quantite = lireQuantite(motQuantite);
        exiger(quantite && quantite > 0, `Quantité introuvable après le client : « ${motQuantite} » n'est pas un nombre entier.`);
        const montant = lireMontant(reste[reste.length - 1]);
        exiger(montant && montant > 0, `Montant total introuvable en fin de commande : « ${reste[reste.length - 1]} ».`);
        const article = reste.slice(0, -1).join(' ');
        exiger(article, 'Article manquant entre la quantité et le montant.');
        return {
            commande: 'devis',
            client,
            // Prix unitaire non arrondi : le total du devis reste le montant dicté.
            ligne: { description: article, qty: quantite, price: montant / quantite },
            total: montant,
        };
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
    try {
        return { ok: true, ...ANALYSEURS[nom](decouper(m[2]), maintenant) };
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

module.exports = { analyser, extraireCommande, COMMANDES, RACCOURCIS };
