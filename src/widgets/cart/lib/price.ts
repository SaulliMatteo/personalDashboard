import { shortDate } from "./fields";
import { formatMoney } from "./money";
import type { CartItem, Currency } from "./types";

/* Il prezzo di un prodotto nel tempo: prezzo di partenza, ultimo prezzo, differenza. Puro. */

export type PricePatch = Pick<CartItem, "priceCents" | "currency" | "savedPriceCents" | "savedPriceAt" | "priceReadAt">;

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * Cosa cambia scrivendo un prezzo nuovo. Il confronto riparte da capo se non c'era un prezzo di partenza o cambia la
 * valuta; una modifica nello stesso giorno è una correzione, non un prezzo sceso.
 */
export function changePrice(item: CartItem, cents: number | null, currency: Currency, now: number): PricePatch {
  if (cents === null) {
    // il prezzo di partenza in un'altra valuta non è più un confronto
    if (item.currency !== currency) return { priceCents: null, currency, savedPriceCents: null, savedPriceAt: null, priceReadAt: null };
    return { priceCents: null, currency, savedPriceCents: item.savedPriceCents, savedPriceAt: item.savedPriceAt, priceReadAt: item.priceReadAt };
  }
  const restart = item.savedPriceCents === null || item.savedPriceAt === null || item.currency !== currency || sameDay(item.savedPriceAt, now);
  if (restart) return { priceCents: cents, currency, savedPriceCents: cents, savedPriceAt: now, priceReadAt: null };
  return { priceCents: cents, currency, savedPriceCents: item.savedPriceCents, savedPriceAt: item.savedPriceAt, priceReadAt: now };
}

/** Differenza dal prezzo di partenza, per un pezzo; null se è uguale o manca uno dei due. */
export function variation(item: CartItem): { down: boolean; cents: number } | null {
  if (item.priceCents === null || item.savedPriceCents === null || item.priceCents === item.savedPriceCents) return null;
  return { down: item.priceCents < item.savedPriceCents, cents: Math.abs(item.priceCents - item.savedPriceCents) };
}

/** La riga sotto i campi: da quando è il prezzo e com'era. */
export function seenText(item: CartItem, now: number): string {
  if (item.priceCents === null) return "Il prezzo non c'è ancora: scrivilo tu.";
  const start = item.savedPriceAt ?? item.savedAt;
  if (variation(item) && item.savedPriceCents !== null && item.priceReadAt !== null) {
    return `Salvato il ${shortDate(start, now)} a ${formatMoney(item.savedPriceCents, item.currency)}, riletto il ${shortDate(item.priceReadAt, now)}.`;
  }
  return `Prezzo del ${shortDate(item.priceReadAt ?? start, now)}. Quando cambia, scrivilo qui.`;
}
