import { useEffect } from "react";
import { onSyncApplied } from "../../../core/sync/syncEvents";
import { notifyCalendarChanged } from "../data/calendarChanges";
import { PlanRepository } from "../data/planRepository";
import { startOfDay } from "../lib/dates";

/*
 * Dopo un sync che tocca piani o eventi: le sessioni future non fissate di ogni piano tornano quelle dei suoi `slots`
 * (data/planRepository.ts, reconcile). Toglie i doppioni lasciati da due ridistribuzioni fatte offline su due
 * dispositivi. Anche all'apertura dell'app, per un giro interrotto a metà.
 */
export function usePlanReconcile(): void {
  useEffect(() => {
    let running = false;
    const run = () => {
      if (running) return;
      running = true;
      PlanRepository.open()
        .then((repo) => repo.reconcileAll(startOfDay(Date.now()).getTime()))
        .then((changed) => changed && notifyCalendarChanged())
        .catch((error) => console.error("Calendario: piani non riallineati", error))
        .finally(() => {
          running = false;
        });
    };
    run();
    return onSyncApplied((a) => {
      if (a.kinds.has("study_plan") || a.kinds.has("calendar_event")) run();
    });
  }, []);
}
