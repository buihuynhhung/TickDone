import { useEffect } from "react";
import { formatWhen } from "../format";
import type { CalendarEvent } from "../types";

/** Read-only peek at a subscribed calendar event; nothing here writes back. */
export function EventCard({
  event,
  anchor,
  onClose,
}: {
  event: CalendarEvent;
  anchor: DOMRect;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (key: KeyboardEvent) => {
      if (key.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const width = 340;
  let left = anchor.right + 10;
  if (left + width > window.innerWidth - 12) left = Math.max(12, anchor.left - width - 10);
  const top = Math.max(12, Math.min(anchor.top, window.innerHeight - 360));

  return (
    <>
      <div className="backdrop light" onMouseDown={onClose} />
      <section
        className="popover event-card"
        style={{ left, top, width, maxHeight: `calc(100vh - ${top + 12}px)` }}
        onMouseDown={(click) => click.stopPropagation()}
      >
        <header className="event-card-head">
          <i style={{ background: event.color }} />
          <span>{event.calendarName}</span>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <h3>{event.title}</h3>
        <p className="event-when">{formatWhen(event)}</p>
        {event.location && (
          <p className="event-meta">
            <span aria-hidden="true">📍 </span>
            {event.location}
          </p>
        )}
        {event.notes && <p className="event-notes">{event.notes}</p>}
        <footer className="event-card-foot">Subscribed calendar · read-only</footer>
      </section>
    </>
  );
}
