import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDF_PAPER } from "../../lib/pdf/pdfDocument";
import "./PdfThumbs.css";

/** Larghezza delle miniature (px CSS). */
const THUMB_WIDTH = 96;

interface PdfThumbsProps {
  doc: PDFDocumentProxy;
  pages: number[];
  /** Dimensioni in punti, nello stesso ordine di `pages`. */
  sizes: [number, number][];
  current: number;
  invert: boolean;
  onPick: (page: number) => void;
}

/** Una miniatura: si disegna solo quando è vicina alla parte visibile della colonna. */
function Thumb({ doc, page, size, active, invert, root, onPick }: {
  doc: PDFDocumentProxy;
  page: number;
  size: [number, number];
  active: boolean;
  invert: boolean;
  root: HTMLElement | null;
  onPick: (page: number) => void;
}) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const boxRef = useRef<HTMLSpanElement | null>(null);
  const [near, setNear] = useState(false);
  const height = Math.round((THUMB_WIDTH * size[1]) / size[0]);

  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), { root, rootMargin: "200px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !near || box.childElementCount > 0) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    void (async () => {
      try {
        const p = await doc.getPage(page);
        if (cancelled) return;
        const dpr = window.devicePixelRatio || 1;
        const viewport = p.getViewport({ scale: (THUMB_WIDTH / size[0]) * dpr });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const render = p.render({ canvasContext: ctx, viewport, background: PDF_PAPER });
        task = render;
        await render.promise;
        if (!cancelled) box.replaceChildren(canvas);
      } catch (error) {
        if ((error as { name?: string })?.name !== "RenderingCancelledException" && !cancelled) console.error(`Miniatura ${page} non disegnata:`, error);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, doc, page, size]);

  // La pagina corrente resta visibile nella colonna.
  useEffect(() => {
    if (active) btnRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <button
      ref={btnRef}
      type="button"
      className={`nq-pdf-thumb${active ? " is-current" : ""}${invert ? " is-inverted" : ""}`}
      aria-label={`Vai alla pagina ${page}`}
      aria-current={active ? "page" : undefined}
      onClick={() => onPick(page)}
    >
      <span ref={boxRef} className="nq-pdf-thumb-img" style={{ width: THUMB_WIDTH, height }} />
      <small>{page}</small>
    </button>
  );
}

/** Colonna delle miniature accanto al PDF: un clic porta a quella pagina. */
function PdfThumbs({ doc, pages, sizes, current, invert, onPick }: PdfThumbsProps) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  return (
    <nav ref={setRoot} className="nq-pdf-thumbs" aria-label="Miniature delle pagine">
      {pages.map((n, i) => (
        <Thumb key={n} doc={doc} page={n} size={sizes[i]} active={n === current} invert={invert} root={root} onPick={onPick} />
      ))}
    </nav>
  );
}

export default PdfThumbs;
