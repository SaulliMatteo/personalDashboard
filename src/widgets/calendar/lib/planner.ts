import { MAX_BLOCK_MINUTES, planQuantum, studyToCalendarMinutes, type PlanSubjectTiming } from "../../../core/calendar/planStatus";
import { addDays, atMinutes, dayKey, MINUTE, parseDayKey, startOfDay, weekdayIndex } from "./dates";
import { expandEvents } from "./recurrence";
import type { CalendarEvent } from "./types";

/*
 * Pianificatore a ritroso (mockup "Pianificatore" e "Ritardo"): dato un esame, distribuisce le ore di studio nei
 * giorni prima e le mette nei buchi liberi del Calendario. PURO e deterministico: stessi input → stessi blocchi con
 * gli stessi slot ("YYYY-MM-DD#n"), che danno l'id globale delle sessioni (due dispositivi offline non le
 * duplicano: widgets/calendar/data/planRepository.ts). "Adesso" e il fuso arrivano dal chiamante; i giorni si
 * costruiscono con atMinutes/addDays, quindi tengono col cambio dell'ora.
 *
 * Unità: minuti di calendario. Il passo (quanto) è un pomodoro della materia (lavoro + pausa breve, 25+5 = 30) o
 * mezz'ora col cronometro; un blocco è un numero intero di quanti fino a ~1 h 30; tra due blocchi dello stesso
 * giorno c'è la pausa lunga. Il ritardo sta in core/calendar/planStatus.ts (lo usa anche lo Studio).
 */

export interface Interval {
  start: number;
  end: number;
}

/** Un blocco di studio del piano. `slot` = "YYYY-MM-DD#n" (giorno e indice nel giorno, in ordine di tempo). */
export interface PlanBlock {
  slot: string;
  day: string;
  start: number;
  end: number;
}

/** Finestra di studio giornaliera, in minuti dalla mezzanotte (fine fino a 1440). */
export interface StudyWindow {
  startMin: number;
  endMin: number;
}

export interface PlanSettings {
  targetMinutes: number;
  /** Bitmask dei giorni (bit 0 = lunedì); 0 = tutti. */
  studyDays: number;
  dailyMaxMinutes: number;
  lightLastDay: boolean;
}

/** Tetto dell'ultimo giorno col ripasso leggero. */
export const LIGHT_LAST_DAY_MINUTES = 60;
/** Pausa tra due blocchi col cronometro (col pomodoro: la pausa lunga della materia). */
export const STOPWATCH_GAP_MINUTES = 15;
/** Altezza delle colonne dell'anteprima (come il mockup: 6 h). */
export const PREVIEW_SCALE_MINUTES = 360;
/** Il riferimento dallo storico: le ore nelle 3 settimane prima di un esame passato. */
export const REFERENCE_DAYS = 21;

/** Quanti consecutivi in un blocco (almeno uno). */
export function blockQuanta(quantum: number): number {
  return Math.max(1, Math.floor(MAX_BLOCK_MINUTES / quantum));
}

/** Minuti tra due blocchi dello stesso giorno. */
export function blockGap(subject: PlanSubjectTiming): number {
  return subject.mode === "pomodoro" ? Math.max(0, Math.round(subject.longBreakMinutes)) : STOPWATCH_GAP_MINUTES;
}

/** Le mezzanotti da `fromDay` al giorno prima dell'esame (vuoto se l'esame è quel giorno o prima). */
export function planDays(fromDay: string, examStart: number): Date[] {
  const first = parseDayKey(fromDay);
  if (!first) return [];
  const examDay = startOfDay(examStart).getTime();
  const out: Date[] = [];
  for (let d = first; d.getTime() < examDay && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

const isActiveDay = (studyDays: number, day: Date) => (studyDays & 0x7f) === 0 || (studyDays & (1 << weekdayIndex(day))) !== 0;

/**
 * Gli orari occupati in [rangeStart, rangeEnd): gli eventi con orario di ogni tipo, serie comprese. Non occupano:
 * gli eventi di tutto il giorno, i promemoria (sono istanti) e le sessioni NON fissate del piano `planId` (sono
 * quelle che si rigenerano). Le fissate del piano occupano come le altre.
 */
export function busyIntervals(events: readonly CalendarEvent[], rangeStart: number, rangeEnd: number, planId: number | null): Interval[] {
  return expandEvents(events, rangeStart, rangeEnd)
    .filter((o) => !o.event.allDay && o.event.kind !== "reminder" && o.end > o.start)
    .filter((o) => planId === null || o.event.planId !== planId || o.event.planPinned)
    .map((o) => ({ start: o.start, end: o.end }));
}

/** Le sessioni fissate del piano: minuti per giorno (chiave "YYYY-MM-DD"). */
export function fixedMinutesByDay(events: readonly CalendarEvent[], planId: number | null): Map<string, number> {
  const out = new Map<string, number>();
  if (planId === null) return out;
  for (const e of events) {
    if (e.planId !== planId || !e.planPinned || e.kind !== "study") continue;
    const key = dayKey(e.startAt);
    out.set(key, (out.get(key) ?? 0) + Math.max(0, e.endAt - e.startAt) / MINUTE);
  }
  return out;
}

/** La finestra di studio del giorno tolti gli orari occupati, in ordine. */
export function freeIntervals(day: Date, window: StudyWindow, busy: readonly Interval[]): Interval[] {
  const from = atMinutes(day, window.startMin);
  const to = atMinutes(day, Math.max(window.startMin, window.endMin));
  const taken = busy
    .filter((b) => b.end > from && b.start < to)
    .map((b) => ({ start: Math.max(from, b.start), end: Math.min(to, b.end) }))
    .sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  let cursor = from;
  for (const b of taken) {
    if (b.start > cursor) out.push({ start: cursor, end: b.start });
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < to) out.push({ start: cursor, end: to });
  return out;
}

/**
 * Mette `quanta` quanti nei buchi liberi: dal primo spazio libero, blocchi il più lunghi possibile (fino a
 * `maxQ`), con `gapMin` minuti tra due blocchi nello stesso buco. Con meno quanti si ottiene lo stesso inizio:
 * per questo la capacità (Infinity) è sempre raggiungibile.
 */
export function packBlocks(free: readonly Interval[], quanta: number, quantum: number, maxQ: number, gapMin: number): Interval[] {
  const qMs = quantum * MINUTE;
  const out: Interval[] = [];
  let left = quanta;
  for (const f of free) {
    let cursor = f.start;
    while (left > 0) {
      const room = Math.floor((f.end - cursor) / qMs);
      if (room < 1) break;
      const size = Math.min(maxQ, left, room);
      out.push({ start: cursor, end: cursor + size * qMs });
      left -= size;
      cursor += size * qMs + gapMin * MINUTE;
    }
    if (left <= 0) break;
  }
  return out;
}

const quantaOf = (blocks: readonly Interval[], quantum: number) =>
  blocks.reduce((sum, b) => sum + Math.round((b.end - b.start) / (quantum * MINUTE)), 0);

/** Un giorno del periodo, con quanto ci sta e quanto è pianificato. */
export interface PlanDay {
  day: string;
  /** Mezzanotte locale (ms). */
  date: number;
  active: boolean;
  /** Ultimo giorno prima dell'esame. */
  last: boolean;
  /** Ripasso leggero (ultimo giorno, opzione accesa). */
  light: boolean;
  free: Interval[];
  freeMinutes: number;
  /** Minuti delle sessioni fissate del piano in quel giorno. */
  fixedMinutes: number;
  /** Quanti che si possono aggiungere: min(massimo meno le fissate, spazio libero); 0 se il giorno è spento. */
  capQuanta: number;
  /**
   * Slot di questo giorno già presi da sessioni fissate del piano (anche spostate altrove: lo slot resta quello di
   * nascita). I blocchi nuovi li saltano, così non nascono due righe con lo stesso id globale.
   */
  taken: string[];
  /** Quanti pianificati (generati, senza le fissate). */
  quanta: number;
  blocks: PlanBlock[];
}

export interface PlanInput {
  settings: PlanSettings;
  subject: PlanSubjectTiming;
  window: StudyWindow;
  examStart: number;
  /** Primo giorno in cui mettere sessioni ("YYYY-MM-DD"). */
  fromDay: string;
  /** Tutti gli elementi del Calendario che possono toccare il periodo (serie comprese). */
  events: readonly CalendarEvent[];
  /** Il piano che si rigenera (le sue sessioni non fissate non occupano); null per un piano nuovo. */
  planId: number | null;
}

/** I giorni del periodo con spazio libero e tetti, ancora senza nulla pianificato. */
export function planCapacity(input: PlanInput): { quantum: number; days: PlanDay[] } {
  const quantum = planQuantum(input.subject);
  const maxQ = blockQuanta(quantum);
  const gap = blockGap(input.subject);
  const dates = planDays(input.fromDay, input.examStart);
  if (dates.length === 0) return { quantum, days: [] };
  const rangeStart = dates[0].getTime();
  const rangeEnd = addDays(dates[dates.length - 1], 1).getTime();
  const busy = busyIntervals(input.events, rangeStart, rangeEnd, input.planId);
  const fixed = fixedMinutesByDay(input.events, input.planId);
  const pinnedSlots =
    input.planId === null
      ? []
      : input.events.filter((e) => e.planId === input.planId && e.planPinned && e.planSlot !== null).map((e) => e.planSlot as string);
  const { settings } = input;
  const days = dates.map((date, i): PlanDay => {
    const key = dayKey(date);
    const last = i === dates.length - 1;
    const light = last && settings.lightLastDay;
    const active = isActiveDay(settings.studyDays, date);
    const free = freeIntervals(date, input.window, busy);
    const fixedMinutes = fixed.get(key) ?? 0;
    const room = quantaOf(packBlocks(free, Infinity, quantum, maxQ, gap), quantum);
    let maxQuanta = Math.floor(Math.max(0, settings.dailyMaxMinutes - fixedMinutes) / quantum);
    if (light) {
      const lightLeft = Math.floor(Math.max(0, LIGHT_LAST_DAY_MINUTES - fixedMinutes) / quantum);
      maxQuanta = Math.min(maxQuanta, fixedMinutes > 0 ? lightLeft : Math.max(1, lightLeft));
    }
    return {
      day: key,
      date: date.getTime(),
      active,
      last,
      light,
      free,
      freeMinutes: free.reduce((s, f) => s + (f.end - f.start) / MINUTE, 0),
      fixedMinutes,
      capQuanta: active ? Math.max(0, Math.min(maxQuanta, room)) : 0,
      taken: pinnedSlots.filter((slot) => slot.startsWith(`${key}#`)),
      quanta: 0,
      blocks: [],
    };
  });
  return { quantum, days };
}

/**
 * Un quanto alla volta, a giro sui giorni in ordine (il più uniforme possibile), senza superare `caps` e saltando
 * i giorni `skip`. Restituisce le quantità per giorno e quanti quanti non ci sono stati.
 */
export function allocate(caps: readonly number[], base: readonly number[], add: number, skip?: readonly boolean[]): { quanta: number[]; left: number } {
  const quanta = caps.map((_, i) => Math.max(0, Math.min(base[i] ?? 0, caps[i])));
  let left = Math.max(0, add);
  while (left > 0) {
    let moved = false;
    for (let i = 0; i < caps.length && left > 0; i++) {
      if (skip?.[i] || quanta[i] >= caps[i]) continue;
      quanta[i]++;
      left--;
      moved = true;
    }
    if (!moved) break;
  }
  return { quanta, left };
}

/** I blocchi di un giorno per `quanta` quanti, con i loro slot ("giorno#n", saltando quelli presi da fissate). */
export function dayBlocks(day: Pick<PlanDay, "day" | "free"> & { taken?: readonly string[] }, quanta: number, subject: PlanSubjectTiming): PlanBlock[] {
  const quantum = planQuantum(subject);
  const taken = new Set(day.taken ?? []);
  let n = 0;
  const nextSlot = () => {
    while (taken.has(`${day.day}#${n}`)) n++;
    return `${day.day}#${n++}`;
  };
  return packBlocks(day.free, quanta, quantum, blockQuanta(quantum), blockGap(subject)).map((b) => ({
    slot: nextSlot(),
    day: day.day,
    start: b.start,
    end: b.end,
  }));
}

export interface PlanResult {
  quantum: number;
  days: PlanDay[];
  blocks: PlanBlock[];
  /** Minuti pianificati (blocchi generati). */
  plannedMinutes: number;
  /** Minuti che il periodo può ancora accogliere (somma dei tetti). */
  capacityMinutes: number;
  /** Minuti che non ci stanno (0 = il piano ci sta). Le sessioni non si stringono mai per farle stare. */
  missingMinutes: number;
}

function finish(quantum: number, days: PlanDay[], quanta: number[], left: number, subject: PlanSubjectTiming): PlanResult {
  const filled = days.map((d, i) => ({ ...d, quanta: quanta[i], blocks: dayBlocks(d, quanta[i], subject) }));
  return {
    quantum,
    days: filled,
    blocks: filled.flatMap((d) => d.blocks),
    plannedMinutes: quanta.reduce((s, q) => s + q, 0) * quantum,
    capacityMinutes: days.reduce((s, d) => s + d.capQuanta, 0) * quantum,
    missingMinutes: left * quantum,
  };
}

/** Piano nuovo (o "Aggiorna il piano"): `neededMinutes` minuti da mettere da `fromDay` al giorno prima dell'esame. */
export function generatePlan(input: PlanInput & { neededMinutes: number }): PlanResult {
  const { quantum, days } = planCapacity(input);
  const needed = Math.ceil(Math.max(0, input.neededMinutes) / quantum);
  const { quanta, left } = allocate(
    days.map((d) => d.capQuanta),
    [],
    needed
  );
  return finish(quantum, days, quanta, left, input.subject);
}

/**
 * "Ridistribuisci": aggiunge `addMinutes` ai giorni da `fromDay`, un quanto alla volta, sopra le sessioni non
 * fissate che ci sono già (`existing`), saltando i giorni con una sessione fissata (non si toccano) e restando nei
 * tetti. I giorni si reimpacchettano da capo (stessi slot se non cambia niente). Se un giorno nel frattempo ha meno
 * posto (un evento nuovo), i quanti che non ci stanno più si rimettono sugli altri giorni insieme all'aggiunta:
 * niente sparisce senza dirlo. `addedMinutes` = quanto cresce davvero il totale.
 */
export function redistributePlan(input: PlanInput & { existing: readonly PlanBlock[]; addMinutes: number }): PlanResult & { addedMinutes: number; before: number[] } {
  const { quantum, days } = planCapacity(input);
  const before = days.map((d) =>
    Math.round(input.existing.filter((b) => b.day === d.day).reduce((s, b) => s + (b.end - b.start) / MINUTE, 0) / quantum)
  );
  const add = Math.ceil(Math.max(0, input.addMinutes) / quantum);
  // il tetto di un giorno comprende già quello che c'è (le sue sessioni non occupano): niente di più
  const overflow = days.reduce((s, d, i) => s + Math.max(0, before[i] - d.capQuanta), 0);
  const { quanta, left } = allocate(
    days.map((d) => d.capQuanta),
    before,
    add + overflow,
    days.map((d) => d.fixedMinutes > 0)
  );
  const result = finish(quantum, days, quanta, left, input.subject);
  const sum = (list: readonly number[]) => list.reduce((s, q) => s + q, 0);
  return { ...result, addedMinutes: (sum(quanta) - sum(before)) * quantum, before };
}

// ---------------------------------------------------------------- sessioni salvate contro il piano

/** Una sessione del piano com'è nel Calendario. */
export interface PlanSession {
  id: number;
  slot: string | null;
  start: number;
  end: number;
  pinned: boolean;
  /** Ultima modifica della riga (ms), se nota. */
  updatedAt?: number;
}

/**
 * Dopo un sync: le sessioni non fissate da `fromMs` in poi devono essere quelle di `slots` (l'ultima generazione,
 * che vince). Quelle in più si tolgono (due ridistribuzioni diverse fatte offline), quelle con l'orario diverso si
 * riallineano e quelle che mancano si ricreano (`create`: con l'id globale deterministico non nascono doppioni, anche
 * se la stessa sessione sta per arrivare). Uno slot preso da una sessione fissata, o da una passata, non manca.
 * Le sessioni cancellate o fissate a mano escono da `slots` subito (occurrenceOps), quindi non tornano.
 */
export function reconcilePlan(
  sessions: readonly PlanSession[],
  slots: readonly PlanBlock[],
  fromMs: number
): { remove: number[]; retime: { id: number; start: number; end: number }[]; create: PlanBlock[] } {
  const wanted = new Map(slots.filter((s) => s.start >= fromMs).map((s) => [s.slot, s]));
  const seen = new Set<string>();
  const remove: number[] = [];
  const retime: { id: number; start: number; end: number }[] = [];
  const taken = new Set(sessions.filter((s) => s.pinned || s.start < fromMs).flatMap((s) => (s.slot === null ? [] : [s.slot])));
  for (const s of [...sessions].sort((a, b) => a.id - b.id)) {
    if (s.pinned || s.start < fromMs) continue;
    const want = s.slot === null ? undefined : wanted.get(s.slot);
    if (!want || seen.has(want.slot) || taken.has(want.slot)) {
      remove.push(s.id);
      continue;
    }
    seen.add(want.slot);
    if (want.start !== s.start || want.end !== s.end) retime.push({ id: s.id, start: want.start, end: want.end });
  }
  const create = [...wanted.values()].filter((w) => !seen.has(w.slot) && !taken.has(w.slot)).sort((a, b) => a.start - b.start);
  return { remove, retime, create };
}

/** Il JSON di `study_plans.slots`, tollerante (un valore rotto vale "nessuno slot"). */
export function parseSlots(text: unknown): PlanBlock[] {
  if (typeof text !== "string") return [];
  try {
    const list = JSON.parse(text) as unknown;
    if (!Array.isArray(list)) return [];
    return list.flatMap((x) => {
      if (typeof x !== "object" || x === null) return [];
      const { slot, start, end } = x as Record<string, unknown>;
      if (typeof slot !== "string" || typeof start !== "number" || typeof end !== "number" || !(end > start)) return [];
      const day = slot.split("#")[0];
      return parseDayKey(day) ? [{ slot, day, start, end }] : [];
    });
  } catch {
    return [];
  }
}

export function serializeSlots(blocks: readonly PlanBlock[]): string {
  return JSON.stringify([...blocks].sort((a, b) => a.start - b.start).map(({ slot, start, end }) => ({ slot, start, end })));
}

// ---------------------------------------------------------------- andamento e riferimento

/** Una sessione dello Studio (studio registrato). */
export interface LoggedSpan {
  subjectId: number;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
}

/** Lo studio registrato per giorno (chiave "YYYY-MM-DD" dell'inizio), in minuti di calendario. */
export function doneByDay(spans: readonly LoggedSpan[], subjectId: number, subject: PlanSubjectTiming): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of spans) {
    if (s.subjectId !== subjectId) continue;
    const key = dayKey(s.startedAt);
    out.set(key, (out.get(key) ?? 0) + studyToCalendarMinutes(s.durationSeconds, subject));
  }
  return out;
}

/** Un giorno di "Finora: in programma e fatto". */
export interface ProgressDay {
  day: string;
  date: number;
  plannedMinutes: number;
  doneMinutes: number;
  today: boolean;
}

/** Da `startDay` a oggi compreso: minuti in programma (sessioni del piano) e fatti (tutto lo studio della materia). */
export function progressDays(startDay: string, now: number, sessions: readonly PlanSession[], done: ReadonlyMap<string, number>): ProgressDay[] {
  const first = parseDayKey(startDay);
  if (!first) return [];
  const today = dayKey(now);
  const out: ProgressDay[] = [];
  for (let d = first; d.getTime() <= startOfDay(now).getTime() && out.length < 400; d = addDays(d, 1)) {
    const key = dayKey(d);
    out.push({
      day: key,
      date: d.getTime(),
      plannedMinutes: sessions.filter((s) => dayKey(s.start) === key).reduce((sum, s) => sum + (s.end - s.start) / MINUTE, 0),
      doneMinutes: done.get(key) ?? 0,
      today: key === today,
    });
  }
  return out;
}

/** Un esame possibile per il riferimento: un evento con materia. */
export interface ExamCandidate {
  id: number;
  subjectId: number;
  start: number;
  end: number;
  repeats: boolean;
}

/**
 * L'esame passato da usare come riferimento: l'ultimo finito, non ripetuto (le serie sono lezioni), della stessa
 * materia; se non ce n'è, l'ultimo di qualunque materia. null se non c'è niente.
 */
export function pickReferenceExam(candidates: readonly ExamCandidate[], subjectId: number, now: number, excludeId: number | null): ExamCandidate | null {
  const past = candidates
    .filter((c) => !c.repeats && c.end <= now && c.id !== excludeId)
    .sort((a, b) => b.start - a.start || b.id - a.id);
  return past.find((c) => c.subjectId === subjectId) ?? past[0] ?? null;
}

/** Secondi registrati per la materia nei REFERENCE_DAYS giorni prima dell'inizio dell'esame (la parte dentro). */
export function loggedBefore(spans: readonly LoggedSpan[], subjectId: number, examStart: number, days = REFERENCE_DAYS): number {
  const from = addDays(examStart, -days).getTime();
  let seconds = 0;
  for (const s of spans) {
    if (s.subjectId !== subjectId || s.endedAt <= from || s.startedAt >= examStart) continue;
    const span = Math.max(1, s.endedAt - s.startedAt);
    const inside = Math.min(s.endedAt, examStart) - Math.max(s.startedAt, from);
    seconds += (s.durationSeconds * inside) / span;
  }
  return seconds;
}
