import { useEffect, useRef, useState } from "react";
import type { Priority } from "../types";

const OPTIONS: { value: Priority; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "None" },
];

/** Flag glyph; filled with the priority colour, outlined only for None. */
function Flag({ priority }: { priority: Priority }) {
  const filled = priority !== "none";
  return (
    <svg
      className={`priority-flag ${priority}`}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 21V4" />
      <path d="M5 4h12l-2.5 4L17 12H5z" fill={filled ? "currentColor" : "none"} />
    </svg>
  );
}

export function PriorityPicker({ value, onChange }: { value: Priority; onChange: (priority: Priority) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const selected = OPTIONS.find((option) => option.value === value) ?? OPTIONS[3];

  useEffect(() => {
    if (!open) return;
    // Capture phase: the task popover stops mousedown from bubbling, so a
    // bubble listener would never see clicks on the notes field.
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div className="priority-picker" ref={root}>
      <button
        type="button"
        className="priority-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Priority: ${selected.label}`}
        onClick={() => setOpen((current) => !current)}
      >
        <Flag priority={value} />
        <span>{selected.label}</span>
        <span className={`caret${open ? " open" : ""}`} aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="priority-menu" role="listbox" aria-label="Priority">
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              className={`priority-option${option.value === value ? " on" : ""}`}
              onClick={() => {
                setOpen(false);
                onChange(option.value);
              }}
            >
              <Flag priority={option.value} />
              <span>{option.label}</span>
              {option.value === value && (
                <span className="checkmark" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
