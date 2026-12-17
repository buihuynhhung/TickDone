import { useState } from "react";
import { Modal } from "../../components/Modal";
import type { Habit, HabitSection } from "../../types";
import { HABIT_COLORS, SECTIONS, inkFor } from "./util";

export type HabitDraft = { name: string; section: HabitSection; icon: string; color: string };

export function HabitForm({
  habit,
  onClose,
  onSave,
}: {
  habit?: Habit;
  onClose: () => void;
  onSave: (draft: HabitDraft) => Promise<void>;
}) {
  const [name, setName] = useState(habit?.name ?? "");
  const [section, setSection] = useState<HabitSection>(habit?.section ?? "morning");
  const [icon, setIcon] = useState(habit?.icon ?? "✓");
  const [color, setColor] = useState(habit?.color ?? HABIT_COLORS[0]);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onSave({ name: name.trim(), section, icon: icon.trim() || "✓", color });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={habit ? "Edit habit" : "New habit"} onClose={onClose} onSubmit={() => void submit()}>
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Read 20 pages"
          autoFocus
          required
        />
      </label>
      <label>
        Section
        <select value={section} onChange={(event) => setSection(event.target.value as HabitSection)}>
          {SECTIONS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="habit-form-row">
        <label className="habit-form-icon">
          Icon
          <input value={icon} onChange={(event) => setIcon(event.target.value)} maxLength={4} aria-label="Habit icon" />
        </label>
        <div className="habit-form-preview" aria-hidden="true">
          <span style={{ background: color, color: inkFor(color) }}>{icon || "✓"}</span>
          <small>{name.trim() || "Preview"}</small>
        </div>
      </div>
      <div className="habit-form-colors">
        <span>Colour</span>
        <div className="habit-swatches">
          {HABIT_COLORS.map((value) => (
            <button
              key={value}
              type="button"
              className={`habit-swatch${color.toLowerCase() === value.toLowerCase() ? " on" : ""}`}
              style={{ background: value }}
              aria-label={`Use colour ${value}`}
              aria-pressed={color.toLowerCase() === value.toLowerCase()}
              onClick={() => setColor(value)}
            />
          ))}
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="text-btn" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!name.trim() || busy}>
          {habit ? "Save" : "Add habit"}
        </button>
      </div>
    </Modal>
  );
}
