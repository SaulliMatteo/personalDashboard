/**
 * Migrazioni versionate. La versione corrente del DB vive in
 * PRAGMA user_version (dentro il file SQLite, quindi non può mai
 * "disallinearsi" da un file esterno).
 *
 * REGOLE per aggiungerne una nuova:
 *  - aggiungi un elemento in fondo con version = ultima + 1;
 *  - non modificare MAI una migrazione già rilasciata;
 *  - scrivi statement idempotenti (IF NOT EXISTS, INSERT OR IGNORE):
 *    con il pool di plugin-sql non c'è una transazione affidabile, quindi
 *    se l'app si chiude a metà la migrazione deve poter essere rieseguita.
 */
export interface Migration {
  version: number;
  description: string;
  statements: string[];
}

// ---------------------------------------------------------------------------
// Sync tra dispositivi (migrazione 23, core/sync/). Usati SOLO dalla 23: una migrazione rilasciata non si tocca,
// quindi per cambiare i trigger se ne aggiunge una nuova (DROP TRIGGER + CREATE), senza modificare questi.
// ---------------------------------------------------------------------------

/** Uuid v4 casuale calcolato da SQLite (una volta per riga, anche dentro un SELECT). */
const SQL_UUID =
  "lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || " +
  "substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))";
/** Adesso in millisecondi (come Date.now()), calcolato da SQLite. */
const SQL_NOW_MS = "CAST(ROUND((julianday('now') - 2440587.5) * 86400000) AS INTEGER)";
/** Falso mentre il sync applica le modifiche arrivate dal cloud: quelle non vanno rimandate indietro. */
const SYNC_QUIET = "(SELECT value FROM sync_state WHERE key = 'applying') = 0";

/**
 * Trigger che segnano in sync_outbox ogni riga cambiata di `table` (una riga per elemento: le modifiche successive
 * la sovrascrivono) e danno a ogni riga un id globale in sync_map, più gli id per le righe che ci sono già.
 * `columns` sono le colonne sincronizzate: un UPDATE che tocca solo le altre (es. notes.synced_at) non conta.
 * `uidFromKey`: l'id globale è la chiave stessa (settings: la stessa impostazione su due dispositivi è un elemento solo).
 * Niente `INSERT OR IGNORE`/`OR REPLACE` nei trigger: se il trigger parte da un UPSERT (es. il salvataggio delle
 * impostazioni) SQLite non li rispetta e l'istruzione fallisce; si usano `WHERE NOT EXISTS` e `ON CONFLICT DO UPDATE`.
 */
function syncTracking(table: string, key: string, columns: string[], uidFromKey = false): string[] {
  const newUid = uidFromKey ? `NEW.${key}` : SQL_UUID;
  const changed = columns.map((c) => `OLD.${c} IS NOT NEW.${c}`).join(" OR ");
  const touch = (row: "NEW" | "OLD", deleted: 0 | 1) =>
    `INSERT INTO sync_outbox (tbl, local_id, changed_at, deleted) VALUES ('${table}', ${row}.${key}, ${SQL_NOW_MS}, ${deleted})
       ON CONFLICT (tbl, local_id) DO UPDATE SET changed_at = excluded.changed_at, deleted = excluded.deleted;`;
  const mapRow = `INSERT INTO sync_map (tbl, local_id, uid) SELECT '${table}', NEW.${key}, ${newUid}
       WHERE NOT EXISTS (SELECT 1 FROM sync_map WHERE tbl = '${table}' AND local_id = NEW.${key});`;
  return [
    `CREATE TRIGGER IF NOT EXISTS sync_${table}_ins AFTER INSERT ON ${table} WHEN ${SYNC_QUIET} BEGIN
       ${mapRow}
       ${touch("NEW", 0)}
     END`,
    `CREATE TRIGGER IF NOT EXISTS sync_${table}_upd AFTER UPDATE OF ${columns.join(", ")} ON ${table}
     WHEN ${SYNC_QUIET} AND (${changed}) BEGIN
       ${mapRow}
       ${touch("NEW", 0)}
     END`,
    `CREATE TRIGGER IF NOT EXISTS sync_${table}_del AFTER DELETE ON ${table} WHEN ${SYNC_QUIET} BEGIN
       ${touch("OLD", 1)}
     END`,
    `INSERT OR IGNORE INTO sync_map (tbl, local_id, uid) SELECT '${table}', ${key}, ${uidFromKey ? key : SQL_UUID} FROM ${table}`,
  ];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: "Tabelle base: layout, materie, sessioni di studio, stato timer",
    statements: [
      `CREATE TABLE IF NOT EXISTS dashboard_layout (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         widget_id TEXT NOT NULL UNIQUE,
         x INTEGER NOT NULL,
         y INTEGER NOT NULL,
         w INTEGER NOT NULL,
         h INTEGER NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS subjects (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         name TEXT NOT NULL UNIQUE,
         created_at INTEGER NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS study_sessions (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
         started_at INTEGER NOT NULL,
         ended_at INTEGER NOT NULL,
         duration_seconds INTEGER NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS timer_state (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
         phase TEXT NOT NULL,
         remaining_seconds INTEGER NOT NULL,
         phase_total_seconds INTEGER NOT NULL,
         running_since INTEGER,
         cycle_count INTEGER NOT NULL DEFAULT 0
       )`,
      `INSERT OR IGNORE INTO timer_state
         (id, subject_id, phase, remaining_seconds, phase_total_seconds, running_since, cycle_count)
       VALUES (1, NULL, 'idle', 0, 0, NULL, 0)`,
      // Il passaggio alla griglia 4 colonne ha reso non validi i layout salvati prima.
      `DELETE FROM dashboard_layout`,
    ],
  },
  {
    version: 2,
    description: "Impostazioni (chiave/valore) e metadati dell'app",
    statements: [
      `CREATE TABLE IF NOT EXISTS settings (
         key TEXT PRIMARY KEY,
         value TEXT NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS meta (
         key TEXT PRIMARY KEY,
         value TEXT NOT NULL
       )`,
    ],
  },
  {
    version: 3,
    description: "Materie: colore, modalità (pomodoro/cronometro) e durate proprie; indice sulle sessioni",
    statements: [
      // ALTER TABLE ADD COLUMN non è idempotente: se la colonna esiste già
      // (DB creato da versioni precedenti dell'app) il runner ignora l'errore
      // "duplicate column name" e prosegue (vedi core/db/index.ts).
      `ALTER TABLE subjects ADD COLUMN color TEXT`,
      `ALTER TABLE subjects ADD COLUMN mode TEXT NOT NULL DEFAULT 'pomodoro'`,
      `ALTER TABLE subjects ADD COLUMN work_minutes INTEGER NOT NULL DEFAULT 25`,
      `ALTER TABLE subjects ADD COLUMN short_break_minutes INTEGER NOT NULL DEFAULT 5`,
      `ALTER TABLE subjects ADD COLUMN long_break_minutes INTEGER NOT NULL DEFAULT 15`,
      `ALTER TABLE subjects ADD COLUMN cycles_before_long_break INTEGER NOT NULL DEFAULT 4`,
      // I report leggono le sessioni per intervallo di date: senza indice
      // la query scorrerebbe tutta la tabella (conta quando lo storico cresce).
      `CREATE INDEX IF NOT EXISTS idx_study_sessions_ended_at ON study_sessions(ended_at)`,
    ],
  },
  {
    version: 4,
    description: "Widget YouTube: cartelle ad albero, video salvati, note con timestamp",
    statements: [
      `CREATE TABLE IF NOT EXISTS video_folders (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         parent_id INTEGER,
         name TEXT NOT NULL,
         color TEXT,
         created_at INTEGER NOT NULL
       )`,
      // Nomi unici tra "fratelli". COALESCE perché in SQLite i NULL non
      // si considerano uguali tra loro nei vincoli UNIQUE (cartelle radice).
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_video_folders_sibling_name
         ON video_folders(COALESCE(parent_id, 0), name COLLATE NOCASE)`,
      `CREATE TABLE IF NOT EXISTS saved_videos (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         youtube_id TEXT NOT NULL UNIQUE,
         title TEXT NOT NULL,
         channel TEXT NOT NULL DEFAULT '',
         thumbnail_url TEXT,
         duration_seconds INTEGER,
         folder_id INTEGER,
         position INTEGER NOT NULL DEFAULT 0,
         watched INTEGER NOT NULL DEFAULT 0,
         position_seconds INTEGER NOT NULL DEFAULT 0,
         created_at INTEGER NOT NULL,
         last_watched_at INTEGER
       )`,
      `CREATE INDEX IF NOT EXISTS idx_saved_videos_folder ON saved_videos(folder_id, position)`,
      `CREATE TABLE IF NOT EXISTS video_notes (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         video_id INTEGER NOT NULL,
         timestamp_seconds INTEGER NOT NULL,
         text TEXT NOT NULL,
         created_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_video_notes_video ON video_notes(video_id, timestamp_seconds)`,
    ],
  },
  {
    version: 5,
    description: "Materie archiviabili: eliminare una materia non cancella più il suo storico di studio",
    statements: [
      // NULL = materia attiva; un timestamp (ms) = archiviata in quel momento.
      // Il runner tollera "duplicate column name" se la migrazione viene rieseguita.
      `ALTER TABLE subjects ADD COLUMN archived_at INTEGER`,
    ],
  },
  {
    version: 6,
    description: "YouTube: sessioni di visione (tempo realmente guardato) per il report",
    statements: [
      // Una riga per ogni intervallo in cui un video è stato in riproduzione. Niente
      // REFERENCES/CASCADE: eliminare un video NON cancella il tempo già guardato
      // (come per le materie archiviate, lo storico non si perde).
      `CREATE TABLE IF NOT EXISTS video_watch_sessions (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         video_id INTEGER NOT NULL,
         started_at INTEGER NOT NULL,
         ended_at INTEGER NOT NULL,
         duration_seconds INTEGER NOT NULL
       )`,
      // Il report legge le sessioni per intervallo di date, e le conta per video.
      `CREATE INDEX IF NOT EXISTS idx_video_watch_sessions_ended_at ON video_watch_sessions(ended_at)`,
      `CREATE INDEX IF NOT EXISTS idx_video_watch_sessions_video ON video_watch_sessions(video_id)`,
    ],
  },
  {
    version: 7,
    description: "Griglia 6 colonne con le nuove taglie: azzera i layout salvati",
    statements: [
      // Il passaggio alla griglia 6×4 (taglie S/W/T/M/STRIP/L/XL) rende non validi i
      // layout a 4 colonne: non c'è una conversione sensata, si riparte dal default.
      `DELETE FROM dashboard_layout`,
      // Senza questo flag il LayoutProvider userebbe il layout vuoto invece del default.
      `DELETE FROM meta WHERE key = 'layout_initialized'`,
    ],
  },
  {
    version: 8,
    description: "Quaderno: cartelle, note, pagine (testo + scrittura a mano)",
    statements: [
      // Cartelle ad albero (parent_id NULL = radice); color è scelto dall'utente.
      `CREATE TABLE IF NOT EXISTS note_folders (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         parent_id INTEGER,
         name TEXT NOT NULL,
         color TEXT,
         icon TEXT NOT NULL DEFAULT 'folder',
         created_at INTEGER NOT NULL
       )`,
      // tags è un array JSON; deleted_at non NULL = nota nel cestino.
      `CREATE TABLE IF NOT EXISTS notes (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         folder_id INTEGER,
         title TEXT NOT NULL DEFAULT '',
         tags TEXT NOT NULL DEFAULT '[]',
         starred INTEGER NOT NULL DEFAULT 0,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         deleted_at INTEGER
       )`,
      // Una nota ha una o più pagine: content è HTML, ink sono i tratti a mano (JSON).
      `CREATE TABLE IF NOT EXISTS note_pages (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         note_id INTEGER NOT NULL,
         position INTEGER NOT NULL,
         content TEXT NOT NULL DEFAULT '',
         ink TEXT NOT NULL DEFAULT '[]'
       )`,
      `CREATE INDEX IF NOT EXISTS idx_notes_folder ON notes(folder_id)`,
      `CREATE INDEX IF NOT EXISTS idx_note_pages_note ON note_pages(note_id, position)`,
    ],
  },
  {
    version: 9,
    description: "Notes: sfondo pagina, copia su disco, allegati",
    statements: [
      `ALTER TABLE note_pages ADD COLUMN background TEXT NOT NULL DEFAULT 'none'`,
      `ALTER TABLE notes ADD COLUMN disk_path TEXT`,
      `ALTER TABLE notes ADD COLUMN synced_at INTEGER`,
      `CREATE TABLE IF NOT EXISTS note_attachments (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         note_id INTEGER NOT NULL,
         name TEXT NOT NULL,
         size INTEGER NOT NULL,
         created_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_note_attachments_note ON note_attachments(note_id)`,
    ],
  },
  {
    version: 10,
    description: "Riparazione: YouTube (cartelle, video, note), archived_at e sessioni di visione per DB già oltre la v4",
    statements: [
      `ALTER TABLE subjects ADD COLUMN archived_at INTEGER`,

      `CREATE TABLE IF NOT EXISTS video_folders (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         parent_id INTEGER,
         name TEXT NOT NULL,
         color TEXT,
         created_at INTEGER NOT NULL
       )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_video_folders_sibling_name
         ON video_folders(COALESCE(parent_id, 0), name COLLATE NOCASE)`,
      `CREATE TABLE IF NOT EXISTS saved_videos (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         youtube_id TEXT NOT NULL UNIQUE,
         title TEXT NOT NULL,
         channel TEXT NOT NULL DEFAULT '',
         thumbnail_url TEXT,
         duration_seconds INTEGER,
         folder_id INTEGER,
         position INTEGER NOT NULL DEFAULT 0,
         watched INTEGER NOT NULL DEFAULT 0,
         position_seconds INTEGER NOT NULL DEFAULT 0,
         created_at INTEGER NOT NULL,
         last_watched_at INTEGER
       )`,
      `CREATE INDEX IF NOT EXISTS idx_saved_videos_folder ON saved_videos(folder_id, position)`,
      `CREATE TABLE IF NOT EXISTS video_notes (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         video_id INTEGER NOT NULL,
         timestamp_seconds INTEGER NOT NULL,
         text TEXT NOT NULL,
         created_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_video_notes_video ON video_notes(video_id, timestamp_seconds)`,

      `CREATE TABLE IF NOT EXISTS video_watch_sessions (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         video_id INTEGER NOT NULL,
         started_at INTEGER NOT NULL,
         ended_at INTEGER NOT NULL,
         duration_seconds INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_video_watch_sessions_ended_at ON video_watch_sessions(ended_at)`,
      `CREATE INDEX IF NOT EXISTS idx_video_watch_sessions_video ON video_watch_sessions(video_id)`,
    ],
  },
  {
    version: 11,
    description: "Notes: colore della pagina scelto dall'utente",
    statements: [
      // NULL = colore del tema; altrimenti #rrggbb.
      `ALTER TABLE note_pages ADD COLUMN color TEXT`,
    ],
  },
  {
    version: 12,
    description: "Notes: font predefinito della nota",
    statements: [
      // NULL = font del tema; altrimenti una chiave di widgets/notes/lib/textStyle.ts (sans, serif…).
      `ALTER TABLE notes ADD COLUMN font TEXT`,
    ],
  },
  {
    version: 13,
    description: "Notes: raccolte (tabelle di dati condivise tra le note)",
    statements: [
      // Una raccolta; deleted_at = nel cestino (le viste nelle note mostrano "Ripristina").
      `CREATE TABLE IF NOT EXISTS note_collections (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         name TEXT NOT NULL,
         icon TEXT NOT NULL DEFAULT 'table',
         color TEXT,
         created_at INTEGER NOT NULL,
         deleted_at INTEGER
       )`,
      // Colonne tipizzate (widgets/notes/lib/collections.ts); options = JSON con le scelte di select/multi.
      `CREATE TABLE IF NOT EXISTS note_collection_fields (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         collection_id INTEGER NOT NULL REFERENCES note_collections(id) ON DELETE CASCADE,
         name TEXT NOT NULL,
         type TEXT NOT NULL,
         options TEXT NOT NULL DEFAULT '{}',
         position INTEGER NOT NULL DEFAULT 0
       )`,
      // data = JSON con i valori per id di campo; deleted_at = riga eliminata (si può ripristinare).
      `CREATE TABLE IF NOT EXISTS note_collection_rows (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         collection_id INTEGER NOT NULL REFERENCES note_collections(id) ON DELETE CASCADE,
         data TEXT NOT NULL DEFAULT '{}',
         position INTEGER NOT NULL DEFAULT 0,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         deleted_at INTEGER
       )`,
      // Modi di guardarla: layout tabella | schede | bacheca; filtro, ordinamento e campi nascosti in JSON.
      `CREATE TABLE IF NOT EXISTS note_collection_views (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         collection_id INTEGER NOT NULL REFERENCES note_collections(id) ON DELETE CASCADE,
         name TEXT NOT NULL DEFAULT '',
         layout TEXT NOT NULL DEFAULT 'tabella',
         filter TEXT NOT NULL DEFAULT '[]',
         sort TEXT,
         fields TEXT NOT NULL DEFAULT '[]',
         group_field INTEGER
       )`,
      `CREATE INDEX IF NOT EXISTS idx_note_collection_fields_coll ON note_collection_fields(collection_id, position)`,
      `CREATE INDEX IF NOT EXISTS idx_note_collection_rows_coll ON note_collection_rows(collection_id, position)`,
      `CREATE INDEX IF NOT EXISTS idx_note_collection_views_coll ON note_collection_views(collection_id)`,
    ],
  },
  {
    version: 14,
    description: "Gruppi: abbinamenti materia locale → materia del gruppo (restano su questo computer)",
    statements: [
      // group_subject_id NULL = "Non condividere" scelto apposta. Niente FK (come le tabelle dalla v8): un
      // abbinamento a una materia locale eliminata si ignora e si toglie alla prima lettura.
      `CREATE TABLE IF NOT EXISTS group_subject_links (
         user_id TEXT NOT NULL,
         group_id TEXT NOT NULL,
         local_subject_id INTEGER NOT NULL,
         group_subject_id TEXT,
         confirmed_at INTEGER NOT NULL,
         PRIMARY KEY (user_id, group_id, local_subject_id)
       )`,
    ],
  },
  {
    version: 15,
    description: "Gruppi: il foglietto Da fare della sessione (resta su questo computer; si condivide solo dal vivo)",
    statements: [
      // done_at NULL = da fare; le fatte si tolgono da sole il giorno dopo (todoRepository.purgeDoneBefore)
      `CREATE TABLE IF NOT EXISTS group_todos (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         text TEXT NOT NULL,
         done_at INTEGER,
         created_at INTEGER NOT NULL
       )`,
    ],
  },
  {
    version: 16,
    description: "Riparazione: colonne delle Note per i DB passati dalla prova dei Gruppi (dove la 11 e la 12 erano loro)",
    statements: [
      // Rieseguite: su un DB che le ha già non fanno nulla (duplicate column ignorato in core/db/index.ts).
      `ALTER TABLE note_pages ADD COLUMN color TEXT`,
      `ALTER TABLE notes ADD COLUMN font TEXT`,
    ],
  },
  {
    version: 17,
    description: "Notes: colore del titolo della nota",
    statements: [
      // NULL = colore del tema; altrimenti "#rrggbb" scelto dall'utente (widgets/notes/lib/titleColor.ts).
      // Rieseguita su un DB che la ha già non fa nulla (duplicate column ignorato in core/db/index.ts).
      `ALTER TABLE notes ADD COLUMN title_color TEXT`,
    ],
  },
  // La 18 era dello Studio (giorni e obiettivi per materia, sul suo ramo): resta vuota apposta, quelle colonne sono
  // nella 26. Il runner applica le versioni > user_version, i buchi non contano.
  {
    version: 19,
    description: "YouTube: rinvii dei video consigliati e scarti per canale",
    statements: [
      // Una riga per video, creata al primo rinvio o alla prima proposta. Niente FK: deleteVideo la cancella a mano.
      // snoozed_until e last_suggested_at sono timestamp in ms; NULL = mai rinviato / mai proposto.
      `CREATE TABLE IF NOT EXISTS video_feedback (
         video_id INTEGER PRIMARY KEY,
         snooze_count INTEGER NOT NULL DEFAULT 0,
         snoozed_until INTEGER,
         last_suggested_at INTEGER
       )`,
      // Quanti video di un canale sono stati scartati: resta anche dopo che i video sono stati eliminati.
      `CREATE TABLE IF NOT EXISTS video_channel_feedback (
         channel TEXT PRIMARY KEY,
         dismissed_count INTEGER NOT NULL DEFAULT 0,
         updated_at INTEGER NOT NULL
       )`,
    ],
  },
  {
    version: 20,
    description: "Notes: segni (segnalibri) nel testo e sulla pagina",
    statements: [
      // Segni appoggiati sulla pagina (scrittura a mano): JSON [{id,name,kind,color,x,y}], coordinate come l'inchiostro.
      // Rieseguita su un DB che la ha già non fa nulla (duplicate column ignorato in core/db/index.ts).
      `ALTER TABLE note_pages ADD COLUMN pins TEXT NOT NULL DEFAULT '[]'`,
      // Indice dei segni per il pannello: si ricalcola a ogni salvataggio della pagina dal suo HTML
      // (<span data-bm>) e da pins (widgets/notes/lib/bookmarks.ts). Niente FK, come le altre tabelle delle Note.
      `CREATE TABLE IF NOT EXISTS note_bookmarks (
         id TEXT PRIMARY KEY,
         note_id INTEGER NOT NULL,
         page_id INTEGER NOT NULL,
         place TEXT NOT NULL,
         name TEXT NOT NULL,
         kind TEXT NOT NULL,
         color TEXT,
         position INTEGER NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_note_bookmarks_note ON note_bookmarks(note_id)`,
      `CREATE INDEX IF NOT EXISTS idx_note_bookmarks_page ON note_bookmarks(page_id)`,
    ],
  },
  {
    version: 21,
    description: "Notes: blocchi PDF (pagine di un PDF copiato nella nota) con l'inchiostro separato",
    statements: [
      // NULL = pagina normale; altrimenti JSON del blocco {id, file, name, from, to, sizes, invert?}
      // (widgets/notes/lib/pdf/pdfData.ts). Il PDF sta in Documenti/Notes/<nota>/allegati/.
      // Rieseguite su un DB che le ha già non fanno nulla (duplicate column ignorato in core/db/index.ts).
      `ALTER TABLE note_pages ADD COLUMN pdf TEXT`,
      // Inchiostro sopra le pagine del PDF: JSON {"<numero pagina>": [tratti]}; il PDF resta intatto.
      `ALTER TABLE note_pages ADD COLUMN pdf_ink TEXT NOT NULL DEFAULT '{}'`,
    ],
  },
  {
    version: 22,
    description: "Layout della dashboard sul telefono, separato da quello del desktop (+ riparazione 20-21)",
    statements: [
      // Pagine 2×4 (core/layout/mobileLayout.ts): page da 0, x 0-1, y 0-3, taglie fino a 2×2.
      // dashboard_layout (desktop) non si tocca: i due layout vivono in parallelo.
      `CREATE TABLE IF NOT EXISTS dashboard_layout_mobile (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         widget_id TEXT NOT NULL UNIQUE,
         page INTEGER NOT NULL,
         x INTEGER NOT NULL,
         y INTEGER NOT NULL,
         w INTEGER NOT NULL,
         h INTEGER NOT NULL
       )`,
      // Riparazione: la versione Android di prova usava il numero 20 per questa tabella, quindi i suoi DB (già a 20)
      // salterebbero la 20 delle Note. Si rieseguono 20 e 21: su un DB che le ha già non fanno nulla.
      `ALTER TABLE note_pages ADD COLUMN pins TEXT NOT NULL DEFAULT '[]'`,
      `CREATE TABLE IF NOT EXISTS note_bookmarks (
         id TEXT PRIMARY KEY,
         note_id INTEGER NOT NULL,
         page_id INTEGER NOT NULL,
         place TEXT NOT NULL,
         name TEXT NOT NULL,
         kind TEXT NOT NULL,
         color TEXT,
         position INTEGER NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_note_bookmarks_note ON note_bookmarks(note_id)`,
      `CREATE INDEX IF NOT EXISTS idx_note_bookmarks_page ON note_bookmarks(page_id)`,
      `ALTER TABLE note_pages ADD COLUMN pdf TEXT`,
      `ALTER TABLE note_pages ADD COLUMN pdf_ink TEXT NOT NULL DEFAULT '{}'`,
    ],
  },
  {
    version: 23,
    description: "Sync tra dispositivi: id globali, registro delle modifiche (trigger), origine delle sessioni",
    statements: [
      // Id globale (uuid; per settings la chiave) di ogni riga sincronizzata. local_id è la chiave della tabella:
      // senza tipo, così tiene sia gli id numerici sia le chiavi di settings.
      `CREATE TABLE IF NOT EXISTS sync_map (
         tbl TEXT NOT NULL,
         local_id NOT NULL,
         uid TEXT NOT NULL,
         PRIMARY KEY (tbl, local_id)
       )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_map_uid ON sync_map(tbl, uid)`,
      // Righe cambiate su questo dispositivo e non ancora mandate al cloud (deleted = eliminata).
      `CREATE TABLE IF NOT EXISTS sync_outbox (
         tbl TEXT NOT NULL,
         local_id NOT NULL,
         changed_at INTEGER NOT NULL,
         deleted INTEGER NOT NULL DEFAULT 0,
         PRIMARY KEY (tbl, local_id)
       )`,
      // applying = 1 mentre si applicano le modifiche arrivate dal cloud (i trigger tacciono). Una tabella e non una
      // variabile perché plugin-sql usa più connessioni; torna 0 a ogni avvio (core/db/index.ts).
      `CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value INTEGER NOT NULL)`,
      `INSERT OR IGNORE INTO sync_state (key, value) VALUES ('applying', 0)`,
      // Dispositivo (id dei Gruppi) che ha registrato la sessione; NULL = questo. I totali dei Gruppi contano solo
      // le sessioni fatte qui, altrimenti PC e telefono caricherebbero due volte le stesse.
      `ALTER TABLE study_sessions ADD COLUMN origin_device TEXT`,
      ...syncTracking("subjects", "id", ["name", "created_at", "color", "mode", "work_minutes", "short_break_minutes", "long_break_minutes", "cycles_before_long_break", "archived_at"]),
      ...syncTracking("study_sessions", "id", ["subject_id", "started_at", "ended_at", "duration_seconds"]),
      ...syncTracking("note_folders", "id", ["parent_id", "name", "color", "icon", "created_at"]),
      ...syncTracking("notes", "id", ["folder_id", "title", "tags", "starred", "created_at", "updated_at", "deleted_at", "font", "title_color"]),
      ...syncTracking("note_pages", "id", ["note_id", "position", "content", "ink", "background", "color", "pdf", "pdf_ink", "pins"]),
      ...syncTracking("note_attachments", "id", ["note_id", "name", "size", "created_at"]),
      ...syncTracking("note_collections", "id", ["name", "icon", "color", "created_at", "deleted_at"]),
      ...syncTracking("note_collection_fields", "id", ["collection_id", "name", "type", "options", "position"]),
      ...syncTracking("note_collection_rows", "id", ["collection_id", "data", "position", "created_at", "updated_at", "deleted_at"]),
      ...syncTracking("note_collection_views", "id", ["collection_id", "name", "layout", "filter", "sort", "fields", "group_field"]),
      ...syncTracking("settings", "key", ["value"], true),
    ],
  },
  {
    version: 24,
    description: "Sync tra dispositivi: file già allineati con il cloud (allegati delle note, file delle raccolte)",
    statements: [
      // Un file (per account) che c'è sia qui sia nel cloud. Serve a capire chi l'ha cancellato: sparito qui ma
      // nell'elenco = cancellato qui (si toglie dal cloud); il suo riferimento sparito = cancellato altrove.
      `CREATE TABLE IF NOT EXISTS sync_files (
         user_id TEXT NOT NULL,
         scope TEXT NOT NULL,
         owner_uid TEXT NOT NULL,
         name TEXT NOT NULL,
         PRIMARY KEY (user_id, scope, owner_uid, name)
       )`,
    ],
  },
  {
    version: 25,
    description: "Campanella della dashboard: cronologia delle notifiche dell'app (solo su questo dispositivo)",
    statements: [
      // open_json: dove porta il clic (NotificationOpen di core/notify/notifier.ts), NULL = da nessuna parte.
      // read_at NULL = non letta. Non sincronizzata: ogni dispositivo ha le sue (core/notify/inbox.ts).
      `CREATE TABLE IF NOT EXISTS app_notifications (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         kind TEXT NOT NULL,
         title TEXT NOT NULL,
         body TEXT NOT NULL DEFAULT '',
         open_json TEXT,
         created_at INTEGER NOT NULL,
         read_at INTEGER
       )`,
      `CREATE INDEX IF NOT EXISTS idx_app_notifications_created ON app_notifications(created_at)`,
    ],
  },
  {
    version: 26,
    description: "Studio: giorni della settimana e obiettivo giornaliero per materia (con il sync)",
    statements: [
      // Erano la 18 del ramo dello Studio, mai rilasciata: un DB già oltre la 18 la salterebbe, quindi stanno qui.
      // Su un DB passato da quella 18 non fanno nulla (duplicate column ignorato in core/db/index.ts).
      // Bitmask dei giorni: bit 0 = lunedì … bit 6 = domenica (widgets/study/lib/schedule.ts); 0 = ogni giorno.
      `ALTER TABLE subjects ADD COLUMN study_days INTEGER NOT NULL DEFAULT 0`,
      // Minuti al giorno, uguali in ogni giorno della materia; 0 = nessun obiettivo.
      `ALTER TABLE subjects ADD COLUMN daily_goal_minutes INTEGER NOT NULL DEFAULT 0`,
      // Trigger del sync rifatti con le due colonne nuove (core/sync/tables.ts), altrimenti non viaggerebbero.
      `DROP TRIGGER IF EXISTS sync_subjects_ins`,
      `DROP TRIGGER IF EXISTS sync_subjects_upd`,
      `DROP TRIGGER IF EXISTS sync_subjects_del`,
      ...syncTracking("subjects", "id", ["name", "created_at", "color", "mode", "work_minutes", "short_break_minutes", "long_break_minutes", "cycles_before_long_break", "archived_at", "study_days", "daily_goal_minutes"]),
    ],
  },
  {
    version: 27,
    description: "Tempo al PC: secondi per ora, app e sito; sessioni senza pausa; limiti (solo su questo computer)",
    statements: [
      // Una riga per giorno locale (YYYY-MM-DD), ora, app e sito ('' fuori dal browser). Mai il titolo della finestra.
      // category: quella automatica al momento del conteggio; le scelte a mano si applicano leggendo
      // (widgets/screentime/lib/classify.ts). first_at/last_at (ms): primo e ultimo secondo contato in quella riga.
      // Non sincronizzate: sono i dati di questo computer (non in core/sync/tables.ts).
      `CREATE TABLE IF NOT EXISTS screentime_usage (
         day TEXT NOT NULL,
         hour INTEGER NOT NULL,
         app_key TEXT NOT NULL,
         site TEXT NOT NULL DEFAULT '',
         app_label TEXT NOT NULL,
         category TEXT NOT NULL,
         seconds INTEGER NOT NULL DEFAULT 0,
         first_at INTEGER NOT NULL,
         last_at INTEGER NOT NULL,
         PRIMARY KEY (day, hour, app_key, site)
       )`,
      // Tratti al PC senza pause di almeno 5 minuti (start_at = inizio, ms): pause e sessione più lunga.
      `CREATE TABLE IF NOT EXISTS screentime_sessions (
         start_at INTEGER PRIMARY KEY,
         end_at INTEGER NOT NULL
       )`,
      // kind: 'app' (target = app_key), 'site' (target = nome del sito), 'category' (target = categoria).
      `CREATE TABLE IF NOT EXISTS screentime_limits (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         kind TEXT NOT NULL,
         target TEXT NOT NULL,
         label TEXT NOT NULL,
         minutes INTEGER NOT NULL,
         warn INTEGER NOT NULL DEFAULT 1,
         created_at INTEGER NOT NULL
       )`,
    ],
  },
  {
    version: 28,
    description: "Tema Vetro: l'immagine di sfondo scelta su questo dispositivo",
    statements: [
      // Una sola riga (id = 1). data_url: JPEG già ridimensionato, come data: URL (core/theme/wallpaper.ts).
      // Non sincronizzata: lo sfondo è di questo dispositivo (non in core/sync/tables.ts).
      `CREATE TABLE IF NOT EXISTS device_wallpaper (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         data_url TEXT NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
    ],
  },
  {
    version: 29,
    description: "Tempo al PC: Opera conta solo come Opera, senza i siti",
    statements: [
      // Le righe di Opera con un sito si sommano in quella senza sito della stessa ora (widgets/screentime/lib/classify.ts).
      `INSERT INTO screentime_usage (day, hour, app_key, site, app_label, category, seconds, first_at, last_at)
       SELECT day, hour, app_key, '', MAX(app_label), 'browser', SUM(seconds), MIN(first_at), MAX(last_at)
       FROM screentime_usage
       WHERE app_key IN ('opera', 'opera_gx', 'opera gx') AND site <> ''
       GROUP BY day, hour, app_key
       ON CONFLICT(day, hour, app_key, site) DO UPDATE SET
         seconds = seconds + excluded.seconds,
         first_at = MIN(first_at, excluded.first_at),
         last_at = MAX(last_at, excluded.last_at)`,
      `DELETE FROM screentime_usage WHERE app_key IN ('opera', 'opera_gx', 'opera gx') AND site <> ''`,
      `UPDATE screentime_usage SET category = 'browser' WHERE app_key IN ('opera', 'opera_gx', 'opera gx')`,
    ],
  },
  {
    version: 30,
    description: "Tempo al PC: niente siti, ogni browser conta come app",
    statements: [
      // Come la 29, per tutti i browser: le righe con un sito si sommano in quella senza sito della stessa ora.
      `INSERT INTO screentime_usage (day, hour, app_key, site, app_label, category, seconds, first_at, last_at)
       SELECT day, hour, app_key, '', MAX(app_label), 'browser', SUM(seconds), MIN(first_at), MAX(last_at)
       FROM screentime_usage
       WHERE site <> ''
       GROUP BY day, hour, app_key
       ON CONFLICT(day, hour, app_key, site) DO UPDATE SET
         seconds = seconds + excluded.seconds,
         category = 'browser',
         first_at = MIN(first_at, excluded.first_at),
         last_at = MAX(last_at, excluded.last_at)`,
      `DELETE FROM screentime_usage WHERE site <> ''`,
      // I browser noti (BROWSER_KEYS di lib/classify.ts) sono sempre "Browser".
      `UPDATE screentime_usage SET category = 'browser' WHERE app_key IN ('chrome', 'msedge', 'firefox', 'opera', 'opera_gx',
       'opera gx', 'brave', 'vivaldi', 'arc', 'zen', 'librewolf', 'waterfox', 'chromium', 'safari', 'google chrome',
       'microsoft edge', 'brave browser')`,
      `DELETE FROM screentime_limits WHERE kind = 'site'`,
    ],
  },
  {
    version: 31,
    description: "Tempo allo schermo: i minuti per app vanno col sync (tabella nuova con id e dispositivo)",
    statements: [
      // Una riga per giorno locale, ora e app di un dispositivo. Al posto di screentime_usage, che non ha un id numerico
      // (serve al sync). origin_device: NULL = contata qui, altrimenti l'id (dei Gruppi) del dispositivo che l'ha
      // contata, come study_sessions. device_kind: 'computer' o 'phone' (filtro e segni della pagina). Niente sito.
      `CREATE TABLE IF NOT EXISTS screen_usage (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         origin_device TEXT,
         device_kind TEXT NOT NULL,
         day TEXT NOT NULL,
         hour INTEGER NOT NULL,
         app_key TEXT NOT NULL,
         app_label TEXT NOT NULL,
         category TEXT NOT NULL,
         seconds INTEGER NOT NULL DEFAULT 0,
         first_at INTEGER NOT NULL,
         last_at INTEGER NOT NULL
       )`,
      // Le righe di qui si sommano per giorno, ora e app (addUsage di widgets/screentime/data/screentimeRepository.ts).
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_screen_usage_here ON screen_usage(day, hour, app_key) WHERE origin_device IS NULL`,
      `CREATE INDEX IF NOT EXISTS idx_screen_usage_day ON screen_usage(day)`,
      // Rieseguita dopo il DROP qui sotto (app chiusa a metà) la copia non deve fallire: la tabella vecchia torna vuota.
      `CREATE TABLE IF NOT EXISTS screentime_usage (
         day TEXT NOT NULL,
         hour INTEGER NOT NULL,
         app_key TEXT NOT NULL,
         site TEXT NOT NULL DEFAULT '',
         app_label TEXT NOT NULL,
         category TEXT NOT NULL,
         seconds INTEGER NOT NULL DEFAULT 0,
         first_at INTEGER NOT NULL,
         last_at INTEGER NOT NULL,
         PRIMARY KEY (day, hour, app_key, site)
       )`,
      // Le righe vecchie vengono per forza da questo computer (Windows o macOS). Dalla 30 il sito è sempre ''.
      `INSERT INTO screen_usage (origin_device, device_kind, day, hour, app_key, app_label, category, seconds, first_at, last_at)
       SELECT NULL, 'computer', u.day, u.hour, u.app_key, u.app_label, u.category, u.seconds, u.first_at, u.last_at
       FROM screentime_usage u
       WHERE u.site = '' AND NOT EXISTS (
         SELECT 1 FROM screen_usage s WHERE s.origin_device IS NULL AND s.day = u.day AND s.hour = u.hour AND s.app_key = u.app_key)`,
      `DROP TABLE IF EXISTS screentime_usage`,
      // Trigger del sync (core/sync/tables.ts). origin_device non cambia mai qui: non serve tra le colonne dei trigger.
      ...syncTracking("screen_usage", "id", ["device_kind", "day", "hour", "app_key", "app_label", "category", "seconds", "first_at", "last_at"]),
    ],
  },
  {
    // Calendario: erano la 27–29 del ramo feat/calendario, mai rilasciate; rinumerate dopo la 31 di dev. Tutte
    // rieseguibili (IF NOT EXISTS, ALTER con duplicate column ignorato, trigger IF NOT EXISTS + INSERT OR IGNORE).
    version: 32,
    description: "Calendario: eventi, sessioni di studio pianificate, categorie, proprietà e note collegate",
    statements: [
      // Categorie degli eventi (colore scelto dall'utente).
      `CREATE TABLE IF NOT EXISTS calendar_categories (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         name TEXT NOT NULL,
         color TEXT NOT NULL,
         position INTEGER NOT NULL DEFAULT 0,
         created_at INTEGER NOT NULL
       )`,
      // Un elemento del calendario: kind 'event' (quadratino) o 'study' (sessione di studio pianificata, cerchio).
      // Istanti in ms; un elemento "tutto il giorno" va da mezzanotte a mezzanotte (locali) del giorno/i.
      // repeat: JSON della regola (widgets/calendar/lib/recurrence.ts), NULL = non si ripete.
      // series_id + original_start: eccezione "solo questa" di una serie (la serie ha l'istante tra gli exdates).
      // parent_id: sessione di studio collegata a un evento. Niente FK: la pulizia la fa il repository.
      // Niente cestino: eliminare cancella la riga (con le sue eccezioni e i suoi collegamenti).
      // props: valori delle proprietà indicizzati per calendar_properties.uid (niente id locali nei JSON, per il sync).
      `CREATE TABLE IF NOT EXISTS calendar_events (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         kind TEXT NOT NULL DEFAULT 'event',
         title TEXT NOT NULL DEFAULT '',
         start_at INTEGER NOT NULL,
         end_at INTEGER NOT NULL,
         all_day INTEGER NOT NULL DEFAULT 0,
         category_id INTEGER,
         subject_id INTEGER,
         parent_id INTEGER,
         series_id INTEGER,
         original_start INTEGER,
         color TEXT,
         repeat TEXT,
         reminders TEXT NOT NULL DEFAULT '[]',
         props TEXT NOT NULL DEFAULT '{}',
         todos TEXT NOT NULL DEFAULT '[]',
         description TEXT NOT NULL DEFAULT '',
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_calendar_events_start ON calendar_events(start_at)`,
      `CREATE INDEX IF NOT EXISTS idx_calendar_events_subject ON calendar_events(subject_id)`,
      `CREATE INDEX IF NOT EXISTS idx_calendar_events_series ON calendar_events(series_id)`,
      // Proprietà personalizzate (stile Notion), comuni a tutti gli eventi. options: JSON delle scelte di 'select'.
      `CREATE TABLE IF NOT EXISTS calendar_properties (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         uid TEXT NOT NULL UNIQUE,
         name TEXT NOT NULL,
         type TEXT NOT NULL,
         options TEXT NOT NULL DEFAULT '[]',
         position INTEGER NOT NULL DEFAULT 0
       )`,
      // Nota del Quaderno collegata a un giorno ('YYYY-MM-DD', riga "giorno") e/o a un evento.
      `CREATE TABLE IF NOT EXISTS calendar_note_links (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         note_id INTEGER NOT NULL,
         day TEXT,
         event_id INTEGER,
         created_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_calendar_note_links_day ON calendar_note_links(day)`,
      `CREATE INDEX IF NOT EXISTS idx_calendar_note_links_event ON calendar_note_links(event_id)`,
    ],
  },
  {
    version: 33,
    description: "Calendario: promemoria spuntati come fatti",
    statements: [
      // Il tipo 'reminder' (campanella, un solo orario) usa kind; done = JSON degli inizi delle occorrenze segnate come
      // fatte (istanti, niente id: pronto per il sync). Un ALTER rieseguito lo ignora il runner (duplicate column).
      `ALTER TABLE calendar_events ADD COLUMN done TEXT NOT NULL DEFAULT '[]'`,
    ],
  },
  {
    version: 34,
    description: "Sync tra dispositivi: anche il Calendario (categorie, proprietà, elementi, note collegate)",
    statements: [
      // Stesse colonne di core/sync/tables.ts. Le righe che ci sono già ricevono subito il loro id globale.
      // Restano di questo dispositivo: l'ultima vista e l'ultimo controllo dei promemoria (meta).
      ...syncTracking("calendar_categories", "id", ["name", "color", "position", "created_at"]),
      ...syncTracking("calendar_properties", "id", ["uid", "name", "type", "options", "position"]),
      ...syncTracking("calendar_events", "id", ["kind", "title", "start_at", "end_at", "all_day", "category_id", "subject_id", "parent_id", "series_id", "original_start", "color", "repeat", "reminders", "props", "todos", "description", "done", "created_at", "updated_at"]),
      ...syncTracking("calendar_note_links", "id", ["note_id", "day", "event_id", "created_at"]),
    ],
  },
  {
    // Era la 32 del ramo feat/tempo-widget-a, mai rilasciata: rinumerata dopo le 32–34 del Calendario (1.0.17).
    // Rieseguibile: l'ALTER già fatto lo ignora il runner (duplicate column).
    version: 35,
    description: "Tempo allo schermo: un limite può bloccare l'app quando finisce il tempo (solo Windows)",
    statements: [
      // 1 = a tempo finito una schermata copre l'app (src-tauri/src/screen_block.rs). La tabella resta locale.
      `ALTER TABLE screentime_limits ADD COLUMN block INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    version: 36,
    description: "Calendario: piani di preparazione agli esami (Pianificatore a ritroso), con il sync",
    statements: [
      // Un piano per esame (widgets/calendar/lib/planner.ts). Va col sync: lo stesso piano su PC e telefono, e la
      // generazione deterministica (stessi input → stesse sessioni) ha bisogno degli stessi parametri ovunque.
      // exam_id: l'evento dell'esame; subject_id: la materia presa dall'esame alla creazione. Niente FK (come il
      // Calendario: la pulizia la fa widgets/calendar/data/planRepository.ts) e niente UNIQUE su exam_id: un vincolo
      // violato al pull fermerebbe tutto il giro di sync (due piani per un esame: si usa il più recente).
      // target_minutes e daily_max_minutes: minuti di calendario (blocchi con le pause brevi del pomodoro).
      // study_days: bitmask come subjects.study_days (0 = tutti). start_day: giorno locale 'YYYY-MM-DD' da cui parte.
      // slots: JSON [{slot, start, end}] delle sessioni future non fissate dell'ultima generazione: dopo un sync la
      // riconciliazione toglie le sessioni del piano che non ci sono (due ridistribuzioni diverse fatte offline).
      `CREATE TABLE IF NOT EXISTS study_plans (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         exam_id INTEGER NOT NULL,
         subject_id INTEGER NOT NULL,
         target_minutes INTEGER NOT NULL,
         study_days INTEGER NOT NULL DEFAULT 0,
         daily_max_minutes INTEGER NOT NULL,
         light_last_day INTEGER NOT NULL DEFAULT 1,
         start_day TEXT NOT NULL,
         slots TEXT NOT NULL DEFAULT '[]',
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_study_plans_exam ON study_plans(exam_id)`,
      // Sessioni generate da un piano (tutte col sync, come il resto dell'elemento): plan_id = il piano;
      // plan_pinned = 1 se l'utente l'ha spostata o modificata (ridistribuire non la tocca più);
      // plan_slot = 'YYYY-MM-DD#n' (giorno e indice del blocco): con l'esame dà l'id globale deterministico della
      // sessione, così due dispositivi che generano lo stesso piano offline non la duplicano.
      `ALTER TABLE calendar_events ADD COLUMN plan_id INTEGER`,
      `ALTER TABLE calendar_events ADD COLUMN plan_pinned INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE calendar_events ADD COLUMN plan_slot TEXT`,
      `CREATE INDEX IF NOT EXISTS idx_calendar_events_plan ON calendar_events(plan_id)`,
      // Trigger del sync rifatti con le colonne nuove (core/sync/tables.ts), più quelli della tabella nuova.
      `DROP TRIGGER IF EXISTS sync_calendar_events_ins`,
      `DROP TRIGGER IF EXISTS sync_calendar_events_upd`,
      `DROP TRIGGER IF EXISTS sync_calendar_events_del`,
      ...syncTracking("calendar_events", "id", ["kind", "title", "start_at", "end_at", "all_day", "category_id", "subject_id", "parent_id", "series_id", "original_start", "color", "repeat", "reminders", "props", "todos", "description", "done", "created_at", "updated_at", "plan_id", "plan_pinned", "plan_slot"]),
      ...syncTracking("study_plans", "id", ["exam_id", "subject_id", "target_minutes", "study_days", "daily_max_minutes", "light_last_day", "start_day", "slots", "created_at", "updated_at"]),
    ],
  },
  {
    version: 37,
    description: "Calendario: categorie mostrate nella Clessidra delle scadenze",
    statements: [
      // 1 = gli eventi della categoria sono scadenze della Clessidra (core/calendar/deadlines.ts). Va col sync: è una
      // scelta dell'utente su cosa conta come scadenza, uguale su PC e telefono. 0 per tutte: niente deduzioni dal nome.
      `ALTER TABLE calendar_categories ADD COLUMN show_in_hourglass INTEGER NOT NULL DEFAULT 0`,
      // Trigger del sync rifatti con la colonna nuova (core/sync/tables.ts).
      `DROP TRIGGER IF EXISTS sync_calendar_categories_ins`,
      `DROP TRIGGER IF EXISTS sync_calendar_categories_upd`,
      `DROP TRIGGER IF EXISTS sync_calendar_categories_del`,
      ...syncTracking("calendar_categories", "id", ["name", "color", "position", "created_at", "show_in_hourglass"]),
    ],
  },
  {
    version: 38,
    description: "Studio: Pixy guardiano della concentrazione (distrazioni dei pomodori, app consentite per materia)",
    statements: [
      // Secondi passati su app che distraggono durante la sessione e i loro tratti (widgets/study/timer/focusGuard.ts):
      // JSON con inizio e fine in secondi dall'inizio della sessione e il NOME del programma, mai il titolo della
      // finestra. NULL = sessione senza Guardiano (telefono, Guardiano spento, versioni vecchie). Vanno col sync tra i
      // propri dispositivi; ai Gruppi arrivano solo i minuti (social/modules/study/ legge solo duration_seconds).
      // Non tolgono nulla a duration_seconds né alla progressione.
      `ALTER TABLE study_sessions ADD COLUMN distraction_seconds INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE study_sessions ADD COLUMN distraction_json TEXT`,
      // App consentite per la materia (JSON [{k, n}], '' = nessuna). Col sync: la materia ha un id diverso su ogni
      // dispositivo, quindi non può stare in un'impostazione.
      `ALTER TABLE subjects ADD COLUMN allowed_apps TEXT NOT NULL DEFAULT ''`,
      // Trigger del sync rifatti con le colonne nuove (core/sync/tables.ts).
      `DROP TRIGGER IF EXISTS sync_study_sessions_ins`,
      `DROP TRIGGER IF EXISTS sync_study_sessions_upd`,
      `DROP TRIGGER IF EXISTS sync_study_sessions_del`,
      ...syncTracking("study_sessions", "id", ["subject_id", "started_at", "ended_at", "duration_seconds", "distraction_seconds", "distraction_json"]),
      `DROP TRIGGER IF EXISTS sync_subjects_ins`,
      `DROP TRIGGER IF EXISTS sync_subjects_upd`,
      `DROP TRIGGER IF EXISTS sync_subjects_del`,
      ...syncTracking("subjects", "id", ["name", "created_at", "color", "mode", "work_minutes", "short_break_minutes", "long_break_minutes", "cycles_before_long_break", "archived_at", "study_days", "daily_goal_minutes", "allowed_apps"]),
    ],
  },
  {
    version: 39,
    description: "Notes: indice delle frasi collegabili (collegamenti @ a una frase)",
    statements: [
      // Indice delle frasi collegabili (<span data-anchor>, widgets/notes/lib/anchors.ts) per il menu "@" e le
      // etichette: si ricalcola a ogni salvataggio della pagina dal suo HTML, come note_bookmarks. Non va col sync
      // (lo rifà ogni dispositivo dalle pagine arrivate). Niente FK, come le altre tabelle delle Note.
      `CREATE TABLE IF NOT EXISTS note_anchors (
         id TEXT PRIMARY KEY,
         note_id INTEGER NOT NULL,
         page_id INTEGER NOT NULL,
         text TEXT NOT NULL,
         position INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_note_anchors_note ON note_anchors(note_id)`,
      `CREATE INDEX IF NOT EXISTS idx_note_anchors_page ON note_anchors(page_id)`,
    ],
  },
  {
    version: 40,
    description: "Carrello: carrelli con campi personalizzati, prodotti da comprare e foto",
    statements: [
      // Carrelli (widgets/cart/). color: nome del colore ('tinta1'…'tinta4'), mai un esadecimale: quello vero è un token
      // del tema. fields: JSON [{id uuid, name, type, options?}].
      `CREATE TABLE IF NOT EXISTS carts (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         name TEXT NOT NULL,
         color TEXT NOT NULL,
         position INTEGER NOT NULL DEFAULT 0,
         created_at INTEGER NOT NULL,
         fields TEXT NOT NULL DEFAULT '[]'
       )`,
      // Prodotti. cart_id NULL = "Senza carrello" (niente FK, come le altre tabelle: la pulizia la fa cartRepository.ts).
      // Prezzi in centesimi interi, NULL = manca. price_cents è l'ultimo conosciuto, saved_price_cents quello di partenza
      // con cui si confronta. field_values: JSON {id del campo: testo}, anche di campi di altri carrelli (nascosti).
      // request_id: uuid della richiesta dell'estensione, per non salvarla due volte. L'indice è unico, quindi la colonna
      // NON deve andare col sync: un vincolo violato al pull fermerebbe tutto il giro.
      `CREATE TABLE IF NOT EXISTS cart_items (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         cart_id INTEGER,
         name TEXT NOT NULL,
         price_cents INTEGER,
         currency TEXT NOT NULL DEFAULT 'EUR',
         shop TEXT NOT NULL DEFAULT '',
         url TEXT NOT NULL DEFAULT '',
         quantity INTEGER NOT NULL DEFAULT 1,
         priority TEXT NOT NULL DEFAULT 'media',
         note TEXT NOT NULL DEFAULT '',
         field_values TEXT NOT NULL DEFAULT '{}',
         saved_at INTEGER NOT NULL,
         bought_at INTEGER,
         saved_price_cents INTEGER,
         saved_price_at INTEGER,
         price_read_at INTEGER,
         request_id TEXT,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON cart_items(cart_id)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_cart_items_request ON cart_items(request_id)`,
      // Foto a parte, così gli elenchi non le caricano: JPEG già ridotto (480 px, 150 KB) come data URL.
      `CREATE TABLE IF NOT EXISTS cart_photos (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         item_id INTEGER NOT NULL,
         data TEXT NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_cart_photos_item ON cart_photos(item_id)`,
    ],
  },
  {
    version: 41,
    description: "Carrello: sync tra i propri dispositivi",
    statements: [
      // Trigger del sync per le tabelle della 40 (core/sync/tables.ts). cart_items.request_id resta fuori di proposito:
      // ha un indice unico e serve solo al ponte di questo computer.
      ...syncTracking("carts", "id", ["name", "color", "position", "created_at", "fields"]),
      ...syncTracking("cart_items", "id", ["cart_id", "name", "price_cents", "currency", "shop", "url", "quantity", "priority", "note", "field_values", "saved_at", "bought_at", "saved_price_cents", "saved_price_at", "price_read_at", "updated_at"]),
      ...syncTracking("cart_photos", "id", ["item_id", "data", "updated_at"]),
    ],
  },
  {
    version: 42,
    description: "In arrivo: caselle email, email scaricate e regole delle importanti (solo su questo dispositivo)",
    statements: [
      // Nata come 39 e spostata: la 39 pubblicata con la 1.0.18 è l'indice delle frasi. Un database che aveva già la vecchia
      // 39 (email) ha saltato quell'indice, quindi qui si ricrea. Tutto è "se non esiste": chi ha già email e frasi non perde
      // niente.
      `CREATE TABLE IF NOT EXISTS note_anchors (
         id TEXT PRIMARY KEY,
         note_id INTEGER NOT NULL,
         page_id INTEGER NOT NULL,
         text TEXT NOT NULL,
         position INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_note_anchors_note ON note_anchors(note_id)`,
      `CREATE INDEX IF NOT EXISTS idx_note_anchors_page ON note_anchors(page_id)`,
      // Tabelle SOLO LOCALI: mai in core/sync/tables.ts (le email restano sul computer che le scarica). La password o
      // l'accesso di una casella non stanno qui ma nel portachiavi (voce `posta_<id>`, src-tauri/src/mail/).
      // uid_validity NULL = casella mai scaricata; last_uid = ultimo UID visto nella Posta in arrivo; error = codice
      // dell'ultimo giro fallito (auth, rete…), NULL se è andato bene.
      `CREATE TABLE IF NOT EXISTS mail_accounts (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        address TEXT NOT NULL,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        uid_validity INTEGER,
        last_uid INTEGER NOT NULL DEFAULT 0,
        checked_at INTEGER,
        error TEXT,
        created_at INTEGER NOT NULL
      )`,
      // Le email (ultimi 30 giorni). body_html è l'HTML dell'email così com'è, NON fidato: si mostra solo dopo
      // core/mail/mailHtml.ts. category = pacco | abbo | esame | NULL (core/mail/rules.ts), ricalcolata quando cambiano
      // le regole. read_at = letta nella dashboard (sul server non cambia nulla).
      `CREATE TABLE IF NOT EXISTS mail_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL,
        uid INTEGER NOT NULL,
        from_name TEXT NOT NULL DEFAULT '',
        from_addr TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        date_ms INTEGER NOT NULL,
        snippet TEXT NOT NULL DEFAULT '',
        body_text TEXT,
        body_html TEXT,
        attachments_json TEXT NOT NULL DEFAULT '[]',
        too_big INTEGER NOT NULL DEFAULT 0,
        web_id TEXT,
        category TEXT,
        read_at INTEGER,
        fetched_at INTEGER NOT NULL,
        UNIQUE(account_id, uid)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_mail_messages_date ON mail_messages(date_ms)`,
      // Categorie fisse: modo (or = mittente oppure parola, and = mittente e parola) e notifica di sistema.
      `CREATE TABLE IF NOT EXISTS mail_categories (
        key TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        notify INTEGER NOT NULL DEFAULT 1
      )`,
      `INSERT OR IGNORE INTO mail_categories (key, mode, notify) VALUES ('esame', 'and', 1), ('pacco', 'or', 1), ('abbo', 'or', 1)`,
      // kind = from (mittente) | word (parola); value già normalizzato (minuscole, senza accenti).
      `CREATE TABLE IF NOT EXISTS mail_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        kind TEXT NOT NULL,
        value TEXT NOT NULL,
        UNIQUE(category, kind, value)
      )`,
      // Regole di partenza (le stesse di DEFAULT_RULES in core/mail/rules.ts): strette apposta contro le pubblicità.
      // Solo se non ce ne sono: chi viene dalla vecchia 39 può averne cancellate, e non devono tornare.
      `INSERT OR IGNORE INTO mail_rules (category, kind, value) SELECT * FROM (VALUES
         ('pacco', 'from', 'poste italiane'),
         ('pacco', 'from', 'posteitaliane'),
         ('pacco', 'from', 'brt'),
         ('pacco', 'from', 'gls'),
         ('pacco', 'from', 'dhl'),
         ('pacco', 'from', 'sda'),
         ('pacco', 'from', 'ups'),
         ('pacco', 'from', 'fedex'),
         ('pacco', 'from', 'inpost'),
         ('pacco', 'from', 'tnt'),
         ('pacco', 'word', 'spedito'),
         ('pacco', 'word', 'spedita'),
         ('pacco', 'word', 'spediti'),
         ('pacco', 'word', 'in consegna'),
         ('pacco', 'word', 'consegnato'),
         ('pacco', 'word', 'consegnata'),
         ('pacco', 'word', 'consegna prevista'),
         ('pacco', 'word', 'in transito'),
         ('pacco', 'word', 'tracciamento'),
         ('pacco', 'word', 'traccia il pacco'),
         ('pacco', 'word', 'il tuo pacco'),
         ('pacco', 'word', 'i tuoi pacchi'),
         ('abbo', 'word', 'il tuo abbonamento'),
         ('abbo', 'word', 'rinnovo'),
         ('abbo', 'word', 'rinnovato'),
         ('abbo', 'word', 'si rinnova'),
         ('abbo', 'word', 'addebito'),
         ('abbo', 'word', 'addebitato'),
         ('abbo', 'word', 'ricevuta di pagamento'),
         ('abbo', 'word', 'pagamento ricevuto'),
         ('abbo', 'word', 'pagamento non riuscito'),
         ('abbo', 'word', 'problema con il pagamento'),
         ('abbo', 'word', 'fattura'),
         ('abbo', 'word', 'periodo di prova'),
         ('esame', 'from', 'unipg.it'),
         ('esame', 'word', 'appello'),
         ('esame', 'word', 'appelli'),
         ('esame', 'word', 'esame'),
         ('esame', 'word', 'esami'),
         ('esame', 'word', 'verbalizzazione'),
         ('esame', 'word', 'verbalizzato'),
         ('esame', 'word', 'prova scritta'),
         ('esame', 'word', 'prova orale'),
         ('esame', 'word', 'esito'),
         ('esame', 'word', 'voto'),
         ('esame', 'word', 'prenotazione')) WHERE NOT EXISTS (SELECT 1 FROM mail_rules)`,
    ],
  },
];
