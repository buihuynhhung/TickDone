import { format } from "date-fns";
import { useEffect, useState } from "react";
import { api } from "../../api";
import { formatMinutes, parseStamp } from "../../format";
import type { FocusDay, FocusState } from "../../types";
import { Modal } from "../Modal";

type Tab = "week" | "month";

export function FocusStats({ open, onClose, stats }: { open: boolean; onClose: () => void; stats: FocusState | null }) {
  const [tab, setTab] = useState<Tab>("week");
  const [series, setSeries] = useState<FocusDay[]>([]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const days = tab === "week" ? 7 : 30;
    void api<{ days: FocusDay[] }>(`/api/focus-sessions/stats?days=${days}`)
      .then((res) => {
        if (alive) setSeries(res.days);
      })
      .catch(() => {
        if (alive) setSeries([]);
      });
    return () => {
      alive = false;
    };
  }, [open, tab]);

  if (!open) return null;

  const totalSec = series.reduce((sum, day) => sum + day.sec, 0);
  const totalPomo = series.reduce((sum, day) => sum + day.pomo, 0);
  const activeDays = series.filter((day) => day.sec > 0).length;
  const peak = Math.max(1, ...series.map((day) => day.sec));
  const today = series[series.length - 1]?.day;

  return (
    <Modal title="Statistics" onClose={onClose} wide>
      <div className="focus-stats">
        <div className="tabs">
          <button type="button" className={tab === "week" ? "on" : ""} onClick={() => setTab("week")}>
            This week
          </button>
          <button type="button" className={tab === "month" ? "on" : ""} onClick={() => setTab("month")}>
            This month
          </button>
        </div>

        <div className="focus-cards">
          <div>
            <span>Focus time</span>
            <strong>{formatMinutes(totalSec)}</strong>
          </div>
          <div>
            <span>Pomos</span>
            <strong>{totalPomo}</strong>
          </div>
          <div>
            <span>Active days</span>
            <strong>
              {activeDays}/{series.length || (tab === "week" ? 7 : 30)}
            </strong>
          </div>
        </div>

        <div className="focus-chart">
          {series.map((day, index) => {
            const label =
              tab === "week"
                ? format(parseStamp(day.day), "EEE")
                : index % 5 === 0 || index === series.length - 1
                  ? format(parseStamp(day.day), "d")
                  : "";
            return (
              <div key={day.day} className={`focus-bar ${day.day === today ? "today" : ""}`} title={`${format(parseStamp(day.day), "MMM d")} · ${formatMinutes(day.sec)} · ${day.pomo} pomos`}>
                <i style={{ height: day.sec > 0 ? `${Math.max(4, Math.round((day.sec / peak) * 112))}px` : 0 }} />
                <span>{label}</span>
              </div>
            );
          })}
        </div>

        <div>
          <h3 className="focus-record-title">Today · {formatMinutes(stats?.todaySec ?? 0)} · {stats?.todayCount ?? 0} pomos</h3>
          <div className="focus-records">
            {(stats?.sessions ?? [])
              .filter((session) => session.endedAt)
              .slice(0, 20)
              .map((session) => (
                <div key={session.id} className="focus-record">
                  <span className="grow">{session.task?.title ?? (session.mode === "pomodoro" ? "Pomo" : "Stopwatch")}</span>
                  <small>{format(parseStamp(session.startedAt), "MMM d, HH:mm")}</small>
                  <small>{formatMinutes(session.durationSec)}</small>
                </div>
              ))}
            {(stats?.sessions.length ?? 0) === 0 && <p className="empty">No focus sessions yet.</p>}
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
