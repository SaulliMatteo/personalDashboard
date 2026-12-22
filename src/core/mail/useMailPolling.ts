import { useEffect } from "react";
import { sendAppNotification } from "../notify/notifier";
import { useSettings } from "../settings/useSettings";
import { MAIL_SUPPORTED } from "./mailApi";
import { mailNotices } from "./mailLogic";
import { ensureMailLoaded, onNewImportantMail, startMailPolling } from "./mailStore";

/**
 * Accende il controllo di In arrivo ogni 5 minuti, se `mailEnabled` è acceso (solo sul PC), e manda le notifiche di
 * sistema per le importanti nuove (`mailNotices`: una per email o un riepilogo). Senza caselle il giro non va in
 * rete. Montato una volta in `app/App.tsx`.
 */
export function useMailPolling() {
  const { settings } = useSettings();
  const enabled = MAIL_SUPPORTED && settings.mailEnabled;
  useEffect(() => {
    if (!MAIL_SUPPORTED) return;
    void ensureMailLoaded();
    if (!enabled) return;
    const stopNotices = onNewImportantMail((mails) => {
      for (const notice of mailNotices(mails.map((m) => m.message))) {
        void sendAppNotification({ kind: "mail", title: notice.title, body: notice.body, inbox: false });
      }
    });
    const stopPolling = startMailPolling();
    return () => {
      stopNotices();
      stopPolling();
    };
  }, [enabled]);
}
