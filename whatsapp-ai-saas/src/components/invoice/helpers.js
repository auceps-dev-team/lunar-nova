export function calc(items, taxRate = 0) {
    const sub = (items || []).reduce((s, i) => s + (i.qty || 0) * (i.price || 0), 0);
    const tax = sub * (taxRate / 100);
    return { sub, tax, total: sub + tax };
}

export function fmt(n, cur = 'XOF') {
    return n.toLocaleString('fr-FR', { style: 'currency', currency: cur, minimumFractionDigits: 2 });
}

export function monthlyRevenue(invoices) {
    const m = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
    const d = m.map(name => ({ name, rev: 0 }));
    invoices.forEach(inv => {
        if (!inv.createdAt) return;
        d[new Date(inv.createdAt).getMonth()].rev += calc(inv.items, inv.taxRate).total;
    });
    return d;
}

export function freshInvoice(userProfile = {}) {
    const today = new Date();
    const due = new Date(today); due.setDate(due.getDate() + 30);

    const senderParts = [
        `${userProfile.firstName || ''} ${userProfile.lastName || ''}`.trim(),
        userProfile.email,
        userProfile.phone,
        userProfile.address
    ].filter(Boolean).join('\n');

    return {
        id: `inv-${Date.now()}`,
        invoiceNumber: `INV-${today.getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`,
        companyName: userProfile.companyName || '',
        companyTagline: '',
        senderInfo: senderParts,
        companyLogo: userProfile.companyLogo || null, clientLogo: null,
        clientName: '', clientEmail: '', clientAddress: '',
        issueDate: today.toISOString().split('T')[0],
        dueDate: due.toISOString().split('T')[0],
        items: [{ id: `li-${Date.now()}`, description: '', qty: 1, price: 0 }],
        taxRate: 20, notes: '', status: 'draft', template: 'clean', currency: 'XOF',
        createdAt: today.toISOString(),
    };
}

/**
 * Devis rouvert dans l'éditeur. Un devis créé hors de l'éditeur (télécommande,
 * outil MCP, CLI) peut manquer de champs : les valeurs d'un devis neuf les
 * complètent, et chaque ligne reçoit un identifiant, puisque l'éditeur modifie
 * et supprime les lignes par leur id.
 */
export function invoiceForEditing(inv, userProfile = {}) {
    const base = freshInvoice(userProfile);
    const items = (inv.items || []).map((it, i) => (it.id ? it : { ...it, id: `li-${inv.id}-${i}` }));
    return { ...base, ...inv, items: items.length ? items : base.items };
}

/**
 * Facture pré-remplie depuis une commande détectée (Orders.jsx pose ce brouillon
 * dans le store, puis ouvre l'éditeur) : profil de l'émetteur, client, notes, et
 * le message WhatsApp en première ligne, à chiffrer.
 */
export function invoiceFromOrderDraft(orderDraft, userProfile = {}) {
    return {
        ...freshInvoice(userProfile),
        clientName: orderDraft.clientName || '',
        notes: orderDraft.notes || '',
        items: [
            { id: `li-${Date.now()}`, description: `WhatsApp Request: ${orderDraft.rawMessage?.substring(0, 100)}...`, qty: 1, price: 0 }
        ]
    };
}
