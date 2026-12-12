/**
 * Decisioni pure di In arrivo (orologio passato da fuori), provate in `scripts/mail/rules.test.mts`.
 */
import type { MailErrorCode } from "./mailApi";
import type { MailCategory } from "./rules";

/** Le email si tengono per questi giorni (e il primo giro di una casella scarica questi). */
export const KEEP_DAYS = 30;
export const DAY_MS = 86_400_000;
/** Ogni quanto si controllano le caselle. */
export const POLL_MS = 5 * 60_000;
/** Primo controllo dopo l'avvio (lascia partire l'app). */
export const FIRST_POLL_MS = 15_000;
/**
 * Al primo giro di una casella (o se il server la ricomincia) le email più vecchie di così entrano già lette: senza,
 * aggiungere un Gmail accenderebbe il numero con un mese di pacchi e abbonamenti.
 */
export const FRESH_ON_RESET_MS = 3 * DAY_MS;

/** `read_at` di un'email appena scaricata. */
export function initialReadAt(reset: boolean, dateMs: number, now: number): number | null {
  return reset && dateMs < now - FRESH_ON_RESET_MS ? now : null;
}

/** Il controllo automatico salta le caselle con l'accesso rifiutato o sparito (si riprovano solo a mano). */
export function skipAutomatic(error: MailErrorCode | null): boolean {
  return error === "auth" || error === "nessunaccesso";
}

/** Da notificare: importanti, di una categoria con la notifica accesa, mai da un giro ricominciato da capo. */
export function shouldNotify(reset: boolean, category: MailCategory | null, notifyOn: ReadonlySet<MailCategory>): boolean {
  return !reset && category !== null && notifyOn.has(category);
}

interface Countable {
  id: number;
  category: MailCategory | null;
  readAt: number | null;
}

/** Il segno sul pulsante: numero = importanti non lette; punto = normali non lette arrivate dopo l'ultima apertura. */
export function mailBadge(messages: readonly Countable[], seenId: number): { count: number; dot: boolean } {
  let count = 0;
  let dot = false;
  for (const m of messages) {
    if (m.readAt !== null) continue;
    if (m.category !== null) count++;
    else if (m.id > seenId) dot = true;
  }
  return { count, dot: count === 0 && dot };
}
