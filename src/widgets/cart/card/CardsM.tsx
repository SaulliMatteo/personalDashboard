import type { ReactNode } from "react";
import Photo from "../components/Photo";
import { formatMoney, formatNumber, formatRounded } from "../lib/money";
import { lineCents, splitTicks } from "../lib/totals";
import { BigTotal, Bars, CardHead, CardShell, HandRow, ItemRow, Legend, Notice, RoundTotal } from "./CardParts";
import { hasNotice, partValue, tintStyle } from "./cardText";
import type { CardModel } from "./useCartCard";

/* Card 2×2: una forma per tema (docs/mockup/widget/carrello.html). */

export interface CardProps {
  m: CardModel;
}

const Rows = ({ m, n }: { m: CardModel; n: number }) => (
  <div className="cart-list">
    {m.top.slice(0, n).map((i) => (
      <ItemRow key={i.id} item={i} detail={m.detailOf(i)} />
    ))}
  </div>
);

/** Notte: un righello di 61 tacche diviso in proporzione alla spesa. */
export function CardMNotte({ m }: CardProps) {
  return (
    <CardShell size="M" m={m}>
      <CardHead m={m} />
      <BigTotal m={m} />
      <div className="cart-ruler" aria-hidden="true">
        {splitTicks(m.parts, 61).map((t, k) => (
          <i key={k} style={tintStyle(t)} />
        ))}
      </div>
      <Legend m={m} />
      <Notice m={m} />
      <Rows m={m} n={hasNotice(m) ? 2 : 3} />
    </CardShell>
  );
}

/** Opaco: blocchi pieni proporzionali. */
export function CardMOpaco({ m }: CardProps) {
  return (
    <CardShell size="M" m={m}>
      <CardHead m={m} />
      <BigTotal m={m} />
      <Bars m={m} />
      <Legend m={m} />
      <Notice m={m} />
      <Rows m={m} n={2} />
    </CardShell>
  );
}

const HAND_ROWS = 6;

/** Quaderno: la lista della spesa scritta a mano. */
export function CardMQuaderno({ m }: CardProps) {
  const more = m.items.length - HAND_ROWS;
  return (
    <CardShell size="M" m={m} className="cart-card--hand">
      <CardHead m={m} title="Da comprare" />
      {m.top.slice(0, HAND_ROWS).map((i) => (
        <HandRow key={i.id} m={m} item={i} />
      ))}
      <Notice m={m} />
      <div className="cart-hand-sum">
        <span>{more > 0 ? (more === 1 ? "e un’altra cosa" : `e altre ${more}`) : "Totale"}</span>
        <span className="cart-num">{formatMoney(m.totals.cents, "EUR")}</span>
      </div>
    </CardShell>
  );
}

/** Punti del display: uno ogni 10 €, ma mai più di tre righe. */
const MAX_DOTS = 66;

/** Fosforo: display a punti. */
export function CardMFosforo({ m }: CardProps) {
  const dots = Math.min(MAX_DOTS, Math.max(1, Math.round(m.totals.cents / 1000)));
  return (
    <CardShell size="M" m={m}>
      <CardHead m={m} />
      <div className="cart-display">
        <i className="cart-led" />
        <BigTotal m={m} />
        <div className="cart-dots" title={dots < MAX_DOTS ? "Un punto ogni 10 €" : undefined} aria-hidden="true">
          {splitTicks(m.parts, dots).map((t, k) => (
            <i key={k} style={tintStyle(t)} />
          ))}
        </div>
      </div>
      <Legend m={m} />
      <Notice m={m} />
      <div className="cart-list">
        {m.top.slice(0, 4).map((i) => {
          const line = lineCents(i);
          const detail = m.detailOf(i);
          return (
            <div className="cart-item" key={i.id}>
              {i.priority === "alta" && <i className="cart-led" role="img" aria-label="Priorità alta" />}
              <span className="cart-el">{detail ? `${i.name} (${detail})` : i.name}</span>
              <i className="cart-leader" />
              <span className="cart-price">{line === null ? "--" : i.currency === "EUR" ? formatNumber(line) : formatMoney(line, i.currency)}</span>
            </div>
          );
        })}
      </div>
    </CardShell>
  );
}

/** Vetro: prima le foto. */
export function CardMVetro({ m }: CardProps) {
  const total = m.totals.cents || 1;
  return (
    <CardShell size="M" m={m}>
      <CardHead m={m} />
      <BigTotal m={m} />
      <Notice m={m} />
      <div className="cart-photos">
        {m.top.slice(0, 4).map((i) => {
          const line = lineCents(i);
          return (
            <span key={i.id} title={i.name}>
              <Photo item={i} />
              {line === null ? "manca" : formatRounded(line, i.currency)}
            </span>
          );
        })}
      </div>
      <div className="cart-list cart-glass-parts">
        {m.parts.map((p) => (
          <div key={p.key}>
            <span className="cart-el">{p.name}</span>
            <span className="cart-glass-bar">
              <i style={tintStyle(p.tint, { width: `${(p.cents / total) * 100}%` })} />
            </span>
            <span className="cart-price">{partValue(p, (c) => formatMoney(c, "EUR"))}</span>
          </div>
        ))}
      </div>
    </CardShell>
  );
}

const RADIUS = 66;
const TURN = 2 * Math.PI * RADIUS;

/** Il nucleo di Ombra: il totale dentro, le parti sono gli archi attorno. */
export function Core({ m, label }: { m: CardModel; label: string }) {
  const parts = m.parts.filter((p) => p.cents > 0);
  const total = m.totals.cents || 1;
  const lengths = parts.map((p) => (p.cents / total) * TURN);
  return (
    <div className="cart-core">
      <svg viewBox="0 0 142 142" fill="none" strokeWidth="2.5" aria-hidden="true">
        {parts.map((p, k) => (
          <circle
            key={p.key}
            cx="71"
            cy="71"
            r={RADIUS}
            style={{ stroke: `var(--cart-${p.tint})` }}
            strokeDasharray={`${Math.max(2, lengths[k] - (parts.length > 1 ? 6 : 0))} ${TURN}`}
            strokeDashoffset={-lengths.slice(0, k).reduce((a, b) => a + b, 0)}
            transform="rotate(-90 71 71)"
          />
        ))}
      </svg>
      <RoundTotal m={m} />
      <em className="cart-el">{label}</em>
    </div>
  );
}

const WORDS = ["Niente", "Una cosa", "Due cose", "Tre cose", "Quattro cose", "Cinque cose", "Sei cose", "Sette cose", "Otto cose", "Nove cose"];
const things = (n: number) => WORDS[n] ?? `${n} cose`;

function CardMOmbraBase({ m, flavor }: CardProps & { flavor: ReactNode }) {
  return (
    <CardShell size="M" m={m}>
      <CardHead m={m} />
      <Core m={m} label={m.name ?? (m.items.length === 1 ? "1 prodotto" : `${m.items.length} prodotti`)} />
      {hasNotice(m) ? <Notice m={m} /> : <div className="cart-flavor">{flavor}</div>}
      <Rows m={m} n={2} />
    </CardShell>
  );
}

/** Ombra di notte: un pensiero tra apici. */
export const CardMOmbra = ({ m }: CardProps) => <CardMOmbraBase m={m} flavor={`'${things(m.items.length)} ancora nell'ombra.'`} />;
/** Ombra di giorno (Fiamma). */
export const CardMFiamma = ({ m }: CardProps) => <CardMOmbraBase m={m} flavor={`${things(m.items.length)} da accendere.`} />;
