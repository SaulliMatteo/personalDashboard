import { createElement, useEffect, useMemo, useState, type CSSProperties, type RefObject } from "react";
import { MdErrorOutline, MdInbox, MdRefresh, MdTune } from "react-icons/md";
import { reportActionError } from "../../core/activity/activityBus";
import { MAIL_ERROR_TEXT } from "../../core/mail/mailApi";
import { checkAccount, checkAllAccounts, markAllMailRead, markMailRead, markMailSeen, useMail } from "../../core/mail/mailStore";
import type { MailAccount, MailSummary } from "../../core/mail/mailRepository";
import { CATEGORY_LABEL } from "../../core/mail/rules";
import { useNav } from "../../core/nav/useNav";
import { dayLabel } from "../../core/notify/inboxStore";
import Popover from "../../ui/Popover";
import MailReader from "./MailReader";
import { CATEGORY_ICON, initial, timeText } from "./mailUi";

interface MailPanelProps {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/** "imp" = Importanti, "all" = Tutte, altrimenti l'id di una casella. */
type Tab = string;

const dot = (color: string) => ({ "--c": color }) as CSSProperties;

/**
 * Il pannello di In arrivo (mockup, parti 2 e 3), sotto il pulsante come quello della campanella: filtri, elenco per
 * giorno, avviso delle caselle con un problema, e l'email intera al clic. Aprirlo spegne il punto delle email nuove;
 * un'email diventa letta quando la apri, o tutte insieme con "Segna tutte come lette" (solo qui: su Gmail non cambia niente).
 */
function MailPanel({ anchor, onClose }: MailPanelProps) {
  const mail = useMail();
  const { openSettings } = useNav();
  const [chosenTab, setTab] = useState<Tab>(() => (mail.badge.count > 0 ? "imp" : "all"));
  // la casella del filtro può essere stata tolta: si torna a Tutte
  const tab = chosenTab === "imp" || chosenTab === "all" || mail.accounts.some((a) => a.id === chosenTab) ? chosenTab : "all";
  const [openId, setOpenId] = useState<number | null>(null);
  const [openedAt] = useState(() => Date.now());

  // finché il pannello è aperto anche le email che arrivano sono "viste"
  useEffect(() => {
    void markMailSeen();
  }, [mail.messages]);

  const accounts = useMemo(() => new Map(mail.accounts.map((a) => [a.id, a])), [mail.accounts]);
  const shown = useMemo(() => {
    if (tab === "imp") return mail.messages.filter((m) => m.category !== null);
    if (tab === "all") return mail.messages;
    return mail.messages.filter((m) => m.accountId === tab);
  }, [mail.messages, tab]);
  const groups = useMemo(() => {
    const out: { label: string; items: MailSummary[] }[] = [];
    for (const m of shown) {
      const label = dayLabel(m.dateMs, openedAt);
      const last = out.at(-1);
      if (last && last.label === label) last.items.push(m);
      else out.push({ label, items: [m] });
    }
    return out;
  }, [shown, openedAt]);

  const broken = mail.accounts.filter((a) => a.error !== null && a.error !== "occupato" && (tab === "imp" || tab === "all" || tab === a.id));
  const checking = mail.checking.size > 0;
  const lastCheck = mail.accounts.reduce((max, a) => Math.max(max, a.checkedAt ?? 0), 0);
  const unread = mail.messages.some((m) => m.readAt === null);
  const opened = openId !== null ? mail.messages.find((m) => m.id === openId) : undefined;

  function settings() {
    onClose();
    openSettings("mail");
  }

  function read(m: MailSummary) {
    setOpenId(m.id);
    void markMailRead([m.id]);
  }

  const row = (m: MailSummary) => {
    const account = accounts.get(m.accountId);
    const unread = m.readAt === null;
    return (
      <li key={m.id} className={`ntf-item${unread ? " is-unread" : ""}`}>
        <button type="button" className="ntf-row" onClick={() => read(m)}>
          {m.category ? (
            <span className={`mail-av cat-${m.category}`} aria-hidden="true">
              {createElement(CATEGORY_ICON[m.category])}
            </span>
          ) : (
            <span className="mail-av" aria-hidden="true">
              {initial(m.fromName || m.fromAddr)}
            </span>
          )}
          <span className="ntf-item-text">
            <span className="mail-from">
              <strong>
                {m.fromName || m.fromAddr || "Mittente sconosciuto"}
                {unread && <span className="ntf-sr"> (non letta)</span>}
              </strong>
            </span>
            <span className="mail-subj">{m.subject || "(senza oggetto)"}</span>
            {m.snippet && <span className="mail-snip">{m.snippet}</span>}
          </span>
          <span className="mail-side">
            <time dateTime={new Date(m.dateMs).toISOString()}>{timeText(m.dateMs)}</time>
            {m.category ? (
              <span className={`mail-cat cat-${m.category}`}>{CATEGORY_LABEL[m.category]}</span>
            ) : (
              account && (
                <span className="mail-acc" style={dot(account.color)} title={account.name}>
                  <span className="ntf-sr">{account.name}</span>
                </span>
              )
            )}
          </span>
        </button>
      </li>
    );
  };

  const warn = (a: MailAccount) => {
    const password = a.error === "auth" || a.error === "nessunaccesso";
    return (
      <div key={a.id} className="mail-warn" role="alert">
        <MdErrorOutline aria-hidden="true" />
        <span>
          <b>
            {a.name}: {password ? "serve una nuova password" : "non riesco a controllarla"}
          </b>
          <small>{a.error ? MAIL_ERROR_TEXT[a.error] : ""} Le altre caselle funzionano.</small>
        </span>
        {password ? (
          <button type="button" className="ntf-pill ntf-pill--primary" onClick={settings}>
            Nuova password
          </button>
        ) : (
          <button type="button" className="ntf-pill" onClick={() => void checkAccount(a.id)} disabled={mail.checking.has(a.id)}>
            Riprova
          </button>
        )}
      </div>
    );
  };

  const list = (
    <>
      <div className="mail-tabs" role="group" aria-label="Quali email">
        <button type="button" className="mail-tab" aria-pressed={tab === "imp"} onClick={() => setTab("imp")}>
          Importanti {mail.badge.count > 0 && <b>{mail.badge.count}</b>}
        </button>
        <button type="button" className="mail-tab" aria-pressed={tab === "all"} onClick={() => setTab("all")}>
          Tutte
        </button>
        {mail.accounts.map((a) => (
          <button key={a.id} type="button" className="mail-tab" aria-pressed={tab === a.id} onClick={() => setTab(a.id)}>
            <span className="mail-acc" style={dot(a.color)} aria-hidden="true" />
            {a.name}
          </button>
        ))}
      </div>
      {broken.map(warn)}
      {groups.length === 0 ? (
        <div className="ntf-empty">
          <MdInbox aria-hidden="true" />
          {tab === "imp" ? (
            <>
              <p>Nessuna email importante.</p>
              <small>Pacchi, abbonamenti ed esami degli ultimi 30 giorni compaiono qui. Le altre sono in "Tutte".</small>
            </>
          ) : (
            <>
              <p>Nessuna email.</p>
              <small>{mail.loaded && lastCheck === 0 ? "Sto controllando la posta per la prima volta." : "Negli ultimi 30 giorni non è arrivato niente."}</small>
            </>
          )}
        </div>
      ) : (
        <div className="ntf-list">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h3 className="ntf-day">{g.label}</h3>
              <ul>{g.items.map(row)}</ul>
            </section>
          ))}
        </div>
      )}
    </>
  );

  return (
    <Popover anchor={anchor} onClose={onClose} align="end" className="ntf ntf--pop mail" label="In arrivo">
      {opened ? (
        <MailReader message={opened} account={accounts.get(opened.accountId)} onBack={() => setOpenId(null)} />
      ) : (
        <>
          <div className="ntf-head">
            <h2 className="ntf-title">In arrivo</h2>
            <button
              type="button"
              className="ntf-link"
              onClick={() => void markAllMailRead().catch((e) => reportActionError("Email non segnate come lette:", e))}
              disabled={!unread}
            >
              Segna tutte come lette
            </button>
            <button
              type="button"
              className={`ntf-icon-btn${checking ? " is-spinning" : ""}`}
              onClick={() => void checkAllAccounts()}
              disabled={checking}
              aria-label={checking ? "Controllo in corso" : "Controlla adesso"}
              title="Controlla adesso"
            >
              <MdRefresh aria-hidden="true" />
            </button>
            <button type="button" className="ntf-icon-btn" onClick={settings} aria-label="Impostazioni di In arrivo" title="Impostazioni">
              <MdTune aria-hidden="true" />
            </button>
          </div>
          {list}
        </>
      )}
      <div className="ntf-foot">
        <span>
          {checking ? "Controllo in corso…" : lastCheck > 0 ? `Controllata alle ${timeText(lastCheck)}` : "Non ancora controllata"} · solo su
          questo computer
        </span>
      </div>
    </Popover>
  );
}

export default MailPanel;
