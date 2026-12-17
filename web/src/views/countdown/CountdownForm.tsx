import { useState } from "react";
import { format } from "date-fns";
import type { Countdown, CountdownType } from "../../types";
import { Modal } from "../../components/Modal";
import { COUNTDOWN_TYPES, TYPE_ICONS } from "./themes";

export type CountdownDraft = {
  title: string;
  targetDate: string;
  icon: string;
  note: string;
  repeat: "none" | "yearly";
  type: CountdownType;
};

function todayStamp(): string {
  return format(new Date(), "yyyy-MM-dd");
}

export function CountdownForm({
  item,
  onClose,
  onSave,
  onDelete,
}: {
  item?: Countdown;
  onClose: () => void;
  onSave: (draft: CountdownDraft) => Promise<void>;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [targetDate, setTargetDate] = useState(item?.targetDate ?? todayStamp());
  const [icon, setIcon] = useState(item?.icon ?? "⏳");
  const [note, setNote] = useState(item?.note ?? "");
  const [repeat, setRepeat] = useState<"none" | "yearly">(item?.repeat ?? "none");
  const [type, setType] = useState<CountdownType>(item?.type ?? "countdown");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const allDefaultIcons = Object.values(TYPE_ICONS).flat();

  function changeType(next: CountdownType) {
    setType(next);
    if (allDefaultIcons.includes(icon)) setIcon(TYPE_ICONS[next][0]);
  }

  async function submit() {
    if (!title.trim()) {
      setError("Give this countdown a name.");
      return;
    }
    if (!targetDate) {
      setError("Pick a date.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave({ title: title.trim(), targetDate, icon: icon.trim() || "⏳", note, repeat, type });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this countdown.");
      setBusy(false);
    }
  }

  return (
    <Modal title={item ? "Edit countdown" : "New countdown"} onClose={onClose} onSubmit={() => void submit()} wide>
      <div className="cd-type-tabs" role="tablist" aria-label="Countdown type">
        {COUNTDOWN_TYPES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={type === entry.id}
            className={`cd-type-tab${type === entry.id ? " on" : ""}`}
            onClick={() => changeType(entry.id)}
          >
            <span aria-hidden="true">{entry.icon}</span>
            {entry.label}
          </button>
        ))}
      </div>

      <label>
        Title
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Trip to Da Lat" autoFocus required />
      </label>

      <div className="cd-form-row">
        <label>
          Date
          <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} required />
        </label>
        <label>
          Repeat
          <select value={repeat} onChange={(event) => setRepeat(event.target.value as "none" | "yearly")}>
            <option value="none">Does not repeat</option>
            <option value="yearly">Every year</option>
          </select>
        </label>
      </div>

      <label>
        Icon
        <div className="cd-icon-row">
          {TYPE_ICONS[type].map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={icon === emoji ? "on" : ""}
              aria-label={`Use ${emoji}`}
              aria-pressed={icon === emoji}
              onClick={() => setIcon(emoji)}
            >
              {emoji}
            </button>
          ))}
          <input
            className="cd-icon-custom"
            value={icon}
            onChange={(event) => setIcon(event.target.value)}
            maxLength={8}
            aria-label="Custom icon"
            placeholder="🙂"
          />
        </div>
      </label>

      <label>
        Note
        <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Anything worth remembering about this day" rows={3} />
      </label>

      {repeat === "yearly" && <p className="cd-form-hint">Repeats on this day every year, so the number rolls over after the date passes.</p>}
      {error && <p className="error">{error}</p>}

      <div className="modal-actions cd-form-actions">
        {onDelete && (
          <button type="button" className="danger" onClick={onDelete}>
            Delete
          </button>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}
