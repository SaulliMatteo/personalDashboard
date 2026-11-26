import { getDatabase } from "../../../core/db";
import { SyncRepository, type SqlDb } from "../../../core/sync/syncRepository";
import { parseSlots, reconcilePlan, serializeSlots, type PlanBlock, type PlanSession } from "../lib/planner";

/*
 * SQL dei piani di preparazione (tabella study_plans, migrazione 36) e delle loro sessioni (calendar_events con
 * plan_id). Lavora su un `SqlDb` qualunque, come SyncRepository: nell'app il DB di plugin-sql, nelle prove
 * (scripts/sync/round.test.mts) un SQLite di node:sqlite.
 *
 * Id globali deterministici (core/sync, `claimUid`): il piano è "plan:<uid dell'esame>", una sua sessione
 * "<uid del piano>:<slot>". Due dispositivi che creano o ridistribuiscono offline lo stesso piano con gli stessi
 * input scrivono gli stessi elementi, e nel cloud ne resta uno solo.
 */

export interface StudyPlan {
  id: number;
  examId: number;
  subjectId: number;
  targetMinutes: number;
  studyDays: number;
  dailyMaxMinutes: number;
  lightLastDay: boolean;
  /** "YYYY-MM-DD" */
  startDay: string;
  /** Sessioni future non fissate dell'ultima generazione (per la riconciliazione dopo un sync). */
  slots: PlanBlock[];
  createdAt: number;
  updatedAt: number;
}

export type PlanFields = Pick<StudyPlan, "examId" | "subjectId" | "targetMinutes" | "studyDays" | "dailyMaxMinutes" | "lightLastDay" | "startDay">;

interface PlanRow {
  id: number;
  exam_id: number;
  subject_id: number;
  target_minutes: number;
  study_days: number;
  daily_max_minutes: number;
  light_last_day: number;
  start_day: string;
  slots: string;
  created_at: number;
  updated_at: number;
}

const PLAN_COLUMNS =
  "id, exam_id, subject_id, target_minutes, study_days, daily_max_minutes, light_last_day, start_day, slots, created_at, updated_at";

function mapPlan(r: PlanRow): StudyPlan {
  return {
    id: r.id,
    examId: r.exam_id,
    subjectId: r.subject_id,
    targetMinutes: Math.max(0, Number(r.target_minutes) || 0),
    studyDays: (Number(r.study_days) || 0) & 0x7f,
    dailyMaxMinutes: Math.max(30, Number(r.daily_max_minutes) || 0),
    lightLastDay: r.light_last_day === 1,
    startDay: r.start_day,
    slots: parseSlots(r.slots),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

export class PlanRepository {
  private readonly db: SqlDb;
  private readonly sync: SyncRepository;

  constructor(db: SqlDb) {
    this.db = db;
    this.sync = new SyncRepository(db);
  }

  static async open(): Promise<PlanRepository> {
    return new PlanRepository(await getDatabase());
  }

  // ------------------------------------------------------------ piani

  /** Il piano di un esame (se per caso ce ne sono due, dopo un "Unisci", il più recente). */
  async planForExam(examId: number): Promise<StudyPlan | null> {
    const rows = await this.db.select<PlanRow[]>(
      `SELECT ${PLAN_COLUMNS} FROM study_plans WHERE exam_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1`,
      [examId]
    );
    return rows[0] ? mapPlan(rows[0]) : null;
  }

  async getPlan(id: number): Promise<StudyPlan | null> {
    const rows = await this.db.select<PlanRow[]>(`SELECT ${PLAN_COLUMNS} FROM study_plans WHERE id = ?`, [id]);
    return rows[0] ? mapPlan(rows[0]) : null;
  }

  async listPlans(): Promise<StudyPlan[]> {
    const rows = await this.db.select<PlanRow[]>(`SELECT ${PLAN_COLUMNS} FROM study_plans ORDER BY id`);
    return rows.map(mapPlan);
  }

  /** Crea il piano con l'id globale "plan:<uid dell'esame>". */
  async createPlan(fields: PlanFields, now: number): Promise<number> {
    const result = await this.db.execute(
      `INSERT INTO study_plans (exam_id, subject_id, target_minutes, study_days, daily_max_minutes, light_last_day, start_day, slots, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
      [fields.examId, fields.subjectId, fields.targetMinutes, fields.studyDays, fields.dailyMaxMinutes, fields.lightLastDay ? 1 : 0, fields.startDay, now, now]
    );
    const id = Number(result.lastInsertId);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Piano non creato");
    const examUid = await this.sync.uidOf("calendar_events", fields.examId);
    if (examUid) await this.sync.claimUid("study_plans", id, `plan:${examUid}`);
    return id;
  }

  async updatePlan(id: number, patch: Partial<Omit<PlanFields, "examId">>, now: number): Promise<void> {
    const columns: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown) => {
      columns.push(`${column} = ?`);
      values.push(value);
    };
    if (patch.subjectId !== undefined) set("subject_id", patch.subjectId);
    if (patch.targetMinutes !== undefined) set("target_minutes", patch.targetMinutes);
    if (patch.studyDays !== undefined) set("study_days", patch.studyDays);
    if (patch.dailyMaxMinutes !== undefined) set("daily_max_minutes", patch.dailyMaxMinutes);
    if (patch.lightLastDay !== undefined) set("light_last_day", patch.lightLastDay ? 1 : 0);
    if (patch.startDay !== undefined) set("start_day", patch.startDay);
    if (columns.length === 0) return;
    await this.db.execute(`UPDATE study_plans SET ${columns.join(", ")}, updated_at = ? WHERE id = ?`, [...values, now, id]);
  }

  /**
   * Elimina il piano: le sue sessioni non fissate che iniziano da `now` in poi se ne vanno, le altre (passate e
   * fissate) restano come sessioni normali (plan_id NULL, ancora collegate all'esame).
   */
  async deletePlan(planId: number, now: number): Promise<void> {
    const future = await this.db.select<{ id: number }[]>(
      `SELECT id FROM calendar_events WHERE plan_id = ? AND plan_pinned = 0 AND start_at >= ?`,
      [planId, now]
    );
    await this.removeEvents(future.map((r) => r.id));
    await this.db.execute(`UPDATE calendar_events SET plan_id = NULL, plan_slot = NULL WHERE plan_id = ?`, [planId]);
    await this.db.execute(`DELETE FROM study_plans WHERE id = ?`, [planId]);
  }

  /** I piani degli esami che si eliminano (calendarRepository.deleteEvent). */
  async deletePlansOfExams(examIds: readonly number[], now: number): Promise<void> {
    if (examIds.length === 0) return;
    const plans = await this.db.select<{ id: number }[]>(`SELECT id FROM study_plans WHERE exam_id IN (${marks(examIds.length)})`, [...examIds]);
    for (const p of plans) await this.deletePlan(p.id, now);
  }

  // ------------------------------------------------------------ sessioni del piano

  async sessions(planId: number): Promise<PlanSession[]> {
    const rows = await this.db.select<{ id: number; plan_slot: string | null; start_at: number; end_at: number; plan_pinned: number; updated_at: number }[]>(
      `SELECT id, plan_slot, start_at, end_at, plan_pinned, updated_at FROM calendar_events WHERE plan_id = ? AND kind = 'study' ORDER BY start_at, id`,
      [planId]
    );
    return rows.map((r) => ({ id: r.id, slot: r.plan_slot, start: r.start_at, end: r.end_at, pinned: r.plan_pinned === 1, updatedAt: r.updated_at }));
  }

  /**
   * Scrive una generazione: dal momento `fromMs` in poi le sessioni non fissate del piano diventano esattamente
   * `blocks` (stesso slot → stessa riga, aggiornata; slot nuovo → riga nuova con l'id globale deterministico; slot
   * che non c'è più → riga tolta). Poi `slots` del piano = le sessioni non fissate da `sinceMs` (inizio di oggi).
   * Gli `slots` nuovi si scrivono PRIMA delle sessioni: se l'app si ferma a metà, la riconciliazione (reconcile)
   * completa il lavoro verso il piano nuovo invece di annullarlo (niente transazioni col plugin SQL).
   */
  async applyBlocks(plan: Pick<StudyPlan, "id" | "examId" | "subjectId">, blocks: readonly PlanBlock[], fromMs: number, sinceMs: number, now: number): Promise<void> {
    const planUid = await this.sync.uidOf("study_plans", plan.id);
    const all = await this.sessions(plan.id);
    const kept = all
      .filter((s) => !s.pinned && s.start >= sinceMs && s.start < fromMs && s.slot !== null)
      .map((s) => ({ slot: s.slot as string, day: (s.slot as string).split("#")[0], start: s.start, end: s.end }));
    const nextSlots = serializeSlots([...kept, ...blocks]);
    await this.db.execute(`UPDATE study_plans SET slots = ?, updated_at = ? WHERE id = ?`, [nextSlots, now, plan.id]);
    const current = all.filter((s) => !s.pinned && s.start >= fromMs);
    const bySlot = new Map<string, PlanSession>();
    const extra: number[] = [];
    for (const s of current) {
      if (s.slot !== null && !bySlot.has(s.slot)) bySlot.set(s.slot, s);
      else extra.push(s.id);
    }
    const wanted = new Set(blocks.map((b) => b.slot));
    for (const [slot, s] of bySlot) if (!wanted.has(slot)) extra.push(s.id);
    // prima si tolgono le righe in più: così un uid che si libera si può riusare subito
    await this.removeEvents(extra);
    for (const b of blocks) {
      const existing = bySlot.get(b.slot);
      if (existing) {
        if (existing.start !== b.start || existing.end !== b.end) {
          await this.db.execute(`UPDATE calendar_events SET start_at = ?, end_at = ?, updated_at = ? WHERE id = ?`, [b.start, b.end, now, existing.id]);
        }
        continue;
      }
      await this.insertSession(plan, planUid, b, now);
    }
    await this.saveSlots(plan.id, sinceMs, now);
  }

  /** Una sessione nuova del piano, con l'id globale "<uid del piano>:<slot>". */
  private async insertSession(plan: Pick<StudyPlan, "id" | "examId" | "subjectId">, planUid: string | null, b: PlanBlock, now: number): Promise<void> {
    const result = await this.db.execute(
      `INSERT INTO calendar_events (kind, title, start_at, end_at, all_day, subject_id, parent_id, reminders, props, todos, description, done,
                                    plan_id, plan_pinned, plan_slot, created_at, updated_at)
       VALUES ('study', '', ?, ?, 0, ?, ?, '[]', '{}', '[]', '', '[]', ?, 0, ?, ?, ?)`,
      [b.start, b.end, plan.subjectId, plan.examId, plan.id, b.slot, now, now]
    );
    const id = Number(result.lastInsertId);
    if (planUid && Number.isInteger(id) && id > 0) await this.sync.claimUid("calendar_events", id, `${planUid}:${b.slot}`);
  }

  /** `slots` del piano = le sue sessioni non fissate da `sinceMs` in poi. */
  async saveSlots(planId: number, sinceMs: number, now: number): Promise<void> {
    const kept = (await this.sessions(planId)).filter((s) => !s.pinned && s.start >= sinceMs && s.slot !== null);
    const slots = serializeSlots(kept.map((s) => ({ slot: s.slot as string, day: (s.slot as string).split("#")[0], start: s.start, end: s.end })));
    await this.db.execute(`UPDATE study_plans SET slots = ?, updated_at = ? WHERE id = ? AND slots IS NOT ?`, [slots, now, planId, slots]);
  }

  /**
   * Dopo un sync: le sessioni non fissate da `sinceMs` tornano quelle di `slots` (lib/planner.ts, reconcilePlan).
   * Una generazione scrive le sessioni e poi `slots` con lo stesso istante: se una sessione non fissata è più recente
   * del piano, la versione nuova del piano non è ancora arrivata (giro a metà) e il piano non si tocca, altrimenti
   * si cancellerebbero le sessioni appena generate dall'altro dispositivo. true se ha cambiato qualcosa.
   */
  async reconcile(planId: number, sinceMs: number): Promise<boolean> {
    const plan = await this.getPlan(planId);
    if (!plan) return false;
    const sessions = await this.sessions(planId);
    if (sessions.some((s) => !s.pinned && s.start >= sinceMs && (s.updatedAt ?? 0) > plan.updatedAt)) return false;
    const { remove, retime, create } = reconcilePlan(sessions, plan.slots, sinceMs);
    await this.removeEvents(remove);
    if (create.length > 0) {
      const planUid = await this.sync.uidOf("study_plans", plan.id);
      // con l'istante del piano: la sessione non sembra più nuova di lui (vedi sopra)
      for (const b of create) await this.insertSession(plan, planUid, b, plan.updatedAt);
    }
    // l'orario del piano, con l'istante del piano: la sessione non sembra più nuova di lui
    for (const r of retime) {
      await this.db.execute(`UPDATE calendar_events SET start_at = ?, end_at = ?, updated_at = ? WHERE id = ?`, [r.start, r.end, plan.updatedAt, r.id]);
    }
    return remove.length > 0 || retime.length > 0 || create.length > 0;
  }

  async reconcileAll(sinceMs: number): Promise<boolean> {
    let changed = false;
    for (const plan of await this.listPlans()) if (await this.reconcile(plan.id, sinceMs)) changed = true;
    return changed;
  }

  /** Toglie sessioni del piano con le note collegate a loro. */
  private async removeEvents(ids: readonly number[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db.execute(`DELETE FROM calendar_note_links WHERE event_id IN (${marks(ids.length)})`, [...ids]);
    await this.db.execute(`DELETE FROM calendar_events WHERE id IN (${marks(ids.length)})`, [...ids]);
  }
}
