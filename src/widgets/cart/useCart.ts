import { createContext, useContext } from "react";
import type { CartDraft, ItemDraft, ItemPatch } from "./data/cartRepository";
import type { Cart, CartItem } from "./lib/types";

export interface CartContextValue {
  /** false finché non è finita la prima lettura. */
  ready: boolean;
  carts: Cart[];
  /** Tutti i prodotti, comprati compresi. */
  items: CartItem[];
  /** L'ultima cosa andata storta, da mostrare nella pagina ("" = niente). */
  error: string;
  clearError: () => void;
  createCart: (draft: CartDraft) => Promise<number | null>;
  updateCart: (id: number, draft: CartDraft) => Promise<boolean>;
  /** I suoi prodotti passano in "Senza carrello". */
  deleteCart: (id: number) => Promise<boolean>;
  addItem: (draft: ItemDraft) => Promise<number | null>;
  updateItem: (id: number, patch: ItemPatch) => Promise<boolean>;
  setBought: (id: number, bought: boolean) => Promise<boolean>;
  deleteItem: (id: number) => Promise<boolean>;
  /** null toglie la foto. */
  setPhoto: (id: number, file: Blob | null) => Promise<boolean>;
  /** Si sta per aggiungere un prodotto: sul telefono apre il foglio del link, sul desktop porta al campo in alto. */
  adding: boolean;
  setAdding: (open: boolean) => void;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart deve essere usato dentro <CartProvider>");
  return value;
}
