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
