import { useMemo } from "react";
import { requestWidgetIntent } from "../../../core/nav/intents";
import { useNav } from "../../../core/nav/useNav";
import { useSettings } from "../../../core/settings/useSettings";
import { firstText } from "../lib/fields";
import { inChoice, type CartChoice } from "../lib/groups";
import { cartParts, shopParts, topItems, totalsOf, type Part, type Totals } from "../lib/totals";
import type { Cart, CartItem } from "../lib/types";
import { useCart } from "../useCart";

/** Tutto ciò che una card disegna: i prodotti da comprare di tutti i carrelli, o di uno solo. */
export interface CardModel {
  ready: boolean;
  carts: Cart[];
  /** Il carrello mostrato; null = tutti (o "Senza carrello" nella pagina). */
  cart: Cart | null;
  /** Nome di ciò che si mostra, null = tutti i carrelli. */
  name: string | null;
  items: CartItem[];
  /** Gli stessi, prima i più importanti. */
  top: CartItem[];
  totals: Totals;
  /** Per carrello se si mostrano tutti, per negozio se se ne mostra uno. */
  parts: Part[];
  /** Con un carrello scelto, il primo dei suoi campi accanto al nome (es. "Papà"). */
  detailOf: (item: CartItem) => string;
  /** Menu del titolo (solo nella dashboard). */
  choose: ((cartId: number) => void) | null;
  buy: (item: CartItem) => void;
  add: () => void;
}

/** `fixed`: la pagina mostra la card del carrello aperto, senza menu e senza toccare la scelta del widget. */
export function useCartCard(fixed?: CartChoice): CardModel {
  const { ready, carts, items, setBought, setAdding } = useCart();
  const { settings, updateSetting } = useSettings();
  const { openWidgetDetail } = useNav();
  // un carrello eliminato (o di un altro dispositivo) vale come "tutti"
  const saved = carts.some((c) => c.id === settings.cartWidgetCartId) ? settings.cartWidgetCartId : "all";
  const choice = fixed ?? saved;

  const data = useMemo(() => {
    const cart = carts.find((c) => c.id === choice) ?? null;
    const shown = inChoice(items, carts, choice).filter((i) => i.boughtAt === null);
    return {
      cart,
      name: cart?.name ?? (choice === "none" ? "Senza carrello" : null),
      items: shown,
      top: topItems(shown),
      totals: totalsOf(shown),
      parts: choice === "all" ? cartParts(shown, carts) : shopParts(shown),
    };
  }, [carts, items, choice]);

  return {
    ready,
    carts,
    ...data,
    detailOf: (item) => (data.cart ? firstText(data.cart.fields, item.values) : ""),
    choose: fixed === undefined ? (id) => updateSetting("cartWidgetCartId", id) : null,
    buy: (item) => void setBought(item.id, true),
    add: () => {
      // nella pagina si è già: basta portare al campo del link
      if (fixed !== undefined) {
        setAdding(true);
        return;
      }
      requestWidgetIntent("cart", { type: "add" });
      openWidgetDetail("cart");
    },
  };
}
