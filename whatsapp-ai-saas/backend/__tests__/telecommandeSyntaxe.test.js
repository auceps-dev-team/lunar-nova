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
        expect(analyser('/devis Koné trois pagnes 45000', MAINTENANT)).toMatchObject({ ok: false, commande: 'devis', erreur: expect.stringContaining('Aucun article') });
        expect(analyser('/devis Koné 3 pagnes wax', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Montant introuvable') });
        expect(analyser('/devis Koné 3 45000', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Syntaxe') });
        // Un montant au milieu d'un article : refusé, avec l'exemple.
        expect(analyser('/devis Koné 3 pagnes 30000 rouges 45000', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('ressemble à un montant') });
        // Deuxième article sans montant.
        expect(analyser('/devis Koné 3 pagnes 45000 - 2 robes', MAINTENANT)).toMatchObject({ ok: false, erreur: expect.stringContaining('Montant introuvable pour « 2 robes »') });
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
        expect(r).toMatchObject({ ok: true, commande: 'tache', texte: 'appeler le fournisseur' });
        expect(local(r.echeance)).toBe('29/11/2026 10:00');
        expect(local(analyser('/tache relancer Awa à 11h', MAINTENANT).echeance)).toBe('29/11/2026 11:00');
        expect(local(analyser('/tache relancer Awa 18h', MAINTENANT).echeance)).toBe('28/11/2026 18:00');
        expect(analyser('/tache ranger le stock', MAINTENANT)).toEqual({ ok: true, commande: 'tache', texte: 'ranger le stock', echeance: null });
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
