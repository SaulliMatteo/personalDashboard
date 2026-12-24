import type { CSSProperties } from "react";
import type { SizeKey } from "../../../core/widgets/sizes";
import KindMark from "../components/KindMark";
import { clock, dayKey, isSameDay, weekDays } from "../lib/dates";
import { MONTHS, WEEKDAYS_LONG, WEEKDAYS_SHORT, capitalize, relativeDay } from "../lib/format";
import { isFilled, itemColor, itemLabel } from "../lib/items";
import AgendaRow from "./AgendaRow";
import { useCalendarCard } from "./useCalendarCard";
import "./calendarCard.css";
import "./CalendarCardIpogeo.css";

/**
 * Ipogeo (Tema Ipogeo.html, "calendar"): 1×1 il prossimo impegno con l'ora in grande, 2×1 l'elenco dei prossimi,
 * 2×2 la settimana in fila (oggi scavato, un punto di luce sui giorni occupati) e sotto l'agenda.
 */
function CalendarCardIpogeo({ size }: { size: SizeKey }) {
  const { data, now, next, todayCount, month, year, busy } = useCalendarCard(size === "S" ? 1 : size === "W" ? 3 : 5);
  const weekday = WEEKDAYS_LONG[(now.getDay() + 6) % 7];
  const today = `${weekday} ${now.getDate()}`;

  if (size === "S") {
    const first = next[0];
    const color = first ? itemColor(first, data) : null;
    return (
      <article className="widget cali cali--S" aria-label={`Oggi è ${today}`}>
        <span className="cali-soft">{today}</span>
        <span className="cali-big">{first && !first.event.allDay ? clock(first.start) : now.getDate()}</span>
        {first ? (
          <>
            <span className="cali-next" style={color ? ({ "--item": color } as CSSProperties) : undefined}>
              <KindMark kind={first.event.kind} filled={isFilled(first, data.study)} className="cali-mark" />
              <span>{itemLabel(first, data)}</span>
            </span>
            {!isSameDay(first.start, now) && <span className="cali-soft">{relativeDay(first.start, now)}</span>}
          </>
        ) : (
          <span className="cali-soft">Nessun impegno</span>
        )}
      </article>
    );
  }

  const list = (
    <div className="cali-list">
      {next.length === 0 ? (
        <span className="cali-soft">Nessun impegno in programma</span>
      ) : (
        next.map((o) => <AgendaRow key={o.key} o={o} data={data} />)
      )}
    </div>
  );

  if (size === "W") {
    return (
      <article className="widget cali cali--W" aria-label={`Calendario: ${today} ${MONTHS[now.getMonth()]}`}>
        <h2>
          {capitalize(today)} <span className="cali-soft">{MONTHS[now.getMonth()]}</span>
        </h2>
        {list}
      </article>
    );
  }

  return (
    <article className="widget cali cali--M" aria-label={`Calendario di ${MONTHS[month]} ${year}`}>
      <header className="cali-head">
        <h2>
          {capitalize(MONTHS[month])} <span className="cali-soft">{year}</span>
        </h2>
        <span className="cali-soft">{todayCount === 0 ? "Niente oggi" : `${todayCount} ${todayCount === 1 ? "impegno" : "impegni"} oggi`}</span>
      </header>
      <div className="cali-week" aria-hidden="true">
        {weekDays(now).map((d, i) => (
          <span key={i} className={`cali-day${isSameDay(d, now) ? " is-today" : ""}${busy.has(dayKey(d)) ? " is-busy" : ""}`}>
            {WEEKDAYS_SHORT[i].toLowerCase()}
            <b>{d.getDate()}</b>
          </span>
        ))}
      </div>
      {list}
    </article>
  );
}

export default CalendarCardIpogeo;
