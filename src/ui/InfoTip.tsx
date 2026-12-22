import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MdInfoOutline } from "react-icons/md";
import "./InfoTip.css";

interface InfoTipProps {
  /** Di cosa parla la spiegazione: va nel nome del pulsante ("Più informazioni: …"). */
  label: string;
  /**
   * Id del testo nascosto ma sempre presente: un controllo vicino può puntarci con `aria-describedby`,
   * così il lettore di schermo legge la spiegazione anche a "i" chiusa.
   */
  id?: string;
  children: ReactNode;
}

/** Una sola "i" aperta in tutta l'app: aprirne un'altra chiude la precedente. */
let closeOpen: (() => void) | null = null;

/**
 * Icona "i" con la spiegazione che compare sopra la pagina (portal, posizione fissa, sotto l'icona o sopra se sotto
 * non c'è posto). Sul PC si apre al passaggio del mouse (con un breve ritardo) e col focus da tastiera; col tocco o
 * col clic si apre e si chiude; Esc, un tocco fuori o lo scorrimento la chiudono. Al posto delle scritte di
 * spiegazione: `docs/TEMI.md` ("Spiegazioni").
 */
function InfoTip({ label, id, children }: InfoTipProps) {
  const autoId = useId();
  const tipId = `${autoId}-tip`;
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timer = useRef(0);
  const [open, setOpen] = useState(false);

  const close = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };
  const show = () => {
    window.clearTimeout(timer.current);
    setOpen(true);
  };

  // una sola aperta alla volta
  useEffect(() => {
    if (!open) return;
    closeOpen?.();
    const mine = () => setOpen(false);
    closeOpen = mine;
    return () => {
      if (closeOpen === mine) closeOpen = null;
    };
  }, [open]);

  // posizione: sotto l'icona, sopra se sotto non c'è posto; sempre dentro la finestra
  useLayoutEffect(() => {
    if (!open) return;
    const el = tipRef.current;
    const a = btnRef.current?.getBoundingClientRect();
    if (!el || !a) return;
    const margin = 8;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(margin, Math.min(a.left + a.width / 2 - 20, window.innerWidth - w - margin));
    let top = a.bottom + 8;
    if (top + h > window.innerHeight - margin && a.top - h - 8 >= margin) top = a.top - h - 8;
    el.style.left = `${left}px`;
    el.style.top = `${Math.max(margin, top)}px`;
    el.style.visibility = "visible";
  }, [open]);

  // Esc, tocco fuori e scorrimento chiudono
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || tipRef.current?.contains(t)) return;
      close();
    };
    const onScroll = (e: Event) => {
      if (tipRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // solo il mouse apre al passaggio; il dito usa il tocco (click)
  const onEnter = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(show, 250);
  };
  const onLeave = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(close, 150);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="itip-btn"
        aria-label={`Più informazioni: ${label}`}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onPointerEnter={onEnter}
        onPointerLeave={onLeave}
        onFocus={(e) => {
          // il focus da tastiera apre; quello del clic lo gestisce onClick
          if (e.currentTarget.matches(":focus-visible")) show();
        }}
        onBlur={close}
        onClick={(e) => {
          // il pulsante può stare dentro un'etichetta o una riga cliccabile: il clic resta qui
          e.preventDefault();
          e.stopPropagation();
          if (open) close();
          else show();
        }}
      >
        <MdInfoOutline aria-hidden="true" />
      </button>
      {id && (
        <span id={id} className="itip-sr">
          {children}
        </span>
      )}
      {open &&
        createPortal(
          <div
            ref={tipRef}
            id={tipId}
            role="tooltip"
            className="itip"
            onPointerEnter={(e) => e.pointerType === "mouse" && window.clearTimeout(timer.current)}
            onPointerLeave={onLeave}
          >
            {children}
          </div>,
          document.body
        )}
    </>
  );
}

export default InfoTip;
