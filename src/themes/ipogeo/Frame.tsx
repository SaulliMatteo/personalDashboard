import type { ReactNode } from "react";
import "./frame.css";
import "./controls.css";

/** Gli stemmi del mockup: `bg` è pieno del colore della card, `on` è la parte accesa. */
const CRESTS = {
  lamp: (
    <>
      <path className="bg" d="M22 14Q20 32 26 32H38Q44 32 42 14Q32 8 22 14Z" />
      <circle className="on" cx="32" cy="23" r="4" />
    </>
  ),
  moth: (
    <>
      <path className="bg" d="M32 14Q18 2 14 12Q16 24 32 24Q48 24 50 12Q46 2 32 14ZM32 12V30" />
      <circle className="on" cx="22" cy="14" r="2.4" />
      <circle className="on" cx="42" cy="14" r="2.4" />
    </>
  ),
  shell: <path className="bg" d="M20 30Q16 6 34 6T46 24Q44 30 38 28T32 18Q36 12 40 18M20 30H46" />,
  leaf: <path className="bg" d="M32 32Q14 22 32 4Q50 22 32 32ZM32 32V14M32 24l6 -5M32 24l-6 -5" />,
  eye: (
    <>
      <path className="bg" d="M14 18Q32 2 50 18Q32 34 14 18Z" />
      <circle className="on" cx="32" cy="18" r="5" />
    </>
  ),
  moon: <path className="bg" d="M38 4A14 14 0 1 0 44 26A12 12 0 0 1 38 4Z" />,
  cloud: (
    <>
      <path className="bg" d="M18 24Q12 14 23 13Q26 2 37 8Q50 8 47 24Z" />
      <path d="M25 27l-1 5M33 27l-1 5M41 27l-1 5" />
    </>
  ),
  pen: (
    <>
      <path className="bg" d="M32 33L23 18Q26 6 32 1Q38 6 41 18ZM32 33V17" />
      <circle className="on" cx="32" cy="15" r="2.6" />
    </>
  ),
  play: (
    <>
      <path className="bg" d="M20 5H44V30H20Z" />
      <path className="on" d="M28 11l10 6.5l-10 6.5Z" />
    </>
  ),
  wing: <path className="bg" d="M32 18Q12 18 16 4Q28 4 32 18Q36 32 48 32Q52 18 32 18Z" />,
  beat: (
    <>
      <path className="bg" d="M18 6H46V30H18Z" />
      <path d="M20 19h6l3-8l5 14l3-6h7" />
    </>
  ),
  trio: (
    <>
      <circle className="bg" cx="22" cy="20" r="7" />
      <circle className="bg" cx="42" cy="20" r="7" />
      <circle className="bg" cx="32" cy="14" r="8" />
      <circle className="on" cx="32" cy="14" r="3" />
    </>
  ),
  cap: <path className="bg" d="M16 20Q18 4 32 4T48 20Q32 26 16 20ZM28 23V32H36V23" />,
  glass: (
    <>
      <path className="bg" d="M22 4H42Q42 12 34 17Q42 22 42 31H22Q22 22 30 17Q22 12 22 4Z" />
      <path className="on" d="M26 29Q32 23 38 29Z" />
    </>
  ),
  basket: (
    <>
      <path className="bg" d="M16 14H48L43 32H21ZM22 14Q24 2 32 2T42 14M27 19V27M37 19V27" />
      <circle className="on" cx="32" cy="23" r="2.6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

/** Stemma e verso degli angoli di ogni widget: fissi, così non cambiano mentre si trascina una card. */
const BY_WIDGET: Record<string, { crest: keyof typeof CRESTS; flip?: boolean }> = {
  study: { crest: "lamp" },
  filetransfer: { crest: "wing", flip: true },
  youtube: { crest: "play" },
  notes: { crest: "pen", flip: true },
  companion: { crest: "moth" },
  clock: { crest: "shell", flip: true },
  date: { crest: "moon" },
  weather: { crest: "cloud", flip: true },
  groups: { crest: "trio" },
  whiteboard: { crest: "cap", flip: true },
  sysmon: { crest: "beat" },
  screentime: { crest: "eye", flip: true },
  calendar: { crest: "leaf" },
  hourglass: { crest: "glass", flip: true },
  cart: { crest: "basket" },
};

/** La cornice di Ipogeo: un secondo filo dentro il bordo e lo stemma del widget a cavallo del lato alto. */
function IpogeoFrame({ widget }: { widget: string }) {
  const own = BY_WIDGET[widget];
  return (
    <>
      <span className="ipo-thread" data-flip={own?.flip ? "" : undefined} aria-hidden="true" />
      {own && (
        <svg className="ipo-crest" viewBox="0 0 64 34" aria-hidden="true">
          <path d="M18 18L8 20L0 18M12 19L8 13M8 20L5 26M46 18L56 20L64 18M52 19L56 13M56 20L59 26" />
          {CRESTS[own.crest]}
        </svg>
      )}
    </>
  );
}

export default IpogeoFrame;
