import { useEffect, useState } from "react";

export type Route =
  | { kind: "tasks"; id: string; view: "list" | "kanban" }
  | { kind: "timeline" }
  | { kind: "calendar" }
  | { kind: "matrix" }
  | { kind: "focus" }
  | { kind: "habits" }
  | { kind: "countdown" }
  | { kind: "search"; tagId?: string }
  | { kind: "filter"; id: string }
  | { kind: "summary" }
  | { kind: "statistics" }
  | { kind: "user" }
  | { kind: "completed" }
  | { kind: "trash" };

const VIEWS = new Set([
  "timeline",
  "calendar",
  "matrix",
  "focus",
  "habits",
  "countdown",
  "search",
  "summary",
  "statistics",
  "user",
  "completed",
  "trash",
]);

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#/, "").split("/").filter(Boolean);
  if (parts.length === 0 || parts[0] === "tasks") {
    const id = parts[1] || "today";
    const view = parts[2] === "list" ? "list" : parts[2] === "kanban" ? "kanban" : id === "today" ? "kanban" : "list";
    return { kind: "tasks", id, view };
  }
  if (parts[0] === "filter" && parts[1]) return { kind: "filter", id: parts[1] };
  if (parts[0] === "search") return { kind: "search", tagId: parts[1] === "tag" ? parts[2] : undefined };
  if (VIEWS.has(parts[0])) return { kind: parts[0] } as Route;
  return { kind: "tasks", id: "today", view: "kanban" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parseHash(location.hash));
    window.addEventListener("hashchange", onHash);
    if (!location.hash) location.hash = "#/tasks/today/kanban";
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}

export function go(hash: string) {
  if (location.hash !== hash) location.hash = hash;
}
