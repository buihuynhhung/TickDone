import { addDays, addMonths, addWeeks } from "date-fns";
import { useEffect, useState } from "react";
import { api } from "../api";
import { dayStamp, parseStamp } from "../format";
import { go } from "../route";
import { FocusTab } from "./stats/FocusTab";
import { OverviewTab } from "./stats/OverviewTab";
import { TaskTab } from "./stats/TaskTab";
import type { StatRange, StatsPayload } from "./stats/types";

type Tab = "overview" | "task" | "focus";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "task", label: "Task" },
  { id: "focus", label: "Focus" },
];

function shiftAnchor(range: StatRange, anchor: string, step: number): string {
  const date = parseStamp(anchor);
  const next = range === "day" ? addDays(date, step) : range === "week" ? addWeeks(date, step) : addMonths(date, step);
  return dayStamp(next);
}

export function StatisticsView() {
  const [tab, setTab] = useState<Tab>("overview");
  const [range, setRange] = useState<StatRange>("day");
  const [anchor, setAnchor] = useState(() => dayStamp(new Date()));
  const [data, setData] = useState<StatsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void api<StatsPayload>(`/api/stats?range=${range}&anchor=${anchor}`)
      .then((payload) => {
        if (alive) {
          setData(payload);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Could not load statistics");
      });
    return () => {
      alive = false;
    };
  }, [range, anchor]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") done();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function done() {
    if (window.history.length > 1) window.history.back();
    else go("#/tasks/today/kanban");
  }

  const step = (direction: number) => setAnchor((current) => shiftAnchor(range, current, direction));
  const weekStep = (direction: number) => setAnchor((current) => shiftAnchor("week", current, direction));

  return (
    <div className="stats-page">
      <header className="stats-head">
        <h1>Statistics</h1>
        <div className="stats-tabs" role="tablist" aria-label="Statistics sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "on" : ""}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button type="button" className="stats-done" onClick={done}>
          Done
        </button>
      </header>

      <div className="stats-scroll">
        <div className="stats-inner">
          {error && <p className="stats-error">{error}</p>}
          {!data && !error && <p className="stats-loading">Loading…</p>}
          {data && tab === "overview" && (
            <OverviewTab
              data={data}
              range={range}
              onRange={(next) => {
                setRange(next);
                setAnchor(dayStamp(new Date()));
              }}
            />
          )}
          {data && tab === "task" && (
            <TaskTab data={data} range={range} onRange={setRange} onPrev={() => step(-1)} onNext={() => step(1)} />
          )}
          {data && tab === "focus" && (
            <FocusTab
              data={data}
              range={range}
              onRange={setRange}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onPrevWeek={() => weekStep(-1)}
              onNextWeek={() => weekStep(1)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
