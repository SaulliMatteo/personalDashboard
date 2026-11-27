import { getDatabase } from "../db";
import { buildDeadlines, type Deadline, type DeadlineEvent, type DeadlinePlan } from "./deadlines";
import { loadPlanLateness } from "./planReadRepository";

/*
 * Lettura delle scadenze per la Clessidra (widgets/hourglass), che non può importare il Calendario. SELECT sulle
 * tabelle del Calendario (calendar_categories.show_in_hourglass, migrazione 37) e dei piani; l'unica scrittura è
 * quella di loadPlanLateness (il "Lascia così" in meta si azzera tornando in pari, come nello Studio). Le scritture
 * del Calendario stanno in widgets/calendar/data/.
 */

export interface DeadlineData {
  /** Almeno una categoria ha "Mostra nella Clessidra" acceso. */
  hasFlagged: boolean;
  /** Le scadenze ancora aperte, dalla più vicina. */
  deadlines: Deadline[];
}

interface EventRow {
  id: number;
  kind: string;
  title: string;
  start_at: number;
  end_at: number;
  all_day: number;
  category_id: number | null;
  created_at: number;
}

export async function loadDeadlines(now: number): Promise<DeadlineData> {
  const db = await getDatabase();
  const flaggedRows = await db.select<{ id: number }[]>(`SELECT id FROM calendar_categories WHERE show_in_hourglass = 1`);
  const flagged = new Set(flaggedRows.map((r) => r.id));
  if (flagged.size === 0) return { hasFlagged: false, deadlines: [] };
  // mai le serie né le loro eccezioni; le altre regole (tipo, fine) le applica deadlines.ts
  const rows = await db.select<EventRow[]>(
    `SELECT e.id, e.kind, e.title, e.start_at, e.end_at, e.all_day, e.category_id, e.created_at
     FROM calendar_events e
     JOIN calendar_categories c ON c.id = e.category_id AND c.show_in_hourglass = 1
     WHERE e.kind = 'event' AND e.repeat IS NULL AND e.series_id IS NULL AND e.end_at > ?
     ORDER BY e.start_at, e.id`,
    [now]
  );
  const events: DeadlineEvent[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    startAt: r.start_at,
    endAt: r.end_at,
    allDay: Number(r.all_day) === 1,
    categoryId: r.category_id,
    repeats: false,
    createdAt: r.created_at,
  }));
  const plans = new Map<number, DeadlinePlan>();
  if (events.length > 0) {
    // anche gli esami di tutto il giorno di oggi: la scadenza vale fino alle 23:59, il piano deve restare
    for (const p of await loadPlanLateness(now, undefined, true)) {
      plans.set(p.examId, { examId: p.examId, startDay: p.startDay, targetMinutes: p.targetMinutes, doneMinutes: p.doneMinutes, quantum: p.quantum });
    }
  }
  return { hasFlagged: true, deadlines: buildDeadlines(events, flagged, plans, now) };
}
