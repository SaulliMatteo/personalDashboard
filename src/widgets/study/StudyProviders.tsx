import type { ReactNode } from "react";
import { TimerProvider } from "./timer/TimerContext";

/** Il timer dello Studio, sopra tutta l'app. */
function StudyProviders({ children }: { children: ReactNode }) {
  return (
    <TimerProvider>{children}</TimerProvider>
  );
}

export default StudyProviders;
