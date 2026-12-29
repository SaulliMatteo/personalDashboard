/*
 * Prove del tracciamento locale del sync (migrazione 23 di core/db/migrations.ts) su un SQLite vero (node:sqlite):
 * tutte le migrazioni da zero come le esegue l'app, poi i trigger e la coerenza con core/sync/tables.ts.
 * Lancio (da questa cartella del repo):
 *   npx rolldown scripts/sync/schema.test.mts --file node_modules/.tmp/sync-schema.test.mjs --platform node
 *   node node_modules/.tmp/sync-schema.test.mjs
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../../src/core/db/migrations";
import { SYNC_TABLES } from "../../src/core/sync/tables";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (error) {
    console.error(`FALLITO: ${name}`);
    throw error;
  }
}

/** Come runMigrations di core/db/index.ts: in ordine, "duplicate column" ignorato. */
function migrate(db: DatabaseSync, upTo = Infinity) {
  const current = Number((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
  for (const m of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (m.version <= current || m.version > upTo) continue;
    for (const statement of m.statements) {
      try {
        db.exec(statement);
      } catch (error) {
        if (!String(error).includes("duplicate column name")) throw error;
      }
    }
    db.exec(`PRAGMA user_version = ${m.version}`);
  }
}

// node:sqlite dà oggetti senza prototipo: copiati, così deepStrictEqual li confronta con oggetti normali
const all = <T,>(db: DatabaseSync, sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params).map((r) => ({ ...r })) as T[];
const one = <T,>(db: DatabaseSync, sql: string, ...params: (string | number | null)[]) => db.prepare(sql).get(...params) as T;
const count = (db: DatabaseSync, sql: string, ...params: (string | number | null)[]) => Number(Object.values(one<Record<string, number>>(db, sql, ...params))[0]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const SUBJECT = `INSERT INTO subjects (name, created_at, mode, work_minutes, short_break_minutes, long_break_minutes, cycles_before_long_break)
                 VALUES (?, 1, 'pomodoro', 25, 5, 15, 4)`;
const SETTING = `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`;

/** Un DB fermo alla 22 con qualche riga, poi portato all'ultima versione. */
function upgradedDb() {
  const db = new DatabaseSync(":memory:");
  migrate(db, 22);
  db.prepare(SUBJECT).run("Esistente");
  db.prepare(SETTING).run("userName", '"Matteo"');
  migrate(db);
  return db;
}

test("tutte le migrazioni da zero, e rieseguite non cambiano nulla", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db);
  const last = Math.max(...MIGRATIONS.map((m) => m.version));
  assert.equal(count(db, "PRAGMA user_version"), last);
  db.exec("PRAGMA user_version = 22");
  migrate(db);
  assert.equal(count(db, "PRAGMA user_version"), last);
  assert.equal(one<{ integrity_check: string }>(db, "PRAGMA integrity_check").integrity_check, "ok");
});

test("tables.ts e la migrazione 23 hanno le stesse colonne, e le colonne esistono", () => {
  const db = upgradedDb();
  for (const spec of SYNC_TABLES) {
    const existing = all<{ name: string }>(db, `PRAGMA table_info(${spec.table})`).map((c) => c.name);
    for (const column of [spec.key, ...spec.columns]) assert.ok(existing.includes(column), `${spec.table}.${column}`);
    const trigger = one<{ sql: string } | undefined>(db, "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?", `sync_${spec.table}_upd`);
    assert.ok(trigger, `trigger di ${spec.table}`);
    const watched = /UPDATE OF ([^]*?) ON /.exec(trigger.sql)?.[1].split(",").map((c) => c.trim());
    // origin_device lo scrive solo il sync (con i trigger zitti): non è tra quelle osservate
    assert.deepEqual(watched, spec.columns.filter((c) => c !== "origin_device"), spec.table);
  }
});

test("le righe che c'erano già ricevono un id globale; il registro parte vuoto", () => {
  const db = upgradedDb();
  const uid = one<{ uid: string }>(db, "SELECT uid FROM sync_map WHERE tbl = 'subjects'").uid;
  assert.match(uid, UUID);
  assert.equal(one<{ uid: string }>(db, "SELECT uid FROM sync_map WHERE tbl = 'settings' AND local_id = 'userName'").uid, "userName");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0);
});

test("insert: id globale nuovo e riga nel registro con l'ora giusta", () => {
  const db = upgradedDb();
  const before = Date.now();
  db.prepare(SUBJECT).run("Nuova");
  const row = one<{ tbl: string; changed_at: number; deleted: number }>(db, "SELECT tbl, changed_at, deleted FROM sync_outbox");
  assert.equal(row.tbl, "subjects");
  assert.equal(row.deleted, 0);
  assert.ok(Math.abs(row.changed_at - before) < 2000, "millisecondi come Date.now()");
  const uids = all<{ uid: string }>(db, "SELECT uid FROM sync_map WHERE tbl = 'subjects'").map((r) => r.uid);
  assert.equal(new Set(uids).size, 2);
  assert.ok(uids.every((u) => UUID.test(u)));
});

test("update: solo se cambia una colonna sincronizzata; più modifiche = una riga", () => {
  const db = upgradedDb();
  const id = Number(db.prepare("INSERT INTO notes (folder_id, title, tags, starred, created_at, updated_at) VALUES (NULL, 'n', '[]', 0, 1, 1)").run().lastInsertRowid);
  db.exec("DELETE FROM sync_outbox");
  db.prepare("UPDATE notes SET synced_at = 5, disk_path = 'x' WHERE id = ?").run(id);
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0, "copia su disco: non conta");
  db.prepare("UPDATE notes SET title = 'n' WHERE id = ?").run(id);
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0, "stesso valore: non conta");
  db.prepare("UPDATE notes SET title = 'm' WHERE id = ?").run(id);
  db.prepare("UPDATE notes SET title = 'z' WHERE id = ?").run(id);
  assert.deepEqual(all(db, "SELECT tbl, local_id, deleted FROM sync_outbox"), [{ tbl: "notes", local_id: id, deleted: 0 }]);
});

test("delete: segnata come cancellata, l'id globale resta per mandarla", () => {
  const db = upgradedDb();
  const id = Number(db.prepare("INSERT INTO notes (folder_id, title, tags, starred, created_at, updated_at) VALUES (NULL, 'n', '[]', 0, 1, 1)").run().lastInsertRowid);
  db.prepare("DELETE FROM notes WHERE id = ?").run(id);
  assert.deepEqual(all(db, "SELECT tbl, local_id, deleted FROM sync_outbox"), [{ tbl: "notes", local_id: id, deleted: 1 }]);
  assert.equal(count(db, "SELECT count(*) FROM sync_map WHERE tbl = 'notes' AND local_id = ?", id), 1);
});

test("impostazioni salvate con UPSERT (come settingsRepository): una riga, id = chiave", () => {
  const db = upgradedDb();
  db.prepare(SETTING).run("theme", '"opaco"');
  db.prepare(SETTING).run("theme", '"notte"');
  db.prepare(SETTING).run("userName", '"Mat"');
  assert.deepEqual(all(db, "SELECT tbl, local_id, deleted FROM sync_outbox ORDER BY local_id"), [
    { tbl: "settings", local_id: "theme", deleted: 0 },
    { tbl: "settings", local_id: "userName", deleted: 0 },
  ]);
  assert.equal(one<{ uid: string }>(db, "SELECT uid FROM sync_map WHERE tbl = 'settings' AND local_id = 'theme'").uid, "theme");
});

test("mentre si applica il cloud (applying = 1) i trigger tacciono", () => {
  const db = upgradedDb();
  db.exec("UPDATE sync_state SET value = 1 WHERE key = 'applying'");
  db.prepare(SUBJECT).run("Dal cloud");
  db.prepare(SETTING).run("theme", '"opaco"');
  db.exec("UPDATE subjects SET name = 'Rinominata' WHERE name = 'Esistente'");
  db.exec("DELETE FROM settings WHERE key = 'userName'");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0);
  assert.equal(count(db, "SELECT count(*) FROM sync_map WHERE tbl = 'subjects'"), 1, "l'id globale lo scrive il sync, non il trigger");
  db.exec("UPDATE sync_state SET value = 0 WHERE key = 'applying'");
  db.exec("UPDATE subjects SET name = 'Di nuovo' WHERE name = 'Rinominata'");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 1);
});

test("le sessioni hanno origin_device, NULL di default (= fatte qui)", () => {
  const db = upgradedDb();
  db.prepare("INSERT INTO study_sessions (subject_id, started_at, ended_at, duration_seconds) VALUES (1, 1, 2, 1)").run();
  assert.equal(one<{ origin_device: string | null }>(db, "SELECT origin_device FROM study_sessions").origin_device, null);
});

test("Tempo allo schermo: l'UPSERT dei minuti (come addUsage) tiene una riga e una voce nel registro", () => {
  const db = upgradedDb();
  const add = db.prepare(`INSERT INTO screen_usage (origin_device, device_kind, day, hour, app_key, app_label, category, seconds, first_at, last_at)
    VALUES (NULL, 'computer', '2026-11-14', 10, 'code', 'VS Code', 'coding', ?, ?, ?)
    ON CONFLICT (day, hour, app_key) WHERE origin_device IS NULL DO UPDATE SET
      seconds = seconds + excluded.seconds, first_at = MIN(first_at, excluded.first_at), last_at = MAX(last_at, excluded.last_at)`);
  add.run(30, 100, 200);
  add.run(30, 300, 400);
  assert.deepEqual(all(db, "SELECT seconds, first_at, last_at FROM screen_usage"), [{ seconds: 60, first_at: 100, last_at: 400 }]);
  assert.deepEqual(all(db, "SELECT tbl, deleted FROM sync_outbox"), [{ tbl: "screen_usage", deleted: 0 }]);
  // la stessa ora e app di un altro dispositivo è un'altra riga
  db.prepare(`INSERT INTO screen_usage (origin_device, device_kind, day, hour, app_key, app_label, category, seconds, first_at, last_at)
    VALUES ('telefono', 'phone', '2026-11-14', 10, 'code', 'VS Code', 'coding', 5, 1, 2)`).run();
  assert.equal(count(db, "SELECT count(*) FROM screen_usage"), 2);
});

test("Pianificatore (migrazione 36): piani nel registro; le colonne del piano sugli eventi viaggiano", () => {
  const db = upgradedDb();
  db.exec(`INSERT INTO calendar_events (kind, title, start_at, end_at, created_at, updated_at) VALUES ('event', 'Esame', 10, 20, 1, 1)`);
  db.exec(`INSERT INTO study_plans (exam_id, subject_id, target_minutes, daily_max_minutes, start_day, created_at, updated_at)
           VALUES (1, 1, 600, 180, '2026-12-01', 1, 1)`);
  const plan = one<{ study_days: number; light_last_day: number; slots: string }>(db, "SELECT study_days, light_last_day, slots FROM study_plans");
  assert.deepEqual({ ...plan }, { study_days: 0, light_last_day: 1, slots: "[]" });
  db.exec(`INSERT INTO calendar_events (kind, title, start_at, end_at, plan_id, plan_slot, created_at, updated_at) VALUES ('study', '', 30, 40, 1, '2026-12-01#0', 1, 1)`);
  assert.equal(one<{ plan_pinned: number }>(db, "SELECT plan_pinned FROM calendar_events WHERE plan_id = 1").plan_pinned, 0);
  db.exec("DELETE FROM sync_outbox");
  // fissare una sessione è una modifica da mandare; così cambiare gli slot del piano
  db.exec("UPDATE calendar_events SET plan_pinned = 1 WHERE plan_id = 1");
  db.exec(`UPDATE study_plans SET slots = '[{"slot":"x"}]'`);
  assert.deepEqual(all(db, "SELECT tbl, deleted FROM sync_outbox ORDER BY tbl"), [
    { tbl: "calendar_events", deleted: 0 },
    { tbl: "study_plans", deleted: 0 },
  ]);
  db.exec("DELETE FROM study_plans");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox WHERE tbl = 'study_plans' AND deleted = 1"), 1);
});

test("Clessidra (migrazione 37): il flag della categoria parte spento e accenderlo è una modifica da mandare", () => {
  const db = upgradedDb();
  db.exec(`INSERT INTO calendar_categories (name, color, position, created_at) VALUES ('Esami', '#ff0000', 0, 1)`);
  assert.equal(one<{ show_in_hourglass: number }>(db, "SELECT show_in_hourglass FROM calendar_categories").show_in_hourglass, 0);
  db.exec("DELETE FROM sync_outbox");
  db.exec("UPDATE calendar_categories SET show_in_hourglass = 1");
  assert.deepEqual(all(db, "SELECT tbl, deleted FROM sync_outbox"), [{ tbl: "calendar_categories", deleted: 0 }]);
  // riscrivere lo stesso valore non manda niente
  db.exec("DELETE FROM sync_outbox");
  db.exec("UPDATE calendar_categories SET show_in_hourglass = 1");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0);
  // una categoria che c'era prima della 37 resta nel registro col suo id globale e prende il default
  const old = new DatabaseSync(":memory:");
  migrate(old, 36);
  old.exec(`INSERT INTO calendar_categories (name, color, position, created_at) VALUES ('Vecchia', '#00ff00', 0, 1)`);
  const uid = one<{ uid: string }>(old, "SELECT uid FROM sync_map WHERE tbl = 'calendar_categories'").uid;
  migrate(old);
  assert.equal(one<{ uid: string }>(old, "SELECT uid FROM sync_map WHERE tbl = 'calendar_categories'").uid, uid);
  assert.equal(one<{ show_in_hourglass: number }>(old, "SELECT show_in_hourglass FROM calendar_categories").show_in_hourglass, 0);
});

test("Guardiano (migrazione 38): colonne nuove coi default; cambiarle è una modifica da mandare", () => {
  const db = upgradedDb();
  db.exec(`INSERT INTO subjects (name, created_at) VALUES ('Fisica', 1)`);
  db.exec(`INSERT INTO study_sessions (subject_id, started_at, ended_at, duration_seconds) VALUES (1, 1, 2, 1)`);
  assert.deepEqual({ ...one(db, "SELECT distraction_seconds, distraction_json FROM study_sessions") }, { distraction_seconds: 0, distraction_json: null });
  assert.equal(one<{ allowed_apps: string }>(db, "SELECT allowed_apps FROM subjects").allowed_apps, "");
  db.exec("DELETE FROM sync_outbox");
  db.exec(`UPDATE subjects SET allowed_apps = '[{"k":"vlc","n":"VLC"}]'`);
  db.exec(`UPDATE study_sessions SET distraction_seconds = 5, distraction_json = '{}'`);
  assert.deepEqual(all(db, "SELECT DISTINCT tbl FROM sync_outbox ORDER BY tbl"), [{ tbl: "study_sessions" }, { tbl: "subjects" }]);
  // le colonne di prima restano tracciate dai trigger rifatti
  db.exec("DELETE FROM sync_outbox");
  db.exec("UPDATE subjects SET daily_goal_minutes = 30");
  db.exec("UPDATE study_sessions SET duration_seconds = 2");
  assert.equal(count(db, "SELECT count(DISTINCT tbl) FROM sync_outbox"), 2);
  // una sessione di prima della 38 tiene il suo id globale e resta "senza Guardiano"
  const old = new DatabaseSync(":memory:");
  migrate(old, 37);
  old.exec(`INSERT INTO subjects (name, created_at) VALUES ('Vecchia', 1)`);
  old.exec(`INSERT INTO study_sessions (subject_id, started_at, ended_at, duration_seconds) VALUES (1, 1, 2, 1)`);
  const uid = one<{ uid: string }>(old, "SELECT uid FROM sync_map WHERE tbl = 'study_sessions'").uid;
  migrate(old);
  assert.equal(one<{ uid: string }>(old, "SELECT uid FROM sync_map WHERE tbl = 'study_sessions'").uid, uid);
  assert.equal(one<{ distraction_json: string | null }>(old, "SELECT distraction_json FROM study_sessions").distraction_json, null);
});

test("Carrello (migrazione 41): righe della 40 con un id globale, modifiche nel registro, request_id no", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db, 40);
  db.exec(`INSERT INTO carts (name, color, created_at) VALUES ('Regali', 'tinta1', 1)`);
  db.exec(`INSERT INTO cart_items (cart_id, name, saved_at, updated_at, request_id) VALUES (1, 'Cuffie', 1, 1, 'r1')`);
  db.exec(`INSERT INTO cart_photos (item_id, data, updated_at) VALUES (1, 'data:image/jpeg;base64,AA', 1)`);
  migrate(db);
  for (const t of ["carts", "cart_items", "cart_photos"]) assert.match(one<{ uid: string }>(db, "SELECT uid FROM sync_map WHERE tbl = ?", t).uid, UUID, t);
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0);
  db.exec("UPDATE cart_items SET request_id = 'r2'");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0, "l'id della richiesta resta qui");
  // cambiare un prezzo non rimanda la foto
  db.exec("UPDATE cart_items SET price_cents = 100");
  assert.deepEqual(all(db, "SELECT tbl, deleted FROM sync_outbox"), [{ tbl: "cart_items", deleted: 0 }]);
});

test("le tabelle non sincronizzate non finiscono nel registro", () => {
  const db = upgradedDb();
  db.exec("INSERT INTO meta (key, value) VALUES ('x', 'y')");
  db.exec("INSERT INTO dashboard_layout (widget_id, x, y, w, h) VALUES ('clock', 0, 0, 1, 1)");
  db.exec("UPDATE timer_state SET subject_id = subject_id");
  assert.equal(count(db, "SELECT count(*) FROM sync_outbox"), 0);
});

console.log(`OK: ${passed} prove superate`);
