import { useEffect, useState } from "react";
import { onCalendarChanged } from "../../../core/calendar/calendarChanges";
import { loadDeadlines, type DeadlineData } from "../../../core/calendar/deadlineReadRepository";
import { useNow } from "../../../core/hooks/useNow";
import { onSyncApplied } from "../../../core/sync/syncEvents";

/*
 * Le scadenze della Clessidra e "adesso". Si rileggono ogni minuto (il livello della sabbia, le scadenze finite),
 * quando cambia il Calendario e quando il sync porta categorie, elementi, piani o studio da un altro dispositivo.
 */
export function useDeadlines(): { data: DeadlineData | null; now: number } {
  const nowDate = useNow(60_000);
  const now = nowDate.getTime();
  const [data, setData] = useState<DeadlineData | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const offCalendar = onCalendarChanged(bump);
    const offSync = onSyncApplied(({ kinds }) => {
      if ([...kinds].some((k) => k.startsWith("calendar_")) || kinds.has("study_plan") || kinds.has("session") || kinds.has("subject")) bump();
    });
    return () => {
      offCalendar();
      offSync();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadDeadlines(Date.now())
      .then((d) => !cancelled && setData(d))
      .catch((error) => console.error("Clessidra: scadenze non lette", error));
    return () => {
      cancelled = true;
    };
  }, [now, version]);

  return { data, now };
}
