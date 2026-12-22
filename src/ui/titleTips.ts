import "./InfoTip.css";

/**
 * Il suggerimento al passaggio del mouse sugli elementi con `title` (pulsanti a icona, link delle email…), coi
 * colori del tema al posto del riquadro bianco di sistema: stesso aspetto della "i" (`ui/InfoTip`).
 * Al passaggio il `title` si sposta in `data-tip-title` (così quello di sistema non compare) e torna all'uscita; se
 * l'elemento non ha un nome per i lettori di schermo, intanto il testo va in `aria-label`. Solo col mouse: al tocco
 * il `title` non si vede comunque. Il testo si mette con `textContent`, mai come HTML.
 */
export function installTitleTips(): void {
  let target: HTMLElement | null = null;
  let tip: HTMLDivElement | null = null;
  let addedLabel = false;
  let timer = 0;

  const hide = () => {
    window.clearTimeout(timer);
    tip?.remove();
    tip = null;
  };

  const release = () => {
    hide();
    if (!target) return;
    const text = target.getAttribute("data-tip-title");
    if (text !== null) {
      target.setAttribute("title", text);
      target.removeAttribute("data-tip-title");
    }
    if (addedLabel) target.removeAttribute("aria-label");
    addedLabel = false;
    target = null;
  };

  const show = () => {
    const el = target;
    const text = el?.getAttribute("data-tip-title")?.trim();
    if (!el || !text || !el.isConnected) return;
    tip = document.createElement("div");
    tip.className = "itip itip--title";
    tip.setAttribute("role", "tooltip");
    tip.setAttribute("aria-hidden", "true");
    tip.textContent = text;
    document.body.appendChild(tip);
    const a = el.getBoundingClientRect();
    const margin = 8;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const left = Math.max(margin, Math.min(a.left + a.width / 2 - w / 2, window.innerWidth - w - margin));
    let top = a.bottom + 6;
    if (top + h > window.innerHeight - margin && a.top - h - 6 >= margin) top = a.top - h - 6;
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(margin, top)}px`;
    tip.style.visibility = "visible";
  };

  document.addEventListener(
    "pointerover",
    (e) => {
      if (e.pointerType !== "mouse") return;
      const el = (e.target as Element | null)?.closest?.("[title], [data-tip-title]") as HTMLElement | null;
      if (el === target) return;
      release();
      if (!el) return;
      const text = el.getAttribute("title");
      if (!text || !text.trim()) return;
      target = el;
      el.setAttribute("data-tip-title", text);
      el.removeAttribute("title");
      if (!el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby")) {
        el.setAttribute("aria-label", text);
        addedLabel = true;
      }
      timer = window.setTimeout(show, 450);
    },
    true
  );
  document.addEventListener(
    "pointerout",
    (e) => {
      if (!target) return;
      const to = e.relatedTarget as Node | null;
      if (to && target.contains(to)) return;
      release();
    },
    true
  );
  // un clic, un tasto o lo scorrimento tolgono il suggerimento (il title torna all'uscita)
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", hide, true);
  window.addEventListener("scroll", hide, true);
  window.addEventListener("blur", release);
}
