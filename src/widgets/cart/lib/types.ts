/* Tipi del Carrello. I prezzi sono in centesimi interi, le date in millisecondi. */

/** Colore di un carrello: uno dei quattro del mockup, salvato per nome (il colore vero è il token --cart-tintaN). */
export type CartColor = "tinta1" | "tinta2" | "tinta3" | "tinta4";
export const CART_COLORS: readonly CartColor[] = ["tinta1", "tinta2", "tinta3", "tinta4"];

/** Colore di una parte disegnata: "nessuna" per "Senza carrello" e per le voci raccolte in "Altri". */
export type Tint = CartColor | "nessuna";

export type FieldType = "testo" | "data" | "numero" | "scelta" | "sino";

/** Campo personalizzato di un carrello. L'id è stabile: rinominarlo non perde i valori dei prodotti. */
export interface CartField {
  id: string;
  name: string;
  type: FieldType;
  /** Solo per "scelta". */
  options?: string[];
}

export interface Cart {
  id: number;
  name: string;
  color: CartColor;
  position: number;
  createdAt: number;
  fields: CartField[];
}

export type Priority = "alta" | "media" | "bassa";
export const PRIORITIES: readonly Priority[] = ["alta", "media", "bassa"];

export type Currency = "EUR" | "USD" | "GBP" | "CHF" | "JPY" | "CNY";
export const CURRENCIES: readonly Currency[] = ["EUR", "USD", "GBP", "CHF", "JPY", "CNY"];

/** Valori dei campi personalizzati: id del campo → testo (date "YYYY-MM-DD", sì/no "si"/"no"). */
export type FieldValues = Record<string, string>;

export interface CartItem {
  id: number;
  /** null = "Senza carrello". */
  cartId: number | null;
  name: string;
  /** Ultimo prezzo conosciuto; null = manca (non vale zero: resta fuori dai totali). */
  priceCents: number | null;
  currency: Currency;
  shop: string;
  /** Link http(s) o "". */
  url: string;
  quantity: number;
  priority: Priority;
  note: string;
  /** Anche i valori di campi di altri carrelli: restano nascosti e tornano se il prodotto torna lì. */
  values: FieldValues;
  savedAt: number;
  /** null = da comprare. */
  boughtAt: number | null;
  /** Prezzo di partenza, con cui si confronta l'ultimo. */
  savedPriceCents: number | null;
  savedPriceAt: number | null;
  /** Quando il prezzo è stato riletto dopo il primo salvataggio. */
  priceReadAt: number | null;
  /** Quando è stata salvata la foto (null = senza foto): la foto sta a parte e si carica solo quando serve. */
  photoAt: number | null;
}
