import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { MdClose, MdOpenInNew, MdOutlineAttachFile, MdOutlineMyLocation } from "react-icons/md";
import type { Attachment } from "../data/notesRepository";
import { attachmentUrl, isImageName } from "../lib/attachmentUrls";
import { ATTACHMENT_SEARCH_MIN, filterAttachments, type AttachmentKind, type AttachmentPlace } from "../lib/attachmentPlaces";
import { formatBytes } from "../lib/insertFiles";
import "./AttachmentsGallery.css";

/*
 * Griglia degli allegati della nota: nel pop-up della barra in basso (desktop) e nel foglio "Opzioni della nota"
 * (telefono). Il clic su un elemento lo inserisce nella pagina; le azioni secondarie sono Mostra nella nota, Apri
 * e Rimuovi.
 */

export interface AttachmentsGalleryProps {
  attachments: Attachment[];
  /** Cartella della nota su disco; null = miniature non ancora disponibili (si vede l'icona). */
  noteDir: string | null;
  placesOf: (name: string) => AttachmentPlace[];
  /** Indice del punto che "Mostra nella nota" visiterà (per "2 di 3"). */
  nextShow: (name: string) => number;
  onInsert: (a: Attachment) => void;
  onShow: (a: Attachment) => void;
  onOpen: (a: Attachment) => void;
  onRemove: (a: Attachment) => void;
  /** Solo desktop: trascinamento dell'elemento nella pagina. */
  onDragStart?: (a: Attachment, e: ReactPointerEvent<HTMLElement>) => void;
}

const KINDS: { id: AttachmentKind; label: string }[] = [
  { id: "all", label: "Tutti" },
  { id: "images", label: "Immagini" },
  { id: "files", label: "File" },
];

/** Miniatura caricata solo quando entra nella vista. */
function Thumb({ noteDir, name }: { noteDir: string | null; name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const image = isImageName(name);
  useEffect(() => {
    const el = ref.current;
    if (!el || !image || !noteDir) return;
    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      attachmentUrl(noteDir, name)
        .then((u) => {
          if (!cancelled) setUrl(u);
        })
        .catch(() => {});
    });
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [noteDir, name, image]);
  return (
    <span ref={ref} className="nq-agal-img" aria-hidden="true">
      {url ? <img src={url} alt="" draggable={false} /> : <MdOutlineAttachFile />}
    </span>
  );
}

export function AttachmentsGallery({
  attachments,
  noteDir,
  placesOf,
  nextShow,
  onInsert,
  onShow,
  onOpen,
  onRemove,
  onDragStart,
}: AttachmentsGalleryProps) {
  const [kind, setKind] = useState<AttachmentKind>("all");
  const [query, setQuery] = useState("");
  const gridRef = useRef<HTMLUListElement>(null);
  const searchable = attachments.length > ATTACHMENT_SEARCH_MIN;
  const shown = filterAttachments(attachments, kind, searchable ? query : "", isImageName);

  /** Frecce sinistra e destra tra gli elementi della griglia. */
  function onGridKey(e: KeyboardEvent<HTMLUListElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const items = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>(".nq-agal-main") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    items[Math.min(items.length - 1, Math.max(0, at + (e.key === "ArrowRight" ? 1 : -1)))]?.focus();
  }

  return (
    <div className="nq-agal">
      <div className="nq-agal-head">
        <span className="nq-agal-kinds" role="group" aria-label="Tipo di allegato">
          {KINDS.map((k) => (
            <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
              {k.label}
            </button>
          ))}
        </span>
        {searchable && (
          <input
            className="nq-agal-search"
            type="search"
            value={query}
            placeholder="Cerca negli allegati"
            aria-label="Cerca negli allegati"
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </div>
      {shown.length === 0 ? (
        <p className="nq-agal-empty">Nessun allegato con questo filtro.</p>
      ) : (
        <ul ref={gridRef} className="nq-agal-grid" onKeyDown={onGridKey}>
          {shown.map((a) => {
            const places = placesOf(a.name);
            const next = places.length > 1 ? nextShow(a.name) % places.length : 0;
            const showLabel = places.length > 1 ? `Mostra nella nota (${next + 1} di ${places.length})` : "Mostra nella nota";
            return (
              <li key={a.id} className="nq-agal-item">
                <button
                  type="button"
                  className="nq-agal-main"
                  aria-label={`Inserisci ${a.name} nella pagina`}
                  title={`${a.name} · clic per inserire nella pagina`}
                  onClick={() => onInsert(a)}
                  onPointerDown={onDragStart ? (e) => onDragStart(a, e) : undefined}
                >
                  <Thumb noteDir={noteDir} name={a.name} />
                  {places.length === 0 && <span className="nq-agal-badge">Non nella nota</span>}
                  <span className="nq-agal-name">{a.name}</span>
                  <em>{formatBytes(a.size)}</em>
                </button>
                <span className="nq-agal-actions">
                  {places.length > 0 && (
                    <button type="button" className="nq-icon-btn" onClick={() => onShow(a)} aria-label={`${showLabel}: ${a.name}`} title={showLabel}>
                      <MdOutlineMyLocation />
                    </button>
                  )}
                  <button type="button" className="nq-icon-btn" onClick={() => onOpen(a)} aria-label={`Apri ${a.name}`} title="Apri">
                    <MdOpenInNew />
                  </button>
                  <button type="button" className="nq-icon-btn" onClick={() => onRemove(a)} aria-label={`Rimuovi ${a.name}`} title="Rimuovi dagli allegati">
                    <MdClose />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
