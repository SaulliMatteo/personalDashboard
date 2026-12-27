import { getDatabase } from "../db";
import { colorForSubject } from "./subjectColors";

/*
 * Lettura delle tabelle dello Studio per chi non è lo Studio (il Calendario): solo SELECT, mai scritture.
 * Un widget non importa un altro widget, quindi le query che servono fuori stanno qui (come
 * social/modules/study/data/subjectLinksRepository.ts per i Gruppi).
 */

/** Una materia attiva, con il colore che le dà lo Studio (scelto, oppure di palette per posizione). */
export interface SubjectRef {
  id: number;
  name: string;
  color: string;
}

/** Le materie attive nell'ordine dello Studio (nome, senza maiuscole): l'indice decide il colore di palette. */
export async function listActiveSubjects(): Promise<SubjectRef[]> {
  const db = await getDatabase();
  const rows = await db.select<{ id: number; name: string; color: string | null }[]>(
    `SELECT id, name, color FROM subjects WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE`
  );
  return rows.map((r, i) => ({ id: r.id, name: r.name, color: colorForSubject(r, i) }));
}

/** Una sessione di studio finita: [startedAt, endedAt] in ms. */
export interface StudySpan {
  subjectId: number;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
}

/**
 * Le sessioni che si sovrappongono a [startMs, endMs), di tutti i dispositivi (il Calendario confronta il
 * pianificato con lo studio fatto, ovunque sia stato fatto).
 */
export async function getStudySpansBetween(startMs: number, endMs: number): Promise<StudySpan[]> {
  const db = await getDatabase();
  const rows = await db.select<{ subject_id: number; started_at: number; ended_at: number; duration_seconds: number }[]>(
    `SELECT subject_id, started_at, ended_at, duration_seconds FROM study_sessions
     WHERE ended_at > ? AND started_at < ? ORDER BY started_at`,
    [startMs, endMs]
  );
  return rows.map((r) => ({
    subjectId: r.subject_id,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSeconds: r.duration_seconds,
  }));
}

/** Quello che serve al Pianificatore del Calendario di una materia (anche archiviata): pomodoro e giorni di studio. */
export interface SubjectPlanInfo {
  id: number;
  name: string;
  mode: "pomodoro" | "stopwatch";
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  /** Bitmask dei giorni (bit 0 = lunedì); 0 = ogni giorno. */
  studyDays: number;
}

export async function getSubjectPlanInfo(ids: readonly number[]): Promise<SubjectPlanInfo[]> {
  if (ids.length === 0) return [];
  const db = await getDatabase();
  const rows = await db.select<
    { id: number; name: string; mode: string; work_minutes: number; short_break_minutes: number; long_break_minutes: number; study_days: number }[]
  >(
    `SELECT id, name, mode, work_minutes, short_break_minutes, long_break_minutes, study_days FROM subjects
     WHERE id IN (${ids.map(() => "?").join(", ")})`,
    [...ids]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    mode: r.mode === "stopwatch" ? "stopwatch" : "pomodoro",
    workMinutes: r.work_minutes,
    shortBreakMinutes: r.short_break_minutes,
    longBreakMinutes: r.long_break_minutes,
    studyDays: (Number(r.study_days) || 0) & 0x7f,
  }));
}
