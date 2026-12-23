import { useState, type FormEvent } from "react";
import { emitActionFailed } from "../../../core/activity/activityBus";
import { useCloud } from "../../../core/cloud/useCloud";
import { normalizeUsername, usernameProblem, USERNAME_RULES } from "../../../core/cloud/username";
import ConfirmButton from "../../../ui/ConfirmButton";
import InfoTip from "../../../ui/InfoTip";
import SyncSection from "./SyncSection";

/** Messaggio di un errore delle azioni di useCloud (sempre una frase nostra, mai il testo del server). */
function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : "Qualcosa è andato storto. Riprova.";
}

/** Scelta (primo accesso) o cambio del nome utente: l'unico dato visibile agli altri. */
function UsernameForm({ current }: { current: string | null }) {
  const { setUsername } = useCloud();
  const [draft, setDraft] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const name = normalizeUsername(draft);
  const unchanged = current !== null && name === current;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = usernameProblem(name);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await setUsername(name);
    } catch (err) {
      emitActionFailed();
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="settings-field" onSubmit={handleSubmit}>
      <div className="settings-field-text">
        <span className="itip-label">
          <label className="settings-field-label" htmlFor="account-username">
            {current === null ? "Scegli il tuo nome utente" : "Nome utente"}
          </label>
          <InfoTip label="Nome utente">
            <p>L'unica cosa di te che vedono i membri dei gruppi.</p>
            <p>{USERNAME_RULES}</p>
          </InfoTip>
        </span>
        {error && (
          <p className="settings-field-description" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="settings-field-control">
        <input
          id="account-username"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={20}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="sp-btn" disabled={saving || name === "" || unchanged}>
          Salva
        </button>
      </div>
    </form>
  );
}

/** Accesso con Google (o attesa del ritorno dal browser). */
function SignInField() {
  const { signingIn, signInError, signIn, cancelSignIn } = useCloud();
  return (
    <div className="settings-field">
      <div className="settings-field-text">
        <span className="itip-label">
          <span className="settings-field-label">{signingIn ? "Completa l'accesso nel browser" : "Accedi con Google"}</span>
          <InfoTip label="Accesso">
            {signingIn
              ? "Scegli l'account Google nel browser e torna qui."
              : "L'accesso si fa nel browser. Email e nome reale non si mostrano a nessuno."}
          </InfoTip>
        </span>
        {signInError && (
          <p className="settings-field-description" role="alert">
            {signInError}
          </p>
        )}
      </div>
      <div className="settings-field-control">
        {signingIn ? (
          <>
            <button type="button" className="sp-btn" onClick={() => void signIn()}>
              Riapri il browser
            </button>
            <button type="button" className="sp-btn sp-btn--ghost" onClick={cancelSignIn}>
              Annulla
            </button>
          </>
        ) : (
          <button type="button" className="sp-btn" onClick={() => void signIn()}>
            Accedi con Google
          </button>
        )}
      </div>
    </div>
  );
}

/** Esci ed elimina account. */
function AccountActions({ canDelete }: { canDelete: boolean }) {
  const { signOut, deleteAccount } = useCloud();
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      emitActionFailed();
      setError(messageOf(e));
    }
  }

  return (
    <div className="settings-section">
      <h4 className="settings-section-title">Account</h4>
      {error && (
        <p className="settings-field-description" role="alert">
          {error}
        </p>
      )}
      <div className="settings-fields">
        <div className="settings-field">
          <div className="settings-field-text">
            <span className="itip-label">
              <span className="settings-field-label">Esci</span>
              <InfoTip label="Esci">Esci da questo computer. I dati locali restano.</InfoTip>
            </span>
          </div>
          <div className="settings-field-control">
            <button type="button" className="sp-btn" onClick={() => void run(signOut)}>
              Esci
            </button>
          </div>
        </div>
        {canDelete && (
          <div className="settings-field">
            <div className="settings-field-text">
              <span className="itip-label">
                <span className="settings-field-label">Elimina account</span>
                <InfoTip label="Elimina account">
                  <p>Cancella dal servizio online profilo, dispositivi, gruppi, totali condivisi e dati sincronizzati.</p>
                  <p>I tuoi gruppi passano al membro più anziano. Lo studio su questo computer resta.</p>
                </InfoTip>
              </span>
            </div>
            <div className="settings-field-control">
              <ConfirmButton className="sp-btn sp-btn--danger" label="Elimina account" onConfirm={() => run(deleteAccount)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Informativa: cosa esce dal computer e chi lo vede. */
function PrivacySection() {
  return (
    <div className="settings-section">
      <h4 className="settings-section-title">
        <span className="itip-label">
          Cosa viene condiviso
          <InfoTip label="Cosa viene condiviso">
            <p>
              Ai compagni di gruppo: nome utente, minuti di studio al giorno, ultimo collegamento, se studi o sei in pausa,
              la sala scelta e l'aspetto di Pixy.
            </p>
            <p>
              Materia, pose e fumetti di Pixy solo se li attivi. Il resto non esce dal dispositivo, tranne col sync: allora va
              nel tuo spazio online (Supabase, in Europa), che vedi solo tu.
            </p>
          </InfoTip>
        </span>
      </h4>
    </div>
  );
}

function AccountTab() {
  const { status, retry } = useCloud();

  let body;
  switch (status.kind) {
    case "unconfigured":
      body = (
        <p className="settings-field-description">
          Gruppi non configurati: questa versione dell'app non ha i dati del servizio online. Tutto il resto funziona
          normalmente.
        </p>
      );
      break;
    case "unavailable":
      body = (
        <p className="settings-field-description">
          Il portachiavi del sistema non è disponibile, quindi l'accesso ai Gruppi non si può salvare in modo sicuro su
          questo computer. Funziona su Windows e macOS.
        </p>
      );
      break;
    case "loading":
      body = <p className="settings-field-description">Controllo dell'accesso…</p>;
      break;
    case "unreachable":
      body = (
        <>
          <div className="settings-section">
            <div className="settings-fields">
              <div className="settings-field">
                <div className="settings-field-text">
                  <span className="itip-label">
                    <span className="settings-field-label">Gruppi non raggiungibili</span>
                    <InfoTip label="Gruppi non raggiungibili">Sei offline o il servizio è in pausa. Riprova da solo.</InfoTip>
                  </span>
                </div>
                <div className="settings-field-control">
                  <button type="button" className="sp-btn" onClick={retry}>
                    Riprova
                  </button>
                </div>
              </div>
            </div>
          </div>
          <AccountActions canDelete={false} />
        </>
      );
      break;
    case "signedOut":
      body = (
        <>
          <div className="settings-section">
            <div className="settings-fields">
              <SignInField />
            </div>
          </div>
          <PrivacySection />
        </>
      );
      break;
    case "needsUsername":
    case "ready":
      body = (
        <>
          <div className="settings-section">
            <h4 className="settings-section-title">Profilo</h4>
            <div className="settings-fields">
              <UsernameForm
                key={status.kind === "ready" ? status.username : ""}
                current={status.kind === "ready" ? status.username : null}
              />
            </div>
          </div>
          {status.kind === "ready" && <SyncSection />}
          <PrivacySection />
          <AccountActions canDelete />
        </>
      );
      break;
  }

  return (
    <>
      <header className="sp-head">
        <h2>Account</h2>
        <p>L'accesso per i Gruppi: studia con gli amici e guarda a che punto sono.</p>
      </header>
      {body}
    </>
  );
}

export default AccountTab;
