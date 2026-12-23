import { MdContentCopy, MdOutlineNoteAdd } from "react-icons/md";
import { PDF_HIGHLIGHT_COLORS } from "../../lib/pdf/pdfHighlight";
import "./PdfSelectionBar.css";

interface PdfSelectionBarProps {
  /** Dove mettere la barra (coordinate della finestra): sopra la fine della selezione. */
  x: number;
  y: number;
  onCopy: () => void;
  onHighlight: (color: string) => void;
  /** Assente se la nota non ha una pagina di testo dove copiare. */
  onQuote?: () => void;
}

/**
 * Barra sopra il testo selezionato in un PDF: copia negli appunti, evidenzia (quattro colori), copia nella nota come
 * citazione con la pagina. Il clic non toglie la selezione (mousedown senza effetto).
 */
function PdfSelectionBar({ x, y, onCopy, onHighlight, onQuote }: PdfSelectionBarProps) {
  const left = Math.max(8, Math.min(x, window.innerWidth - 280));
  const top = Math.max(8, y - 46);
  return (
    <div className="nq-pdf-selbar" role="toolbar" aria-label="Testo selezionato" style={{ left, top }} onMouseDown={(e) => e.preventDefault()}>
      <button type="button" onClick={onCopy} title="Copia negli appunti (Ctrl+C)">
        <MdContentCopy aria-hidden="true" /> Copia
      </button>
      <span className="nq-pdf-selbar-sep" />
      <span className="nq-pdf-selbar-colors" role="group" aria-label="Evidenzia">
        {PDF_HIGHLIGHT_COLORS.map((c) => (
          <button
            key={c.color}
            type="button"
            className="nq-pdf-selbar-dot"
            // Colori dei dati (come l'inchiostro), non del tema.
            style={{ background: c.color }}
            title={`Evidenzia in ${c.label.toLowerCase()}`}
            aria-label={`Evidenzia in ${c.label.toLowerCase()}`}
            onClick={() => onHighlight(c.color)}
          />
        ))}
      </span>
      {onQuote && (
        <>
          <span className="nq-pdf-selbar-sep" />
          <button type="button" onClick={onQuote} title="Copia nella nota come citazione, con la pagina">
            <MdOutlineNoteAdd aria-hidden="true" /> Nella nota
          </button>
        </>
      )}
    </div>
  );
}

export default PdfSelectionBar;
