import { useSyncExternalStore } from "react";
import { getMeta, setMeta } from "../db/meta";
import { addGmailAccount, fetchMail, forgetMailAccount, MailError, MAIL_SUPPORTED, type MailCursor } from "./mailApi";
import { DAY_MS, FIRST_POLL_MS, initialReadAt, KEEP_DAYS, mailBadge, POLL_MS, shouldNotify, skipAutomatic } from "./mailLogic";
import {
  deleteAccount,
  deleteAccountMessages,
  deleteMessagesBefore,
  deleteRule,
  getMessageBody,
  insertAccount,
  insertMessages,
  insertRule,
  listAccounts,
  listCategories,
  listMessages,
  listMessagesForRules,
  listRules,
  markAllMessagesRead,
  markMessagesRead,
  saveAccountCursor,
  saveCategory,
  setAccountError,
  setMessageCategory,
  updateAccountLook,
  type MailAccount,
  type MailBody,
  type MailRuleRow,
  type MailSummary,
} from "./mailRepository";
import { categoriesInOrder, classify, cleanRuleValue, type CategoryConfig, type MailCategory, type MailRule } from "./rules";

/**
 * In arrivo: caselle, email e regole, a livello di modulo (come `core/notify/inbox.ts`): lo stesso stato per il
 * pulsante, il pannello e le Impostazioni. Il controllo periodico lo accende `useMailPolling` (`startMailPolling`).
 * Le scritture passano una alla volta da una coda, così un giro e un "Rimuovi" non si incrociano.
 */

/** Email tenute in memoria per l'elenco (quelle di 30 giorni di tre caselle ci stanno larghe). */
const LIST_LIMIT = 2000;
const SEEN_META = "mail_seen_id";

export interface MailState {
  /** false finché non è stato letto il DB. */
  loaded: boolean;
  accounts: MailAccount[];
  messages: MailSummary[];
  rules: MailRuleRow[];
  categories: CategoryConfig[];
  /** Caselle con un giro in corso. */
  checking: ReadonlySet<string>;
  /** Numero sul pulsante (importanti non lette) e punto (normali nuove). */
  badge: { count: number; dot: boolean };
}

let seenId = 0;
/** Indirizzi che si stanno aggiungendo (un doppio clic non crea due caselle uguali). */
const adding = new Set<string>();
let state: MailState = {
  loaded: false,
  accounts: [],
  messages: [],
  rules: [],
  categories: categoriesInOrder([]),
  checking: new Set(),
  badge: { count: 0, dot: false },
};
const listeners = new Set<() => void>();

function update(patch: Partial<MailState>) {
  const next = { ...state, ...patch };
  next.badge = mailBadge(next.messages, seenId);
  state = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMail(): MailState {
  return useSyncExternalStore(subscribe, () => state);
}

/** Email nuove importanti da notificare (le ascolta chi manda le notifiche). */
export interface NewImportantMail {
  message: MailSummary;
  account: MailAccount;
}
const newMailListeners = new Set<(mails: NewImportantMail[]) => void>();
export function onNewImportantMail(listener: (mails: NewImportantMail[]) => void): () => void {
  newMailListeners.add(listener);
  return () => {
    newMailListeners.delete(listener);
  };
}

let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function reloadMessages() {
  update({ messages: await listMessages(LIST_LIMIT) });
}

let loadStarted: Promise<void> | null = null;
export function ensureMailLoaded(): Promise<void> {
  if (!loadStarted) {
    loadStarted = enqueue(async () => {
      seenId = Number(await getMeta(SEEN_META)) || 0;
      const [accounts, rules, categories, messages] = await Promise.all([
        listAccounts(),
        listRules(),
        listCategories(),
        listMessages(LIST_LIMIT),
      ]);
      update({ loaded: true, accounts, rules, categories: categoriesInOrder(categories), messages });
    }).catch((error) => {
      loadStarted = null;
      console.error("In arrivo: lettura non riuscita", error);
    });
  }
  return loadStarted;
}

// ---------- Caselle ----------

export interface NewGmail {
  address: string;
  password: string;
  name: string;
  color: string;
}

/** Prova l'accesso e, se va, aggiunge la casella e fa subito il primo giro. Sbaglia con un `MailError`. */
export async function addGmail(input: NewGmail): Promise<void> {
  await ensureMailLoaded();
  const id = crypto.randomUUID();
  const address = input.address.trim().toLowerCase();
  if (state.accounts.some((a) => a.address === address) || adding.has(address)) throw new Error("Questa casella c'è già.");
  adding.add(address);
  try {
    await addGmailAccount(id, address, input.password);
    try {
      await enqueue(async () => {
        await insertAccount({ id, kind: "gmail", address, name: input.name.trim().slice(0, 40) || "Gmail", color: input.color, createdAt: Date.now() });
        update({ accounts: await listAccounts() });
      });
    } catch (error) {
      // la casella non c'è: niente password orfana nel portachiavi
      await forgetMailAccount(id).catch(() => undefined);
      throw error;
    }
  } finally {
    adding.delete(address);
  }
  void checkAccount(id);
}

/** Nuova password per le app di una casella (quella vecchia revocata): la prova, la salva e rifà subito il giro. */
export async function updateGmailPassword(id: string, password: string): Promise<void> {
  const account = state.accounts.find((a) => a.id === id);
  if (!account) throw new Error("Questa casella non c'è più.");
  if (adding.has(account.address)) throw new Error("Sto già provando questa casella.");
  adding.add(account.address);
  try {
    await addGmailAccount(id, account.address, password);
  } finally {
    adding.delete(account.address);
  }
  const still = await enqueue(async () => {
    if (!state.accounts.some((a) => a.id === id)) return false;
    await setAccountError(id, null);
    update({ accounts: await listAccounts() });
    return true;
  });
  if (!still) {
    // tolta mentre si provava: niente password orfana nel portachiavi
    await forgetMailAccount(id).catch(() => undefined);
    throw new Error("Questa casella non c'è più.");
  }
  void checkAccount(id);
}

export async function renameAccount(id: string, name: string, color: string): Promise<void> {
  await enqueue(async () => {
    await updateAccountLook(id, name.trim().slice(0, 40) || "Casella", color);
    update({ accounts: await listAccounts() });
  });
}

/**
 * Toglie la casella, le sue email e il suo accesso dal portachiavi. Se il portachiavi non risponde la casella resta
 * (sbaglia con un `MailError`): toglierla lascerebbe la password lì senza più modo di cancellarla.
 */
export async function removeAccount(id: string): Promise<void> {
  await enqueue(async () => {
    await forgetMailAccount(id);
    await deleteAccount(id);
    update({ accounts: await listAccounts() });
    await reloadMessages();
  });
}

// ---------- Giri ----------

function setChecking(id: string, on: boolean) {
  const checking = new Set(state.checking);
  if (on) checking.add(id);
  else checking.delete(id);
  update({ checking });
}

/** Un giro su una casella. Gli errori della posta restano scritti sulla casella (li mostra il pannello). */
export async function checkAccount(id: string): Promise<void> {
  const account = state.accounts.find((a) => a.id === id);
  if (!account || state.checking.has(id)) return;
  setChecking(id, true);
  try {
    const cursor: MailCursor | null =
      account.uidValidity !== null ? { uidValidity: account.uidValidity, lastUid: account.lastUid } : null;
    let result;
    try {
      result = await fetchMail(id, cursor, KEEP_DAYS);
    } catch (error) {
      const code = error instanceof MailError ? error.code : "server";
      // "occupato": un altro giro è già in corso, non è un errore della casella
      if (code !== "occupato") {
        await enqueue(async () => {
          await setAccountError(id, code);
          update({ accounts: await listAccounts() });
        });
      }
      return;
    }
    const fetched = result;
    // un errore qui è del database di questo computer, non della casella: resta in console e il giro dopo riprova
    // (il cursore si salva solo dopo le email)
    await enqueue(async () => {
      // la casella può essere stata tolta durante il giro
      if (!state.accounts.some((a) => a.id === id)) return;
      const now = Date.now();
      if (fetched.reset) await deleteAccountMessages(id);
      const ordered = state.categories;
      const fresh = fetched.messages
        // senza data, o nel futuro (orologio del mittente sbagliato): adesso, se no resterebbe in cima per anni
        .map((m) => ({ ...m, dateMs: m.dateMs > 0 ? Math.min(m.dateMs, now) : now }))
        .filter((m) => m.dateMs >= now - KEEP_DAYS * DAY_MS)
        .map((m) => ({ ...m, category: classify(m, state.rules, ordered), readAt: initialReadAt(fetched.reset, m.dateMs, now) }));
      const added = await insertMessages(id, fresh, now);
      await saveAccountCursor(id, fetched.uidValidity, fetched.lastUid, now);
      await deleteMessagesBefore(now - KEEP_DAYS * DAY_MS);
      update({ accounts: await listAccounts() });
      await reloadMessages();

      const notifyOn = new Set(ordered.filter((c) => c.notify).map((c) => c.key));
      const uids = new Set(
        fresh.filter((m) => added.has(m.uid) && m.readAt === null && shouldNotify(fetched.reset, m.category, notifyOn)).map((m) => m.uid)
      );
      const acc = state.accounts.find((a) => a.id === id);
      if (uids.size > 0 && acc) {
        const mails = state.messages.filter((m) => m.accountId === id && uids.has(m.uid)).map((message) => ({ message, account: acc }));
        for (const l of newMailListeners) l(mails);
      }
    });
  } catch (error) {
    console.error("In arrivo: email non salvate", error);
  } finally {
    setChecking(id, false);
  }
}

/**
 * Un giro su tutte le caselle, una alla volta. Da solo (`automatic`) salta quelle con l'accesso rifiutato: riprovare
 * ogni 5 minuti una password revocata può far scattare il blocco di sicurezza di Google. Le riprova "Aggiorna".
 */
export async function checkAllAccounts(automatic = false): Promise<void> {
  await ensureMailLoaded();
  for (const a of state.accounts) {
    if (automatic && skipAutomatic(a.error)) continue;
    await checkAccount(a.id);
  }
}

let pollTimer: ReturnType<typeof setTimeout> | null = null;
/** Cambia a ogni accensione: un giro di una catena vecchia, finito dopo uno spegni-riaccendi, non ne fa partire un'altra. */
let pollGeneration = 0;
let polling = false;

/** Accende il controllo periodico (idempotente). Ritorna la funzione che lo spegne. */
export function startMailPolling(): () => void {
  if (!MAIL_SUPPORTED || polling) return stopMailPolling;
  polling = true;
  const generation = ++pollGeneration;
  const tick = async () => {
    if (generation !== pollGeneration) return;
    try {
      await checkAllAccounts(true);
    } finally {
      if (generation === pollGeneration) pollTimer = setTimeout(() => void tick(), POLL_MS);
    }
  };
  pollTimer = setTimeout(() => void tick(), FIRST_POLL_MS);
  window.addEventListener("online", onOnline);
  return stopMailPolling;
}

function onOnline() {
  void checkAllAccounts(true);
}

export function stopMailPolling() {
  polling = false;
  pollGeneration++;
  if (pollTimer !== null) clearTimeout(pollTimer);
  pollTimer = null;
  window.removeEventListener("online", onOnline);
}

// ---------- Lettura ----------

export function getMailBody(id: number): Promise<MailBody | null> {
  return getMessageBody(id);
}

export async function markMailRead(ids: readonly number[]): Promise<void> {
  const unread = ids.filter((id) => state.messages.some((m) => m.id === id && m.readAt === null));
  if (unread.length === 0) return;
  await enqueue(async () => {
    await markMessagesRead(unread, Date.now());
    await reloadMessages();
  });
}

/** "Segna tutte come lette": tutte le caselle, anche ciò che il filtro scelto non mostra. Su Gmail non cambia niente. */
export async function markAllMailRead(): Promise<void> {
  const maxId = state.messages.reduce((max, m) => Math.max(max, m.id), 0);
  if (maxId === 0) return;
  await enqueue(async () => {
    await markAllMessagesRead(maxId, Date.now());
    await reloadMessages();
  });
}

/** Il pannello è stato aperto: le normali arrivate fin qui non accendono più il punto. */
export async function markMailSeen(): Promise<void> {
  const maxId = state.messages.reduce((max, m) => Math.max(max, m.id), 0);
  if (maxId <= seenId) return;
  seenId = maxId;
  update({});
  await setMeta(SEEN_META, String(seenId));
}

// ---------- Regole ----------

/** Ricalcola la categoria di tutte le email (dopo un cambio delle regole). */
async function reclassifyAll() {
  const all = await listMessagesForRules();
  for (const m of all) {
    const category = classify(m, state.rules, state.categories);
    if (category !== m.category) await setMessageCategory(m.id, category);
  }
  await reloadMessages();
}

export async function addMailRule(rule: MailRule): Promise<void> {
  const value = cleanRuleValue(rule.value);
  if (!value) return;
  await enqueue(async () => {
    await insertRule({ ...rule, value });
    update({ rules: await listRules() });
    await reclassifyAll();
  });
}

export async function removeMailRule(id: number): Promise<void> {
  await enqueue(async () => {
    await deleteRule(id);
    update({ rules: await listRules() });
    await reclassifyAll();
  });
}

export async function setMailCategory(key: MailCategory, patch: Partial<Omit<CategoryConfig, "key">>): Promise<void> {
  await enqueue(async () => {
    const current = state.categories.find((c) => c.key === key);
    if (!current) return;
    await saveCategory({ ...current, ...patch });
    update({ categories: categoriesInOrder(await listCategories()) });
    if (patch.mode !== undefined) await reclassifyAll();
  });
}
