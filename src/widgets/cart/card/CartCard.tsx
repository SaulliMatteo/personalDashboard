import { createElement } from "react";
import { useThemeVariant } from "../../../core/theme/variants";
import type { CartChoice } from "../lib/groups";
import CardEmpty from "./CardEmpty";
import { CART_CARDS } from "./cards";
import { useCartCard } from "./useCartCard";
import "../components/controls.css";
import "./cartCard.css";

/** La card del tema nella taglia richiesta. `fixed`: nella pagina, il carrello aperto invece di quello del widget. */
function CartCard({ size, fixed }: { size: "S" | "M" | "W"; fixed?: CartChoice }) {
  const cards = useThemeVariant(CART_CARDS);
  const m = useCartCard(fixed);
  if (!m.ready) return <article className="cart-card-box" aria-busy="true" />;
  if (m.items.length === 0) return <CardEmpty m={m} size={size} texts={cards.empty} />;
  return createElement(cards[size], { m });
}

export default CartCard;
