import { addDays, format } from "date-fns";
import { useEffect, useState } from "react";
import { api } from "../api";
import { dayStamp, formatWhen, parseStamp } from "../format";
import type { Task } from "../types";

function mondayOf(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  const day = next.getDay();
  next.setDate(next.getDate() + (day === 0 ? -6 : 1 - day));
  return next;
}

export function SummaryView() {
  const [from, setFrom] = useState(() => dayStamp(mondayOf(new Date())));
  const [data, setData] = useState<{ from: string; to: string; undone: Task[]; completed: Task[] } | null>(null);

  useEffect(() => {
    void api<{ from: string; to: string; undone: Task[]; completed: Task[] }>(`/api/summary?from=${from}`).then(setData);
  }, [from]);

  return (
    <div className="summary-page">
      <header className="view-head">
        <h1>Summary</h1>
        <div className="seg">
          <button type="button" aria-label="Previous week" onClick={() => setFrom(dayStamp(addDays(parseStamp(from), -7)))}>
            ‹
          </button>
          <span>
            {data ? `${format(parseStamp(data.from), "MMM d")} – ${format(parseStamp(data.to), "MMM d")}` : ""}
          </span>
          <button type="button" aria-label="Next week" onClick={() => setFrom(dayStamp(addDays(parseStamp(from), 7)))}>
            ›
          </button>
        </div>
      </header>
      <div className="summary-cols">
        <section>
          <h2>Completed <span>{data?.completed.length ?? 0}</span></h2>
          {(data?.completed ?? []).map((task) => (
            <p key={task.id}>
              [{task.completedAt?.slice(5, 10)}] {task.title}
            </p>
          ))}
          {data && data.completed.length === 0 && <p className="empty">None</p>}
        </section>
        <section>
          <h2>Undone <span>{data?.undone.length ?? 0}</span></h2>
          {(data?.undone ?? []).map((task) => (
            <p key={task.id}>
              {task.title} <small>{formatWhen(task)}</small>
            </p>
          ))}
          {data && data.undone.length === 0 && <p className="empty">None</p>}
        </section>
      </div>
    </div>
  );
}
