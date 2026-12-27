import type { CartColor, CartField } from "../../../src/widgets/cart/lib/types";

/* Ciò che l'estensione tiene nel browser: token, ultima porta, carrelli dell'ultima volta e coda. */

export interface CarrelloLetto {
  id: number;
  name: string;
  color: CartColor;
  fields: CartField[];
}

export interface Carrelli {
  theme: string;
  mode: string;
  carts: CarrelloLetto[];
}

/** Il corpo di `/v1/add` (src-tauri/src/cart_bridge/validate.rs). */
export interface Aggiunta {
  requestId: string;
  cartId: number | null;
  name: string;
  priceCents: number | null;
  currency: string;
  shop: string;
  url: string;
  quantity: number;
  priority: "alta" | "media" | "bassa";
  note: string;
  values: Record<string, string>;
  /** JPEG in base64, senza prefisso. */
  photo: string | null;
}

interface Dati {
  token: string;
  porta: number;
  carrelli: Carrelli;
  ultimoCarrello: number;
  coda: Aggiunta[];
}

export async function prendi<K extends keyof Dati>(key: K): Promise<Dati[K] | null> {
  return ((await chrome.storage.local.get([key]))[key] as Dati[K] | undefined) ?? null;
}

export const metti = (items: Partial<Dati>): Promise<void> => chrome.storage.local.set(items);
export const togli = (...keys: (keyof Dati)[]): Promise<void> => chrome.storage.local.remove(keys);

/** Il token non deve essere leggibile dallo script che entra nelle pagine. */
export const chiudiArchivio = (): Promise<void> => chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" }) ?? Promise.resolve();
