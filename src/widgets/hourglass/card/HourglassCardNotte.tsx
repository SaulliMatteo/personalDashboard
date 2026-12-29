import { useRef, useState, type ComponentType } from "react";
import { MdCheck, MdExpandMore } from "react-icons/md";
import { behindText, hoursText, leftLabel, pickDeadline, sandAria, shortWhen, urgentWhen, whenLabel, type Deadline } from "../../../core/calendar/deadlines";
import { useDocumentVisible } from "../../../core/hooks/useDocumentVisible";
import { requestWidgetIntent } from "../../../core/nav/intents";
import { useNav } from "../../../core/nav/useNav";
import { useSettings } from "../../../core/settings/useSettings";
import type { SizeKey } from "../../../core/widgets/sizes";
import Popover from "../../../ui/Popover";
import Hourglass, { type HourglassProps } from "../components/Hourglass";
import { useDeadlines } from "../hooks/useDeadlines";
import type { DeadlineData } from "../../../core/calendar/deadlineReadRepository";
import "./hourglassCard.css";

/*
 * Card della Clessidra delle scadenze (mockup "Clessidra" e docs/mockup/widget/clessidra-extra.html):
 *  - 1×2: una scadenza (scelta dal menu in alto a destra, o la prossima), clessidra grande, quanto manca, la data e
 *    la preparazione se c'è un piano;
 *  - 2×2: le prossime tre, una per cella;
 *  - 1×1: la prossima, con una clessidra piccola.
 * Nelle ultime 24 ore la card (o la cella) passa al colore d'avviso e il filo scende più svelto. Un clic su una
 * scadenza apre il suo piano nel Calendario ("Pianifica la preparazione" se non c'è). Le forme dei temi sono in
 * hourglassCard.css; `dotted` = sabbia a puntini (Fosforo), `Glass` = un altro disegno della clessidra
 * (Ipogeo). Le misure seguono la cella (container query).
 */

export interface HourglassCardProps {
  size: SizeKey;
  dotted?: boolean;
  /** Il disegno della clessidra (di base Hourglass). */
  Glass?: ComponentType<HourglassProps>;
  /** Nelle ultime 24 ore la 1×1 mostra la clessidra accanto a quanto manca. */
  glassWhenUrgent?: boolean;
}

function useOpenDeadline() {
  const { openWidgetDetail } = useNav();
  return {
    openPlan: (examId: number) => {
      requestWidgetIntent("calendar", { type: "openPlan", examId });
      openWidgetDetail("calendar");
    },
    openCalendar: () => {
      requestWidgetIntent("calendar", { type: "openView", view: "month" });
      openWidgetDetail("calendar");
    },
  };
}

function HourglassCardNotte(look: HourglassCardProps) {
  const { data, now } = useDeadlines();
  const visible = useDocumentVisible();
  const { settings, updateSetting } = useSettings();
  const open = useOpenDeadline();
  return (
    <HourglassCardView
      {...look}
      data={data}
      now={now}
      paused={!visible}
      chosenId={settings.hourglassEventId}
      onChoose={(id) => updateSetting("hourglassEventId", id)}
      onOpenPlan={open.openPlan}
      onOpenCalendar={open.openCalendar}
    />
  );
}

export interface HourglassCardViewProps extends HourglassCardProps {
  data: DeadlineData | null;
  now: number;
  /** Finestra nascosta: il filo si ferma. */
  paused: boolean;
  chosenId: number;
  onChoose: (id: number) => void;
  onOpenPlan: (examId: number) => void;
  onOpenCalendar: () => void;
}

/** La card coi dati già letti (separata dai dati per le pagine di prova). */
export function HourglassCardView({ size, dotted = false, Glass = Hourglass, glassWhenUrgent = false, data, now, paused: hidden, chosenId, onChoose, onOpenPlan, onOpenCalendar }: HourglassCardViewProps) {
  const paused = hidden || undefined;
  const open = { openPlan: onOpenPlan, openCalendar: onOpenCalendar };

  if (!data) return <article className={`widget hg hg--${size}`} aria-busy="true" />;

  if (!data.hasFlagged || data.deadlines.length === 0) {
    return <EmptyCard size={size} Glass={Glass} noCategory={!data.hasFlagged} onOpenCalendar={open.openCalendar} />;
  }

  if (size === "S") {
    const d = data.deadlines[0];
    return (
      <article className={`widget hg hg--S${d.urgent ? " hg--urgent" : ""}`} data-paused={paused}>
        <button type="button" className="hg-hit" onClick={() => open.openPlan(d.id)} aria-label={`${d.title}: ${leftLabel(d, now)}. Apri il piano`}>
          <span className="hg-s-title">{d.title}</span>
          {d.urgent ? (
            <>
              {glassWhenUrgent ? (
                <span className="hg-s-row">
                  <span className="hg-big hg-big--mid">{leftLabel(d, now)}</span>
                  <Glass className="hg-svg--S" sand={d.sand} flowing={!d.ongoing} urgent />
                </span>
              ) : (
                <span className="hg-big hg-big--mid">{leftLabel(d, now)}</span>
              )}
              <span className="hg-s-when">
                {urgentWhen(d, now)}
                {!d.ongoing && " · la sabbia scende più svelta"}
              </span>
            </>
          ) : (
            <>
              <span className="hg-s-row">
                <span className="hg-big">{leftLabel(d, now)}</span>
                <Glass className="hg-svg--S" sand={d.sand} flowing={false} dotted={dotted} stroke={3} />
              </span>
              <span className="hg-s-when hg-muted">{whenLabel(d)}</span>
            </>
          )}
        </button>
      </article>
    );
  }

  if (size === "T") {
    const d = pickDeadline(data.deadlines, chosenId) as Deadline;
    return (
      <article className={`widget hg hg--T${d.urgent ? " hg--urgent" : ""}`} data-paused={paused}>
        <header className="hg-head">
          <span className="hg-title">{d.title}</span>
          <DeadlineChooser
            list={data.deadlines}
            chosenId={chosenId}
            current={d.id}
            onChoose={onChoose}
          />
        </header>
        <button type="button" className="hg-hit hg-t-body" onClick={() => open.openPlan(d.id)} aria-label={`${sandAria(d)}. ${leftLabel(d, now)}, ${whenLabel(d)}. Apri il piano`}>
          <Glass className="hg-svg--T" sand={d.sand} flowing={!d.ongoing} urgent={d.urgent} dotted={dotted} />
          {d.urgent ? (
            <>
              <span className="hg-big hg-big--mid">{leftLabel(d, now)}</span>
              <span className="hg-when">{urgentWhen(d, now)}</span>
              {!d.ongoing && <span className="hg-faster">la sabbia scende più svelta</span>}
            </>
          ) : (
            <>
              <span className="hg-big">{leftLabel(d, now)}</span>
              <span className="hg-when hg-muted">{whenLabel(d)}</span>
              {d.prep && <PrepBar d={d} />}
            </>
          )}
        </button>
      </article>
    );
  }

  // 2×2 (e taglie più grandi): le prossime tre
  const three = data.deadlines.slice(0, 3);
  return (
    <article className="widget hg hg--M" data-paused={paused}>
      <header className="hg-head hg-head--M">
        <span className="hg-title">Scadenze</span>
        <span className="hg-muted hg-count">{three.length === 1 ? "la prossima" : `prossime ${three.length}`}</span>
      </header>
      <div className="hg-cells">
        {three.map((d) => {
          const late = d.prep !== null && d.prep.behindMinutes > 0;
          return (
            <button
              key={d.id}
              type="button"
              className={`hg-cell${d.urgent ? " hg-cell--urgent" : ""}`}
              onClick={() => open.openPlan(d.id)}
              aria-label={`${d.title}: ${leftLabel(d, now)}, ${shortWhen(d, now)}${late ? `, ${behindText(d.prep!.behindMinutes)} indietro` : ""}. Apri il piano`}
            >
              <Glass className="hg-svg--M" sand={d.sand} flowing={!d.ongoing} urgent={d.urgent} dotted={dotted} stroke={1.8} />
              <span className="hg-cell-left">{leftLabel(d, now)}</span>
              <span className="hg-cell-name">{d.title}</span>
              <span className={`hg-cell-when${d.urgent ? "" : " hg-muted"}`}>{shortWhen(d, now)}</span>
              {d.prep ? (
                <span className="hg-track hg-track--cell" aria-hidden="true">
                  <span className={`hg-fill${late ? " hg-fill--late" : ""}`} style={{ width: `${Math.round(d.prep.fraction * 100)}%` }} />
                </span>
              ) : (
                <span className="hg-track-gap" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </article>
  );
}

/** Barra della preparazione: fatte / obiettivo e, se serve, quanto si è indietro. */
function PrepBar({ d }: { d: Deadline }) {
  const prep = d.prep!;
  return (
    <span className="hg-prep">
      <span className="hg-track" role="img" aria-label={`Preparazione: ${hoursText(prep.doneMinutes)} ore su ${hoursText(prep.targetMinutes)}`}>
        <span className="hg-fill" style={{ width: `${Math.round(prep.fraction * 100)}%` }} />
      </span>
      <span className="hg-prep-text hg-muted">
        {hoursText(prep.doneMinutes)} / {hoursText(prep.targetMinutes)} h
        {prep.behindMinutes > 0 && (
          <>
            {" · "}
            <b className="hg-late">{behindText(prep.behindMinutes)} indietro</b>
          </>
        )}
      </span>
    </span>
  );
}

/** Freccia dell'intestazione della 1×2: il menu "Scadenza mostrata" (la prima voce = la prossima, da sola). */
function DeadlineChooser({ list, chosenId, current, onChoose }: { list: Deadline[]; chosenId: number; current: number; onChoose: (id: number) => void }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  // il menu sta nel body: prende il pigmento della cella (Opaco), letto all'apertura
  const [pigment, setPigment] = useState<string | undefined>(undefined);
  const auto = chosenId <= 0 || !list.some((d) => d.id === chosenId);
  const choose = (id: number) => {
    onChoose(id);
    setOpen(false);
    ref.current?.focus();
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="hg-choose"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Scegli la scadenza"
        onClick={() => {
          setPigment(ref.current?.closest("[data-pigment]")?.getAttribute("data-pigment") ?? undefined);
          setOpen((o) => !o);
        }}
      >
        <MdExpandMore aria-hidden="true" />
      </button>
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} className="hg-pop" align="end" label="Scadenza mostrata">
          <ChooserList list={list} auto={auto} current={current} pigment={pigment} onChoose={choose} />
        </Popover>
      )}
    </>
  );
}

/** L'elenco del menu (esportato per le pagine di prova). */
export function ChooserList({ list, auto, current, pigment, onChoose }: { list: Deadline[]; auto: boolean; current: number; pigment?: string; onChoose: (id: number) => void }) {
  return (
    <div className="hg-pop-body" data-pigment={pigment} role="listbox" aria-label="Scadenza mostrata">
      <ChooserOption selected={auto} title="Automatica: la prossima" sub={`${list[0].title} · ${whenLabel(list[0]).split(" · ")[0]}`} onClick={() => onChoose(0)} />
      {list.map((d) => (
        <ChooserOption key={d.id} selected={!auto && d.id === current} title={d.title} sub={whenLabel(d)} onClick={() => onChoose(d.id)} />
      ))}
    </div>
  );
}

function ChooserOption({ selected, title, sub, onClick }: { selected: boolean; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" role="option" aria-selected={selected} className="hg-option" onClick={onClick}>
      <span className="hg-option-check" aria-hidden="true">
        {selected && <MdCheck />}
      </span>
      <span className="hg-option-text">
        <span className="hg-option-title">{title}</span>
        <span className="hg-option-sub">{sub}</span>
      </span>
    </button>
  );
}

/** Nessuna categoria accesa (con la spiegazione e il pulsante) o nessuna scadenza in arrivo. */
function EmptyCard({ size, Glass, noCategory, onOpenCalendar }: { size: SizeKey; Glass: ComponentType<HourglassProps>; noCategory: boolean; onOpenCalendar: () => void }) {
  const text = noCategory ? "Nessuna categoria nella Clessidra." : "Nessuna scadenza in arrivo";
  if (size === "S") {
    return (
      <article className="widget hg hg--S hg--empty">
        <button type="button" className="hg-hit" onClick={onOpenCalendar} aria-label={`${text} Apri il Calendario`}>
          <span className="hg-s-title hg-muted">Scadenze</span>
          <span className="hg-big hg-big--mid">—</span>
          <span className="hg-s-when hg-muted">{text}</span>
        </button>
      </article>
    );
  }
  return (
    <article className={`widget hg hg--${size === "T" ? "T" : "M"} hg--empty`}>
      <span className="hg-title">Scadenze</span>
      <div className="hg-empty-body">
        <Glass className="hg-svg--empty" sand={0} flowing={false} empty />
        <span className="hg-empty-text">{text}</span>
        <span className="hg-empty-hint hg-muted">
          {noCategory
            ? "Nel Calendario apri una categoria e accendi la clessidra accanto al nome."
            : "Le scadenze sono gli eventi delle categorie con la clessidra accesa."}
        </span>
      </div>
      <button type="button" className="hg-btn" onClick={onOpenCalendar}>
        Apri il Calendario
      </button>
    </article>
  );
}

export default HourglassCardNotte;
