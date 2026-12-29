import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { MdOutlineDescription } from "react-icons/md";
import "./AnchorCitations.css";

export interface CitingNote {
  id: number;
  title: string;
}

interface AnchorCitationsProps {
  /** Rettangolo della frase collegabile (coordinate della finestra). */
  anchor: DOMRect;
  /** null = si sta ancora cercando. */
  notes: CitingNote[] | null;
  /** La nota aperta (nell'elenco diventa "questa nota"). */
  currentNoteId: number;
  /** `other` = Ctrl+clic: nell'altro lato dello schermo diviso. */
  onOpen: (noteId: number, other: boolean) => void;
  /** Il mouse entra o esce dal riquadro (resta aperto finché ci si sta sopra). */
  onHover: (inside: boolean) => void;
}

/**
 * "Citata in": passando sopra una frase collegabile (o dal tasto destro) compare l'elenco delle note che hanno un
 * collegamento @ verso di lei; un clic apre la nota. Riquadro fisso sotto la frase (sopra se sotto non c'è posto).
 */
function AnchorCitations({ anchor, notes, currentNoteId, onOpen, onHover }: AnchorCitationsProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - box.offsetWidth - 8));
    const below = anchor.bottom + 6;
    const top = below + box.offsetHeight > window.innerHeight - 8 ? Math.max(8, anchor.top - 6 - box.offsetHeight) : below;
    setPos({ left, top });
  }, [anchor, notes]);

  const count = notes?.length ?? 0;
  const heading = notes === null ? "Cerco dove è citata…" : count === 0 ? "Non ancora citata" : `Citata in ${count === 1 ? "1 nota" : `${count} note`}`;

  return (
    <div
      ref={boxRef}
      className="nq-cite"
      role="dialog"
      aria-label={heading}
      style={pos ? { left: pos.left, top: pos.top } : { left: anchor.left, top: anchor.bottom + 6, visibility: "hidden" }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      // Il clic non deve togliere il cursore dalla pagina.
      onMouseDown={(e) => e.preventDefault()}
    >
      <p className="nq-cite-head">{heading}</p>
      {notes !== null && count === 0 && <p className="nq-cite-empty">Scrivi @ in una nota e scegli questa frase per collegarla.</p>}
      {count > 0 && (
        <ul className="nq-cite-list">
          {notes!.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={(e: MouseEvent) => onOpen(n.id, e.ctrlKey || e.metaKey)}
                title={n.id === currentNoteId ? "È in questa nota" : `Apri «${n.title.trim() || "Senza titolo"}» (Ctrl+clic: nell'altro lato)`}
              >
                <MdOutlineDescription aria-hidden="true" />
                <span>{n.title.trim() || "Senza titolo"}</span>
                {n.id === currentNoteId && <small>questa nota</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default AnchorCitations;
