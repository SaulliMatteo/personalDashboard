import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLatestRef } from "../../../core/hooks/useLatestRef";
import "./controls.css";
import "./dialog.css";

interface DialogProps {
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Finestra del Carrello (nel body, col suo pigmento); sul telefono diventa un foglio dal basso (styles/base.css).
 * Esc e tocco fuori la chiudono. Prima di chiudere il campo attivo perde il fuoco, così ciò che c'è scritto si salva.
 */
function Dialog({ label, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const closeRef = useLatestRef(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  });

  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [closeRef]);

  return createPortal(
    <div
      className="cart-overlay"
      data-pigment="senape"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeRef.current();
      }}
    >
      <div ref={ref} className="cart-dialog" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.body
  );
}

export default Dialog;
