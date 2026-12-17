import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { formatMinutes, parseStamp } from "../format";
import { EditDuration, FocusSettings, loadPrefs, savePrefs, type FocusPrefs } from "../components/focus/FocusSettings";
import { FocusSide } from "../components/focus/FocusSide";
import { FocusStats } from "../components/focus/FocusStats";
import { FocusTaskPicker } from "../components/focus/FocusTaskPicker";
import { TimerDial } from "../components/focus/TimerDial";
import type { FocusSession, FocusState, Task } from "../types";

type Mode = "pomodoro" | "stopwatch";
type Phase = "focus" | "break" | "done";
type FocusTarget = { id: string; title: string; listName: string; listEmoji: string; listColor: string };

const MODE_KEY = "tickdone.focus.mode";

function clock(seconds: number): string {
  const value = Math.max(0, Math.round(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(value % 60)}`;
  return `${pad(minutes)}:${pad(value % 60)}`;
}

/** Day-aware "10:37 AM – 11:02 AM" label; a sitting from another day keeps its date. */
function stampRange(session: FocusSession): string {
  const start = parseStamp(session.startedAt);
  const end = session.endedAt ? parseStamp(session.endedAt) : null;
  const today = format(new Date(), "yyyy-MM-dd");
  const startLabel = format(start, format(start, "yyyy-MM-dd") === today ? "h:mm a" : "MMM d, h:mm a");
  if (!end) return `${startLabel} – now`;
  const endLabel =
    format(end, "yyyy-MM-dd") === format(start, "yyyy-MM-dd") ? format(end, "h:mm a") : format(end, "MMM d, h:mm a");
  return `${startLabel} – ${endLabel}`;
}

export function FocusView() {
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === "stopwatch" ? "stopwatch" : "pomodoro"));
  const [prefs, setPrefs] = useState<FocusPrefs>(loadPrefs);
  const focusSec = prefs.focusMin * 60;

  const [phase, setPhase] = useState<Phase>("focus");
  const [running, setRunning] = useState(false);
  const [total, setTotal] = useState(focusSec);
  const [left, setLeft] = useState(focusSec);
  const [elapsed, setElapsed] = useState(0);
  const [pendingBreak, setPendingBreak] = useState(prefs.shortBreakMin * 60);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [target, setTarget] = useState<FocusTarget | null>(null);
  const [stats, setStats] = useState<FocusState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const anchor = useRef<number | null>(null);
  const carry = useRef(0);
  const finishing = useRef(false);
  const booted = useRef(false);
  const noteSave = useRef<number | null>(null);
  const sessionRef = useRef<string | null>(null);
  const completeRef = useRef<() => void>(() => {});

  async function load() {
    setStats(await api<FocusState>("/api/focus-sessions"));
  }

  useEffect(() => {
    void load();
  }, []);

  // Keeps the day timeline and the "now" line honest while the tab sits idle.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const sessions = stats?.sessions ?? [];
  const active = sessions.find((session) => !session.endedAt) ?? null;
  const todaySessions = stats?.todaySessions ?? [];
  // Default to today's latest sitting; a note from days ago is not what the panel is for.
  const selected =
    sessions.find((session) => session.id === selectedId) ?? active ?? todaySessions[todaySessions.length - 1] ?? null;
  const selectedKey = selected?.id ?? "new";

  useEffect(() => {
    setNote(selected?.note ?? "");
  }, [selectedKey]);

  function setSession(next: string | null) {
    sessionRef.current = next;
    setSessionId(next);
  }

  function pause() {
    if (anchor.current) carry.current += (Date.now() - anchor.current) / 1000;
    anchor.current = null;
    setRunning(false);
  }

  async function finishPomodoro() {
    if (finishing.current) return;
    finishing.current = true;
    const id = sessionRef.current;
    const duration = Math.round(total);
    const count = (stats?.todayCount ?? 0) + 1;
    const length = (count % prefs.longBreakEvery === 0 ? prefs.longBreakMin : prefs.shortBreakMin) * 60;
    setPendingBreak(length);
    setRunning(false);
    anchor.current = null;
    carry.current = 0;
    setSession(null);
    setPhase("done");
    setTotal(duration);
    setLeft(0);
    setElapsed(0);
    if (id) {
      try {
        await api(`/api/focus-sessions/${id}/stop`, { method: "POST", body: JSON.stringify({ durationSec: duration }) });
      } catch {
        // A failed write surfaces on the next load; the timer must not stall on it.
      }
    }
    await load();
    finishing.current = false;
    if (prefs.autoStartBreak) startBreak(length);
  }

  function startBreak(length?: number) {
    const span = length ?? pendingBreak;
    setPhase("break");
    setTotal(span);
    setLeft(span);
    carry.current = 0;
    anchor.current = Date.now();
    setRunning(true);
  }

  function finishBreak() {
    setRunning(false);
    anchor.current = null;
    carry.current = 0;
    setPhase("focus");
    setTotal(focusSec);
    setLeft(focusSec);
    setElapsed(0);
    if (prefs.autoStartFocus) void beginFocus();
  }

  function exitBreak() {
    setRunning(false);
    anchor.current = null;
    carry.current = 0;
    setPhase("focus");
    setTotal(focusSec);
    setLeft(focusSec);
    setElapsed(0);
  }

  /** "Start Focus" on the break screen: end the break and open a new sitting now. */
  function startNextFocus() {
    exitBreak();
    void beginFocus();
  }

  completeRef.current = () => {
    if (phase === "break") finishBreak();
    else void finishPomodoro();
  };

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const base = carry.current + (anchor.current ? (Date.now() - anchor.current) / 1000 : 0);
      if (mode === "stopwatch") {
        setElapsed(base);
        return;
      }
      const remain = Math.max(0, total - base);
      setLeft(remain);
      if (remain <= 0) completeRef.current();
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [running, mode, phase, total]);

  useEffect(() => {
    if (phase === "focus" && !running && !sessionRef.current) {
      setTotal(focusSec);
      setLeft(focusSec);
    }
  }, [focusSec, phase, running]);

  useEffect(() => {
    if (!stats || booted.current) return;
    booted.current = true;
    const open = stats.sessions.find((session) => !session.endedAt);
    if (!open) return;
    const started = parseStamp(open.startedAt);
    const span = (Date.now() - started.getTime()) / 1000;
    const sameDay = format(started, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
    const limit = open.mode === "stopwatch" ? 12 * 3600 : focusSec;
    if (!sameDay || span < 0 || span > 12 * 3600 || span < 60 || span >= limit) {
      void (async () => {
        try {
          if (sameDay && span >= limit && span <= 12 * 3600) {
            // It ran past its target while the tab was closed: bank the full session.
            await api(`/api/focus-sessions/${open.id}/stop`, { method: "POST", body: JSON.stringify({ durationSec: Math.round(limit) }) });
          } else {
            // A sitting from another day cannot be reconstructed; drop the dangling row.
            await api(`/api/focus-sessions/${open.id}`, { method: "DELETE" });
          }
        } catch {
          // Leaving the row open is recoverable; the next load will retry the repair.
        }
        await load();
      })();
      return;
    }
    setMode(open.mode === "stopwatch" ? "stopwatch" : "pomodoro");
    setSession(open.id);
    setTarget(open.task);
    setPhase("focus");
    setTotal(limit);
    setLeft(Math.max(0, limit - span));
    setElapsed(span);
    carry.current = span;
    anchor.current = Date.now();
    setRunning(true);
    setSelectedId(open.id);
  }, [stats, focusSec]);

  async function beginFocus() {
    if (sessionRef.current) {
      anchor.current = Date.now();
      setPhase("focus");
      setRunning(true);
      return;
    }
    // A note only belongs to the session it was written in; a fresh sitting starts
    // empty unless the user typed before any session existed.
    const draft = selected ? "" : note;
    let created: { id: string };
    try {
      created = await api<{ id: string }>("/api/focus-sessions", {
        method: "POST",
        body: JSON.stringify({ mode, taskId: target?.id ?? null }),
      });
    } catch {
      return;
    }
    setSession(created.id);
    setNote(draft);
    if (draft.trim()) {
      try {
        await api(`/api/focus-sessions/${created.id}`, { method: "PATCH", body: JSON.stringify({ note: draft }) });
      } catch {
        // The note stays in the editor so it can be retried on the next save.
      }
    }
    setPhase("focus");
    if (mode === "stopwatch") {
      setTotal(0);
      setLeft(0);
      setElapsed(0);
    } else {
      setTotal(focusSec);
      setLeft(focusSec);
    }
    carry.current = 0;
    anchor.current = Date.now();
    setRunning(true);
    await load();
    setSelectedId(created.id);
  }

  async function stopSession() {
    const id = sessionRef.current;
    const live = anchor.current ? (Date.now() - anchor.current) / 1000 : 0;
    const seconds = Math.round(carry.current + live);
    setRunning(false);
    anchor.current = null;
    carry.current = 0;
    setSession(null);
    setPhase("focus");
    setTotal(focusSec);
    setLeft(focusSec);
    setElapsed(0);
    if (id) {
      try {
        if (seconds < 60) await api(`/api/focus-sessions/${id}`, { method: "DELETE" });
        else await api(`/api/focus-sessions/${id}/stop`, { method: "POST", body: JSON.stringify({ durationSec: seconds }) });
      } catch {
        // Same as above: the record can be repaired from Statistics later.
      }
    }
    await load();
  }

  function switchMode(next: Mode) {
    if (running || sessionRef.current) return;
    setMode(next);
    localStorage.setItem(MODE_KEY, next);
    setPhase("focus");
    setTotal(next === "pomodoro" ? focusSec : 0);
    setLeft(focusSec);
    setElapsed(0);
  }

  async function pickTask(next: Task | null) {
    setTarget(next);
    setPickerOpen(false);
    const id = sessionRef.current;
    if (!id) return;
    try {
      await api(`/api/focus-sessions/${id}`, { method: "PATCH", body: JSON.stringify({ taskId: next?.id ?? null }) });
      await load();
    } catch {
      // The picker already closed; a stale association is corrected on the next pick.
    }
  }

  function changeNote(value: string) {
    setNote(value);
    if (noteSave.current) window.clearTimeout(noteSave.current);
    const id = selected?.id;
    if (!id) return;
    noteSave.current = window.setTimeout(() => {
      void api<FocusSession>(`/api/focus-sessions/${id}`, { method: "PATCH", body: JSON.stringify({ note: value }) })
        .then((updated) => {
          setStats((current) =>
            current
              ? {
                  ...current,
                  sessions: current.sessions.map((session) => (session.id === updated.id ? updated : session)),
                  todaySessions: current.todaySessions.map((session) => (session.id === updated.id ? updated : session)),
                }
              : current,
          );
        })
        .catch(() => {});
    }, 600);
  }

  async function saveDuration(minutes: number) {
    if (!selected) return;
    setEditOpen(false);
    try {
      await api(`/api/focus-sessions/${selected.id}`, { method: "PATCH", body: JSON.stringify({ durationSec: minutes * 60 }) });
      await load();
    } catch {
      // Keep the old value visible rather than pretending the edit stuck.
    }
  }

  const locked = running || Boolean(sessionId);
  const todayPomos = stats?.todayCount ?? 0;
  const display = phase === "done" ? total : mode === "stopwatch" ? elapsed : left;
  const progress = phase === "done" ? 1 : mode === "stopwatch" ? undefined : total > 0 ? 1 - left / total : 0;
  const label =
    phase === "done"
      ? ""
      : phase === "break"
        ? "Relax"
        : mode === "stopwatch"
          ? running
            ? "Focus"
            : "Stopwatch"
          : running
            ? "Focus"
            : sessionId
              ? "Paused"
              : "Pomodoro";
  const noteMeta = selected ? stampRange(selected) : "Attaches to your next session";

  return (
    <div className="focus-page">
      <header className="view-head focus-head">
        <h1>Focus</h1>
        <div className="focus-menu-wrap">
          <button
            type="button"
            className="icon-btn"
            aria-label="Focus menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            ⋯
          </button>
          {menuOpen && (
            <>
              <div className="backdrop light" onMouseDown={() => setMenuOpen(false)} />
              <div className="focus-menu">
                <button
                  type="button"
                  disabled={!selected || !selected.endedAt}
                  onClick={() => {
                    setMenuOpen(false);
                    setEditOpen(true);
                  }}
                >
                  Edit Focus Duration
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setStatsOpen(true);
                  }}
                >
                  Statistics
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                >
                  Focus Settings
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="focus-layout">
        <section className="focus-main">
          <div className="focus-switch">
            <button type="button" className={mode === "pomodoro" ? "on" : ""} disabled={locked} onClick={() => switchMode("pomodoro")}>
              Pomo
            </button>
            <button type="button" className={mode === "stopwatch" ? "on" : ""} disabled={locked} onClick={() => switchMode("stopwatch")}>
              Stopwatch
            </button>
          </div>

          <div className="focus-task-wrap">
            <button
              type="button"
              className={`focus-task ${target ? "has-task" : ""}`}
              onClick={() => setPickerOpen((open) => !open)}
              title={target ? `${target.title} · ${target.listName}` : "Pick a task to focus on"}
            >
              {target && <span className="focus-dot" style={{ background: target.listColor }} />}
              <span className="grow">{target ? target.title : "Focus"}</span>
              <span className="caret">⌄</span>
            </button>
            {pickerOpen && <FocusTaskPicker taskId={target?.id ?? null} onPick={pickTask} onClose={() => setPickerOpen(false)} />}
          </div>

          <TimerDial
            variant={phase === "done" ? "blob" : "ring"}
            tone={phase === "done" ? "coral" : phase === "break" ? "green" : "blue"}
            progress={progress}
            spark={phase === "done"}
          >
            <div className="dial-time">{clock(display)}</div>
            {label && <div className="dial-sub">{label}</div>}
          </TimerDial>

          {phase === "done" ? (
            <div className="focus-done">
              <h2>You've got a Pomo.</h2>
              <p>{`Relax for ${Math.round(pendingBreak / 60)} min${Math.round(pendingBreak / 60) === 1 ? "" : "s"}`}</p>
              <div className="focus-actions">
                <button type="button" className="pill-btn green" onClick={() => startBreak()}>
                  Relax
                </button>
                <button type="button" className="pill-btn ghost" onClick={() => void beginFocus()}>
                  Skip
                </button>
                <button
                  type="button"
                  className="pill-btn ghost"
                  onClick={() => {
                    setPhase("focus");
                    setTotal(focusSec);
                    setLeft(focusSec);
                  }}
                >
                  Exit
                </button>
              </div>
            </div>
          ) : (
            <div className="focus-actions">
              {phase === "break" ? (
                <button type="button" className="pill-btn primary" onClick={startNextFocus}>
                  Start Focus
                </button>
              ) : running ? (
                <button type="button" className="pill-btn primary" onClick={pause}>
                  Pause
                </button>
              ) : (
                <button type="button" className="pill-btn primary" onClick={() => void beginFocus()}>
                  {sessionId ? "Resume" : "Start"}
                </button>
              )}
              {phase === "break" ? (
                <button type="button" className="pill-btn ghost" onClick={exitBreak}>
                  Exit
                </button>
              ) : (
                (running || sessionId) && (
                  <button type="button" className="pill-btn ghost" onClick={() => void stopSession()}>
                    Stop
                  </button>
                )
              )}
            </div>
          )}

          <p className="focus-hint">
            Today {stats?.todaySec ? formatMinutes(stats.todaySec) : "0m"} · {todayPomos} {todayPomos === 1 ? "pomo" : "pomos"}
          </p>
        </section>

        <FocusSide
          sessions={todaySessions}
          selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
          note={note}
          noteMeta={noteMeta}
          onNoteChange={changeNote}
          stats={stats}
        />
      </div>

      <FocusStats open={statsOpen} onClose={() => setStatsOpen(false)} stats={stats} />
      {settingsOpen && (
        <FocusSettings
          prefs={prefs}
          onClose={() => setSettingsOpen(false)}
          onSave={(next) => {
            setPrefs(next);
            savePrefs(next);
            setSettingsOpen(false);
            if (phase !== "done") setPendingBreak(next.shortBreakMin * 60);
          }}
        />
      )}
      {editOpen && (
        <EditDuration
          session={selected && selected.endedAt ? { id: selected.id, durationSec: selected.durationSec, startedAt: selected.startedAt } : null}
          onClose={() => setEditOpen(false)}
          onSave={(minutes) => void saveDuration(minutes)}
        />
      )}
    </div>
  );
}
