-- Base d'une installation 1.52.5, pour la sonde e2e/marketplace.spec.js
-- (ticket #30 §6 : une base existante, après la migration v13).
--
-- Produite le 30/11/2026 par le code de la v1.52.5 (commit a2c27c5), dans un
-- dossier de données jetable, depuis whatsapp-ai-saas/ :
--   USER_DATA_PATH=<dossier> node bin/wacopilote.cjs contacts create --phone 2250700000001 --name "Cliente de la 1.52.5" --json
--   USER_DATA_PATH=<dossier> node -e "require('./backend/db').setSetting('voice_notes_transcription','on').then(()=>process.exit(0))"
-- puis exportée avec l'outil de ce dossier :
--   node e2e/fixtures/exporter-sqlite.cjs <dossier>/database.sqlite
--
-- Le réglage des notes vocales est allumé : la v13 doit le reprendre dans la
-- fonctionnalité « notes-vocales ». Aucune clé ni aucun secret : la clé
-- maître n'est pas fournie, l'application en crée une.
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE copilot_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                instance_id VARCHAR(255) NOT NULL,
                contact_name VARCHAR(255) NOT NULL,
                extracted_context TEXT NOT NULL,
                proposed_replies TEXT NOT NULL,
                provider VARCHAR(50),
                model VARCHAR(100),
                tokens INTEGER DEFAULT 0,
                cost REAL DEFAULT 0.0,
                status VARCHAR(50) DEFAULT 'success',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE schema_version (
                version INTEGER PRIMARY KEY
            );
INSERT INTO "schema_version" VALUES(1);
INSERT INTO "schema_version" VALUES(2);
INSERT INTO "schema_version" VALUES(3);
INSERT INTO "schema_version" VALUES(4);
INSERT INTO "schema_version" VALUES(5);
INSERT INTO "schema_version" VALUES(7);
INSERT INTO "schema_version" VALUES(8);
INSERT INTO "schema_version" VALUES(9);
INSERT INTO "schema_version" VALUES(10);
INSERT INTO "schema_version" VALUES(11);
INSERT INTO "schema_version" VALUES(12);
CREATE TABLE wa_contact_lists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE wa_segments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE wa_contacts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(50) NOT NULL,
                list_id INTEGER REFERENCES wa_contact_lists(id) ON DELETE SET NULL,
                segment_id INTEGER REFERENCES wa_segments(id) ON DELETE SET NULL,
                status VARCHAR(50) DEFAULT 'unverified',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            , email TEXT, address TEXT);
INSERT INTO "wa_contacts" VALUES(1,'Cliente de la 1.52.5','2250700000001',NULL,NULL,'unverified','2026-11-30 15:42:53',NULL,NULL);
CREATE TABLE wa_message_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                contact_id INTEGER REFERENCES wa_contacts(id) ON DELETE SET NULL,
                message TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE detected_orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                instance_id VARCHAR(64) NOT NULL,
                contact_name VARCHAR(255),
                message_text TEXT,
                order_type VARCHAR(64),
                confidence FLOAT,
                summary TEXT,
                detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            , source VARCHAR(20) DEFAULT 'text');
CREATE TABLE app_settings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                setting_key VARCHAR(255) UNIQUE NOT NULL,
                setting_value TEXT
            );
INSERT INTO "app_settings" VALUES(1,'default_ai_provider','gemini');
INSERT INTO "app_settings" VALUES(3,'voice_notes_transcription','on');
CREATE TABLE ai_documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title VARCHAR(255) NOT NULL,
                content TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE ai_agents (
                id VARCHAR(255) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                system_instruction TEXT NOT NULL,
                response_format VARCHAR(50) DEFAULT 'text',
                provider_override VARCHAR(50) DEFAULT NULL,
                model_override VARCHAR(100) DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE pipeline_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(255),
                brief TEXT NOT NULL,
                status VARCHAR(50) DEFAULT 'draft',
                current_stage VARCHAR(50) DEFAULT 'prospecting',
                search_params TEXT,
                provider_override VARCHAR(50) DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE pipeline_cards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER REFERENCES pipeline_runs(id) ON DELETE CASCADE,
                contact_id INTEGER REFERENCES wa_contacts(id) ON DELETE SET NULL,
                stage VARCHAR(50) DEFAULT 'new',
                draft_message TEXT,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE wa_instances (
                id TEXT PRIMARY KEY,
                name TEXT,
                status VARCHAR(50) DEFAULT 'offline',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
CREATE TABLE quotes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_number VARCHAR(100),
                client_name VARCHAR(255),
                total_amount NUMERIC DEFAULT 0,
                status VARCHAR(50) DEFAULT 'draft',
                data TEXT NOT NULL DEFAULT '{}',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES('app_settings',3);
INSERT INTO sqlite_sequence VALUES('wa_contacts',1);
CREATE UNIQUE INDEX idx_wa_contacts_phone_unique ON wa_contacts(phone) WHERE phone IS NOT NULL AND phone != '';
COMMIT;
