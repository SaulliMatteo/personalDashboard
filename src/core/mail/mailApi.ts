import { invoke } from "@tauri-apps/api/core";
import { isAndroid } from "../system/platform";

/**
 * UNICO punto con i comandi di In arrivo (`src-tauri/src/mail/`). Solo sul PC: sul telefono non si chiamano.
 * La password di una casella passa di qui una volta sola (`addGmailAccount`), poi resta nel portachiavi e il Rust la
 * legge da solo: la pagina conosce solo l'id della casella.
 */

export const MAIL_SUPPORTED = !isAndroid();

/** Un allegato: solo nome e grandezza (non si scarica). */
export interface MailAttachment {
  name: string;
  size: number;
}

/** Un'email come la restituisce il Rust (testi già accorciati e senza caratteri di controllo, HTML NON fidato). */
export interface FetchedMail {
  uid: number;
  fromName: string;
  fromAddr: string;
  subject: string;
  dateMs: number;
  snippet: string;
  text: string | null;
  html: string | null;
  attachments: MailAttachment[];
  tooBig: boolean;
  webId: string | null;
}

export interface MailCursor {
  uidValidity: number;
  lastUid: number;
}

export interface FetchResult {
  uidValidity: number;
  lastUid: number;
  /** Casella ricominciata da capo (primo giro o cambiata sul server): le email vecchie di questa casella si buttano. */
  reset: boolean;
  messages: FetchedMail[];
}

/** Codici di errore del Rust (`mail::err`). */
export type MailErrorCode = "nonvalido" | "auth" | "rete" | "server" | "portachiavi" | "nessunaccesso" | "occupato" | "nonsupportato";

const CODES: readonly MailErrorCode[] = ["nonvalido", "auth", "rete", "server", "portachiavi", "nessunaccesso", "occupato", "nonsupportato"];

export class MailError extends Error {
  readonly code: MailErrorCode;
  constructor(code: MailErrorCode) {
    super(MAIL_ERROR_TEXT[code]);
    this.code = code;
  }
}

export const MAIL_ERROR_TEXT: Record<MailErrorCode, string> = {
  nonvalido: "Indirizzo o password non validi.",
  auth: "Accesso rifiutato: controlla l'indirizzo e la password per le app.",
  rete: "Non riesco a collegarmi: controlla la connessione.",
  server: "Il server della posta ha risposto in modo inatteso. Riprovo più tardi.",
  portachiavi: "Il portachiavi di Windows non è disponibile.",
  nessunaccesso: "L'accesso a questa casella non c'è più: aggiungila di nuovo.",
  occupato: "Sto già controllando questa casella.",
  nonsupportato: "In arrivo c'è solo sul computer.",
};

export const isMailErrorCode = (v: unknown): v is MailErrorCode => CODES.includes(v as MailErrorCode);

function toMailError(error: unknown): MailError {
  return new MailError(isMailErrorCode(error) ? error : "server");
}

/** Prova l'accesso a un Gmail con la password per le app e, se va, la salva nel portachiavi. */
export async function addGmailAccount(id: string, address: string, password: string): Promise<void> {
  if (!MAIL_SUPPORTED) throw new MailError("nonsupportato");
  try {
    await invoke("mail_add_gmail", { id, address, password });
  } catch (error) {
    throw toMailError(error);
  }
}

/** Toglie dal portachiavi l'accesso di una casella. */
export async function forgetMailAccount(id: string): Promise<void> {
  if (!MAIL_SUPPORTED) return;
  try {
    await invoke("mail_forget", { id });
  } catch (error) {
    throw toMailError(error);
  }
}

/** Un giro su una casella: le email dopo `cursor`, oppure quelle degli ultimi `sinceDays` giorni. */
export async function fetchMail(id: string, cursor: MailCursor | null, sinceDays: number): Promise<FetchResult> {
  if (!MAIL_SUPPORTED) throw new MailError("nonsupportato");
  try {
    return await invoke<FetchResult>("mail_fetch", { id, cursor, sinceDays });
  } catch (error) {
    throw toMailError(error);
  }
}
