import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { emitActionFailed } from "../../core/activity/activityBus";
import { MailError } from "../../core/mail/mailApi";
import { addGmail, updateGmailPassword } from "../../core/mail/mailStore";
import type { MailAccount } from "../../core/mail/mailRepository";
import { ACCOUNT_COLORS } from "./mailUi";

interface GmailDialogProps {
  /** Una casella esistente: si cambia solo la password (quella vecchia è stata revocata). */
  account?: MailAccount;
  /** Colori già usati: si propone il primo libero. */
  usedColors: readonly string[];
  onClose: () => void;
}

const APP_PASSWORDS_URL = "https://myaccount.google.com/apppasswords";

/**
 * "Aggiungi un Gmail" (mockup, parte 4): spiega la password per le app, poi "Prova e aggiungi" si collega subito e
 * dice qui se qualcosa non va. La password va al Rust una volta sola e resta nel portachiavi di Windows.
 */
function GmailDialog({ account, usedColors, onClose }: GmailDialogProps) {
  const id = useId();
  const [address, setAddress] = useState(account?.address ?? "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("Gmail");
  const [color, setColor] = useState<string>(() => ACCOUNT_COLORS.find((c) => !usedColors.includes(c)) ?? ACCOUNT_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // due invii nello stesso istante (Invio e clic) ne fanno uno solo
  const busyRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // mentre prova l'accesso non si chiude (la casella verrebbe aggiunta senza che si veda)
        if (busyRef.current) return;
        // prima degli altri gestori di Esc (in cattura): chiude solo il dialog
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim()) && password.replace(/\s/g, "").length >= 8;

  async function submit() {
    if (!valid || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (account) await updateGmailPassword(account.id, password);
      else await addGmail({ address, password, name, color });
      onClose();
    } catch (e) {
      emitActionFailed();
      setError(e instanceof MailError || e instanceof Error ? e.message : "Non è andata: riprova.");
      busyRef.current = false;
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="mail-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        className="mail-dlg"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 id={`${id}-t`}>{account ? `Nuova password per ${account.name}` : "Aggiungi un Gmail"}</h2>
        <p>
          Google non lascia entrare con la tua password normale: serve una <b>password per le app</b>, che vale solo per la dashboard e
          puoi cancellare quando vuoi.
        </p>
        <ol className="mail-steps">
          <li>
            Apri <a href={APP_PASSWORDS_URL}>myaccount.google.com/apppasswords</a> (si apre nel browser).
          </li>
          <li>Scrivi un nome, per esempio "Dashboard", e premi Crea.</li>
          <li>Copia qui sotto le 16 lettere che ti dà Google.</li>
        </ol>
        {!account && (
          <label className="mail-fld">
            Indirizzo
            <input
              type="email"
              autoComplete="off"
              spellCheck={false}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="nome@gmail.com"
              autoFocus
            />
          </label>
        )}
        <label className="mail-fld">
          Password per le app
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus={Boolean(account)}
          />
          <small>Resta nel portachiavi del computer.</small>
        </label>
        {!account && (
          <div className="mail-fld">
            <label htmlFor={`${id}-n`}>Nome e colore</label>
            <input id={`${id}-n`} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <div className="mail-colors" role="group" aria-label="Colore della casella">
              {ACCOUNT_COLORS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={c === color}
                  aria-label={`Colore ${i + 1}`}
                  style={{ "--c": c } as CSSProperties}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </div>
        )}
        {error && (
          <p className="mail-dlg-err" role="alert">
            {error}
          </p>
        )}
        <div className="mail-dlg-actions">
          <button type="button" className="sp-btn sp-btn--ghost" onClick={onClose} disabled={busy}>
            Annulla
          </button>
          <button type="submit" className="sp-btn" disabled={!valid || busy}>
            {busy ? "Provo…" : account ? "Prova e salva" : "Prova e aggiungi"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

export default GmailDialog;
