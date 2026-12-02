/*
 * Piano di preparazione a un esame (Pianificatore a ritroso del Calendario): le parti pure che servono sia al
 * Calendario (widgets/calendar/lib/planner.ts, che genera le sessioni) sia allo Studio (riquadro "Sei indietro"),
 * che non può importare il Calendario. Niente orologio: "adesso" e i totali arrivano da fuori.
 *
 * Unità: minuti di CALENDARIO (scelta dell'utente). Un blocco di pomodoro dura lavoro + pausa breve; lo studio
 * registrato dallo Studio conta solo il lavoro, quindi per confrontarlo col piano si porta in minuti di calendario
 * (× quanto / lavoro). Col cronometro le due cose coincidono.
 */

/** Quanto basta di una materia per pianificarla. */
export interface PlanSubjectTiming {
  mode: "pomodoro" | "stopwatch";
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}

/** Quanto del cronometro (nessun pomodoro): mezz'ora. */
export const STOPWATCH_QUANTUM = 30;
/** Durata massima di un blocco ("circa 1 h 30"). */
export const MAX_BLOCK_MINUTES = 90;
/** Sotto questo ritardo non si propone niente. */
export const LATE_THRESHOLD_MINUTES = 30;

/** Il passo del piano in minuti di calendario: un pomodoro (lavoro + pausa breve) o mezz'ora col cronometro. */
export function planQuantum(subject: PlanSubjectTiming): number {
  if (subject.mode !== "pomodoro") return STOPWATCH_QUANTUM;
  const q = Math.round(subject.workMinutes) + Math.round(subject.shortBreakMinutes);
  return Math.max(5, Number.isFinite(q) ? q : STOPWATCH_QUANTUM);
}

/** Lo studio registrato (secondi di lavoro) in minuti di calendario. */
export function studyToCalendarMinutes(loggedSeconds: number, subject: PlanSubjectTiming): number {
  const minutes = Math.max(0, loggedSeconds) / 60;
  if (subject.mode !== "pomodoro") return minutes;
  const work = Math.max(1, Math.round(subject.workMinutes));
  return (minutes * planQuantum(subject)) / work;
}

/** Il contrario: minuti di calendario pianificati → secondi di studio da registrare (senza le pause). */
export function calendarToStudySeconds(calendarMinutes: number, subject: PlanSubjectTiming): number {
  const minutes = Math.max(0, calendarMinutes);
  if (subject.mode !== "pomodoro") return Math.round(minutes * 60);
  const work = Math.max(1, Math.round(subject.workMinutes));
  return Math.round(((minutes * work) / planQuantum(subject)) * 60);
}

export interface PlanProgressInput {
  targetMinutes: number;
  /** Studio fatto da quando parte il piano a ieri compreso, già in minuti di calendario. */
  doneBeforeTodayMinutes: number;
  /** Sessioni del piano da oggi all'esame (fissate comprese), in minuti di calendario. */
  plannedFromTodayMinutes: number;
  quantum: number;
}

/**
 * Ritardo in minuti di calendario: obiettivo − fatto − in programma da oggi. All'inizio vale "in programma fino a
 * ieri − fatto"; dopo una ridistribuzione, un obiettivo abbassato o sessioni future cancellate si corregge da solo.
 * 0 se sotto la soglia; altrimenti arrotondato al quanto più vicino (almeno un quanto).
 */
export function planDeficit(input: PlanProgressInput): number {
  const raw = input.targetMinutes - input.doneBeforeTodayMinutes - input.plannedFromTodayMinutes;
  if (!(raw >= LATE_THRESHOLD_MINUTES)) return 0;
  const q = Math.max(1, input.quantum);
  return Math.max(q, Math.round(raw / q) * q);
}

/** "Abbassa l'obiettivo": l'obiettivo meno il ritardo, all'ora intera in giù (24 h − 1 h 30 → 22 h), almeno 1 h. */
export function loweredTarget(targetMinutes: number, deficitMinutes: number): number {
  return Math.max(60, Math.floor((targetMinutes - deficitMinutes) / 60) * 60);
}

/**
 * La proposta va mostrata? Sì da LATE_THRESHOLD in su, ma dopo "Lascia così" (che salva il ritardo di quel momento)
 * solo quando il ritardo è cresciuto di almeno altri LATE_THRESHOLD minuti.
 */
export function shouldPropose(deficitMinutes: number, dismissedMinutes: number | null): boolean {
  if (deficitMinutes < LATE_THRESHOLD_MINUTES) return false;
  return dismissedMinutes === null || deficitMinutes >= dismissedMinutes + LATE_THRESHOLD_MINUTES;
}

/** "1 h 30", "2 h", "30 min" (minuti di calendario, arrotondati al minuto). */
export function hoursText(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

/** Chiave di `meta` (per dispositivo) del ritardo lasciato con "Lascia così". */
export function dismissedKey(planId: number): string {
  return `study_plan_dismissed:${planId}`;
}
