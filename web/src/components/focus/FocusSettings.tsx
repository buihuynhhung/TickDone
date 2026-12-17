import { format } from "date-fns";
import { useState } from "react";
import { parseStamp } from "../../format";
import { Modal } from "../Modal";

export type FocusPrefs = {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longBreakEvery: number;
  autoStartBreak: boolean;
  autoStartFocus: boolean;
};

export const DEFAULT_PREFS: FocusPrefs = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakEvery: 4,
  autoStartBreak: false,
  autoStartFocus: false,
};

const STORAGE_KEY = "tickdone.focus.prefs";

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizePrefs(input: Partial<FocusPrefs> | null | undefined): FocusPrefs {
  return {
    focusMin: clamp(Number(input?.focusMin ?? DEFAULT_PREFS.focusMin), 1, 180),
    shortBreakMin: clamp(Number(input?.shortBreakMin ?? DEFAULT_PREFS.shortBreakMin), 1, 60),
    longBreakMin: clamp(Number(input?.longBreakMin ?? DEFAULT_PREFS.longBreakMin), 1, 120),
    longBreakEvery: clamp(Number(input?.longBreakEvery ?? DEFAULT_PREFS.longBreakEvery), 2, 12),
    autoStartBreak: Boolean(input?.autoStartBreak),
    autoStartFocus: Boolean(input?.autoStartFocus),
  };
}

export function loadPrefs(): FocusPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    return normalizePrefs(JSON.parse(raw) as Partial<FocusPrefs>);
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: FocusPrefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

export function FocusSettings({
  prefs,
  onClose,
  onSave,
}: {
  prefs: FocusPrefs;
  onClose: () => void;
  onSave: (next: FocusPrefs) => void;
}) {
  const [draft, setDraft] = useState<FocusPrefs>(prefs);
  const number = (key: "focusMin" | "shortBreakMin" | "longBreakMin" | "longBreakEvery") => (
    <input
      type="number"
      min={1}
      value={draft[key]}
      onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
    />
  );

  return (
    <Modal
      title="Focus Settings"
      onClose={onClose}
      onSubmit={() => {
        onSave(normalizePrefs(draft));
      }}
    >
      <div className="settings-grid">
        <label>
          Focus length (min)
          {number("focusMin")}
        </label>
        <label>
          Short break (min)
          {number("shortBreakMin")}
        </label>
        <label>
          Long break (min)
          {number("longBreakMin")}
        </label>
        <label>
          Long break after (pomos)
          {number("longBreakEvery")}
        </label>
      </div>
      <label className="switch-row">
        <input
          type="checkbox"
          checked={draft.autoStartBreak}
          onChange={(event) => setDraft({ ...draft, autoStartBreak: event.target.checked })}
        />
        Start breaks automatically
      </label>
      <label className="switch-row">
        <input
          type="checkbox"
          checked={draft.autoStartFocus}
          onChange={(event) => setDraft({ ...draft, autoStartFocus: event.target.checked })}
        />
        Start the next focus automatically after a break
      </label>
      <div className="modal-actions">
        <button type="submit" className="primary">
          Save
        </button>
      </div>
    </Modal>
  );
}

export function EditDuration({
  session,
  onClose,
  onSave,
}: {
  session: { id: string; durationSec: number; startedAt: string } | null;
  onClose: () => void;
  onSave: (minutes: number) => void;
}) {
  const [minutes, setMinutes] = useState(session ? Math.max(1, Math.round(session.durationSec / 60)) : 25);
  if (!session) return null;
  return (
    <Modal
      title="Edit Focus Duration"
      onClose={onClose}
      onSubmit={() => onSave(clamp(minutes, 1, 600))}
    >
      <p className="muted">
        {format(parseStamp(session.startedAt), "MMM d, h:mm a")} · adjust the recorded time of this session.
      </p>
      <label>
        Duration (minutes)
        <input
          type="number"
          min={1}
          max={600}
          value={minutes}
          onChange={(event) => setMinutes(Number(event.target.value))}
          autoFocus
        />
      </label>
      <div className="modal-actions">
        <button type="submit" className="primary">
          Save
        </button>
      </div>
    </Modal>
  );
}
