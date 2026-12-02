import { getDatabase } from "../../../core/db/client";
import type { UsageDelta } from "../lib/aggregate";
import type { LimitKind, ScreenLimit } from "../lib/limits";
import type { Session } from "../lib/sessions";
import type { DeviceKind, UsageRow } from "../lib/summary";

/**
 * Tutto l'SQL di Tempo allo schermo. `screen_usage` (migrazione 31) va col sync (core/sync/tables.ts): ci sono anche
 * le righe arrivate dagli altri dispositivi (`origin_device` non NULL); sessioni e limiti (migrazione 27) restano di
 * questo dispositivo. Nessun titolo di finestra arriva qui: solo app, categoria e secondi.
 */

interface UsageDbRow {
  origin_device: string | null;
  device_kind: string;
  day: string;
  hour: number;
  app_key: string;
  app_label: string;
  category: string;
  seconds: number;
  first_at: number;
  last_at: number;
}

const toUsage = (r: UsageDbRow): UsageRow => ({
  device: r.device_kind === "phone" ? "phone" : "computer",
  local: r.origin_device === null,
  day: r.day,
  hour: r.hour,
  appKey: r.app_key,
  appLabel: r.app_label,
  category: r.category,
  seconds: r.seconds,
  firstAt: r.first_at,
  lastAt: r.last_at,
});

/** Somma i secondi nuovi di questo dispositivo (una riga per giorno, ora e app). */
export async function addUsage(device: DeviceKind, deltas: UsageDelta[]): Promise<void> {
  if (deltas.length === 0) return;
  const db = await getDatabase();
  for (const d of deltas) {
    await db.execute(
      `INSERT INTO screen_usage (origin_device, device_kind, day, hour, app_key, app_label, category, seconds, first_at, last_at)
       VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (day, hour, app_key) WHERE origin_device IS NULL DO UPDATE SET
         seconds = seconds + excluded.seconds,
         app_label = excluded.app_label,
         category = excluded.category,
         first_at = MIN(first_at, excluded.first_at),
         last_at = MAX(last_at, excluded.last_at)`,
      [device, d.day, d.hour, d.appKey, d.appLabel, d.category, d.seconds, d.firstAt, d.lastAt]
    );
  }
}

/** Righe di tutti i dispositivi dei giorni da `fromDay` a `toDay` compresi ("YYYY-MM-DD"). */
export async function usageBetween(fromDay: string, toDay: string): Promise<UsageRow[]> {
  const db = await getDatabase();
  const rows = await db.select<UsageDbRow[]>(
    `SELECT origin_device, device_kind, day, hour, app_key, app_label, category, seconds, first_at, last_at
     FROM screen_usage WHERE day >= ? AND day <= ?`,
    [fromDay, toDay]
  );
  return rows.map(toUsage);
}

/** Primo giorno con dati, di qualunque dispositivo (per sapere fin dove si può tornare indietro). */
export async function firstUsageDay(): Promise<string | null> {
  const db = await getDatabase();
  const rows = await db.select<{ day: string | null }[]>(`SELECT MIN(day) AS day FROM screen_usage`);
  return rows[0]?.day ?? null;
}

/** Scrive (o riscrive) una sessione: quella in corso si aggiorna a ogni giro con lo stesso inizio. */
export async function saveSessions(sessions: Session[]): Promise<void> {
  if (sessions.length === 0) return;
  const db = await getDatabase();
  for (const s of sessions) {
    await db.execute(
      `INSERT INTO screentime_sessions (start_at, end_at) VALUES (?, ?)
       ON CONFLICT(start_at) DO UPDATE SET end_at = MAX(end_at, excluded.end_at)`,
      [s.startAt, s.endAt]
    );
  }
}

/** Sessioni che toccano l'intervallo [fromMs, toMs). */
export async function sessionsBetween(fromMs: number, toMs: number): Promise<Session[]> {
  const db = await getDatabase();
  const rows = await db.select<{ start_at: number; end_at: number }[]>(
    `SELECT start_at, end_at FROM screentime_sessions WHERE end_at > ? AND start_at < ? ORDER BY start_at`,
    [fromMs, toMs]
  );
  return rows.map((r) => ({ startAt: r.start_at, endAt: r.end_at }));
}

/** L'ultima sessione salvata (per continuarla dopo un riavvio dell'app entro la pausa). */
export async function lastSession(): Promise<Session | null> {
  const db = await getDatabase();
  const rows = await db.select<{ start_at: number; end_at: number }[]>(
    `SELECT start_at, end_at FROM screentime_sessions ORDER BY start_at DESC LIMIT 1`
  );
  return rows[0] ? { startAt: rows[0].start_at, endAt: rows[0].end_at } : null;
}

/** Toglie i dati più vecchi di `beforeDay` (si tengono ~13 mesi), anche quelli degli altri dispositivi. */
export async function pruneBefore(beforeDay: string, beforeMs: number): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM screen_usage WHERE day < ?`, [beforeDay]);
  await db.execute(`DELETE FROM screentime_sessions WHERE end_at < ?`, [beforeMs]);
}

// ----------------------------------------------------------------- limiti

interface LimitDbRow {
  id: number;
  kind: string;
  target: string;
  label: string;
  minutes: number;
  warn: number;
  block: number;
}

export async function listLimits(): Promise<ScreenLimit[]> {
  const db = await getDatabase();
  const rows = await db.select<LimitDbRow[]>(`SELECT id, kind, target, label, minutes, warn, block FROM screentime_limits ORDER BY created_at, id`);
  return rows
    .filter((r) => r.kind === "app" || r.kind === "category")
    .map((r) => ({ id: r.id, kind: r.kind as LimitKind, target: r.target, label: r.label, minutes: r.minutes, warn: r.warn !== 0, block: r.block !== 0 }));
}

/** Un limite per bersaglio: se c'è già, cambia minuti, avviso e blocco. */
export async function saveLimit(limit: Omit<ScreenLimit, "id">, now: number): Promise<void> {
  const db = await getDatabase();
  const existing = await db.select<{ id: number }[]>(`SELECT id FROM screentime_limits WHERE kind = ? AND target = ?`, [limit.kind, limit.target]);
  if (existing[0]) {
    await db.execute(`UPDATE screentime_limits SET minutes = ?, warn = ?, block = ?, label = ? WHERE id = ?`, [limit.minutes, limit.warn ? 1 : 0, limit.block ? 1 : 0, limit.label, existing[0].id]);
  } else {
    await db.execute(
      `INSERT INTO screentime_limits (kind, target, label, minutes, warn, block, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [limit.kind, limit.target, limit.label, limit.minutes, limit.warn ? 1 : 0, limit.block ? 1 : 0, now]
    );
  }
}

export async function deleteLimit(id: number): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM screentime_limits WHERE id = ?`, [id]);
}

/** Un'app vista su questo dispositivo: chiave, nome e categoria dell'ultima volta. */
export interface KnownApp {
  appKey: string;
  appLabel: string;
  category: string;
}

/** Le app contate su questo dispositivo dal giorno `fromDay` ("Prima lo studio": quali sono di svago). */
export async function localAppsSince(fromDay: string): Promise<KnownApp[]> {
  const db = await getDatabase();
  // SQLite: con MAX() le altre colonne vengono dalla riga col massimo (nome e categoria più recenti)
  const rows = await db.select<{ app_key: string; app_label: string; category: string; last: number }[]>(
    `SELECT app_key, app_label, category, MAX(last_at) AS last FROM screen_usage
     WHERE origin_device IS NULL AND day >= ? GROUP BY app_key`,
    [fromDay]
  );
  return rows.map((r) => ({ appKey: r.app_key, appLabel: r.app_label, category: r.category }));
}
