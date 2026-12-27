import type { Currency } from "../../../src/widgets/cart/lib/types";

export interface Prezzo {
  cents: number;
  currency: Currency;
}

/**
 * Cosa dice una fonte sul prezzo: null = non ne parla (si prova la fonte dopo); "incerto" = ne parla ma non è uno solo
 * (varianti, intervalli, offerte diverse): ci si ferma e il campo resta vuoto. Meglio vuoto che sbagliato.
 */
export type Lettura = Prezzo | "incerto" | null;

/** Ciò che una fonte sa del prodotto; le altre completano quello che manca. */
export interface Fonte {
  name?: string;
  price?: Lettura;
  image?: string;
}

/** Il prodotto letto, da far controllare all'utente. */
export interface Prodotto {
  name: string;
  price: Prezzo | null;
  /** Indirizzo della foto principale, "" se non c'è. */
  image: string;
  /** Link senza tracciamento. */
  url: string;
}

/** Le sole parti di un documento che i lettori usano, così si provano anche senza browser. */
export interface Nodo {
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): Nodo | null;
  querySelectorAll(selector: string): Iterable<Nodo>;
}
