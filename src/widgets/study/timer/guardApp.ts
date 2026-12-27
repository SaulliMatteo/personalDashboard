import { classifyApp, type AppCategory } from "../../../core/system/appCategory";
import { appDisplayName } from "../../../core/system/appName";
import type { SystemSnapshot } from "../../../core/system/systemApi";
import type { GuardApp } from "./focusGuard";

/**
 * L'app in primo piano per il Guardiano e lo Stop automatico: categoria (con le scelte fatte a mano nella pagina di
 * Pixy), chiave stabile e nome da mostrare. Un sito riconosciuto nel browser ha una chiave sua ("web:youtube"), così
 * consentire YouTube non consente tutto il browser. Il titolo della finestra serve solo a riconoscere il sito: non
 * finisce né nella chiave né nel nome (che vengono dalle etichette fisse di appCategory.ts).
 */
export function guardAppOf(fg: NonNullable<SystemSnapshot["foreground"]>, manual: ReadonlyMap<string, AppCategory>): GuardApp {
  const full = classifyApp(fg.process, fg.description, fg.title, manual);
  const program = appDisplayName(full.processKey, fg.description);
  const call = full.appId === "call";
  if (full.source !== "manual" && full.category !== "browser") {
    const bare = classifyApp(fg.process, fg.description, "", manual);
    if (bare.category === "browser") {
      const site = full.label.charAt(0).toUpperCase() + full.label.slice(1);
      return { key: `web:${full.label.toLowerCase()}`, name: `${site} (${program})`, category: full.category, call };
    }
  }
  return { key: full.processKey || program.toLowerCase(), name: program, category: full.category, call };
}
