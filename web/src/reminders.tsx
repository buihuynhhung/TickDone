import { useEffect, useState } from "react";
import { api } from "./api";

type DueReminder = { id: string; taskId: string; title: string; notes: string; dueAt: string };

function bodyOf(reminder: DueReminder): string {
  return reminder.notes.slice(0, 140) || `Reminder · ${reminder.dueAt.replace("T", " ")}`;
}

function canNotify(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

/**
 * Runs fn while holding a lock shared by every TickDone tab, so two open tabs
 * cannot both fetch the same due reminder before one of them acknowledges it.
 */
async function exclusive(fn: () => Promise<void>): Promise<void> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks?.request) {
    await locks.request("tickdone-reminders", fn);
  } else {
    await fn();
  }
}

export function Reminders() {
  // Shown inside the page when the browser will not show system notifications
  // (permission not granted or unsupported), so a reminder is never silent.
  const [toasts, setToasts] = useState<DueReminder[]>([]);

  useEffect(() => {
    let busy = false;
    async function tick() {
      if (busy) return;
      busy = true;
      try {
        await exclusive(async () => {
          const due = await api<DueReminder[]>("/api/reminders");
          for (const reminder of due) {
            if (canNotify()) {
              new Notification(reminder.title, { body: bodyOf(reminder) });
            } else {
              setToasts((current) => (current.some((item) => item.id === reminder.id) ? current : [...current, reminder]));
            }
            await api(`/api/tasks/${reminder.taskId}/reminders/${reminder.id}/ack`, { method: "POST" });
          }
        });
      } catch {
        // The next poll retries a missed reminder.
      } finally {
        busy = false;
      }
    }
    void tick();
    const timer = window.setInterval(() => void tick(), 20000);
    const onWake = () => void tick();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("tickdone-remind", onWake);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("tickdone-remind", onWake);
    };
  }, []);

  if (toasts.length === 0) return null;
  return (
    <div className="reminder-toasts" role="status" aria-live="polite">
      {toasts.map((reminder) => (
        <div key={reminder.id} className="reminder-toast">
          <div className="reminder-toast-text">
            <strong>{reminder.title}</strong>
            <span>{bodyOf(reminder)}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Dismiss reminder ${reminder.title}`}
            onClick={() => setToasts((current) => current.filter((item) => item.id !== reminder.id))}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export async function ensureNotify(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  return Notification.requestPermission();
}
