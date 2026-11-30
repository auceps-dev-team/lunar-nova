// Télécommande de poche (arsenal 01) : analyse des commandes. Module pur.
import { describe, it, expect } from 'vitest';

const { analyser, extraireCommande } = require('../telecommande/syntaxe');

// Samedi 28/11/2026, 14 h (heure locale).
const MAINTENANT = new Date(2026, 10, 28, 14, 0);
const local = (iso) => {
    const d = new Date(iso);
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

describe('télécommande — /devis', () => {
    it('un article : client, quantité, article de plusieurs mots, montant → prix unitaire', () => {
        const r = analyser('/devis Koné 3 pagnes wax 45000', MAINTENANT);
        expect(r).toEqual({ ok: true, commande: 'devis', client: 'Koné', lignes: [{ description: 'pagnes wax', qty: 3, price: 15000 }], total: 45000 });
    });

    // Essai réel du 28/11/2026 : ce texte donnait UN article « pagnes wax 30000 - 4 robes » à 15 000 FCFA.
    const DEUX_ARTICLES = [
        { description: 'pagnes wax', qty: 15, price: 2000 },
        { description: 'robes', qty: 4, price: 3750 },
    ];

    it('plusieurs articles séparés par « - », « ; », « + » ou un retour à la ligne', () => {
        for (const texte of [
            '/devis kone 15 pagnes wax 30000 - 4 robes 15000',
            '/devis kone 15 pagnes wax 30000; 4 robes 15000',
            '/devis kone 15 pagnes wax 30000 + 4 robes 15000',
            '/devis kone\n15 pagnes wax 30000\n4 robes 15000',
        ]) {
            expect(analyser(texte, MAINTENANT), texte).toEqual({ ok: true, commande: 'devis', client: 'kone', lignes: DEUX_ARTICLES, total: 45000 });
        }
    });

    it('plusieurs articles sans séparateur, comme dans l\'aperçu de la liste (retours à la ligne aplatis)', () => {
        expect(analyser('/devis kone 15 pagnes wax 30000 4 robes 15000', MAINTENANT)).toMatchObject({ lignes: DEUX_ARTICLES, total: 45000 });
    });

    it('client de plusieurs mots sans guillemets, petit nombre dans un article, montants 30.000, 45k ou 45000fcfa', () => {
        expect(analyser('/devis Mme Bamba 2 bazin riche 30.000', MAINTENANT)).toMatchObject({ client: 'Mme Bamba', lignes: [{ description: 'bazin riche', qty: 2, price: 15000 }] });
        expect(analyser('/devis "Mme Bamba" 2 bazin 30000', MAINTENANT)).toMatchObject({ client: 'Mme Bamba' });
        expect(analyser('/devis Koné 3 pagnes 6 yards 45000', MAINTENANT)).toMatchObject({ lignes: [{ description: 'pagnes 6 yards', qty: 3, price: 15000 }] });
        expect(analyser('/devis Koné 1 pagne 45k', MAINTENANT)).toMatchObject({ total: 45000 });
        expect(analyser('/devis Koné 1 pagne 45000fcfa', MAINTENANT)).toMatchObject({ total: 45000 });
    });

    it('erreurs lisibles plutôt qu\'un devis deviné', () => {
        expect(analyser('/devis Koné belles pagnes 45000', MAINTENANT)).toMatchObject({ ok: false, commande: 'devis', erreur: expect.stringContaining('Aucun article') });
        expect(analyser('/devis Koné 3 pagnes wax', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Montant introuvable') });
        expect(analyser('/devis Koné 3 45000', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Syntaxe') });
        // Un montant au milieu d'un article : refusé, avec l'exemple.
        expect(analyser('/devis Koné 3 pagnes 30000 rouges 45000', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('ressemble à un montant') });
        // Deuxième article sans montant.
        expect(analyser('/devis Koné 3 pagnes 45000 - 2 robes', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Montant introuvable pour « 2 robes »') });
    });
});

describe('télécommande — montants comme on les écrit (essai réel du 28/11/2026)', () => {
    const SITE = { ok: true, commande: 'devis', client: 'Belione groupe', lignes: [{ description: 'site e-commerce', qty: 1, price: 1500000 }], total: 1500000 };

    it.each([
        '/d Belione groupe un site e-commerce de 1M500',
        '/d Belione groupe 1 site e-commerce de 1M500',
        '/d Belione groupe 1 site e-commerce de 1.500.000 CFA',
        '/d Belione groupe 1 site e-commerce de 1.500.000',
    ])('« %s » : un site e-commerce à 1 500 000', (texte) => {
        expect(analyser(texte, MAINTENANT)).toEqual(SITE);
    });

    it.each([
        ['30000', 30000], ['30.000', 30000], ['30,000', 30000], ['30 000', 30000], ['30000,', 30000],
        ['30k', 30000], ['30K', 30000], ['30 k', 30000], ['30 mille', 30000], ['2k5', 2500], ['deux mille', 2000],
        ['30000f', 30000], ['30000F', 30000], ['30000 F', 30000], ['30 000 F', 30000], ['30000 FCFA', 30000],
        ['30000 F CFA', 30000], ['30000 francs CFA', 30000], ['30000 XOF', 30000], ['30000fcfa', 30000],
        ['1M500', 1500000], ['1m5', 1500000], ['1M250', 1250000], ['1,5M', 1500000], ['1.5 M', 1500000],
        ['1 million', 1000000], ['1 million 500 mille', 1500000], ['1 million 500 000', 1500000],
        ['1 500 000', 1500000], ['1 500 000 FCFA', 1500000],
    ])('montant « %s » → %d', (montant, attendu) => {
        expect(analyser(`/d Koné 1 site ${montant}`, MAINTENANT)).toMatchObject({ ok: true, client: 'Koné', total: attendu, lignes: [{ description: 'site', qty: 1 }] });
    });

    it.each([
        '/d Koné 15 pagnes à 2000', '/d Koné 15 pagnes a 2000', '/d Koné 15 pagnes x 2000', '/d Koné 15 pagnes PU 2000',
        '/d Koné 15 pagnes 2000 l\'unité', '/d Koné 15 pagnes 2000 l’unité', '/d Koné 15 pagnes 2000 la pièce',
        '/d Koné 15 pagnes 2000 chacun', '/d Koné 15 pagnes 2000/u',
    ])('prix à l\'unité : « %s » → 15 × 2 000 = 30 000', (texte) => {
        expect(analyser(texte, MAINTENANT)).toEqual({ ok: true, commande: 'devis', client: 'Koné', lignes: [{ description: 'pagnes', qty: 15, price: 2000 }], total: 30000 });
    });

    it('sans « à » ni « l\'unité », le montant reste le total de l\'article ; les deux se mélangent', () => {
        expect(analyser('/d Koné 15 pagnes 30000', MAINTENANT)).toMatchObject({ lignes: [{ qty: 15, price: 2000 }], total: 30000 });
        expect(analyser('/d Koné 15 pagnes de 30000', MAINTENANT)).toMatchObject({ lignes: [{ description: 'pagnes', price: 2000 }], total: 30000 });
        expect(analyser('/d Koné 15 pagnes au prix de 30000', MAINTENANT)).toMatchObject({ lignes: [{ description: 'pagnes', price: 2000 }], total: 30000 });
        expect(analyser('/d Koné 15 pagnes à 2000 - 4 robes 15000', MAINTENANT)).toMatchObject({ total: 45000, lignes: [{ price: 2000 }, { price: 3750 }] });
    });

    it('client et premier article : nombres en lettres, mots devant le nom, « m » de longueur', () => {
        expect(analyser('/devis Koné trois pagnes 45000', MAINTENANT)).toMatchObject({ ok: true, client: 'Koné', lignes: [{ description: 'pagnes', qty: 3, price: 15000 }] });
        expect(analyser('/d Les Deux Frères 3 sacs 15000', MAINTENANT)).toMatchObject({ client: 'Les Deux Frères', lignes: [{ description: 'sacs', qty: 3 }] });
        expect(analyser('/d Koné un sac 5000 2 robes 10000', MAINTENANT)).toMatchObject({ client: 'Koné', total: 15000, lignes: [{ description: 'sac', qty: 1 }, { description: 'robes', qty: 2 }] });
        expect(analyser('/d Groupe Un 1 site 5000', MAINTENANT)).toMatchObject({ client: 'Groupe Un', lignes: [{ description: 'site', qty: 1 }] });
        expect(analyser('/d pour Koné 2 robes 5000', MAINTENANT)).toMatchObject({ client: 'Koné' });
        expect(analyser('/d Koné 2 m de tissu 5000', MAINTENANT)).toMatchObject({ lignes: [{ description: 'm de tissu', qty: 2 }], total: 5000 });
    });

    it('ambigu : refusé avec une explication, jamais deviné', () => {
        // « 1 million 500 » : 1 000 500 ou 1 500 000 ?
        expect(analyser('/d Koné 1 site 1 million 500', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('« 1 million » ressemble à un montant') });
        // « 4K » dans le nom de l'article : les guillemets le protègent.
        expect(analyser('/d Koné 1 TV 4K 300000', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('guillemets') });
        expect(analyser('/d Koné 1 "TV 4K" 300000', MAINTENANT)).toMatchObject({ ok: true, lignes: [{ description: 'TV 4K', price: 300000 }] });
        // Montant introuvable : l'erreur rappelle les formats acceptés.
        expect(analyser('/d Koné 1 site e-commerce', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('1M500') });
    });
});

describe('télécommande — /client', () => {
    it('nom de plusieurs mots, téléphone en dernier, écrit d\'un bloc ou par groupes', () => {
        expect(analyser('/client Mme Bamba 07 07 07 07 07', MAINTENANT)).toEqual({ ok: true, commande: 'client', nom: 'Mme Bamba', telephone: '0707070707' });
        expect(analyser('/client Mme Bamba 07.07.07.07.07', MAINTENANT)).toEqual({ ok: true, commande: 'client', nom: 'Mme Bamba', telephone: '0707070707' });
        expect(analyser('/client Koné +2250707070707', MAINTENANT)).toMatchObject({ nom: 'Koné', telephone: '+2250707070707' });
        expect(analyser('/client Koné 0707', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Téléphone') });
    });
});

describe('télécommande — /rdv et /tache', () => {
    it('/rdv : jour de la semaine suivant, heure, objet', () => {
        const r = analyser('/rdv Koné jeudi 15h livraison des pagnes', MAINTENANT);
        expect(r).toMatchObject({ ok: true, commande: 'rdv', client: 'Koné', objet: 'livraison des pagnes' });
        expect(local(r.echeance)).toBe('3/12/2026 15:00');
    });

    it('/rdv : « samedi » un samedi désigne la semaine suivante ; « à 9h30 » ; date sans année passée → an prochain', () => {
        expect(local(analyser('/rdv Koné samedi', MAINTENANT).echeance)).toBe('5/12/2026 9:00');
        expect(local(analyser('/rdv Koné demain à 9h30', MAINTENANT).echeance)).toBe('29/11/2026 9:30');
        expect(local(analyser('/rdv Koné 15/01 10:15', MAINTENANT).echeance)).toBe('15/1/2027 10:15');
        expect(local(analyser('/rdv Koné 30/11/2026', MAINTENANT).echeance)).toBe('30/11/2026 9:00');
    });

    it('/rdv : date impossible ou absente → erreur', () => {
        expect(analyser('/rdv Koné 31/02 10h', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Date') });
        expect(analyser('/rdv Koné livraison', MAINTENANT)).toMatchObject({ ok: false });
    });

    it('/tache : échéance lue en fin de texte, heure seule passée → demain', () => {
        const r = analyser('/tache appeler le fournisseur demain 10h', MAINTENANT);
        expect(r).toMatchObject({ ok: true, commande: 'tache', texte: 'appeler le fournisseur demain 10h' });
        expect(local(r.echeance)).toBe('29/11/2026 10:00');
        expect(local(analyser('/tache relancer Awa à 11h', MAINTENANT).echeance)).toBe('29/11/2026 11:00');
        expect(local(analyser('/tache relancer Awa 18h', MAINTENANT).echeance)).toBe('28/11/2026 18:00');
        expect(analyser('/tache ranger le stock', MAINTENANT)).toEqual({ ok: true, commande: 'tache', texte: 'ranger le stock', echeance: null });
    });

    // Essai réel du 29/11/2026 : « rechercher des entreprises pour ce lundi »
    // devenait la tâche « rechercher des entreprises pour ce ».
    it('/tache : le titre est la phrase entière ; la date remplit seulement l\'échéance', () => {
        const lundi = analyser('/t rechercher des entreprises pour ce lundi', MAINTENANT);
        expect(lundi).toMatchObject({ ok: true, texte: 'rechercher des entreprises pour ce lundi' });
        expect(local(lundi.echeance)).toBe('30/11/2026 9:00');
        const formation = analyser('/t préparer la formation de demain 09h30', MAINTENANT);
        expect(formation).toMatchObject({ texte: 'préparer la formation de demain 09h30' });
        expect(local(formation.echeance)).toBe('29/11/2026 9:30');
        expect(analyser('/t livrer Koné pour le 30/11', MAINTENANT)).toMatchObject({ texte: 'livrer Koné pour le 30/11' });
        expect(analyser('/t faire les crea pour Belione', MAINTENANT)).toMatchObject({ texte: 'faire les crea pour Belione', echeance: null });
        // Une date seule n'est pas une tâche.
        expect(analyser('/t demain 10h', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Texte de la tâche manquant') });
    });
});

describe('télécommande — généralités', () => {
    it('commande inconnue, texte sans « / », /aide, accents et majuscules', () => {
        expect(analyser('/facture X', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('inconnue') });
        expect(analyser('devis Koné', MAINTENANT)).toMatchObject({ ok: false });
        expect(analyser('/aide', MAINTENANT)).toEqual({ ok: true, commande: 'aide' });
        expect(analyser('/TÂCHE ranger', MAINTENANT)).toMatchObject({ ok: true, commande: 'tache', texte: 'ranger' });
    });

    it('extraireCommande : la commande ouvre le message ; un « / » plus loin ne déclenche rien', () => {
        expect(extraireCommande('/devis Koné 3 pagnes 45000')).toBe('/devis Koné 3 pagnes 45000');
        expect(extraireCommande('  /? ')).toBe('/?');
        expect(extraireCommande('note : /rdv Koné demain')).toBeNull();
        expect(extraireCommande('voir https://exemple.ci/devis')).toBeNull();
        expect(extraireCommande('*Télécommande* : • */devis* Koné (ou /d)')).toBeNull();
        expect(extraireCommande('bonjour')).toBeNull();
    });

    it('raccourcis : /d, /c, /r, /t et /? valent /devis, /client, /rdv, /tache et /aide', () => {
        expect(analyser('/d Koné 3 pagnes 45000', MAINTENANT)).toMatchObject({ ok: true, commande: 'devis', total: 45000 });
        expect(analyser('/c Koné 0707070707', MAINTENANT)).toMatchObject({ ok: true, commande: 'client' });
        expect(analyser('/r Koné demain 9h', MAINTENANT)).toMatchObject({ ok: true, commande: 'rdv' });
        expect(analyser('/t ranger', MAINTENANT)).toMatchObject({ ok: true, commande: 'tache' });
        expect(analyser('/?', MAINTENANT)).toEqual({ ok: true, commande: 'aide' });
        expect(analyser('/x', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('inconnue') });
    });
});

describe('télécommande — horodatage des messages (data-pre-plain-text)', () => {
    const { lireHorodatage } = require('../telecommande/syntaxe');
    it('format mesuré en français, et format américain avec AM/PM', () => {
        expect(local(lireHorodatage('[21:48, 28/11/2026] Awa : '))).toBe('28/11/2026 21:48');
        expect(local(lireHorodatage('[9:48 PM, 11/28/2026] Awa: '))).toBe('28/11/2026 21:48');
        expect(local(lireHorodatage('[12:05 AM, 11/29/2026] Awa: '))).toBe('29/11/2026 0:05');
        expect(local(lireHorodatage('[08:10, 3/12/26] Awa: '))).toBe('3/12/2026 8:10');
    });
    it('rien d\'inventé : forme inconnue ou date impossible → null', () => {
        expect(lireHorodatage('Awa: bonjour')).toBeNull();
        expect(lireHorodatage('[25:10, 28/11/2026] Awa: ')).toBeNull();
        expect(lireHorodatage('[10:10, 31/02/2026] Awa: ')).toBeNull();
        expect(lireHorodatage(null)).toBeNull();
    });
});

// Essai réel du 29/11/2026 : messages exacts envoyés depuis le téléphone.
describe('télécommande — plusieurs commandes dans un message', () => {
    const { decouperMessage } = require('../telecommande/syntaxe');
    const TROIS_DEVIS = [
        '/d Elamp group 1 offre de community manager 75k',
        '/d Jelotia 1 site e-commerce 1M500',
        '/d Koffi 1 Offre e-mail pro 25k',
    ];

    it('un /d par ligne : trois devis, même si les retours à la ligne ont été perdus', () => {
        expect(decouperMessage(TROIS_DEVIS.join('\n'))).toEqual(TROIS_DEVIS);
        expect(decouperMessage(TROIS_DEVIS.join(' '))).toEqual(TROIS_DEVIS);
    });

    it('après /d, un client par ligne : chaque ligne qui ne commence pas par une quantité est un autre devis', () => {
        const message = '/d Elamp group 1 offre de community manager 75k\nJelotia 1 site e-commerce 1M500\nKoffi 1 Offre e-mail pro 25k';
        const commandes = decouperMessage(message);
        expect(commandes).toEqual(TROIS_DEVIS);
        expect(commandes.map((c) => analyser(c, MAINTENANT))).toMatchObject([
            { ok: true, client: 'Elamp group', total: 75000 },
            { ok: true, client: 'Jelotia', total: 1500000 },
            { ok: true, client: 'Koffi', total: 25000, lignes: [{ description: 'Offre e-mail pro' }] },
        ]);
    });

    it('un devis puis une tâche ; un devis sur plusieurs lignes reste un seul devis', () => {
        expect(decouperMessage('/d Koné 2 robes 10000\n/t rappeler Koné demain 10h')).toEqual(['/d Koné 2 robes 10000', '/t rappeler Koné demain 10h']);
        expect(decouperMessage('/d Koné 2 robes 10000 /t rappeler Koné demain 10h')).toEqual(['/d Koné 2 robes 10000', '/t rappeler Koné demain 10h']);
        const unSeul = decouperMessage('/d kone\n15 pagnes wax 30000\n- 4 robes 15000\nun sac 5000');
        expect(unSeul).toHaveLength(1);
        expect(analyser(unSeul[0], MAINTENANT)).toMatchObject({ ok: true, client: 'kone', total: 50000 });
        // Une tâche sur deux lignes : la date de la seconde ligne est lue.
        const tache = decouperMessage('/t finir le rapport\npour demain');
        expect(tache).toHaveLength(1);
        expect(analyser(tache[0], MAINTENANT)).toMatchObject({ texte: 'finir le rapport pour demain', echeance: expect.any(String) });
    });

    it('ni une adresse, ni un « /u », ni un mot inconnu ne coupent la commande ; 20 commandes au plus', () => {
        expect(decouperMessage('/t lire https://exemple.ci/devis demain')).toHaveLength(1);
        expect(decouperMessage('/d Koné 15 pagnes 2000 /u')).toHaveLength(1);
        expect(decouperMessage('bonjour')).toEqual([]);
        // Commande mal tapée en début de ligne : une commande à part (refusée avec suggestion), pas un client « /Elamp ».
        expect(decouperMessage('/d Koné 1 sac 5000\n/Elamp 1 site 1M')).toEqual(['/d Koné 1 sac 5000', '/Elamp 1 site 1M']);
        expect(decouperMessage(Array.from({ length: 25 }, (_, k) => `/t tâche ${k}`).join('\n'))).toHaveLength(20);
    });

    it('commande inconnue : la plus proche, ou le « d » oublié (« /Elamp … ») ; sinon la liste', () => {
        expect(analyser('/Elamp groupe 1 site e-commerce 1M', MAINTENANT).erreur).toContain('Vouliez-vous écrire « /d Elamp groupe 1 site e-commerce 1M » ?');
        expect(analyser('/dvis Koné 1 pagne 1000', MAINTENANT).erreur).toContain('Vouliez-vous écrire /devis ?');
        expect(analyser('/tach ranger', MAINTENANT).erreur).toContain('/tache');
        expect(analyser('/facture X', MAINTENANT).erreur).toContain('Commandes : /devis');
    });
});
