import { createElement, useEffect, useMemo, useState, type CSSProperties } from "react";
import { MdArrowBack, MdAttachFile, MdOpenInNew } from "react-icons/md";
import { openUrl } from "@tauri-apps/plugin-opener";
import { reportActionError } from "../../core/activity/activityBus";
import { cleanMailHtml, gmailWebUrl, hasContent, textToNodes } from "../../core/mail/mailHtml";
import { getMailBody } from "../../core/mail/mailStore";
import type { MailAccount, MailBody, MailSummary } from "../../core/mail/mailRepository";
import { dayLabel } from "../../core/notify/inboxStore";
import { CATEGORY_LABEL } from "../../core/mail/rules";
import MailContent from "./MailContent";
import { CATEGORY_ICON, initial, sizeText, timeText } from "./mailUi";

interface MailReaderProps {
  message: MailSummary;
  account: MailAccount | undefined;
  onBack: () => void;
}

/** Un'email intera dentro il pannello (mockup, parte 3): intestazione, allegati solo come nome, corpo ripulito. */
function MailReader({ message, account, onBack }: MailReaderProps) {
  const [body, setBody] = useState<MailBody | null | "loading" | "error">("loading");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    getMailBody(message.id)
      .then((b) => alive && setBody(b))
      .catch((error) => {
        console.error("In arrivo: email non letta", error);
        if (alive) setBody("error");
      });
    return () => {
      alive = false;
    };
  }, [message.id]);

  const content = useMemo(() => {
    if (body === "loading" || body === "error" || body === null) return null;
    if (body.html) {
      const html = cleanMailHtml(body.html);
      if (hasContent(html.nodes) || !body.text) return { ...html, text: false };
    }
    if (body.text) return { ...textToNodes(body.text), text: true };
    return null;
  }, [body]);

  const webUrl = account ? gmailWebUrl(account.address, message.webId) : null;
  const when = `${dayLabel(message.dateMs, now).toLowerCase()} ${timeText(message.dateMs)}`;

  return (
    <>
      <div className="ntf-head">
        <button type="button" className="ntf-icon-btn" onClick={onBack} aria-label="Torna all'elenco">
          <MdArrowBack aria-hidden="true" />
        </button>
        <span className="ntf-title" />
        {webUrl && (
          <button type="button" className="ntf-link" onClick={() => void openUrl(webUrl).catch((e) => reportActionError("Link non aperto:", e))}>
            Apri in Gmail <MdOpenInNew aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="mail-read">
        <div className="mail-read-head">
          <h3>{message.subject || "(senza oggetto)"}</h3>
          <div className="mail-meta">
            {message.category ? (
              <span className={`mail-av cat-${message.category}`} aria-hidden="true">
                {createElement(CATEGORY_ICON[message.category])}
              </span>
            ) : (
              <span className="mail-av" aria-hidden="true">
                {initial(message.fromName || message.fromAddr || "?")}
              </span>
            )}
            <span className="mail-meta-txt">
              <b>{message.fromName || message.fromAddr || "Mittente sconosciuto"}</b>
              {message.fromName && message.fromAddr && <span className="mail-read-from"> {message.fromAddr}</span>}
              <small>
                {account && <span className="mail-acc mail-acc--inline" style={{ "--c": account.color } as CSSProperties} />}
                {account ? `a ${account.name} · ` : ""}
                {when}
              </small>
            </span>
            {message.category && <span className={`mail-cat cat-${message.category}`}>{CATEGORY_LABEL[message.category]}</span>}
          </div>
          {message.attachments.length > 0 && (
            <div className="mail-files" aria-label="Allegati">
              {message.attachments.map((a, i) => (
                <span key={i} className="mail-file">
                  <MdAttachFile aria-hidden="true" />
                  {a.name} · {sizeText(a.size)}
                </span>
              ))}
            </div>
          )}
        </div>
        {content && content.blockedImages > 0 && <div className="mail-blocked">Immagini da internet non caricate.</div>}
        {content?.truncated && <div className="mail-blocked">Email molto lunga: qui ne vedi solo una parte. Aprila in Gmail per leggerla tutta.</div>}
        {body === "loading" ? (
          <p className="mail-loading">Apro l'email…</p>
        ) : body === "error" ? (
          <p className="mail-loading">Non riesco ad aprire quest'email: riprova.</p>
        ) : content ? (
          <MailContent nodes={content.nodes} text={content.text} />
        ) : (
          <p className="mail-loading">
            {message.tooBig
              ? "Email troppo grande: qui c'è solo l'intestazione. Aprila in Gmail per leggerla."
              : "Quest'email non ha testo da mostrare."}
          </p>
        )}
      </div>
    </>
  );
}

export default MailReader;
