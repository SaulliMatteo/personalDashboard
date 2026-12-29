import { useRef, useState, type ReactNode } from "react";
import Popover from "../../../ui/Popover";
import { CheckIcon, DownIcon, FlagIcon, HandBox } from "../components/icons";
import Photo from "../components/Photo";
import { formatMoney, formatNumber, formatRounded, splitMoney } from "../lib/money";
import { countText, lineCents, missingText, otherText } from "../lib/totals";
import type { CartItem, Tint } from "../lib/types";
import { linePrice, partValue, tintStyle } from "./cardText";
import type { CardModel } from "./useCartCard";

/* Pezzi comuni alle card dei sei temi. Le differenze di forma stanno in CardsM.tsx e CardsS.tsx, quelle di stile nel CSS. */

/** Un numero lungo si scrive più piccolo invece di uscire dalla card. */
const longness = (text: string) => (text.length > 8 ? "xl" : text.length > 6 ? "l" : undefined);

/** Il totale con i decimali piccoli: "423,53 €". */
export function BigTotal({ m }: { m: CardModel }) {
  const [int, dec] = splitMoney(m.totals.cents);
  return (
    <div className="cart-num cart-tot" data-long={longness(`${int}00`)}>
      {int}
      <small>,{dec}{"\u00a0"}€</small>
    </div>
  );
}

export function RoundTotal({ m }: { m: CardModel }) {
  const text = formatRounded(m.totals.cents, "EUR");
  return <div className="cart-num" data-long={longness(text)}>{text}</div>;
}

/** Ciò che il totale non dice: prezzi che mancano e valute diverse dall'euro. */
export function Notice({ m }: { m: CardModel }) {
  const missing = missingText(m.totals.missing);
  const others = otherText(m.totals.others);
  if (!missing && !others) return null;
  return (
    <div className="cart-notice">
      {others && <span className="cart-notice-others">{others}</span>}
      {missing && <span>{missing}</span>}
    </div>
  );
}

export function Legend({ m }: { m: CardModel }) {
  return (
    <div className="cart-legend">
      {m.parts.map((p) => (
        <span key={p.key}>
          <i className="cart-dot" style={tintStyle(p.tint)} />
          <span className="cart-el">{p.name}</span> {partValue(p, (c) => formatRounded(c, "EUR"))}
        </span>
      ))}
    </div>
  );
}

export function Bars({ m }: { m: CardModel }) {
  const parts = m.parts.filter((p) => p.cents > 0);
  return (
    <div className="cart-bars" aria-hidden="true">
      {parts.length === 0 && <i style={tintStyle(null, { "--v": 1 })} />}
      {parts.map((p) => (
        <i key={p.key} style={tintStyle(p.tint, { "--v": p.cents })} />
      ))}
    </div>
  );
}

export const Flag = ({ item }: { item: CartItem }) =>
  item.priority === "alta" ? (
    <span className="cart-flag" role="img" aria-label="Priorità alta" title="Priorità alta">
      <FlagIcon size={14} stroke={2} />
    </span>
  ) : null;

/** Riga con foto, nome e prezzo. */
export function ItemRow({ item, detail }: { item: CartItem; detail: string }) {
  return (
    <div className="cart-item">
      <Photo item={item} />
      <span className="cart-el">
        {item.name}
        {detail && <small>{detail}</small>}
      </span>
      <Flag item={item} />
      <span className="cart-price">{linePrice(item)}</span>
    </div>
  );
}

/** Riga scritta a mano del Quaderno, con la casella per spuntarla. */
export function HandRow({ m, item, short = false }: { m: CardModel; item: CartItem; short?: boolean }) {
  const detail = short ? "" : m.detailOf(item);
  const text = detail ? `${item.name} (${detail})` : item.name;
  const line = lineCents(item);
  return (
    <div className="cart-hand-row">
      <button
        type="button"
        className="cart-hand-check"
        aria-label={`Segna come comprato: ${item.name}`}
        onClick={(e) => {
          e.stopPropagation();
          m.buy(item);
        }}
      >
        <HandBox />
      </button>
      <span className="cart-el">{item.priority === "alta" ? <mark>{text}</mark> : text}</span>
      {!short && <span className="cart-price">{line === null ? "?" : item.currency === "EUR" ? formatNumber(line) : formatMoney(line, item.currency)}</span>}
    </div>
  );
}

/** Titolo e numero di prodotti; nella dashboard il titolo apre la scelta del carrello. */
export function CardHead({ m, title = "Carrello" }: { m: CardModel; title?: string }) {
  const name = m.name ?? title;
  return (
    <header className="cart-card-head">
      {m.choose && m.carts.length > 0 ? <CartMenu m={m} name={name} choose={m.choose} /> : <b className="cart-el">{name}</b>}
      <span>{countText(m.items.length)}</span>
    </header>
  );
}

function CartMenu({ m, name, choose }: { m: CardModel; name: string; choose: (id: number) => void }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  // il menu sta nel body: prende il pigmento della cella (Opaco), letto all'apertura
  const [pigment, setPigment] = useState<string | undefined>(undefined);
  const current = m.cart?.id ?? 0;
  const options: { id: number; name: string; tint: Tint | null }[] = [
    { id: 0, name: "Tutti i carrelli", tint: null },
    ...m.carts.map((c) => ({ id: c.id, name: c.name, tint: c.color })),
  ];
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="cart-title-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Carrello mostrato: ${m.cart ? name : "tutti"}`}
        onClick={(e) => {
          e.stopPropagation();
          setPigment(ref.current?.closest("[data-pigment]")?.getAttribute("data-pigment") ?? undefined);
          setOpen((o) => !o);
        }}
      >
        <b className="cart-el">{name}</b>
        <DownIcon size={15} stroke={2} />
      </button>
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} role="menu" label="Carrello mostrato">
          <div className="cart-menu" data-pigment={pigment}>
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitemradio"
                aria-checked={o.id === current}
                autoFocus={o.id === current}
                onClick={() => {
                  choose(o.id);
                  setOpen(false);
                  ref.current?.focus();
                }}
              >
                {o.tint && <i className="cart-dot" style={tintStyle(o.tint)} />}
                <span className="cart-el">{o.name}</span>
                {o.id === current && <CheckIcon size={15} stroke={2.2} />}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

/** Contenitore di tutte le card: dà taglia e modificatori al CSS. */
export function CardShell({ size, m, className = "", children }: { size: "S" | "M" | "W"; m: CardModel; className?: string; children: ReactNode }) {
  const few = m.items.length > 0 && m.items.length < 4 ? " cart-card--few" : "";
  return (
    <article className={`cart-card-box`} aria-label={`Carrello${m.name ? ` ${m.name}` : ""}: ${countText(m.items.length)}, ${formatMoney(m.totals.cents, "EUR")}`}>
      <div className={`cart-card cart-card--${size}${few}${className ? ` ${className}` : ""}`}>{children}</div>
    </article>
  );
}
