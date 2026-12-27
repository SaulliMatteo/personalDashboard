import type { Currency } from "./types";

/* Prezzi: lettura di un testo scritto a mano e testi da mostrare. Puro. Non usa Intl: il risultato non cambia tra WebView. */

const NBSP = "\u00a0";

const SYMBOL: Record<Currency, string> = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF", JPY: "¥", CNY: "CN¥" };

/** Segni e codici riconosciuti, i più lunghi prima ("US $" prima di "$"). */
const MARKS: readonly [RegExp, Currency][] = [
  [/us\s?\$|usd|\$/i, "USD"],
  [/cn\s?¥|cny|rmb|元/i, "CNY"],
  [/€|euro|eur/i, "EUR"],
  [/£|gbp/i, "GBP"],
  [/chf|fr\./i, "CHF"],
  [/¥|jpy/i, "JPY"],
];

/** Oltre 10 milioni non è un prezzo, è un errore. */
const MAX_CENTS = 1_000_000_000;

export interface ParsedPrice {
  cents: number;
  /** null = nel testo non c'era una valuta. */
  currency: Currency | null;
}

/** Toglie i separatori delle migliaia se i gruppi sono giusti ("1.234.567"), altrimenti null. */
function whole(text: string, sep: string): string | null {
  if (!text.includes(sep)) return /^\d+$/.test(text) ? text : null;
  const groups = text.split(sep);
  return /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((g) => /^\d{3}$/.test(g)) ? groups.join("") : null;
}

/**
 * Legge un prezzo scritto a mano: "1.299,00 €", "1299.00", "$1,299", "12,5". Se il testo è ambiguo o c'è altro
 * (intervalli, "al kg", "12,345") restituisce null: meglio nessun prezzo che uno sbagliato.
 */
export function parsePrice(text: string): ParsedPrice | null {
  let rest = text.replace(/[\u00a0\u202f\u2009]/g, " ").trim();
  let currency: Currency | null = null;
  for (const [mark, code] of MARKS) {
    if (mark.test(rest)) {
      currency = code;
      rest = rest.replace(mark, " ").trim();
      break;
    }
  }
  // "19,-" e "19,--" = cifra tonda
  rest = rest.replace(/[.,]\s?[-–]{1,2}$/, "");
  // spazi e apostrofi tra le migliaia: "1 299,00", "1'299.00"
  if (/^\d{1,3}([ '’]\d{3})+([.,]\d{1,2})?$/.test(rest)) rest = rest.replace(/[ '’]/g, "");
  if (!/^\d[\d.,]*$/.test(rest)) return null;

  const dot = rest.lastIndexOf(".");
  const comma = rest.lastIndexOf(",");
  let int: string | null;
  let dec = "";
  if (dot >= 0 && comma >= 0) {
    // ci sono tutti e due: l'ultimo separa i decimali
    const at = Math.max(dot, comma);
    dec = rest.slice(at + 1);
    int = whole(rest.slice(0, at), dot > comma ? "," : ".");
    if (dec.length < 1 || dec.length > 2) return null;
  } else if (dot >= 0 || comma >= 0) {
    const sep = dot >= 0 ? "." : ",";
    const at = Math.max(dot, comma);
    const tail = rest.slice(at + 1);
    if (rest.indexOf(sep) === at && tail.length >= 1 && tail.length <= 2) {
      int = rest.slice(0, at);
      dec = tail;
    } else {
      // "1.299" e "1.234.567" sono migliaia; con la virgola solo se la valuta è di chi la usa così ("$1,299")
      if (sep === "," && currency !== "USD" && currency !== "GBP" && currency !== "JPY" && currency !== "CNY") return null;
      int = whole(rest, sep);
    }
  } else {
    int = rest;
  }
  if (int === null || !/^\d+$/.test(int) || (dec !== "" && !/^\d+$/.test(dec))) return null;
  const cents = Number(int) * 100 + Number(dec.padEnd(2, "0") || 0);
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? { cents, currency } : null;
}

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Parte intera (con i punti) e decimali: "1.299", "00". */
export function splitMoney(cents: number): [string, string] {
  return [group(Math.floor(cents / 100)), String(cents % 100).padStart(2, "0")];
}

/** "1.299,00" */
export function formatNumber(cents: number): string {
  return splitMoney(cents).join(",");
}

/** "1.299,00 €" con lo spazio che non va a capo. */
export function formatMoney(cents: number, currency: Currency): string {
  return `${formatNumber(cents)}${NBSP}${SYMBOL[currency]}`;
}

/** Senza decimali, per i numeri grandi delle card piccole e le legende. */
export function formatRounded(cents: number, currency: Currency): string {
  return `${group(Math.round(cents / 100))}${NBSP}${SYMBOL[currency]}`;
}

export const currencySymbol = (currency: Currency): string => SYMBOL[currency];
