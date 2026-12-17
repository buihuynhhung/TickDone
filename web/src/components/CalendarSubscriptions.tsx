import { useState } from "react";
import { api } from "../api";
import type { SubscribedCalendar } from "../types";
import { Modal } from "./Modal";

const COLORS = ["#5b7cfa", "#3dba8b", "#f5a623", "#e05f8b", "#9b6cf0", "#4fb3bf"];

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Could not reach the calendar";
}

export function CalendarSubscriptions({
  calendars,
  onClose,
  onChanged,
}: {
  calendars: SubscribedCalendar[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [palette, setPalette] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const address = url.trim();
    if (!address || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/calendars", {
        method: "POST",
        body: JSON.stringify({ url: address, name: name.trim() || undefined, color }),
      });
      setUrl("");
      setName("");
      setColor(COLORS[0]);
      await onChanged();
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }

  async function patch(calendar: SubscribedCalendar, body: Record<string, unknown>) {
    setError(null);
    try {
      await api(`/api/calendars/${calendar.id}`, { method: "PATCH", body: JSON.stringify(body) });
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      await onChanged();
    }
  }

  async function refresh(calendar: SubscribedCalendar) {
    setWorking(calendar.id);
    setError(null);
    try {
      await api(`/api/calendars/${calendar.id}/refresh`, { method: "POST" });
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setWorking(null);
      await onChanged();
    }
  }

  async function remove(calendar: SubscribedCalendar) {
    if (!window.confirm(`Remove "${calendar.name}" from TickDone? The Google calendar itself is not touched.`)) return;
    setWorking(calendar.id);
    setError(null);
    try {
      await api(`/api/calendars/${calendar.id}`, { method: "DELETE" });
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setWorking(null);
      await onChanged();
    }
  }

  return (
    <Modal title="Calendars" onClose={onClose} onSubmit={submit} wide>
      <p className="hint cal-help">
        TickDone reads a calendar through its iCal address, so no Google sign-in is needed. In Google Calendar open
        Settings → pick the calendar → <b>Secret address in iCal format</b> and paste that address here.{" "}
        <a href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noreferrer">
          Open Google Calendar settings
        </a>
      </p>

      {calendars.length > 0 && (
        <div className="cal-sub-list">
          {calendars.map((calendar) => (
            <div className="cal-sub-item" key={calendar.id}>
              <div className="cal-sub-row">
                <input
                  type="checkbox"
                  checked={calendar.visible}
                  aria-label={`Show ${calendar.name}`}
                  onChange={(event) => void patch(calendar, { visible: event.target.checked })}
                />
                <button
                  type="button"
                  className="cal-sub-swatch"
                  style={{ background: calendar.color }}
                  aria-label={`Change colour of ${calendar.name}`}
                  aria-expanded={palette === calendar.id}
                  title="Change colour"
                  onClick={() => setPalette(palette === calendar.id ? null : calendar.id)}
                />
                <div className="cal-sub-copy">
                  <input
                    type="text"
                    key={`${calendar.id}-${calendar.name}`}
                    defaultValue={calendar.name}
                    aria-label={`Rename ${calendar.name}`}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }}
                    onBlur={(event) => {
                      const next = event.target.value.trim();
                      if (next && next !== calendar.name) void patch(calendar, { name: next });
                    }}
                  />
                  <small>{calendar.url.replace(/^https?:\/\//, "")}</small>
                  {calendar.fetchError && <small className="warn">{calendar.fetchError}</small>}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Refresh ${calendar.name}`}
                  title="Refresh now"
                  disabled={working === calendar.id}
                  onClick={() => void refresh(calendar)}
                >
                  {working === calendar.id ? "…" : "⟳"}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${calendar.name}`}
                  title="Remove"
                  onClick={() => void remove(calendar)}
                >
                  ×
                </button>
              </div>
              {palette === calendar.id && (
                <div className="cal-sub-colors">
                  {COLORS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`cal-swatch${value.toLowerCase() === calendar.color.toLowerCase() ? " on" : ""}`}
                      style={{ background: value }}
                      aria-label={`Use colour ${value}`}
                      aria-pressed={value.toLowerCase() === calendar.color.toLowerCase()}
                      onClick={() => {
                        setPalette(null);
                        void patch(calendar, { color: value });
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    className="cal-custom"
                    value={calendar.color}
                    aria-label={`Custom colour for ${calendar.name}`}
                    title="Custom colour"
                    onChange={(event) => void patch(calendar, { color: event.target.value })}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="cal-sub-add">
        <label>
          iCal address
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
            autoFocus
          />
        </label>
        <label>
          Name (optional)
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Family" />
        </label>
        <div className="cal-swatches" role="group" aria-label="Calendar colour">
          {COLORS.map((value) => (
            <button
              key={value}
              type="button"
              className={`cal-swatch${value === color ? " on" : ""}`}
              style={{ background: value }}
              aria-label={`Use colour ${value}`}
              aria-pressed={value === color}
              onClick={() => setColor(value)}
            />
          ))}
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="modal-actions">
        <button type="button" className="text-btn" onClick={onClose}>
          Close
        </button>
        <button className="primary" type="submit" disabled={busy || !url.trim()}>
          {busy ? "Adding…" : "Add calendar"}
        </button>
      </div>
    </Modal>
  );
}
