import type { ReactNode } from "react";
import { useCalendarWatch } from "./hooks/useCalendarWatch";
import { usePlanReconcile } from "./hooks/usePlanReconcile";

/**
 * Sempre montato (provider del widget): promemoria e momenti per il Companion (useCalendarWatch) e i piani di
 * preparazione riallineati dopo un sync (usePlanReconcile).
 */
function CalendarWatchProvider({ children }: { children: ReactNode }) {
  useCalendarWatch();
  usePlanReconcile();
  return children;
}

export default CalendarWatchProvider;
