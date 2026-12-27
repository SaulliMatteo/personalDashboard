import { CartIcon } from "../components/icons";
import { CardHead, CardShell } from "./CardParts";
import type { CardProps } from "./CardsM";

/** Testi della card vuota, per tema (cards.ts). */
export interface EmptyTexts {
  title: string;
  text: string;
}

function CardEmpty({ m, size, texts }: CardProps & { size: "S" | "M" | "W"; texts: EmptyTexts }) {
  if (size === "S") {
    return (
      <CardShell size="S" m={m} className="cart-card--empty">
        <CartIcon size={40} stroke={1.3} />
        <span>Vuoto</span>
      </CardShell>
    );
  }
  return (
    <CardShell size={size} m={m} className="cart-card--empty">
      {size === "M" && (m.choose || m.name) && m.carts.length > 0 && <CardHead m={m} />}
      <div className="cart-empty">
        <CartIcon size={size === "W" ? 30 : 40} stroke={1.3} />
        <div>
          <b>{texts.title}</b>
          {size === "M" && <span>{texts.text}</span>}
        </div>
        <button
          type="button"
          className="cart-btn cart-btn--primary"
          onClick={(e) => {
            e.stopPropagation();
            m.add();
          }}
        >
          Aggiungi un prodotto
        </button>
      </div>
    </CardShell>
  );
}

export default CardEmpty;
