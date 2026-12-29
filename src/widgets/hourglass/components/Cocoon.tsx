import { useId } from "react";
import type { HourglassProps } from "./Hourglass";
import "./hourglass.css";
import "./cocoon.css";

/*
 * Ipogeo: la clessidra è fatta di due bozzoli di vetro nel ferro della lanterna (Tema Ipogeo.html, `hg`: viewBox
 * 80×132). Stessi dati della clessidra di base; nelle ultime 24 ore il vetro si crepa e dentro si agita una lucciola,
 * vuota è tratteggiata. Il filo e la lucciola si fermano con le stesse regole di hourglass.css.
 */

const TOP = "M18 22H62C67 42 53 55 43 64H37C27 55 13 42 18 22Z";
const BOTTOM = "M37 68H43C53 77 67 90 62 110H18C13 90 27 77 37 68Z";

function Cocoon({ sand, flowing, urgent = false, empty = false, className, label }: HourglassProps) {
  const id = `coc${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const left = Math.min(1, Math.max(0, sand));
  const level = 66 - left * 42;
  const heap = (1 - left) * 36;
  const peak = 110 - heap;
  const shoulder = peak + heap * 0.45;
  return (
    <svg
      viewBox="0 0 80 132"
      className={`hg-svg hg-cocoon${className ? ` ${className}` : ""}`}
      data-urgent={urgent || undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <clipPath id={`${id}t`}>
          <path d={TOP} />
        </clipPath>
        <clipPath id={`${id}b`}>
          <path d={BOTTOM} />
        </clipPath>
        <radialGradient id={`${id}h`}>
          <stop offset="0" className="hg-halo-in" />
          <stop offset="1" className="hg-halo-out" />
        </radialGradient>
      </defs>
      <path className="hg-iron is-open" d="M32 9C22 2 13 5 13 12M48 9C58 2 67 5 67 12" />
      <path className={`hg-glass${empty ? " is-empty" : ""}`} d={`${TOP}${BOTTOM}`} />
      {!empty && left > 0 && <path className="hg-sand" clipPath={`url(#${id}t)`} d={`M0 ${level}Q40 ${level + 5} 80 ${level}V70H0Z`} />}
      {!empty && heap > 0 && <path className="hg-sand" clipPath={`url(#${id}b)`} d={`M8 ${shoulder}Q40 ${peak - 5} 72 ${shoulder}V114H8Z`} />}
      {!empty && flowing && left > 0 && <path className="hg-stream" d={`M40 62V${peak}`} />}
      {urgent && (
        <>
          <g className="hg-bug">
            <g transform="translate(40 42) scale(.62)">
              <circle r="20" fill={`url(#${id}h)`} />
              <g transform="rotate(-34 -5 -7)">
                <ellipse className="hg-bug-wing" cx="-5" cy="-7" rx="3.4" ry="7" />
              </g>
              <g transform="rotate(34 5 -7)">
                <ellipse className="hg-bug-wing" cx="5" cy="-7" rx="3.4" ry="7" />
              </g>
              <ellipse className="hg-bug-head" cy="-5" rx="3.6" ry="3" />
              <ellipse className="hg-bug-body" cy="2" rx="4.4" ry="6.4" />
            </g>
          </g>
          <path className="hg-crack" d="M21 34l7 3l-3 6l8 4" />
        </>
      )}
      <path className="hg-shine" d="M23 30Q22 42 31 50M22 104Q20 94 27 85" />
      <path className="hg-iron" d="M12 22Q14 10 40 9Q66 10 68 22Z" />
      <path className="hg-iron" d="M33 63h14v6H33Z" />
      <path className="hg-iron" d="M14 110H66L61 119H19ZM21 119q-3 7 -10 5M59 119q3 7 10 5" />
    </svg>
  );
}

export default Cocoon;
