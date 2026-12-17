import { useEffect } from "react";
import { api } from "./api";

type DueReminder = { id: string; taskId: string; title: string; notes: string; dueAt: string };

export function Reminders() {
  useEffect(() => {
    let busy = false;
    async function tick() {
      if (busy || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      busy = true;
      try {
        const due = await api<DueReminder[]>("/api/reminders");
        for (const reminder of due) {
          new Notification(reminder.title, {
            body: reminder.notes.slice(0, 140) || `Reminder · ${reminder.dueAt.replace("T", " ")}`,
          });
          await api(`/api/tasks/${reminder.taskId}/reminders/${reminder.id}/ack`, { method: "POST" });
        }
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
  return null;
}

export async function ensureNotify(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  return Notification.requestPermission();
}
