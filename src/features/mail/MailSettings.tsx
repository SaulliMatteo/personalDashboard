import { useId, useRef, useState, type CSSProperties } from "react";
import { MAIL_ERROR_TEXT } from "../../core/mail/mailApi";
import { addMailRule, removeAccount, removeMailRule, setMailCategory, useMail } from "../../core/mail/mailStore";
import type { MailAccount } from "../../core/mail/mailRepository";
import { CATEGORY_LABEL, type MailCategory, type RuleKind } from "../../core/mail/rules";
import { useSettings } from "../../core/settings/useSettings";
import ConfirmButton from "../../ui/ConfirmButton";
import ExpandableText from "../../ui/ExpandableText";
import GmailDialog from "./GmailDialog";
import { CATEGORY_DISPLAY, timeText } from "./mailUi";
import "./mail.css";

const dot = (color: string) => ({ "--c": color }) as CSSProperties;

/** "+ Aggiungi" di una categoria: mittente o parola, Invio per salvare. */
function AddRule({ category }: { category: MailCategory }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RuleKind>("word");
  const [value, setValue] = useState("");
  // Esc annulla: il blur che segue alla chiusura non deve salvare
  const cancelled = useRef(false);

  if (!open) {
    return (
      <button type="button" className="mail-add" onClick={() => setOpen(true)}>
        + Aggiungi
      </button>
    );
  }

  function save() {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (value.trim()) void addMailRule({ category, kind, value }).catch((e) => console.error("Regola non salvata:", e));
    setValue("");
    setOpen(false);
  }

  return (
    <span className="mail-addform">
      <select value={kind} onChange={(e) => setKind(e.target.value as RuleKind)} aria-label="Tipo di regola">
        <option value="word">Parola</option>
        <option value="from">Mittente</option>
      </select>
      <input
        value={value}
        maxLength={60}
        autoFocus
        placeholder={kind === "from" ? "es. brt.it" : "es. spedito"}
        aria-label={kind === "from" ? "Mittente" : "Parola"}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            e.stopPropagation();
            cancelled.current = true;
            setValue("");
            setOpen(false);
          }
        }}
        onBlur={save}
      />
    </span>
  );
}

/**
 * Impostazioni > In arrivo (mockup, parte 4): l'interruttore del controllo, le caselle e le regole delle email
 * importanti. Solo sul PC (la scheda non c'è sul telefono).
 */
function MailSettings() {
  const { settings, updateSetting } = useSettings();
  const mail = useMail();
  const switchId = useId();
  const [dialog, setDialog] = useState<{ account?: MailAccount } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const addRef = useRef<HTMLButtonElement | null>(null);

  async function remove(id: string) {
    setError(null);
    try {
      await removeAccount(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Casella non tolta: riprova.");
    }
  }

  const status = (a: MailAccount) => {
    if (a.error) return MAIL_ERROR_TEXT[a.error];
    if (mail.checking.has(a.id)) return "controllo in corso…";
    return a.checkedAt ? `controllata alle ${timeText(a.checkedAt)}` : "non ancora controllata";
  };

  return (
    <div className="settings-sections">
      <div className="settings-section">
        <h4 className="settings-section-title">In arrivo</h4>
        <div className="settings-fields">
          <div className="settings-field settings-field--boolean">
            <div className="settings-field-text">
              <label htmlFor={switchId} className="settings-field-label">
                Controlla la posta
              </label>
              <ExpandableText id={`${switchId}-desc`} className="settings-field-description">
                Ogni 5 minuti, anche con la dashboard vicino all'orologio. Spento: niente connessioni.
              </ExpandableText>
            </div>
            <div className="settings-field-control">
              <input
                id={switchId}
                type="checkbox"
                role="switch"
                className="settings-switch"
                aria-describedby={`${switchId}-desc`}
                checked={settings.mailEnabled}
                onChange={(e) => updateSetting("mailEnabled", e.target.checked)}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <h4 className="settings-section-title">Caselle</h4>
        <p className="mail-privacy">
          Le password restano nel portachiavi del computer; le email solo su questo computer, ultimi 30 giorni. Su Gmail non cambia niente: la
          dashboard legge e basta.
        </p>
        {mail.accounts.length > 0 && (
          <ul className="mail-accs">
            {mail.accounts.map((a) => (
              <li key={a.id}>
                <span className="mail-acc" style={dot(a.color)} aria-hidden="true" />
                <span className="mail-acc-txt">
                  {a.name}
                  <small className={a.error ? "is-err" : undefined}>
                    {a.address} · {status(a)}
                  </small>
                </span>
                {(a.error === "auth" || a.error === "nessunaccesso") && (
                  <button type="button" className="sp-btn" onClick={() => setDialog({ account: a })}>
                    Nuova password
                  </button>
                )}
                <ConfirmButton label="Rimuovi" className="sp-btn sp-btn--ghost" onConfirm={() => remove(a.id)} />
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p className="settings-field-description" role="alert">
            {error}
          </p>
        )}
        <div className="mail-adds">
          <button ref={addRef} type="button" className="sp-btn" onClick={() => setDialog({})}>
            Aggiungi un Gmail
          </button>
        </div>
      </div>

      <div className="settings-section">
        <h4 className="settings-section-title">Email importanti</h4>
        {CATEGORY_DISPLAY.map((key) => {
          const config = mail.categories.find((c) => c.key === key);
          const rules = mail.rules.filter((r) => r.category === key);
          const ordered = [...rules.filter((r) => r.kind === "from"), ...rules.filter((r) => r.kind === "word")];
          return (
            <div key={key} className="mail-rule">
              <span className={`mail-cat cat-${key}`}>{CATEGORY_LABEL[key]}</span>
              <div className="mail-chips">
                {ordered.map((r) => (
                  <span key={r.id} className={`mail-chip${r.kind === "from" ? " is-from" : ""}`}>
                    {r.value}
                    <button
                      type="button"
                      aria-label={`Togli ${r.value}`}
                      onClick={() => void removeMailRule(r.id).catch((e) => console.error("Regola non tolta:", e))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <AddRule category={key} />
              </div>
              <input
                type="checkbox"
                role="switch"
                className="settings-switch"
                aria-label={`Notifica per ${CATEGORY_LABEL[key]}`}
                checked={config?.notify ?? true}
                onChange={(e) => void setMailCategory(key, { notify: e.target.checked })}
              />
              <p className="mail-rule-note">
                {config?.mode === "and" ? (
                  <>
                    Uno di questi mittenti <b>e</b> una di queste parole.
                  </>
                ) : (
                  "Uno di questi mittenti, oppure una parola nell'oggetto o nell'anteprima."
                )}{" "}
                L'interruttore = notifica di Windows.
              </p>
            </div>
          );
        })}
      </div>

      {dialog && (
        <GmailDialog
          account={dialog.account}
          usedColors={mail.accounts.map((a) => a.color)}
          onClose={() => {
            setDialog(null);
            addRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}

export default MailSettings;
