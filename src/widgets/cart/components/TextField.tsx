import { useState, type HTMLInputTypeAttribute } from "react";

interface TextFieldProps {
  label: string;
  value: string;
  /** false = testo rifiutato: il campo torna al valore di prima e resta segnato. */
  onSave: (text: string) => boolean | void;
  type?: HTMLInputTypeAttribute;
  inputMode?: "decimal" | "numeric" | "url";
  placeholder?: string;
  maxLength?: number;
  min?: number;
  max?: number;
  className?: string;
}

/** Campo che salva quando perde il fuoco o con Invio, non a ogni lettera. */
function TextField({ label, value, onSave, className = "", ...input }: TextFieldProps) {
  // null = nessuna modifica in corso: si vede il valore salvato, anche se cambia da un'altra parte
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  function commit() {
    if (draft === null) return;
    const ok = draft === value || onSave(draft) !== false;
    setInvalid(!ok);
    setDraft(null);
  }

  return (
    <label className={`cart-fd ${className}`}>
      {label}
      <input
        {...input}
        className="cart-f"
        value={draft ?? value}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          setInvalid(false);
          setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}

export default TextField;
