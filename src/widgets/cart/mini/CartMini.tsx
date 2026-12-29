import { CartIcon } from "../components/icons";
import { useCartCard } from "../card/useCartCard";
import { formatMoney } from "../lib/money";
import { countText } from "../lib/totals";
import "./CartMini.css";

/** Mini dell'intestazione: quanto costa tutto quello che c'è da comprare, e quanti prodotti sono. */
function CartMini() {
  const m = useCartCard("all");
  const total = formatMoney(m.totals.cents, "EUR");
  const count = countText(m.items.length);
  return (
    <div className="cart-mini" role="group" aria-label={`Carrello: ${total}, ${count}`}>
      <CartIcon size={26} stroke={1.5} />
      <div aria-hidden="true">
        <b>{total}</b>
        <span>{count}</span>
      </div>
    </div>
  );
}

export default CartMini;
