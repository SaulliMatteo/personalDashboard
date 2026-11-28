import { useMemo } from "react";
import { useSettings } from "../../../core/settings/useSettings";
import { parseAllowedApps, type AllowedApp } from "../timer/focusGuard";
import { useTimer } from "../timer/useTimer";

/** "all" = tutte le materie, altrimenti l'id della materia. */
export type Scope = "all" | number;

export interface AllowedRow {
  app: AllowedApp;
  scope: Scope;
}

/** Le app consentite, prima quelle di tutte le materie, poi materia per materia. */
export function useAllowedRows(): AllowedRow[] {
  const { settings } = useSettings();
  const { subjects } = useTimer();
  return useMemo(() => {
    const rows: AllowedRow[] = parseAllowedApps(settings.studyAllowedApps).map((app) => ({ app, scope: "all" }));
    for (const subject of subjects) for (const app of parseAllowedApps(subject.allowedApps)) rows.push({ app, scope: subject.id });
    return rows;
  }, [settings.studyAllowedApps, subjects]);
}

