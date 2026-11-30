/** « il y a 3 min », « hier »… dans la langue de l'interface. */
export function ilYa(iso, langue, maintenant = Date.now()) {
    const ecart = (new Date(iso).getTime() - maintenant) / 1000;
    const rtf = new Intl.RelativeTimeFormat(langue, { numeric: 'auto' });
    const pas = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month']];
    let valeur = ecart;
    for (const [taille, unite] of pas) {
        if (Math.abs(valeur) < taille) return rtf.format(Math.round(valeur), unite);
        valeur /= taille;
    }
    return rtf.format(Math.round(valeur), 'year');
}
