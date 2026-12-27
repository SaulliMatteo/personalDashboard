import WidgetFrame from "../../core/widgets/WidgetFrame";
import { sizeKey } from "../../core/widgets/sizes";
import CartCard from "./card/CartCard";

/** Carrello in dashboard: la card del tema nella taglia della cella (1×1, 2×1, 2×2). */
function CartWidget({ w, h }: { w: number; h: number }) {
  const key = sizeKey(w, h);
  return (
    <WidgetFrame>
      <CartCard size={key === "S" || key === "T" ? "S" : key === "W" || key === "STRIP" ? "W" : "M"} />
    </WidgetFrame>
  );
}

export default CartWidget;
