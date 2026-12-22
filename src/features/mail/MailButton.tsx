import { useRef, useState } from "react";
import { MdMailOutline } from "react-icons/md";
import { MAIL_SUPPORTED } from "../../core/mail/mailApi";
import { useMail } from "../../core/mail/mailStore";
import { badgeText } from "../../core/notify/inboxStore";
import MailPanel from "./MailPanel";
import "./mail.css";

/**
 * Il pulsante di In arrivo nell'intestazione, fra la campanella e gli amici (mockup, parte 1): il numero = importanti
 * non lette, il punto = email normali nuove dall'ultima apertura. Solo sul PC, e solo con almeno una casella.
 */
function MailButton() {
  const mail = useMail();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement | null>(null);
  // tolta l'ultima casella: il pannello si chiude (e non si riapre da solo alla prossima)
  if (open && mail.accounts.length === 0) setOpen(false);
  if (!MAIL_SUPPORTED || mail.accounts.length === 0) return null;

  const { count, dot } = mail.badge;
  const label =
    count > 0 ? `In arrivo, ${count} ${count === 1 ? "importante non letta" : "importanti non lette"}` : dot ? "In arrivo, email nuove" : "In arrivo";

  return (
    <>
      <button
        ref={ref}
        type="button"
        className="nbell mbtn"
        aria-label={label}
        title="In arrivo"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MdMailOutline aria-hidden="true" />
        {count > 0 ? (
          <span className="nbell-badge" aria-hidden="true">
            {badgeText(count)}
          </span>
        ) : (
          dot && <span className="mbtn-pip" aria-hidden="true" />
        )}
      </button>
      {open && (
        <MailPanel
          anchor={ref}
          onClose={() => {
            setOpen(false);
            ref.current?.focus();
          }}
        />
      )}
    </>
  );
}

export default MailButton;
