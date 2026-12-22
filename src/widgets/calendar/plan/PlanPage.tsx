import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import "./PlanPage.css";
import { useSettings } from "../../../core/settings/useSettings";
import { settingTimeMinutes } from "../../../core/settings/schema";
import { useCompact } from "../../../core/layout/useCompact";
import { dismissLateness } from "../../../core/calendar/planReadRepository";
import { hoursText, loweredTarget, planQuantum, shouldPropose } from "../../../core/calendar/planStatus";
import BackButton from "../../../ui/BackButton";
import ConfirmButton from "../../../ui/ConfirmButton";
import { notifyCalendarChanged } from "../data/calendarChanges";
import { PlanRepository } from "../data/planRepository";
import { addDays, clock, dayKey, parseDayKey, startOfDay } from "../lib/dates";
import { MONTHS, WEEKDAYS_LONG, WEEKDAYS_SHORT } from "../lib/format";
import { expandEvents } from "../lib/recurrence";
import {
  doneByDay,
  generatePlan,
  PREVIEW_SCALE_MINUTES,
  progressDays,
  redistributePlan,
  type PlanBlock,
  type PlanInput,
  type PlanResult,
  type StudyWindow,
} from "../lib/planner";
import type { CalendarCategory, CalendarEvent } from "../lib/types";
import { usePlanData, type PlanData } from "./usePlanData";
import InfoTip from "../../../ui/InfoTip";

/*
 * Pagina del piano di preparazione di un esame (mockup "Pianificatore" e "Ritardo"): senza piano, o con "Modifica il
 * piano", le impostazioni con l'anteprima giorno per giorno; con un piano, l'andamento fino a oggi e, se sei indietro,
 * la proposta (Ridistribuisci / Abbassa l'obiettivo / Lascia così). Non cambia mai niente da sola.
 */

interface PlanPageProps {
  examId: number;
  categories: readonly CalendarCategory[];
  onClose: () => void;
}

const WD_LETTERS = ["L", "M", "M", "G", "V", "S", "D"];
const MAX_OPTIONS = [120, 180, 240];
const DEFAULT_HOURS = 20;
const MAX_HOURS = 200;
const DEFAULT_WINDOW: StudyWindow = { startMin: 9 * 60, endMin: 21 * 60 };

const lower = (s: string) => s.toLowerCase();
const weekdayOf = (t: number) => (new Date(t).getDay() + 6) % 7;
/** "martedì 8 dicembre" */
const longDay = (t: number) => `${WEEKDAYS_LONG[weekdayOf(t)]} ${new Date(t).getDate()} ${MONTHS[new Date(t).getMonth()]}`;
const shortDay = (t: number) => `${lower(WEEKDAYS_SHORT[weekdayOf(t)])} ${new Date(t).getDate()}`;
const pct = (minutes: number, scale: number) => `${Math.max(0, Math.min(100, (minutes / scale) * 100)).toFixed(1)}%`;

function maskToDays(mask: number): boolean[] {
  return Array.from({ length: 7 }, (_, i) => mask === 0 || (mask & (1 << i)) !== 0);
}
function daysToMask(days: readonly boolean[]): number {
  const mask = days.reduce((m, on, i) => (on ? m | (1 << i) : m), 0);
  return mask === 0x7f ? 0 : mask;
}

/** La finestra di studio delle impostazioni; se non è valida (inizio dopo la fine) quella di partenza, e lo si dice. */
function studyWindow(start: string, end: string): StudyWindow & { fallback: boolean } {
  const s = settingTimeMinutes(start);
  const e = settingTimeMinutes(end);
  return s !== null && e !== null && e > s ? { startMin: s, endMin: e, fallback: false } : { ...DEFAULT_WINDOW, fallback: true };
}

/** Il giorno è cambiato da quando la pagina ha calcolato l'anteprima: non si scrive niente. */
class DayChangedError extends Error {}
function assertSameDay(todayStart: number): void {
  if (startOfDay(Date.now()).getTime() !== todayStart) throw new DayChangedError("È cambiato il giorno");
}

function PlanPage({ examId, categories, onClose }: PlanPageProps) {
  const { data, now, reload } = usePlanData(examId);
  const [editing, setEditing] = useState(false);

  if (data.state === "loading") return <div className="plan-page plan-page--empty">Caricamento…</div>;
  if (data.state === "missing") {
    return (
      <div className="plan-page plan-page--empty">
        <p>L'esame non c'è più.</p>
        <BackButton onClick={onClose} />
      </div>
    );
  }
  if (data.state === "noSubject") return <PlanNoSubject exam={data.exam} planId={data.planId} onClose={onClose} />;
  const showEditor = editing || data.plan === null;
  return showEditor ? (
    <PlanEditor
      key={data.plan?.id ?? "new"}
      data={data}
      now={now}
      categories={categories}
      onCancel={() => (data.plan ? setEditing(false) : onClose())}
      onSaved={() => {
        setEditing(false);
        reload();
      }}
      onClose={onClose}
    />
  ) : (
    <PlanStatus data={data} now={now} onEdit={() => setEditing(true)} onClose={onClose} onChanged={reload} />
  );
}

/** L'esame non ha (più) una materia: il piano non si calcola, ma se c'è si può eliminare. */
export function PlanNoSubject({ exam, planId, onClose }: { exam: CalendarEvent; planId: number | null; onClose: () => void }) {
  return (
    <div className="plan-page plan-page--empty">
      <p>Scegli una materia per «{exam.title || "l'esame"}» nel suo pannello: il piano usa i suoi pomodori.</p>
      <div className="plan-actions plan-actions--start">
        <BackButton onClick={onClose} />
        {planId !== null && (
          <ConfirmButton
            className="cal-btn-ghost cal-btn-danger plan-btn"
            label="Elimina il piano"
            confirmLabel="Sicuro? Tocca di nuovo"
            onConfirm={() => deletePlanNow(planId).then(onClose)}
          />
        )}
      </div>
    </div>
  );
}

async function deletePlanNow(planId: number): Promise<void> {
  try {
    await (await PlanRepository.open()).deletePlan(planId, Date.now());
    notifyCalendarChanged();
  } catch (error) {
    console.error("Calendario: piano non eliminato", error);
  }
}

/** Crea o aggiorna il piano e scrive i suoi blocchi da domani (data/planRepository.ts). */
async function savePlan(p: {
  planId: number | null;
  examId: number;
  subjectId: number;
  fields: { targetMinutes: number; studyDays: number; dailyMaxMinutes: number; lightLastDay: boolean };
  startDay: string;
  blocks: readonly PlanBlock[];
  fromMs: number;
  sinceMs: number;
}): Promise<void> {
  assertSameDay(p.sinceMs);
  const repo = await PlanRepository.open();
  const t = Date.now();
  let planId = p.planId;
  if (planId === null) planId = await repo.createPlan({ ...p.fields, examId: p.examId, subjectId: p.subjectId, startDay: p.startDay }, t);
  // la materia segue quella dell'esame (se l'hai cambiata dal pannello)
  else await repo.updatePlan(planId, { ...p.fields, subjectId: p.subjectId }, t);
  await repo.applyBlocks({ id: planId, examId: p.examId, subjectId: p.subjectId }, p.blocks, p.fromMs, p.sinceMs, t);
  notifyCalendarChanged();
}

// ---------------------------------------------------------------- intestazione

function PlanHeader({ crumb, title, chip, center, onClose, children }: { crumb: string; title: string; chip?: string; center?: boolean; onClose: () => void; children?: ReactNode }) {
  return (
    <header className={`plan-head${center ? " plan-head--center" : ""}`}>
      <div className="plan-head-left">
        <BackButton onClick={onClose} />
        <div className="plan-head-text">
          <span className="plan-crumb">{crumb}</span>
          <h1 className="plan-title">{title}</h1>
        </div>
      </div>
      {children}
      {chip && <span className="plan-chip">{chip}</span>}
    </header>
  );
}

// ---------------------------------------------------------------- piano nuovo o da modificare

interface EditorProps {
  data: PlanData;
  now: number;
  categories: readonly CalendarCategory[];
  onCancel: () => void;
  onSaved: () => void;
  onClose: () => void;
}

export function PlanEditor({ data, now, categories, onCancel, onSaved, onClose }: EditorProps) {
  const { settings } = useSettings();
  const compact = useCompact();
  const { exam, subject, plan, sessions, lateness, reference } = data;
  const [hours, setHours] = useState(() => (plan ? Math.max(1, Math.round(plan.targetMinutes / 60)) : DEFAULT_HOURS));
  const [days, setDays] = useState(() => maskToDays(plan ? plan.studyDays : subject.studyDays));
  const [dailyMax, setDailyMax] = useState(() => plan?.dailyMaxMinutes ?? 180);
  const [lightLast, setLightLast] = useState(() => plan?.lightLastDay ?? true);
  const [saving, setSaving] = useState(false);
  const [dayChanged, setDayChanged] = useState(false);

  const window = studyWindow(settings.studyPlanDayStart, settings.studyPlanDayEnd);
  const todayStart = startOfDay(now).getTime();
  const tomorrow = addDays(todayStart, 1).getTime();
  const fromDay = dayKey(tomorrow);
  const targetMinutes = hours * 60;

  // Già coperto: con un piano in corso, lo studio fatto fino a ieri, le sessioni di oggi e le fissate da domani.
  const minutesOf = (list: typeof sessions) => list.reduce((m, s) => m + (s.end - s.start) / 60_000, 0);
  const covered = plan
    ? (lateness?.doneMinutes ?? 0) +
      minutesOf(sessions.filter((s) => s.start >= todayStart && s.start < tomorrow && s.start < exam.startAt)) +
      minutesOf(sessions.filter((s) => s.pinned && s.start >= tomorrow && s.start < exam.startAt))
    : 0;

  const input: PlanInput = {
    settings: { targetMinutes, studyDays: daysToMask(days), dailyMaxMinutes: dailyMax, lightLastDay: lightLast },
    subject,
    window,
    examStart: exam.startAt,
    fromDay,
    events: data.events,
    planId: plan?.id ?? null,
  };
  const neededMinutes = Math.max(0, targetMinutes - covered);
  // pochi giorni e pochi eventi: si ricalcola a ogni modifica, senza memo
  const result = generatePlan({ ...input, neededMinutes });
  const short = result.missingMinutes > 0;

  // Gli orari occupati per le note sotto le colonne e la riga "Lascia liberi…".
  const busy = (() => {
    const occ = expandEvents(data.events, tomorrow, addDays(startOfDay(exam.startAt), 1).getTime()).filter(
      (o) => !o.event.allDay && o.event.kind !== "reminder" && o.end > o.start && o.event.id !== exam.id && (plan === null || o.event.planId !== plan.id)
    );
    const byDay = new Map<string, string>();
    const longest = new Map<string, number>();
    for (const o of occ) {
      const key = dayKey(o.start);
      const len = o.end - o.start;
      if ((longest.get(key) ?? 0) < len) {
        longest.set(key, len);
        byDay.set(key, o.event.title || "occupato");
      }
    }
    const titles = [...new Set(occ.map((o) => o.event.title).filter(Boolean))].slice(0, 2);
    return { byDay, titles };
  })();

  const windowMinutes = window.endMin - window.startMin;
  const scale = Math.max(PREVIEW_SCALE_MINUTES, dailyMax);
  const activeDays = result.days.filter((d) => d.quanta > 0 || d.fixedMinutes > 0).length;
  const planned = result.plannedMinutes;
  const lastDay = result.days.length > 0 ? result.days[result.days.length - 1].date : null;
  const category = exam.categoryId === null ? undefined : categories.find((c) => c.id === exam.categoryId);
  const examDate = new Date(exam.startAt);
  const q = planQuantum(subject);

  async function save() {
    if (short || saving) return;
    setSaving(true);
    try {
      await savePlan({
        planId: plan?.id ?? null,
        examId: exam.id,
        subjectId: subject.id,
        fields: { targetMinutes, studyDays: daysToMask(days), dailyMaxMinutes: dailyMax, lightLastDay: lightLast },
        startDay: fromDay,
        blocks: result.blocks,
        fromMs: tomorrow,
        sinceMs: todayStart,
      });
      onSaved();
    } catch (error) {
      if (error instanceof DayChangedError) setDayChanged(true);
      else console.error("Calendario: piano non salvato", error);
    } finally {
      setSaving(false);
    }
  }

  const blocksLabel = result.blocks.length === 1 ? "1 blocco" : `${result.blocks.length} blocchi`;
  const pomodoroLine =
    subject.mode === "pomodoro"
      ? `Blocchi con i pomodori della materia (${subject.workMinutes} + ${subject.shortBreakMinutes} min)`
      : `Blocchi da ${q} min (la materia usa il cronometro)`;

  return (
    <div className={`plan-page${compact ? " plan-page--compact" : ""}`}>
      <PlanHeader
        crumb={`Calendario › ${subject.name} › Pianifica la preparazione`}
        title={`${exam.title || "Esame"} · ${longDay(exam.startAt)}, ${clock(examDate)}`}
        chip={category?.name}
        center
        onClose={onClose}
      />

      <div className="plan-body">
        <section className="plan-card plan-settings" aria-label="Impostazioni del piano">
          <div className="plan-field">
            <span className="itip-label">
              <span className="plan-label">Ore di studio che ti servono</span>
              <InfoTip label="Ore di studio">
                <p>Le sessioni restano collegate all'esame. Se ne sposti una a mano, il piano non la tocca più quando ridistribuisce.</p>
                <p>Già coperte: studio fatto, sessioni di oggi e quelle spostate da te.</p>
              </InfoTip>
            </span>
            <div className="plan-hours">
              <button type="button" className="plan-square" aria-label="Un'ora in meno" disabled={hours <= 1} onClick={() => setHours((h) => Math.max(1, h - 1))}>
                −
              </button>
              <span className="plan-hours-num" aria-live="polite">
                {hours} h
              </span>
              <button type="button" className="plan-square" aria-label="Un'ora in più" disabled={hours >= MAX_HOURS} onClick={() => setHours((h) => Math.min(MAX_HOURS, h + 1))}>
                +
              </button>
            </div>
            {reference && (
              <span className="plan-note">
                Riferimento: {hoursText(reference.minutes)} di {reference.subjectName} nelle 3 settimane prima dell'esame.
              </span>
            )}
            {plan && covered > 0 && <span className="plan-note">Già coperte: {hoursText(Math.round(covered))}.</span>}
          </div>

          <div className="plan-field">
            <span className="plan-label">Giorni in cui studi</span>
            <div className="plan-weekdays">
              {WD_LETTERS.map((l, i) => (
                <button
                  key={i}
                  type="button"
                  className={`plan-square${days[i] ? " is-on" : ""}`}
                  aria-pressed={days[i]}
                  aria-label={WEEKDAYS_LONG[i]}
                  // almeno un giorno: nessun giorno vorrebbe dire "tutti" (studyDays = 0)
                  onClick={() => setDays((d) => (d[i] && d.filter(Boolean).length === 1 ? d : d.map((v, j) => (j === i ? !v : v))))}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="plan-field">
            <span className="plan-label">Al massimo, in un giorno</span>
            <div className="plan-seg" role="group" aria-label="Massimo in un giorno">
              {MAX_OPTIONS.map((m) => (
                <button key={m} type="button" aria-pressed={dailyMax === m} className={dailyMax === m ? "is-on" : ""} onClick={() => setDailyMax(m)}>
                  {m / 60} h
                </button>
              ))}
            </div>
          </div>

          <div className="plan-checks">
            <label className="plan-check">
              <input type="checkbox" checked={lightLast} onChange={() => setLightLast((v) => !v)} />
              <span>L'ultimo giorno solo ripasso leggero (1 h)</span>
            </label>
            <label className="plan-check plan-check--fixed">
              <input type="checkbox" checked readOnly aria-readonly="true" onClick={(e) => e.preventDefault()} />
              <span>
                Lascia liberi gli orari già occupati nel Calendario
                {busy.titles.length > 0 ? ` (${busy.titles.join(", ")})` : ""}
              </span>
            </label>
            <label className="plan-check plan-check--fixed">
              <input type="checkbox" checked readOnly aria-readonly="true" onClick={(e) => e.preventDefault()} />
              <span>{pomodoroLine}</span>
            </label>
          </div>

          {window.fallback && <p className="plan-note">La fascia di studio nelle impostazioni non è valida: uso 09:00–21:00.</p>}
          {dayChanged && <p className="plan-note">È cambiato il giorno: controlla l'anteprima aggiornata e riprova.</p>}
        </section>

        <section className="plan-card plan-preview" aria-label="Anteprima del piano">
          <div className="plan-card-head">
            <h2 className="plan-h2">Anteprima del piano</h2>
            {lastDay !== null && <span className="plan-note">da domani a {longDay(lastDay)}</span>}
          </div>

          {result.days.length === 0 ? (
            <div className="plan-box plan-box--warn" role="status">
              <b>Non c'è tempo da pianificare:</b> l'esame è domani o già passato.
            </div>
          ) : short ? (
            <div className="plan-box plan-box--warn" role="status">
              <b>
                Mancano {hoursText(result.missingMinutes)}: con questi giorni ci stanno al massimo {hoursText(result.capacityMinutes + covered)}.
              </b>{" "}
              Aggiungi un giorno, alza il massimo giornaliero o riduci le ore: non stringo le sessioni da solo.
            </div>
          ) : (
            <div className="plan-box">
              <b>
                {hoursText(planned + covered)} in {activeDays} giorni
              </b>
              <span className="plan-sec">
                {" "}
                · in media {hoursText(activeDays ? Math.round(planned / activeDays / 5) * 5 : 0)} al giorno, {blocksLabel} nel Calendario
              </span>
            </div>
          )}

          <div className="plan-cols" role="list">
            {result.days.map((d) => {
              const alloc = d.quanta * result.quantum + d.fixedMinutes;
              const cap = d.capQuanta * result.quantum + d.fixedMinutes;
              const busyMin = Math.max(0, Math.min(scale, windowMinutes - d.freeMinutes - d.fixedMinutes, scale - d.freeMinutes));
              const note = d.light && d.capQuanta > 0 ? "ripasso" : busyMin > 0 ? (busy.byDay.get(d.day) ?? "") : !d.active ? "libero" : "";
              return (
                <div key={d.day} className="plan-col" role="listitem" aria-label={`${longDay(d.date)}: ${alloc ? hoursText(alloc) : "niente"}`}>
                  <span className={`plan-col-h${alloc ? "" : " is-empty"}`}>{alloc ? hoursText(alloc) : "—"}</span>
                  <div className="plan-bar">
                    <div className="plan-bar-busy" style={{ height: pct(busyMin, scale) }} />
                    <div className="plan-bar-cap" style={{ height: pct(cap, scale) }} />
                    <div className={`plan-bar-fill${short ? " is-late" : ""}`} style={{ "--h": pct(alloc, scale) } as CSSProperties} />
                  </div>
                  <span className="plan-col-wd">{lower(WEEKDAYS_SHORT[weekdayOf(d.date)])}</span>
                  <span className="plan-col-n">{new Date(d.date).getDate()}</span>
                  <span className="plan-col-note">{note}</span>
                </div>
              );
            })}
            {result.days.length > 0 && (
              <div className="plan-col" role="listitem" aria-label={`Esame: ${longDay(exam.startAt)}, ${clock(examDate)}`}>
                <span className="plan-col-h">esame</span>
                <div className="plan-bar plan-bar--exam">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 21V4h11l-1 4 6 0-2 6h-9" />
                  </svg>
                </div>
                <span className="plan-col-wd">{lower(WEEKDAYS_SHORT[weekdayOf(exam.startAt)])}</span>
                <span className="plan-col-n">{examDate.getDate()}</span>
                <span className="plan-col-note">{clock(examDate)}</span>
              </div>
            )}
          </div>

          <div className="plan-legend">
            <span>
              <i className="plan-sw plan-sw--fill" />
              studio pianificato
            </span>
            <span>
              <i className="plan-sw plan-sw--busy" />
              già occupato
            </span>
            <span>
              <i className="plan-sw plan-sw--line" />
              il tuo massimo per quel giorno
            </span>
          </div>

          <div className="plan-actions">
            <button type="button" className="cal-btn-ghost plan-btn" onClick={onCancel}>
              Annulla
            </button>
            <button type="button" className="cal-btn-primary plan-btn" disabled={short || saving || result.days.length === 0} onClick={() => void save()}>
              {short ? "Il piano non ci sta" : plan ? `Aggiorna il piano · ${blocksLabel}` : `Crea ${blocksLabel}`}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- piano in corso

interface StatusProps {
  data: PlanData;
  now: number;
  onEdit: () => void;
  onClose: () => void;
  onChanged: () => void;
}

export function PlanStatus({ data, now, onEdit, onClose, onChanged }: StatusProps) {
  const { settings } = useSettings();
  const compact = useCompact();
  const { exam, subject, sessions, lateness } = data;
  const [dayChanged, setDayChanged] = useState(false);
  const plan = data.plan!;
  const [busy, setBusy] = useState(false);
  const todayStart = startOfDay(now).getTime();
  const tomorrow = addDays(todayStart, 1).getTime();

  const done = useMemo(() => doneByDay(data.spans, subject.id, subject), [data.spans, subject]);
  const past = useMemo(() => progressDays(plan.startDay, now, sessions, done), [plan.startDay, now, sessions, done]);
  const doneTotal = past.reduce((s, d) => s + d.doneMinutes, 0);
  const examPassed = exam.startAt <= now;
  const daysLeft = Math.max(0, Math.round((startOfDay(exam.startAt).getTime() - todayStart) / 86_400_000));
  const start = parseDayKey(plan.startDay)?.getTime() ?? todayStart;
  const prepPct = plan.targetMinutes > 0 ? Math.min(100, Math.round((doneTotal / plan.targetMinutes) * 100)) : 0;
  const timePct = exam.startAt > start ? Math.max(0, Math.min(100, Math.round(((now - start) / (exam.startAt - start)) * 100))) : 100;

  const deficit = lateness?.deficitMinutes ?? 0;
  const propose = !examPassed && lateness !== null && shouldPropose(deficit, lateness.dismissedMinutes);

  const input: PlanInput = {
    settings: { targetMinutes: plan.targetMinutes, studyDays: plan.studyDays, dailyMaxMinutes: plan.dailyMaxMinutes, lightLastDay: plan.lightLastDay },
    subject,
    window: studyWindow(settings.studyPlanDayStart, settings.studyPlanDayEnd),
    examStart: exam.startAt,
    fromDay: dayKey(tomorrow),
    events: data.events,
    planId: plan.id,
  };
  const existing: PlanBlock[] = sessions
    .filter((s) => !s.pinned && s.start >= tomorrow && s.slot !== null)
    .map((s) => ({ slot: s.slot as string, day: (s.slot as string).split("#")[0], start: s.start, end: s.end }));
  const redistribution: (PlanResult & { addedMinutes: number; before: number[] }) | null = propose
    ? redistributePlan({ ...input, existing, addMinutes: deficit })
    : null;
  const pinnedDays = new Set(sessions.filter((s) => s.pinned && s.start >= tomorrow).map((s) => dayKey(s.start)));
  const rows = redistribution
    ? redistribution.days
        .map((d, i) => ({ d, before: redistribution.before[i] * redistribution.quantum + d.fixedMinutes, add: (d.quanta - redistribution.before[i]) * redistribution.quantum }))
        .filter((r) => r.before > 0 || r.add !== 0)
        .slice(0, 5)
    : [];
  const rowScale = Math.max(plan.dailyMaxMinutes, ...rows.map((r) => r.before + r.add), 1);
  const lowered = loweredTarget(plan.targetMinutes, deficit);

  const missed = past.filter((d) => !d.today && d.plannedMinutes > 0 && d.doneMinutes < d.plannedMinutes);
  let why = "";
  if (missed.length === 1) {
    const m = missed[0];
    const name = WEEKDAYS_LONG[weekdayOf(m.date)];
    why =
      m.doneMinutes === 0
        ? `${name[0].toUpperCase()}${name.slice(1)} hai saltato ${m.plannedMinutes > 60 ? "le " : ""}${hoursText(m.plannedMinutes)} in programma.`
        : `${name[0].toUpperCase()}${name.slice(1)} hai fatto ${hoursText(m.doneMinutes)} su ${hoursText(m.plannedMinutes)} in programma.`;
  } else if (missed.length > 1) {
    why = `In ${missed.length} giorni hai studiato meno del programma.`;
  }
  const added = redistribution?.addedMinutes ?? 0;
  const pastScale = Math.max(150, ...past.map((d) => Math.max(d.plannedMinutes, d.doneMinutes)));

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      notifyCalendarChanged();
      onChanged();
    } catch (error) {
      if (error instanceof DayChangedError) setDayChanged(true);
      else console.error("Calendario: piano non aggiornato", error);
    } finally {
      setBusy(false);
    }
  }

  const redistribute = () =>
    run(async () => {
      if (!redistribution) return;
      assertSameDay(todayStart);
      const repo = await PlanRepository.open();
      const t = Date.now();
      // le sessioni nuove nascono con la materia dell'esame: anche il piano la segue
      if (plan.subjectId !== subject.id) await repo.updatePlan(plan.id, { subjectId: subject.id }, t);
      await repo.applyBlocks({ ...plan, subjectId: subject.id }, redistribution.blocks, tomorrow, todayStart, t);
    });
  const lowerTarget = () =>
    run(async () => {
      const repo = await PlanRepository.open();
      await repo.updatePlan(plan.id, { targetMinutes: lowered }, Date.now());
    });
  const leave = () => run(() => dismissLateness(plan.id, deficit));
  const remove = () =>
    run(async () => {
      const repo = await PlanRepository.open();
      await repo.deletePlan(plan.id, Date.now());
      onClose();
    });

  const title = examPassed
    ? `${hoursText(doneTotal)} fatte su ${hoursText(plan.targetMinutes)} · l'esame è passato`
    : `${hoursText(doneTotal)} fatte su ${hoursText(plan.targetMinutes)} · esame ${daysLeft === 0 ? "oggi" : daysLeft === 1 ? "domani" : `tra ${daysLeft} giorni`}`;

  return (
    <div className={`plan-page${compact ? " plan-page--compact" : ""}`}>
      <PlanHeader crumb={`Studio › ${subject.name} › Piano di preparazione`} title={title} onClose={onClose}>
        <div className="plan-progress" role="img" aria-label={`Preparazione ${prepPct}%, tempo passato ${timePct}%`}>
          <div className="plan-progress-labels">
            <span>preparazione</span>
            <span>tempo passato</span>
          </div>
          <div className="plan-progress-track">
            <div className="plan-progress-fill" style={{ width: `${prepPct}%` }} />
            <div className="plan-progress-mark" style={{ left: `${timePct}%` }} />
          </div>
          <div className="plan-progress-labels plan-progress-nums">
            <span>{prepPct}%</span>
            <span className={timePct > prepPct ? "is-late" : ""}>{timePct}%</span>
          </div>
        </div>
      </PlanHeader>

      <div className="plan-body">
        <section className="plan-card plan-past" aria-label="Finora: in programma e fatto">
          <div className="plan-card-head">
            <h2 className="plan-h2">Finora: in programma e fatto</h2>
            {past.length > 0 && (
              <span className="plan-note">
                dal {new Date(past[0].date).getDate()} {MONTHS[new Date(past[0].date).getMonth()]} a oggi
              </span>
            )}
          </div>
          {past.length === 0 ? (
            <p className="plan-note">Il piano parte domani: qui vedrai giorno per giorno il programma e quello che hai fatto.</p>
          ) : (
            <div className="plan-cols plan-cols--past" role="list">
              {past.map((d) => {
                const late = !d.today && d.doneMinutes < d.plannedMinutes;
                const note = d.today ? "in corso" : d.plannedMinutes > 0 && d.doneMinutes === 0 ? "saltato" : d.plannedMinutes === 0 && d.doneMinutes === 0 ? "libero" : "";
                return (
                  <div
                    key={d.day}
                    className={`plan-col${d.today ? " is-today" : ""}`}
                    role="listitem"
                    aria-label={`${longDay(d.date)}: in programma ${hoursText(d.plannedMinutes)}, fatto ${hoursText(d.doneMinutes)}`}
                  >
                    <div className="plan-pair">
                      <div className="plan-pair-plan" style={{ height: pct(d.plannedMinutes, pastScale), visibility: d.plannedMinutes > 0 ? undefined : "hidden" }} />
                      <div className={`plan-pair-done${late ? " is-late" : ""}`} style={{ height: pct(d.doneMinutes, pastScale) }} />
                    </div>
                    <span className="plan-col-wd">{lower(WEEKDAYS_SHORT[weekdayOf(d.date)])}</span>
                    <span className="plan-col-n">{new Date(d.date).getDate()}</span>
                    <span className={`plan-col-note${note === "saltato" ? " is-late" : ""}`}>{note}</span>
                  </div>
                );
              })}
            </div>
          )}
          <div className="plan-legend">
            <span>
              <i className="plan-sw plan-sw--cap" />
              in programma
            </span>
            <span>
              <i className="plan-sw plan-sw--fill" />
              fatto (dalle sessioni dello Studio)
            </span>
            <span>
              <i className="plan-sw plan-sw--late" />
              sotto il programma
            </span>
          </div>
          <div className="plan-actions plan-actions--start">
            <button type="button" className="cal-btn-ghost plan-btn" onClick={onEdit} disabled={examPassed}>
              Modifica il piano
            </button>
            <ConfirmButton className="cal-btn-ghost cal-btn-danger plan-btn" label="Elimina il piano" confirmLabel="Sicuro? Tocca di nuovo" onConfirm={remove} />
          </div>
        </section>

        {propose && redistribution ? (
          <section className="plan-card plan-hi" aria-label="Proposta">
            <div className="plan-field">
              <span className="plan-hi-title">Sei indietro di {hoursText(deficit)}</span>
              <span className="plan-hi-text">
                {why} {added > 0 ? `Posso spalmare la differenza sui prossimi giorni, senza superare il tuo massimo di ${hoursText(plan.dailyMaxMinutes)}.` : ""}
                {added > 0 && added < deficit ? ` Ci stanno solo ${hoursText(added)}.` : ""}
                {added === 0 ? "Nei prossimi giorni non c'è più posto entro il tuo massimo: puoi abbassare l'obiettivo o modificare il piano." : ""}
              </span>
            </div>
            {rows.length > 0 && (
              <div className="plan-rows">
                {rows.map(({ d, before, add }) => (
                  <div key={d.day} className="plan-row">
                    <span className="plan-row-day">{shortDay(d.date)}</span>
                    <div className="plan-row-bars">
                      <div className="plan-row-before" style={{ width: pct(Math.min(before, before + add), rowScale) }} />
                      {add > 0 && <div className="plan-row-add" style={{ width: pct(add, rowScale) }} />}
                      {pinnedDays.has(d.day) && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Spostata da te">
                          <rect x="5" y="11" width="14" height="9" rx="2" />
                          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                        </svg>
                      )}
                    </div>
                    <span className="plan-row-label">{add !== 0 ? `${hoursText(before)} → ${hoursText(before + add)}` : hoursText(before)}</span>
                  </div>
                ))}
              </div>
            )}
            {pinnedDays.size > 0 && rows.some((r) => pinnedDays.has(r.d.day)) && (
              <span className="plan-hi-sec">Le sessioni col lucchetto le hai spostate tu: restano come sono. Le altre si allungano di qualche pomodoro.</span>
            )}
            {dayChanged && <span className="plan-hi-sec">È cambiato il giorno: controlla la proposta aggiornata e riprova.</span>}
            <div className="plan-hi-actions">
              <button type="button" className="cal-btn-primary plan-btn" disabled={busy || added === 0} onClick={() => void redistribute()}>
                Ridistribuisci {hoursText(added || deficit)}
              </button>
              <div className="plan-hi-pair">
                <button type="button" className="cal-btn-ghost plan-btn" disabled={busy || lowered >= plan.targetMinutes} onClick={() => void lowerTarget()}>
                  Abbassa l'obiettivo a {hoursText(lowered)}
                </button>
                <button type="button" className="cal-btn-ghost plan-btn" disabled={busy} onClick={() => void leave()}>
                  Lascia così
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="plan-card plan-ok" aria-label="Stato del piano">
            <span className="plan-hi-title">{examPassed ? "Esame passato" : deficit > 0 ? `Indietro di ${hoursText(deficit)}` : "Sei in linea"}</span>
            <span className="plan-hi-text">
              {examPassed
                ? `Hai registrato ${hoursText(doneTotal)} per ${subject.name} da quando è partito il piano.`
                : deficit > 0
                  ? "Hai scelto di lasciare così: la proposta torna se il ritardo cresce di altri 30 minuti."
                  : `Il piano tiene: ${hoursText(Math.round(lateness?.plannedFromTodayMinutes ?? 0))} in programma da oggi all'esame.`}
            </span>
          </section>
        )}
      </div>
    </div>
  );
}

export default PlanPage;
