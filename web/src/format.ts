import { format } from "date-fns";
import type { Task } from "./types";

export function parseStamp(s: string): Date {
  const [date, time] = s.split("T");
  const [y, m, d] = date.split("-").map(Number);
  if (!time) return new Date(y, m - 1, d);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0);
}

export function dayStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function timeStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dayStamp(d)}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatWhen(task: Pick<Task, "startAt" | "endAt" | "allDay">): string {
  if (!task.startAt) return "";
  const start = parseStamp(task.startAt);
  if (Number.isNaN(start.getTime())) return "";
  const rawEnd = task.endAt ? parseStamp(task.endAt) : null;
  const end = rawEnd && !Number.isNaN(rawEnd.getTime()) ? rawEnd : null;
  const sameDay = end && dayStamp(end) === dayStamp(start);
  if (task.allDay) {
    if (end && !sameDay) return `${format(start, "MMM d")} – ${format(end, "MMM d")}`;
    return format(start, "MMM d");
  }
  if (end && sameDay && task.endAt !== task.startAt) return `${format(start, "h:mm a")} – ${format(end, "h:mm a")}`;
  if (end && !sameDay) return `${format(start, "MMM d, h:mm a")} – ${format(end, "MMM d, h:mm a")}`;
  return format(start, "MMM d, h:mm a");
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${total}s`;
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
