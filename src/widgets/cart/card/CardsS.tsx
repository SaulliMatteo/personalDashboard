import Photo from "../components/Photo";
import { countText, splitTicks } from "../lib/totals";
import { Bars, CardShell, HandRow, RoundTotal } from "./CardParts";
import { tintStyle } from "./cardText";
import { Core, type CardProps } from "./CardsM";

/* Card 1×1 (una forma per tema) e 2×1 (comune, coi token del tema). */

const label = (m: CardProps["m"]) => m.name ?? countText(m.items.length);

/** Notte: 60 tacche in cerchio. */
export function CardSNotte({ m }: CardProps) {
  return (
    <CardShell size="S" m={m}>
      <div className="cart-ring" aria-hidden="true">
        <svg viewBox="0 0 100 100">
          {splitTicks(m.parts, 60).map((t, k) => (
            <path key={k} d={`M50 3v${k % 5 ? 4 : 7}`} style={{ ...tintStyle(t), stroke: "var(--c)" }} strokeWidth="1.3" strokeLinecap="round" transform={`rotate(${k * 6} 50 50)`} />
          ))}
        </svg>
      </div>
      <RoundTotal m={m} />
      <span className="cart-el">{label(m)}</span>
    </CardShell>
  );
}

export function CardSOpaco({ m }: CardProps) {
  return (
    <CardShell size="S" m={m}>
      <span className="cart-el">{label(m)}</span>
      <RoundTotal m={m} />
      <Bars m={m} />
    </CardShell>
  );
}

export function CardSQuaderno({ m }: CardProps) {
  return (
    <CardShell size="S" m={m}>
      <span className="cart-el">{m.name ?? (m.items.length === 1 ? "1 cosa" : `${m.items.length} cose`)}</span>
      <RoundTotal m={m} />
      <svg className="cart-underline" viewBox="0 0 104 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M3 5c18-4 34 3 52 0s30-2 46 0" />
      </svg>
    </CardShell>
  );
}

/** Fosforo: un punto per prodotto (al massimo tre righe). */
export function CardSFosforo({ m }: CardProps) {
  return (
    <CardShell size="S" m={m}>
      <i className="cart-led" />
      <RoundTotal m={m} />
      <div className="cart-dots" aria-hidden="true">
        {m.parts
          .flatMap((p) => p.items.map((i) => ({ id: i.id, tint: p.tint })))
          .slice(0, 27)
          .map((d) => (
            <i key={d.id} style={tintStyle(d.tint)} />
          ))}
      </div>
    </CardShell>
  );
}

export function CardSVetro({ m }: CardProps) {
  return (
    <CardShell size="S" m={m}>
      <div className="cart-fan">
        {m.top.slice(0, 3).map((i) => (
          <Photo key={i.id} item={i} />
        ))}
      </div>
      <RoundTotal m={m} />
      <span className="cart-el">{label(m)}</span>
    </CardShell>
  );
}

export function CardSOmbra({ m }: CardProps) {
  return (
    <CardShell size="S" m={m}>
      <Core m={m} label={label(m)} />
    </CardShell>
  );
}

function CardWBase({ m, hand }: CardProps & { hand: boolean }) {
  return (
    <CardShell size="W" m={m}>
      <div className="cart-wide-total">
        <RoundTotal m={m} />
        <Bars m={m} />
        <span className="cart-el">{label(m)}</span>
      </div>
      <div className="cart-list">
        {m.top.slice(0, 3).map((i) =>
          hand ? (
            <HandRow key={i.id} m={m} item={i} short />
          ) : (
            <div className="cart-item" key={i.id}>
              <Photo item={i} />
              <span className="cart-el">
                {i.name}
                {m.items.length < 3 && m.detailOf(i) && <small>{m.detailOf(i)}</small>}
              </span>
            </div>
          )
        )}
      </div>
    </CardShell>
  );
}

export const CardW = ({ m }: CardProps) => <CardWBase m={m} hand={false} />;
export const CardWQuaderno = ({ m }: CardProps) => <CardWBase m={m} hand />;
