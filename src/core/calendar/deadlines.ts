/*
 * Clessidra delle scadenze: quali elementi del Calendario sono scadenze, quanta sabbia resta, le etichette e la
 * preparazione (con un piano). Logica PURA: "adesso" e i dati arrivano da fuori (core/calendar/deadlineReadRepository.ts
 * per il widget, widgets/calendar/hooks/useCalendarWatch.ts per Pixy).
 *
 * Una scadenza è un evento (kind 'event', mai le serie e le loro eccezioni) di una categoria con "Mostra nella
 * Clessidra" acceso. L'istante della scadenza è l'inizio per un evento con orario e la fine del giorno (23:59) per uno
 * di tutto il giorno. La scadenza sparisce quando l'evento finisce; tra inizio e fine è "in corso".
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Sotto questo tempo la scadenza è "nelle ultime 24 ore": colore d'avviso, filo più veloce, Pixy. */
export const URGENT_MS = 24 * HOUR;
/** Senza piano la sabbia parte al più 30 giorni prima della scadenza (o dalla creazione dell'evento, se è dopo). */
export const FALLBACK_SPAN_MS = 30 * DAY;

const WEEKDAYS = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** Quanto basta di un elemento del Calendario. */
export interface DeadlineEvent {
  id: number;
  kind: string;
  title: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
  categoryId: number | null;
  /** Serie (regola di ripetizione) o eccezione di una serie: mai scadenze. */
  repeats: boolean;
  createdAt: number;
}

/** Il piano di preparazione dell'esame (core/calendar/planReadRepository.ts). */
export interface DeadlinePlan {
  examId: number;
  /** "YYYY-MM-DD": giorno da cui parte il piano. */
  startDay: string;
  targetMinutes: number;
  /** Studio fatto da quando parte il piano a ieri, in minuti di calendario. */
  doneMinutes: number;
  quantum: number;
}

export interface DeadlinePrep {
  doneMinutes: number;
  targetMinutes: number;
  /** done / target, tra 0 e 1. */
  fraction: number;
  /** Ritardo rispetto al tempo passato, arrotondato al quanto del piano (0 = in pari). */
  behindMinutes: number;
}

export interface Deadline {
  id: number;
  title: string;
  /** Istante della scadenza. */
  at: number;
  endAt: number;
  allDay: boolean;
  /** Da quando scende la sabbia. */
  from: number;
  /** Sabbia che resta, tra 0 e 1. */
  sand: number;
  /** Tra l'inizio e la fine di un evento con orario. */
  ongoing: boolean;
  /** Nelle ultime 24 ore (o in corso). */
  urgent: boolean;
  /** Solo con un piano. */
  prep: DeadlinePrep | null;
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Mezzanotte locale di "YYYY-MM-DD" (NaN se non valida). */
export function dayKeyStart(key: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : Number.NaN;
}

/** Istante della scadenza: l'inizio, o le 23:59 dell'ultimo giorno per un evento di tutto il giorno. */
export function deadlineAt(e: Pick<DeadlineEvent, "startAt" | "endAt" | "allDay">): number {
  return e.allDay ? Math.max(e.startAt, e.endAt - MINUTE) : e.startAt;
}

/** L'evento è una scadenza (con le categorie accese)? */
export function isDeadlineEvent(e: DeadlineEvent, flagged: ReadonlySet<number>): boolean {
  return e.kind === "event" && !e.repeats && e.categoryId !== null && flagged.has(e.categoryId);
}

/** Da quando scende la sabbia: dal giorno in cui parte il piano, altrimenti dalla creazione (al più 30 giorni prima). */
export function sandFrom(e: Pick<DeadlineEvent, "createdAt">, at: number, plan: DeadlinePlan | null): number {
  const planStart = plan ? dayKeyStart(plan.startDay) : Number.NaN;
  if (Number.isFinite(planStart)) return planStart;
  return Math.max(e.createdAt, at - FALLBACK_SPAN_MS);
}

/** Sabbia che resta: (scadenza − adesso) / (scadenza − partenza). */
export function sandLeft(from: number, at: number, now: number): number {
  if (now >= at) return 0;
  if (at - from <= 0) return 1;
  return clamp01((at - now) / (at - from));
}

/**
 * Preparazione: fatte / obiettivo. "Indietro" quando la parte fatta è sotto la parte di tempo già passata (contata
 * fino a stamattina, come lo studio fatto, che arriva a ieri); il ritardo si arrotonda al quanto del piano.
 */
export function prepOf(plan: DeadlinePlan, from: number, at: number, now: number): DeadlinePrep {
  const target = Math.max(0, plan.targetMinutes);
  const done = Math.max(0, plan.doneMinutes);
  const fraction = target > 0 ? clamp01(done / target) : 1;
  const elapsed = at - from > 0 ? clamp01((startOfDay(now) - from) / (at - from)) : 1;
  const quantum = Math.max(1, plan.quantum);
  const behind = Math.round(Math.max(0, target * elapsed - done) / quantum) * quantum;
  return { doneMinutes: done, targetMinutes: target, fraction, behindMinutes: behind };
}

/** Le scadenze ancora aperte, dalla più vicina. `plans` per id dell'esame. */
export function buildDeadlines(
  events: readonly DeadlineEvent[],
  flagged: ReadonlySet<number>,
  plans: ReadonlyMap<number, DeadlinePlan>,
  now: number
): Deadline[] {
  const out: Deadline[] = [];
  for (const e of events) {
    if (!isDeadlineEvent(e, flagged) || e.endAt <= now) continue;
    const at = deadlineAt(e);
    const plan = plans.get(e.id) ?? null;
    const from = sandFrom(e, at, plan);
    const ongoing = !e.allDay && now >= e.startAt;
    out.push({
      id: e.id,
      title: e.title,
      at,
      endAt: e.endAt,
      allDay: e.allDay,
      from,
      sand: ongoing ? 0 : sandLeft(from, at, now),
      ongoing,
      urgent: ongoing || isUrgent(at, now),
      prep: plan ? prepOf(plan, from, at, now) : null,
    });
  }
  return out.sort((a, b) => a.at - b.at || a.id - b.id);
}

/** La scadenza della 1×2: quella scelta se c'è ancora, altrimenti la prossima. 0 = automatica. */
export function pickDeadline(list: readonly Deadline[], chosenId: number): Deadline | null {
  return (chosenId > 0 ? list.find((d) => d.id === chosenId) : undefined) ?? list[0] ?? null;
}

// ----------------------------------------------------------------- etichette

const pad2 = (n: number) => String(n).padStart(2, "0");
const clock = (t: number) => {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/** Giorni di calendario tra oggi e il giorno della scadenza (cambio dell'ora compreso). */
function calendarDays(at: number, now: number): number {
  const a = new Date(startOfDay(at));
  const b = new Date(startOfDay(now));
  return Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / DAY);
}

/**
 * Nelle ultime 24 ore, o comunque oggi: il 25/10 (giorno di 25 ore) le 23:59 sono oltre 24 ore dalle 00:30, ma la
 * scadenza è di oggi e non può dire "1 g".
 */
export function isUrgent(at: number, now: number): boolean {
  return at - now <= URGENT_MS || calendarDays(at, now) <= 0;
}

/** Il tempo che resta in grande: "12 g" da 24 ore in su, "7 h 40" o "40 min" sotto, "in corso" tra inizio e fine. */
export function leftLabel(d: Pick<Deadline, "at" | "ongoing">, now: number): string {
  if (d.ongoing) return "in corso";
  const ms = d.at - now;
  if (!isUrgent(d.at, now)) return `${Math.max(1, calendarDays(d.at, now))} g`;
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${pad2(minutes % 60)}`;
}

/** "mer 9 dic · 09:00" (tutto il giorno: "· 23:59"). */
export function whenLabel(d: Pick<Deadline, "at">): string {
  const t = new Date(d.at);
  return `${WEEKDAYS[t.getDay()]} ${t.getDate()} ${MONTHS[t.getMonth()]} · ${clock(d.at)}`;
}

/** Nelle ultime 24 ore: "oggi alle 22:10" / "domani alle 08:00" (in corso: "fino alle 11:00"). */
export function urgentWhen(d: Pick<Deadline, "at" | "endAt" | "ongoing">, now: number): string {
  if (d.ongoing) return `fino alle ${clock(d.endAt)}`;
  const days = calendarDays(d.at, now);
  return `${days <= 0 ? "oggi" : days === 1 ? "domani" : whenLabel(d).split(" · ")[0]} alle ${clock(d.at)}`;
}

/** Riga corta della 2×2: "oggi 22:10", "domani 08:00", "ven 4 dic". */
export function shortWhen(d: Pick<Deadline, "at" | "endAt" | "ongoing">, now: number): string {
  if (d.ongoing) return `fino alle ${clock(d.endAt)}`;
  const days = calendarDays(d.at, now);
  if (days <= 0) return `oggi ${clock(d.at)}`;
  if (days === 1 && d.at - now <= URGENT_MS) return `domani ${clock(d.at)}`;
  return whenLabel(d).split(" · ")[0];
}

/** Ore con al più un decimale e la virgola: 570 → "9,5", 1440 → "24". */
export function hoursText(minutes: number): string {
  const h = Math.round((minutes / 60) * 10) / 10;
  return String(h).replace(".", ",");
}

/** Il ritardo: "1 h", "1 h 30", "45 min". */
export function behindText(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${pad2(m % 60)}`;
}

/** Frase per lo screen reader della clessidra. */
export function sandAria(d: Deadline): string {
  if (d.ongoing) return `${d.title}: in corso`;
  return `Clessidra: resta il ${Math.round(d.sand * 100)} per cento del tempo prima di ${d.title}`;
}

// ----------------------------------------------------------------- Pixy

export interface DeadlineCue {
  /** Una volta per scadenza: se la si sposta è un'altra chiave. */
  key: string;
  title: string;
  /** "7 h 40", come nella card. */
  left: string;
}

/** Le scadenze entrate nelle ultime 24 ore (non ancora iniziate): Pixy lo dice una volta per chiave. */
export function deadlineCues(list: readonly Deadline[], now: number): DeadlineCue[] {
  return list
    .filter((d) => !d.ongoing && d.at > now && isUrgent(d.at, now))
    .map((d) => ({ key: deadlineCueKey(d.id, d.at), title: d.title, left: leftLabel(d, now) }));
}

export function deadlineCueKey(id: number, at: number): string {
  return `deadline:${id}:${at}`;
}

/** L'istante dentro una chiave (per buttare via quelle passate), NaN se non è una chiave. */
export function cueKeyAt(key: string): number {
  const m = /^deadline:\d+:(\d+)$/.exec(key);
  return m ? Number(m[1]) : Number.NaN;
}
