import { useEffect } from "react";
import { MdClose } from "react-icons/md";
import InfoTip from "../../../ui/InfoTip";

interface VaultPanelProps {
  enabled: boolean;
  busy: boolean;
  pathLabel: string;
  onToggle: (enabled: boolean) => void;
  onSyncAll: () => void;
  onImport: () => void;
  /** Assente dove la cartella non si può aprire (Android): il pulsante non c'è. */
  onOpenFolder?: () => void;
  onClose: () => void;
}

/** Gestione della copia su disco (Markdown + JSON) delle note. */
function VaultPanel({ enabled, busy, pathLabel, onToggle, onSyncAll, onImport, onOpenFolder, onClose }: VaultPanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="nq-modal-overlay" onClick={onClose}>
      <div className="nq-modal" role="dialog" aria-label="Cartella su disco" onClick={(e) => e.stopPropagation()}>
        <header className="nq-panel-head">
          <div>
            <h3>
              <span className="itip-label">
                Cartella su disco
                <InfoTip label="Cartella su disco">
                  <p>L'app lavora sul suo database: la cartella è una copia che si aggiorna da sola. Gli allegati stanno in «allegati» di ogni nota.</p>
                  <p>«Importa» aggiunge le note su disco che l'app non conosce (es. dopo una reinstallazione). Non sovrascrive nulla.</p>
                </InfoTip>
              </span>
            </h3>
            <p>Le tue note anche come file aperti, sempre leggibili.</p>
          </div>
          <button type="button" className="nq-icon-btn" onClick={onClose} aria-label="Chiudi">
            <MdClose />
          </button>
        </header>

        <div className="nq-modal-body">
          <label className="nq-modal-toggle">
            <input type="checkbox" checked={enabled} disabled={busy} onChange={(e) => onToggle(e.target.checked)} />
            <span>
              <strong>
                Tieni una copia su disco
                <InfoTip label="Copia su disco">Ogni nota diventa una cartella con nota.md (testo) e canvas.json (scrittura a mano, sfondo e formattazione).</InfoTip>
              </strong>
            </span>
          </label>

          <p className="nq-panel-hint">
            Posizione: <code>{pathLabel}</code>
          </p>

          <div className="nq-modal-actions">
            {onOpenFolder && (
              <button type="button" className="nq-btn" disabled={busy} onClick={onOpenFolder}>
                Apri la cartella
              </button>
            )}
            <button type="button" className="nq-btn" disabled={busy || !enabled} onClick={onSyncAll}>
              Riscrivi tutto
            </button>
            <button type="button" className="nq-btn" disabled={busy} onClick={onImport}>
              Importa dalla cartella
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}

export default VaultPanel;
