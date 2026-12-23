import { useEffect, useLayoutEffect, useRef } from "react";
import { pointOf, type ActivityPoint } from "../core/activity/activityBus";
import { useLatestRef } from "../core/hooks/useLatestRef";
import { useNav, type AppView } from "../core/nav/useNav";
import { subscribeActivityMoments, type ThemeMoment } from "../core/theme/moments";

/** Ciò che si tocca per fare qualcosa (anche da tastiera: Invio e Spazio fanno un click). */
const TAPPABLE = [
  "button",
  "a[href]",
  "summary",
  "select",
  'input:is([type="checkbox"], [type="radio"])',
  '[role]:is([role="button"], [role="tab"], [role="switch"], [role="radio"], [role="option"], [role^="menuitem"])',
].join(",");

function pageOf(view: AppView): string {
  return view.type === "widgetDetail" ? `widget:${view.widgetId}` : view.type;
}

/**
 * Tutti i momenti dell'app in un posto solo: quelli della bacheca delle attività, il tocco e il cambio di pagina.
 * `on` falso = non ascolta niente. Il cambio di pagina arriva quando la pagina nuova è già al suo posto.
 */
export function useMoments(on: boolean, handler: (moment: ThemeMoment, at: ActivityPoint | null) => void) {
  const latest = useLatestRef(handler);
  const page = pageOf(useNav().view);

  useEffect(() => {
    if (!on) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest(TAPPABLE) : null;
      // da tastiera il click non ha una posizione (detail 0): si usa il centro del comando
      if (target) latest.current("tap", e.detail === 0 ? pointOf(target) : { x: e.clientX, y: e.clientY });
    };
    document.addEventListener("click", onClick, true);
    const off = subscribeActivityMoments((moment, at) => latest.current(moment, at));
    return () => {
      document.removeEventListener("click", onClick, true);
      off();
    };
  }, [on, latest]);

  const lastPage = useRef(page);
  useLayoutEffect(() => {
    if (lastPage.current === page) return;
    lastPage.current = page;
    if (on) latest.current("pageChange", null);
  }, [page, on, latest]);
}
