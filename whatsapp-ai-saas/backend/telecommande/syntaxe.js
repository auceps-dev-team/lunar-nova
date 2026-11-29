/**
 * Télécommande de poche (arsenal 01) : analyse des commandes écrites dans la
 * conversation WhatsApp avec soi-même.
 *
 * Module pur : aucune dépendance, aucune écriture. Il transforme un texte en
 * une commande structurée, ou en une erreur lisible par le commercial.
 *
 *   /devis <client> <quantité> <article…> <montant>, articles répétés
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

/**
 * Mot comparable : minuscules, sans accents, apostrophe droite, sans la
 * ponctuation finale (« 30000, » → « 30000 », « À » → « a »). Sert aux
 * comparaisons seulement : les noms d'articles gardent leur graphie.
 */
const normaliser = (mot) => String(mot ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/’/g, '\'').replace(/[,;:!?)]+$/, '').replace(/(\d)\.$/, '$1');

// Quantités en lettres : « un site », « deux robes ».
const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15, vingt: 20 };

function lireQuantite(mot) {
    if (/^\d{1,4}$/.test(mot)) return Number(mot);
    return NOMBRES[normaliser(mot)] ?? null;
}

/*
 * Montants, tels que les écrivent les commerçants en FCFA (retour d'essai du
 * 28/11/2026 : « 1M500 » et « 1.500.000 CFA » étaient refusés) :
 *   30000 · 30.000 · 30,000 · 30 000 · 30k · 30 mille · 2k5 (2 500)
 *   1M500 · 1m5 · 1,5M · 1.5 M · 1 million · 1 million 500 mille
 *   suivis ou non de la devise : F, FCFA, F CFA, francs, XOF.
 * En mot séparé, seul « M » majuscule vaut million : « 2 m de tissu » est une longueur.
 */
const MULTIPLICATEURS = { k: 1e3, mille: 1e3, m: 1e6, million: 1e6, millions: 1e6 };
const DEVISES = new Set(['f', 'fr', 'frs', 'fcfa', 'cfa', 'xof', 'franc', 'francs', '₣', 'f.cfa']);
// Prix à l'unité, après le montant : « 2000 l'unité », « 2000 la pièce », « 2000 chacun ».
const UNITAIRE_APRES = [['l\'unite'], ['l\'un'], ['l\'une'], ['la', 'piece'], ['par', 'piece'], ['par', 'unite'],
    ['piece'], ['chacun'], ['chacune'], ['/u'], ['pu'], ['p.u'], ['p.u.'], ['unitaire']];
// … ou avant : « 15 pagnes à 2000 » (« a » sans accent, au clavier du
// téléphone), « 15 pagnes x 2000 », « PU 2000 ».
const UNITAIRE_AVANT = [['a'], ['x'], ['×'], ['*'], ['pu'], ['p.u'], ['p.u.'], ['prix', 'unitaire']];
// Mots entre l'article et son montant, retirés du nom de l'article :
// « 1 site e-commerce de 1M500 » donne l'article « site e-commerce ».
const LIAISONS = new Set(['de', 'du', 'd\'', 'pour', 'au', 'aux', 'prix', 'total', 'soit', 'montant', '=', '@', '']);
const FORMATS = 'Montants acceptés : 30000, 30 000, 30.000, 30k, 1M500, 1,5M, avec ou sans FCFA.';

const RE_MONTANT = /^(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(k|m|mille|millions?)?(\d*)(f\.cfa|fcfa|cfa|xof|frs|fr|francs?|f|₣)?(\/(?:u|unite|piece|pce|pc))?$/;

/** Un mot : « 1M500 », « 30.000f », « 2000/u »… → { valeur, … } ; sinon null. */
function jeton(mot) {
    const m = RE_MONTANT.exec(normaliser(mot));
    if (!m) return null;
    const [, n, mult, decimales, devise, parUnite] = m;
    let valeur;
    if (mult) {
        // Avec un multiplicateur, la virgule ou le point est décimal : 1,5M.
        // « 1M500 » se lit 1,500 M ; seuls k et m prennent des chiffres après.
        if (decimales && (!/^[km]$/.test(mult) || /\D/.test(n))) return null;
        if ((n.match(/\D/g) || []).length > 1) return null;
        valeur = (decimales ? Number(`${n}.${decimales}`) : Number(n.replace(',', '.'))) * MULTIPLICATEURS[mult];
    } else {
        if (decimales) return null;
        valeur = /^\d{1,3}(?:[.,]\d{3})+$/.test(n) ? Number(n.replace(/[.,]/g, '')) : Number(n.replace(',', '.'));
    }
    if (!Number.isFinite(valeur)) return null;
    return { valeur, explicite: Boolean(mult || devise || parUnite), unitaire: Boolean(parUnite) };
}

/** Longueur de la plus longue expression de `phrases` qui commence à mots[i], ou 0. */
function phraseA(mots, i, phrases) {
    let long = 0;
    for (const p of phrases) {
        if (p.length > long && p.every((w, k) => normaliser(mots[i + k]) === w)) long = p.length;
    }
    return long;
}

/** Longueur de la plus longue expression de `phrases` qui termine `mots`, ou 0. */
const phraseEnFin = (mots, phrases) => phrases.reduce((long, p) => (p.length > long && p.length <= mots.length
    && phraseA(mots, mots.length - p.length, [p]) ? p.length : long), 0);

/** Nombre entier sans suffixe, milliers éventuellement séparés par des espaces : « 500 000 ». */
function lireEntier(mots, i) {
    if (!/^\d{1,3}$/.test(mots[i] || '')) return /^\d+$/.test(mots[i] || '') ? { valeur: Number(mots[i]), fin: i + 1 } : null;
    let brut = mots[i];
    let j = i + 1;
    while (/^\d{3}$/.test(mots[j] || '')) brut += mots[j++];
    return { valeur: Number(brut), fin: j };
}

/**
 * Montant qui commence à mots[i], sur un ou plusieurs mots.
 * @returns {{ valeur: number, fin: number, explicite: boolean, unitaire: boolean } | null}
 *   `fin` : indice du premier mot après le montant ; `explicite` : écrit
 *   comme un montant (suffixe, devise, milliers séparés), quelle que soit sa valeur.
 */
function lireMontant(mots, i) {
    if (i >= mots.length) return null;
    let j = i + 1;
    let p;
    const enLettres = NOMBRES[normaliser(mots[i])];
    if (enLettres && /^(mille|millions?)$/.test(normaliser(mots[i + 1]))) {
        p = { valeur: enLettres, explicite: false, unitaire: false }; // « deux mille », « un million »
    } else {
        // Milliers séparés par des espaces : « 30 000 », « 1 500 000 F ».
        let brut = normaliser(mots[i]);
        if (/^\d{1,3}$/.test(brut)) {
            while (j < mots.length && /^\d{3}(?!\d)/.test(normaliser(mots[j])) && jeton(brut + normaliser(mots[j]))) {
                const groupe = normaliser(mots[j]);
                brut += groupe;
                j++;
                if (!/^\d{3}$/.test(groupe)) break; // groupe suffixé (« 000f ») : fin du nombre
            }
        }
        p = jeton(brut);
        if (!p) return null;
    }
    let { valeur, unitaire } = p;
    let explicite = p.explicite || j > i + 1;
    // Multiplicateur en mot séparé : « 30 mille », « 1,5 M », « 1 million ».
    const motMult = mots[j] === 'M' ? 'm' : normaliser(mots[j]);
    if (!p.explicite && motMult !== undefined && ['k', 'm', 'mille', 'million', 'millions'].includes(motMult)
        && (motMult !== 'm' || mots[j] === 'M')) {
        valeur *= MULTIPLICATEURS[motMult];
        j++;
        explicite = true;
        // « 1 million 500 mille », « 1 million 500 000 ». Un « 500 » seul est
        // ambigu : il reste hors du montant, et l'article est alors refusé.
        const reste = MULTIPLICATEURS[motMult] === 1e6 ? lireEntier(mots, j) : null;
        if (reste && normaliser(mots[reste.fin]) === 'mille' && reste.valeur < 1000) {
            valeur += reste.valeur * 1000;
            j = reste.fin + 1;
        } else if (reste && reste.valeur >= 1000 && reste.valeur < 1e6) {
            valeur += reste.valeur;
            j = reste.fin;
        }
    }
    // Devise écrite : « F », « FCFA », « F CFA », « francs CFA ».
    for (let k = 0; k < 2 && DEVISES.has(normaliser(mots[j])); k++) { j++; explicite = true; }
    if (valeur >= 100 || explicite) {
        const u = phraseA(mots, j, UNITAIRE_APRES);
        if (u) { j += u; unitaire = true; explicite = true; }
    }
    return { valeur: Math.round(valeur * 100) / 100, fin: j, explicite, unitaire };
}

/** Un montant en FCFA : 100 ou plus, ou écrit comme un montant (45k, 500 F). « 6 yards » n'en est pas un. */
function estMontant(mots, i) {
    const s = lireMontant(mots, i);
    return s && (s.valeur >= 100 || s.explicite) ? s : null;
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

/**
 * Une ligne commence par une quantité (en chiffres, ou « un », « deux »…)
 * suivie d'un mot qui n'est ni un séparateur ni un montant. « 30 000 »,
 * « 30 mille », « 1 million » et « 15000 F » sont des montants, pas des
 * quantités ; « Groupe Un 1 site » : un nombre en lettres suivi d'un chiffre
 * fait partie du nom.
 */
function debutDeLigne(mots, i) {
    const mot = mots[i];
    if (mot === undefined || i + 1 >= mots.length || lireQuantite(mot) === null) return false;
    const suivant = mots[i + 1];
    if (estSeparateur(suivant) || estMontant(mots, i + 1)) return false;
    const s = lireMontant(mots, i);
    if (s && s.fin > i + 1) return false;
    if (!/^\d/.test(mot) && /^\d/.test(suivant)) return false;
    return true;
}

const EXEMPLE_DEVIS = 'Exemple : /devis Koné 15 pagnes wax 30000 - 4 robes 15000';

/**
 * Lignes d'un devis : <quantité> <article…> <montant>, répétées.
 * Les séparateurs (- ; + retour à la ligne) sont facultatifs : l'aperçu de
 * WhatsApp remplace les retours à la ligne par des espaces. Une ligne se
 * termine sur un montant suivi de la fin, d'un séparateur ou d'une nouvelle
 * ligne. Retour d'essai du 28/11/2026 : « 15 pagnes wax 30000 - 4 robes 15000 »
 * donnait UN article « pagnes wax 30000 - 4 robes » à 15 000 FCFA, sans erreur.
 *
 * Le montant est le total de la ligne, sauf s'il est dit à l'unité :
 * « 15 pagnes à 2000 », « 15 pagnes 2000 l'unité », « 15 pagnes x 2000 ».
 */
function lireLignes(mots) {
    const lignes = [];
    let i = 0;
    while (i < mots.length) {
        if (estSeparateur(mots[i])) { i++; continue; }
        const qte = lireQuantite(mots[i]);
        exiger(qte && qte > 0, `Quantité attendue au début de l'article ${lignes.length + 1}, trouvé « ${mots[i]} ». ${EXEMPLE_DEVIS}`);
        i++;
        let article = [];
        let montant = null;
        while (i < mots.length && !estSeparateur(mots[i])) {
            const s = article.length ? estMontant(mots, i) : null;
            if (s && (s.fin >= mots.length || estSeparateur(mots[s.fin]) || debutDeLigne(mots, s.fin))) {
                montant = s;
                i = s.fin;
                break;
            }
            article.push(mots[i]);
            i++;
        }
        exiger(article.length, `Article manquant après la quantité ${qte}. ${EXEMPLE_DEVIS}`);
        exiger(montant, `Montant introuvable pour « ${qte} ${article.join(' ')} » : terminez chaque article par son montant. ${FORMATS} ${EXEMPLE_DEVIS}`);
        // Mots entre l'article et son montant : « de », « au prix de » sont
        // retirés ; « à », « x », « PU » disent un prix à l'unité.
        let unitaire = montant.unitaire;
        for (;;) {
            const u = phraseEnFin(article, UNITAIRE_AVANT);
            if (u && article.length > u) { article = article.slice(0, -u); unitaire = true; continue; }
            if (article.length > 1 && LIAISONS.has(normaliser(article[article.length - 1]))) { article = article.slice(0, -1); continue; }
            break;
        }
        // Un montant resté dans le nom de l'article : deux articles collés,
        // ou un montant mal placé. On refuse plutôt que de deviner.
        for (let k = 0; k < article.length; k++) {
            const s = estMontant(article, k);
            exiger(!s, `« ${article.slice(k, s ? s.fin : k + 1).join(' ')} » ressemble à un montant au milieu de l'article « ${article.join(' ')} ». Séparez les articles par « - », ou mettez le nom de l'article entre guillemets. ${EXEMPLE_DEVIS}`);
        }
        const totalLigne = unitaire ? montant.valeur * qte : montant.valeur;
        // Prix unitaire non arrondi : le total de la ligne reste le montant dicté.
        lignes.push({ description: article.join(' '), qty: qte, price: totalLigne / qte });
    }
    return lignes;
}

// Mots qui précèdent parfois le client : « /devis pour Koné … ».
const AVANT_CLIENT = new Set(['pour', 'a', 'chez', 'client']);

const ANALYSEURS = {
    devis(mots) {
        exiger(mots.length >= 4, `Syntaxe : /devis <client> <quantité> <article> <montant>, articles répétés au besoin. ${EXEMPLE_DEVIS}`);
        // Le client s'arrête au premier début de ligne : « Mme Bamba 2 bazin 30000 ».
        let debut = 1;
        while (debut < mots.length && !debutDeLigne(mots, debut)) debut++;
        // Un nombre en lettres peut appartenir au nom (« Les Deux Frères 3 sacs
        // 15000 ») : si une quantité en chiffres suit sans montant entre les
        // deux, c'est elle qui ouvre le premier article.
        if (debut < mots.length && !/^\d/.test(mots[debut])) {
            let k = debut + 1;
            while (k < mots.length && !estMontant(mots, k) && !(/^\d/.test(mots[k]) && debutDeLigne(mots, k))) k++;
            if (k < mots.length && !estMontant(mots, k)) debut = k;
        }
        exiger(debut < mots.length, `Aucun article trouvé : il faut une quantité, un article et un montant. ${EXEMPLE_DEVIS}`);
        // Sans les séparateurs : « /devis kone⏎15 pagnes… » donne « kone ; 15 … ».
        const nom = mots.slice(0, debut).filter((m) => !estSeparateur(m));
        while (nom.length > 1 && AVANT_CLIENT.has(normaliser(nom[0]))) nom.shift();
        const client = nom.join(' ');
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
        const avant = quand ? mots.slice(0, mots.length - quand.utilises) : [...mots];
        // « préparer mon message pour demain » : « pour » annonçait la date.
        while (quand && avant.length > 1 && ['pour', 'a', 'le', 'au', 'd\'ici'].includes(normaliser(avant[avant.length - 1]))) avant.pop();
        const texte = avant.join(' ');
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
        const suggestion = suggerer(tape, m[1], m[2], maintenant);
        return { ok: false, erreur: `Commande inconnue : /${m[1]}. ${suggestion || `Commandes : ${COMMANDES.map((c) => '/' + c).join(', ')}.`}` };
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

/** Nombre de modifications d'une lettre pour passer de a à b (Levenshtein). */
function distance(a, b) {
    let precedente = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const ligne = [i];
        for (let j = 1; j <= b.length; j++) {
            ligne[j] = Math.min(precedente[j] + 1, ligne[j - 1] + 1, precedente[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        precedente = ligne;
    }
    return precedente[b.length];
}

/**
 * Commande inconnue : la plus proche (« /dvis » → /devis), ou le « d »
 * oublié. Essai réel du 29/11/2026 : « /Elamp groupe 1 site e-commerce 1M »
 * était refusé sans piste ; il se lit comme un devis.
 */
function suggerer(tape, ecrit, reste, maintenant) {
    if (tape.length >= 3) {
        const proche = COMMANDES.find((c) => distance(tape, c) <= 2);
        if (proche) return `Vouliez-vous écrire /${proche} ?`;
    }
    const devis = `/d ${ecrit} ${reste}`.trim();
    if (analyser(devis, maintenant).ok) return `Vouliez-vous écrire « ${devis} » ?`;
    return null;
}

// Un mot qui ouvre une commande : /devis, /d, /tâche, /? …
function estJetonCommande(mot) {
    const m = /^\/(\?|[a-zà-ÿ]+)$/i.exec(mot || '');
    if (!m) return false;
    const tape = m[1].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return COMMANDES.includes(RACCOURCIS[tape] || tape);
}

const nomDeCommande = (texte) => {
    const tape = String(texte).slice(1).split(/\s/)[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return RACCOURCIS[tape] || tape;
};

// Une ligne qui continue un devis : elle commence par une quantité ou un
// séparateur (« 4 robes 15000 », « - 4 robes 15000 »).
const continueUnDevis = (ligne) => {
    const premier = ligne.split(/\s+/)[0];
    return /^\d/.test(premier) || lireQuantite(premier) !== null || estSeparateur(premier);
};

const MAX_COMMANDES = 20;

/**
 * Un message, une ou plusieurs commandes. Essai réel du 29/11/2026 : un
 * « /d … » suivi d'un « /t … », ou un devis par client, dans le même message,
 * échouaient en un seul devis refusé.
 *   - Une commande commence une ligne, ou suit un espace (« … 75k /d Jelotia … » :
 *     un message aplati garde ses commandes).
 *   - Après /d, une ligne qui ne commence pas par une quantité est un autre
 *     client : « Jelotia 1 site e-commerce 1M500 » devient « /d Jelotia … ».
 *   - Toute autre ligne continue la commande en cours (un article, la fin d'une tâche).
 * @param {string} texte le message, commençant par une commande
 * @returns {string[]} au plus 20 commandes ; [] si le message n'en ouvre aucune
 */
function decouperMessage(texte) {
    const commandes = [];
    for (const brute of String(texte || '').split(/\r?\n/)) {
        const ligne = brute.trim();
        if (!ligne) continue;
        // Morceaux de la ligne, coupés devant chaque mot de commande. En début
        // de ligne, tout « /mot » ouvre une commande, même mal tapée : elle
        // sera refusée avec une suggestion, au lieu de devenir un client
        // « /Elamp ». Plus loin, seule une commande connue coupe (« 2000 /u »).
        const mots = ligne.split(/\s+/);
        const morceaux = [];
        mots.forEach((mot, k) => {
            const ouvre = k === 0 ? /^\/(\?|[a-zà-ÿ]+)$/i.test(mot) : estJetonCommande(mot);
            if (ouvre || !morceaux.length) morceaux.push({ ouvre, mots: [mot] });
            else morceaux[morceaux.length - 1].mots.push(mot);
        });
        for (const morceau of morceaux) {
            const texteMorceau = morceau.mots.join(' ');
            if (morceau.ouvre) {
                commandes.push(texteMorceau);
            } else if (commandes.length) {
                const courante = commandes[commandes.length - 1];
                if (nomDeCommande(courante) === 'devis' && !continueUnDevis(texteMorceau)) commandes.push(`/d ${texteMorceau}`);
                else commandes[commandes.length - 1] = `${courante}\n${texteMorceau}`;
            }
            // Texte avant la première commande : ignoré (la commande ouvre le message).
        }
    }
    return commandes.slice(0, MAX_COMMANDES);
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

module.exports = { analyser, decouperMessage, extraireCommande, lireHorodatage, COMMANDES, RACCOURCIS };
