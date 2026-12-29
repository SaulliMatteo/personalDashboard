/**
 * Le email importanti di In arrivo: categorie fisse (Pacco, Abbonamento, Esame) riconosciute da regole che l'utente
 * può cambiare (Impostazioni > In arrivo). Tutto puro e locale, niente IA né servizi esterni.
 * Prove: `scripts/mail/rules.test.mts`.
 *
 * Una regola è un **mittente** (cercato nel nome e nell'indirizzo, come parola intera: "ups" non trova "groups") o
 * una **parola** (cercata nell'oggetto e nell'anteprima, dall'inizio di una parola: "consegn" trova "consegnato").
 * Maiuscole e accenti non contano. Una categoria in modo `or` vuole un mittente OPPURE una parola, in modo `and` un
 * mittente E una parola (Esame: mittente di UniPG e "appello"). Vince la prima categoria in ordine.
 */

export const MAIL_CATEGORIES = ["esame", "pacco", "abbo"] as const;
export type MailCategory = (typeof MAIL_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<MailCategory, string> = { pacco: "Pacco", abbo: "Abbonamento", esame: "Esame" };

export type RuleKind = "from" | "word";
export type RuleMode = "or" | "and";

export interface MailRule {
  category: MailCategory;
  kind: RuleKind;
  value: string;
}

export interface CategoryConfig {
  key: MailCategory;
  mode: RuleMode;
  /** Notifica di sistema per le email nuove di questa categoria. */
  notify: boolean;
}

/** Ciò che serve di un'email per classificarla. */
export interface MailForRules {
  fromName: string;
  fromAddr: string;
  subject: string;
  snippet: string;
}

export const isMailCategory = (v: unknown): v is MailCategory => MAIL_CATEGORIES.includes(v as MailCategory);

/** Minuscole, senza accenti, spazi compressi. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/**
 * `needle` dentro `hay` (già normalizzati) che inizia a un confine di parola; con `whole` deve anche finire a un
 * confine.
 */
export function containsWord(hay: string, needle: string, whole: boolean): boolean {
  if (!needle) return false;
  let from = 0;
  for (;;) {
    const i = hay.indexOf(needle, from);
    if (i < 0) return false;
    const startOk = !isWordChar(hay[i - 1]) || !isWordChar(needle[0]);
    const end = i + needle.length;
    const endOk = !whole || !isWordChar(hay[end]) || !isWordChar(needle[needle.length - 1]);
    if (startOk && endOk) return true;
    from = i + 1;
  }
}

/** Valore di una regola come lo si salva: normalizzato, senza caratteri di controllo, al massimo 60 caratteri. */
export function cleanRuleValue(v: string): string {
  return normalize(v.replace(/\p{Cc}/gu, " ")).slice(0, 60);
}

/** La categoria di un'email, o null se non è importante. */
export function classify(mail: MailForRules, rules: readonly MailRule[], categories: readonly CategoryConfig[]): MailCategory | null {
  const from = normalize(`${mail.fromName} ${mail.fromAddr}`);
  const text = normalize(`${mail.subject} ${mail.snippet}`);
  for (const cat of categories) {
    const own = rules.filter((r) => r.category === cat.key);
    const froms = own.filter((r) => r.kind === "from");
    const words = own.filter((r) => r.kind === "word");
    const fromHit = froms.some((r) => containsWord(from, r.value, true));
    const wordHit = words.some((r) => containsWord(text, r.value, false));
    const hit = cat.mode === "and" ? fromHit && wordHit : fromHit || wordHit;
    if (hit) return cat.key;
  }
  return null;
}

/** Le categorie in ordine, con le scelte salvate (quelle mancanti col loro default). */
export function categoriesInOrder(saved: readonly CategoryConfig[]): CategoryConfig[] {
  return MAIL_CATEGORIES.map((key) => saved.find((c) => c.key === key) ?? DEFAULT_CATEGORIES.find((c) => c.key === key)!);
}

export const DEFAULT_CATEGORIES: readonly CategoryConfig[] = [
  { key: "esame", mode: "and", notify: true },
  { key: "pacco", mode: "or", notify: true },
  { key: "abbo", mode: "or", notify: true },
];

/**
 * Regole di partenza (migrazione 42). Strette apposta: le pubblicità dicono "spedizione gratuita", "pagamento sicuro",
 * "abbonati": quelle parole da sole non bastano. Fra i mittenti dei pacchi solo i corrieri (i negozi mandano anche
 * pubblicità: le loro email di spedizione le trovano le parole).
 */
export const DEFAULT_RULES: readonly MailRule[] = [
  ...["poste italiane", "posteitaliane", "brt", "gls", "dhl", "sda", "ups", "fedex", "inpost", "tnt"].map(
    (value): MailRule => ({ category: "pacco", kind: "from", value })
  ),
  ...["spedito", "spedita", "spediti", "in consegna", "consegnato", "consegnata", "consegna prevista", "in transito", "tracciamento", "traccia il pacco", "il tuo pacco", "i tuoi pacchi"].map(
    (value): MailRule => ({ category: "pacco", kind: "word", value })
  ),
  ...["il tuo abbonamento", "rinnovo", "rinnovato", "si rinnova", "addebito", "addebitato", "ricevuta di pagamento", "pagamento ricevuto", "pagamento non riuscito", "problema con il pagamento", "fattura", "periodo di prova"].map(
    (value): MailRule => ({ category: "abbo", kind: "word", value })
  ),
  { category: "esame", kind: "from", value: "unipg.it" },
  ...["appello", "appelli", "esame", "esami", "verbalizzazione", "verbalizzato", "prova scritta", "prova orale", "esito", "voto", "prenotazione"].map(
    (value): MailRule => ({ category: "esame", kind: "word", value })
  ),
];
