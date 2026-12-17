import { useEffect, useRef, useState } from "react";
import type { Priority } from "../types";
import { playCompleteBurst } from "./completeBurst";

/** How long the optimistic fill and bounce stay on the box. */
const POP_MS = 460;

export function Check({
  priority,
  done,
  onClick,
}: {
  priority: Priority;
  done?: boolean;
  onClick?: (event: React.MouseEvent) => void;
}) {
  const [popping, setPopping] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function handleClick(event: React.MouseEvent) {
    // Un-completing gets no flourish: the payoff belongs to finishing a task.
    if (!done) {
      playCompleteBurst(event.currentTarget as HTMLElement, priority);
      setPopping(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setPopping(false), POP_MS);
    }
    onClick?.(event);
  }

  return (
    <button
      type="button"
      className={`check ${priority}${done ? " done" : ""}${popping ? " just-done" : ""}`}
      aria-label={done ? "Mark not done" : "Complete task"}
      aria-pressed={Boolean(done)}
      onClick={handleClick}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3.3 8.7 6.4 11.7 12.8 4.6" />
      </svg>
    </button>
  );
}
