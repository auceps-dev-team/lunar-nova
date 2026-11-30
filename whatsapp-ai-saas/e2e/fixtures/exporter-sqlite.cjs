// Exporte une base SQLite en SQL : schéma, puis lignes, dans une transaction.
// Sert à produire les bases de référence des sondes E2E (voir l'en-tête de
// base-1.52.5.sql), sans dépendre du programme sqlite3 en ligne de commande.
//   node e2e/fixtures/exporter-sqlite.cjs <database.sqlite> > base.sql
const path = require('node:path');
const sqlite3 = require(path.join(__dirname, '..', '..', 'backend', 'node_modules', 'sqlite3'));

const fichier = process.argv[2];
if (!fichier) {
    console.error('Usage : node e2e/fixtures/exporter-sqlite.cjs <database.sqlite>');
    process.exit(2);
}

const db = new sqlite3.Database(fichier, sqlite3.OPEN_READONLY);
const tous = (sql) => new Promise((ok, ko) => db.all(sql, (err, lignes) => (err ? ko(err) : ok(lignes))));

const valeur = (v) => {
    if (v === null) return 'NULL';
    if (typeof v === 'number') return String(v);
    if (Buffer.isBuffer(v)) return `X'${v.toString('hex')}'`;
    return `'${String(v).replace(/'/g, "''")}'`;
};

(async () => {
    const objets = await tous("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid");
    const tables = objets.filter((o) => o.type === 'table');
    const sortie = ['PRAGMA foreign_keys=OFF;', 'BEGIN TRANSACTION;'];
    for (const t of tables) {
        sortie.push(`${t.sql};`);
        for (const ligne of await tous(`SELECT * FROM "${t.name}" ORDER BY rowid`)) {
            sortie.push(`INSERT INTO "${t.name}" VALUES(${Object.values(ligne).map(valeur).join(',')});`);
        }
    }
    // Compteurs des clés AUTOINCREMENT, pour que les prochains identifiants
    // suivent ceux de la base d'origine.
    if ((await tous("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'")).length) {
        sortie.push('DELETE FROM sqlite_sequence;');
        for (const s of await tous('SELECT name, seq FROM sqlite_sequence ORDER BY name')) {
            sortie.push(`INSERT INTO sqlite_sequence VALUES(${valeur(s.name)},${valeur(s.seq)});`);
        }
    }
    for (const o of objets.filter((x) => x.type !== 'table')) sortie.push(`${o.sql};`);
    sortie.push('COMMIT;');
    process.stdout.write(sortie.join('\n') + '\n');
    db.close();
})().catch((err) => {
    console.error(err.message);
    process.exit(1);
});
