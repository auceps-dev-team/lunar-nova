// Clés de traduction du Marketplace qui ne viennent pas du catalogue
// (features/catalogue.json porte labelKey et descriptionKey de chaque
// fonctionnalité). Le test de parité des locales vérifie que chaque catégorie
// et chaque risque du catalogue a ses clés, dans les quatre langues.

export const CLE_CATEGORIE = {
    noyau: 'marketplaceCatNoyau',
    whatsapp: 'marketplaceCatWhatsapp',
    ventes: 'marketplaceCatVentes',
    ia: 'marketplaceCatIa',
    outils: 'marketplaceCatOutils',
    'acces-externes': 'marketplaceCatAccesExternes',
};

// badge : le nom court affiché sur la carte ; phrase : ce que la
// fonctionnalité permet, lue dans la confirmation avant de l'activer
// (ticket #30, §4 « Sécurité »).
export const CLE_RISQUE = {
    'automatisation-whatsapp': { badge: 'marketplaceRisqueAutomatisation', phrase: 'marketplaceRisqueAutomatisationPhrase' },
    'acces-externe': { badge: 'marketplaceRisqueAccesExterne', phrase: 'marketplaceRisqueAccesExternePhrase' },
    'execution-locale': { badge: 'marketplaceRisqueExecutionLocale', phrase: 'marketplaceRisqueExecutionLocalePhrase' },
};

// Phrase propre à une fonctionnalité, quand celle du risque ne dit pas
// exactement ce qu'elle fait. La phrase d'automatisation parle de l'écoute des
// conversations (commandes) ; la télécommande ne lit que la conversation avec
// soi-même, et peut y écrire (retour sur le téléphone). Risque déclaré à titre
// préventif, décision du mainteneur du 30/11/2026 : logiciel en bêta. Le CRM
// le porte au même titre : la vérification des numéros interroge WhatsApp
// pour chaque contact (décision du même jour).
const PHRASE_PROPRE = {
    telecommande: { 'automatisation-whatsapp': 'marketplaceRisqueAutomatisationPhraseTelecommande' },
    crm: { 'automatisation-whatsapp': 'marketplaceRisqueAutomatisationPhraseCrm' },
};

/** Clé de la phrase lue pour le risque `r` de la fonctionnalité `id`. */
export const clePhraseRisque = (id, r) => (PHRASE_PROPRE[id] && PHRASE_PROPRE[id][r]) || CLE_RISQUE[r].phrase;
