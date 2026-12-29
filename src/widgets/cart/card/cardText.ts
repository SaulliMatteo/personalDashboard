import type { CSSProperties } from "react";
import { formatMoney } from "../lib/money";
import { lineCents, type Part } from "../lib/totals";
import type { CartItem, Tint } from "../lib/types";
import type { CardModel } from "./useCartCard";

/* Testi e colori comuni a card, pagina e finestre (senza componenti). */

/** Il colore di un carrello o negozio come variabile --c, per il CSS. */
export const tintStyle = (tint: Tint | null, extra?: Record<string, string | number>): CSSProperties =>
  ({ "--c": tint ? `var(--cart-${tint})` : "var(--tick-off)", ...extra }) as CSSProperties;

/** C'è qualcosa che il totale non dice (vedi Notice)? */
export const hasNotice = (m: CardModel) => m.totals.missing > 0 || m.totals.others.length > 0;

/** Il valore di una parte: gli euro, o cosa c'è al posto loro. */
export function partValue(p: Part, format: (cents: number) => string): string {
  if (p.cents > 0 || p.items.every((i) => i.priceCents === 0)) return format(p.cents);
  return p.items.every((i) => i.priceCents === null) ? "manca" : "altra valuta";
}

/** Prezzo della riga, o "manca". */
export function linePrice(item: CartItem): string {
  const line = lineCents(item);
  return line === null ? "manca" : formatMoney(line, item.currency);
}
