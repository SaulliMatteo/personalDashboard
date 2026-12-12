import { useEffect } from "react";
import { useSettings } from "../settings/useSettings";
import { MAIL_SUPPORTED } from "./mailApi";
import { ensureMailLoaded, startMailPolling } from "./mailStore";

/**
 * Accende il controllo di In arrivo ogni 5 minuti, se `mailEnabled` è acceso (solo sul PC). Senza caselle il giro non
 * va in rete. Montato una volta in `app/App.tsx`.
 */
export function useMailPolling() {
  const { settings } = useSettings();
  const enabled = MAIL_SUPPORTED && settings.mailEnabled;
  useEffect(() => {
    if (!MAIL_SUPPORTED) return;
    void ensureMailLoaded();
    if (!enabled) return;
    return startMailPolling();
  }, [enabled]);
}
