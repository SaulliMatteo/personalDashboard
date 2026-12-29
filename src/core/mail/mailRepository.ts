import type Database from "@tauri-apps/plugin-sql";
import { getDatabase } from "../db/client";
import { isMailErrorCode, type FetchedMail, type MailAttachment, type MailErrorCode } from "./mailApi";
import { isMailCategory, type CategoryConfig, type MailCategory, type MailRule, type RuleKind, type RuleMode } from "./rules";

/**
 * SQL di In arrivo (migrazione 42: `mail_accounts`, `mail_messages`, `mail_categories`, `mail_rules`). Tabelle solo
 * locali, mai nel sync. Lo usa solo `core/mail/mailStore.ts`.
 */

export type MailAccountKind = "gmail";

export interface MailAccount {
  id: string;
  kind: MailAccountKind;
  address: string;
  name: string;
  /** Colore scelto dall'utente (`#rrggbb`). */
  color: string;
  position: number;
  uidValidity: number | null;
  lastUid: number;
  checkedAt: number | null;
  error: MailErrorCode | null;
  createdAt: number;
}

/** Un'email nell'elenco (senza il corpo, che si legge all'apertura). */
export interface MailSummary {
  id: number;
  accountId: string;
  uid: number;
  fromName: string;
  fromAddr: string;
  subject: string;
  dateMs: number;
  snippet: string;
  attachments: MailAttachment[];
  tooBig: boolean;
  webId: string | null;
  category: MailCategory | null;
  readAt: number | null;
}

export interface MailBody {
  text: string | null;
  /** HTML dell'email così com'è: NON fidato, va ripulito prima di mostrarlo. */
  html: string | null;
}

export interface MailRuleRow extends MailRule {
  id: number;
}

interface AccountRow {
  id: string;
  kind: string;
  address: string;
  name: string;
  color: string;
  position: number;
  uid_validity: number | null;
  last_uid: number;
  checked_at: number | null;
  error: string | null;
  created_at: number;
}

const toAccount = (r: AccountRow): MailAccount => ({
  id: r.id,
  kind: "gmail",
  address: r.address,
  name: r.name,
  color: r.color,
  position: r.position,
  uidValidity: r.uid_validity,
  lastUid: r.last_uid,
  checkedAt: r.checked_at,
  error: isMailErrorCode(r.error) ? r.error : null,
  createdAt: r.created_at,
});

export async function listAccounts(): Promise<MailAccount[]> {
  const db = await getDatabase();
  const rows = await db.select<AccountRow[]>(
    `SELECT id, kind, address, name, color, position, uid_validity, last_uid, checked_at, error, created_at
     FROM mail_accounts WHERE kind = 'gmail' ORDER BY position, created_at`
  );
  return rows.map(toAccount);
}

export async function insertAccount(a: Pick<MailAccount, "id" | "kind" | "address" | "name" | "color" | "createdAt">): Promise<void> {
  const db = await getDatabase();
  const rows = await db.select<{ next: number }[]>(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM mail_accounts`);
  await db.execute(
    `INSERT INTO mail_accounts (id, kind, address, name, color, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [a.id, a.kind, a.address, a.name, a.color, rows[0]?.next ?? 0, a.createdAt]
  );
}

export async function updateAccountLook(id: string, name: string, color: string): Promise<void> {
  const db = await getDatabase();
  await db.execute(`UPDATE mail_accounts SET name = ?, color = ? WHERE id = ?`, [name, color, id]);
}

/** Dopo un giro riuscito: dove si è arrivati, e nessun errore. */
export async function saveAccountCursor(id: string, uidValidity: number, lastUid: number, checkedAt: number): Promise<void> {
  const db = await getDatabase();
  await db.execute(`UPDATE mail_accounts SET uid_validity = ?, last_uid = ?, checked_at = ?, error = NULL WHERE id = ?`, [
    uidValidity,
    lastUid,
    checkedAt,
    id,
  ]);
}

export async function setAccountError(id: string, error: MailErrorCode | null): Promise<void> {
  const db = await getDatabase();
  await db.execute(`UPDATE mail_accounts SET error = ? WHERE id = ?`, [error, id]);
}

/** Toglie la casella e le sue email. */
export async function deleteAccount(id: string): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM mail_messages WHERE account_id = ?`, [id]);
  await db.execute(`DELETE FROM mail_accounts WHERE id = ?`, [id]);
}

/**
 * Sulla copia di "Esporta i dati" (non sul DB vero): toglie le email e azzera i cursori, così il file non si porta
 * dietro la posta e chi lo importa riscarica da capo. Le caselle e le regole restano; gli accessi stanno nel
 * portachiavi e nel file non ci sono mai stati. Il VACUUM finale cancella davvero le pagine liberate.
 */
export async function clearMailInCopy(copy: Database): Promise<void> {
  await copy.execute("DELETE FROM mail_messages");
  await copy.execute("UPDATE mail_accounts SET uid_validity = NULL, last_uid = 0, checked_at = NULL, error = NULL");
  await copy.execute("VACUUM");
}

export async function deleteAccountMessages(accountId: string): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM mail_messages WHERE account_id = ?`, [accountId]);
}

export interface NewMail extends FetchedMail {
  category: MailCategory | null;
  readAt: number | null;
}

/**
 * Salva le email nuove (una già salvata, stessa casella e UID, resta com'è). Ritorna gli UID davvero aggiunti: dopo un
 * giro interrotto a metà le stesse email possono tornare, e non vanno notificate due volte.
 */
export async function insertMessages(accountId: string, mails: readonly NewMail[], fetchedAt: number): Promise<Set<number>> {
  const db = await getDatabase();
  const added = new Set<number>();
  for (const m of mails) {
    const result = await db.execute(
      `INSERT OR IGNORE INTO mail_messages
        (account_id, uid, from_name, from_addr, subject, date_ms, snippet, body_text, body_html, attachments_json, too_big,
         web_id, category, read_at, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        accountId,
        m.uid,
        m.fromName,
        m.fromAddr,
        m.subject,
        m.dateMs,
        m.snippet,
        m.text,
        m.html,
        JSON.stringify(m.attachments),
        m.tooBig ? 1 : 0,
        m.webId,
        m.category,
        m.readAt,
        fetchedAt,
      ]
    );
    if (result.rowsAffected > 0) added.add(m.uid);
  }
  return added;
}

interface SummaryRow {
  id: number;
  account_id: string;
  uid: number;
  from_name: string;
  from_addr: string;
  subject: string;
  date_ms: number;
  snippet: string;
  attachments_json: string;
  too_big: number;
  web_id: string | null;
  category: string | null;
  read_at: number | null;
}

function parseAttachments(json: string): MailAttachment[] {
  try {
    const list: unknown = JSON.parse(json);
    if (!Array.isArray(list)) return [];
    return list
      .filter((a): a is MailAttachment => typeof a?.name === "string" && typeof a?.size === "number")
      .map((a) => ({ name: a.name, size: a.size }));
  } catch {
    return [];
  }
}

const toSummary = (r: SummaryRow): MailSummary => ({
  id: r.id,
  accountId: r.account_id,
  uid: r.uid,
  fromName: r.from_name,
  fromAddr: r.from_addr,
  subject: r.subject,
  dateMs: r.date_ms,
  snippet: r.snippet,
  attachments: parseAttachments(r.attachments_json),
  tooBig: r.too_big === 1,
  webId: r.web_id,
  category: isMailCategory(r.category) ? r.category : null,
  readAt: r.read_at,
});

/** Le email dalla più nuova, senza il corpo. */
export async function listMessages(limit: number): Promise<MailSummary[]> {
  const db = await getDatabase();
  const rows = await db.select<SummaryRow[]>(
    `SELECT m.id, m.account_id, m.uid, m.from_name, m.from_addr, m.subject, m.date_ms, m.snippet, m.attachments_json,
            m.too_big, m.web_id, m.category, m.read_at
     FROM mail_messages m JOIN mail_accounts a ON a.id = m.account_id
     ORDER BY m.date_ms DESC, m.id DESC LIMIT ?`,
    [limit]
  );
  return rows.map(toSummary);
}

export async function getMessageBody(id: number): Promise<MailBody | null> {
  const db = await getDatabase();
  const rows = await db.select<{ body_text: string | null; body_html: string | null }[]>(
    `SELECT body_text, body_html FROM mail_messages WHERE id = ?`,
    [id]
  );
  const row = rows[0];
  return row ? { text: row.body_text, html: row.body_html } : null;
}

export async function markMessagesRead(ids: readonly number[], at: number): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDatabase();
  await db.execute(`UPDATE mail_messages SET read_at = ? WHERE read_at IS NULL AND id IN (${ids.map(() => "?").join(", ")})`, [
    at,
    ...ids,
  ]);
}

/** Segna lette tutte le email fino a `maxId`: quelle arrivate dopo il clic restano da leggere. */
export async function markAllMessagesRead(maxId: number, at: number): Promise<void> {
  const db = await getDatabase();
  await db.execute(`UPDATE mail_messages SET read_at = ? WHERE read_at IS NULL AND id <= ?`, [at, maxId]);
}

/** Toglie le email arrivate prima di `beforeMs`. */
export async function deleteMessagesBefore(beforeMs: number): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM mail_messages WHERE date_ms < ?`, [beforeMs]);
}

/** Tutte le email con ciò che serve alle regole (per ricalcolare le categorie). */
export async function listMessagesForRules(): Promise<(Pick<MailSummary, "id" | "fromName" | "fromAddr" | "subject" | "snippet" | "category">)[]> {
  const db = await getDatabase();
  const rows = await db.select<Pick<SummaryRow, "id" | "from_name" | "from_addr" | "subject" | "snippet" | "category">[]>(
    `SELECT id, from_name, from_addr, subject, snippet, category FROM mail_messages`
  );
  return rows.map((r) => ({
    id: r.id,
    fromName: r.from_name,
    fromAddr: r.from_addr,
    subject: r.subject,
    snippet: r.snippet,
    category: isMailCategory(r.category) ? r.category : null,
  }));
}

export async function setMessageCategory(id: number, category: MailCategory | null): Promise<void> {
  const db = await getDatabase();
  await db.execute(`UPDATE mail_messages SET category = ? WHERE id = ?`, [category, id]);
}

// ---------- Regole e categorie ----------

export async function listRules(): Promise<MailRuleRow[]> {
  const db = await getDatabase();
  const rows = await db.select<{ id: number; category: string; kind: string; value: string }[]>(
    `SELECT id, category, kind, value FROM mail_rules ORDER BY id`
  );
  return rows.flatMap((r) =>
    isMailCategory(r.category) && (r.kind === "from" || r.kind === "word")
      ? [{ id: r.id, category: r.category, kind: r.kind as RuleKind, value: r.value }]
      : []
  );
}

export async function insertRule(rule: MailRule): Promise<void> {
  const db = await getDatabase();
  await db.execute(`INSERT OR IGNORE INTO mail_rules (category, kind, value) VALUES (?, ?, ?)`, [rule.category, rule.kind, rule.value]);
}

export async function deleteRule(id: number): Promise<void> {
  const db = await getDatabase();
  await db.execute(`DELETE FROM mail_rules WHERE id = ?`, [id]);
}

export async function listCategories(): Promise<CategoryConfig[]> {
  const db = await getDatabase();
  const rows = await db.select<{ key: string; mode: string; notify: number }[]>(`SELECT key, mode, notify FROM mail_categories`);
  return rows.flatMap((r) =>
    isMailCategory(r.key) ? [{ key: r.key, mode: (r.mode === "and" ? "and" : "or") as RuleMode, notify: r.notify === 1 }] : []
  );
}

export async function saveCategory(c: CategoryConfig): Promise<void> {
  const db = await getDatabase();
  await db.execute(`INSERT OR REPLACE INTO mail_categories (key, mode, notify) VALUES (?, ?, ?)`, [c.key, c.mode, c.notify ? 1 : 0]);
}
