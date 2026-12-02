import type { CSSProperties } from "react";

/** Una riga come la mostrano pagina e schermata di blocco (lib/studyLock.ts StudyGoal, screentimeApi StudyGoalShown). */
export interface StudyGoalRow {
  subjectId: number | null;
  name: string;
  /** Colore scelto dall'utente per la materia (null = colore del focus del tema). */
  color: string | null;
  doneSeconds: number;
  goalSeconds: number;
  live?: boolean;
  blocks?: number | null;
}

const minutes = (s: number) => Math.floor(Math.max(0, s) / 60);

/**
 * Righe di avanzamento di "Prima lo studio" (docs/mockup/widget/prima-lo-studio.html): pallino e barra del colore della
 * materia, minuti fatti su quelli da fare, ✓ quando è fatta. `full`: tutte piene (obiettivi fatti).
 */
export function StudyGoals({ goals, full = false }: { goals: readonly StudyGoalRow[]; full?: boolean }) {
  return (
    <ul className="psl-goals">
      {goals.map((g) => {
        const done = full ? Math.max(g.doneSeconds, g.goalSeconds) : g.doneSeconds;
        const ok = done >= g.goalSeconds;
        const pct = g.goalSeconds > 0 ? Math.min(100, (done / g.goalSeconds) * 100) : 100;
        // colore della materia: scelto dall'utente (unica eccezione ai colori del tema)
        const style = g.color ? ({ "--c": g.color } as CSSProperties) : undefined;
        return (
          <li key={g.subjectId ?? "all"} style={style}>
            <span className="psl-dot" aria-hidden="true" />
            <span className="psl-name">
              {g.name}
              {g.blocks ? <small>{g.blocks === 1 ? "1 blocco" : `${g.blocks} blocchi`}</small> : null}
              {g.live && !ok ? <span className="psl-live">ora</span> : null}
            </span>
            <span className={`psl-min${ok ? " is-done" : ""}`}>
              {ok ? "✓ " : ""}
              {minutes(done)} / {minutes(g.goalSeconds)} min
            </span>
            <div className="stw-bar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
