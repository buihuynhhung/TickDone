import { useState } from "react";
import { Modal } from "../../components/Modal";

export function ThoughtForm({
  day,
  note,
  onClose,
  onSave,
}: {
  day: string;
  note: string;
  onClose: () => void;
  onSave: (day: string, note: string) => Promise<void>;
}) {
  const [date, setDate] = useState(day);
  const [text, setText] = useState(note);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!date || busy) return;
    setBusy(true);
    try {
      await onSave(date, text.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Check-in thought" onClose={onClose} onSubmit={() => void submit()}>
      <label>
        Day
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
      </label>
      <label>
        Thought
        <textarea
          className="habit-thought-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="What made today's check-in what it was?"
          autoFocus
        />
      </label>
      <p className="hint">Leave it empty to drop the thought and keep the check-in.</p>
      <div className="modal-actions">
        <button type="button" className="text-btn" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={busy}>
          Save
        </button>
      </div>
    </Modal>
  );
}
