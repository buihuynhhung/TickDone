import { useState } from "react";
import { Avatar } from "../components/Avatar";
import { go, type Route } from "../route";
import { useStore } from "../store";

const ITEMS: { kind: Route["kind"]; hash: string; label: string; icon: React.ReactNode }[] = [
  { kind: "tasks", hash: "#/tasks/today/kanban", label: "Tasks", icon: <IconTasks /> },
  { kind: "timeline", hash: "#/timeline", label: "Timeline", icon: <IconTimeline /> },
  { kind: "calendar", hash: "#/calendar", label: "Calendar", icon: <IconCalendar /> },
  { kind: "matrix", hash: "#/matrix", label: "Eisenhower Matrix", icon: <IconMatrix /> },
  { kind: "focus", hash: "#/focus", label: "Focus", icon: <IconFocus /> },
  { kind: "habits", hash: "#/habits", label: "Habit", icon: <IconHabit /> },
  { kind: "countdown", hash: "#/countdown", label: "Countdown", icon: <IconClock /> },
  { kind: "search", hash: "#/search", label: "Search", icon: <IconSearch /> },
];

function active(route: Route, kind: Route["kind"]) {
  if (kind === "tasks") return route.kind === "tasks" || route.kind === "summary" || route.kind === "completed" || route.kind === "trash";
  if (kind === "search") return route.kind === "search" || route.kind === "filter";
  return route.kind === kind;
}

export function Rail({ route }: { route: Route }) {
  const { profile } = useStore();
  const [menu, setMenu] = useState(false);
  return (
    <nav className="rail" aria-label="Views">
      <div className="rail-user">
        <button
          type="button"
          className={`rail-avatar${route.kind === "user" ? " on" : ""}`}
          title={profile?.name ? `${profile.name} — account` : "Account"}
          aria-label="Account"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((open) => !open)}
        >
          <Avatar profile={profile} size={32} />
        </button>
        {menu && (
          <>
            <div className="backdrop light" onMouseDown={() => setMenu(false)} />
            <div className="rail-menu" role="menu" onClick={() => setMenu(false)}>
              <button type="button" role="menuitem" onClick={() => go("#/user")}>
                <IconPerson />
                <span>Profile</span>
              </button>
              <button type="button" role="menuitem" onClick={() => go("#/statistics")}>
                <IconChart />
                <span>Statistics</span>
              </button>
            </div>
          </>
        )}
      </div>
      {ITEMS.map((item) => (
        <button
          key={item.label}
          type="button"
          className={active(route, item.kind) ? "on" : ""}
          title={item.label}
          aria-label={item.label}
          onClick={() => go(item.hash)}
        >
          {item.icon}
        </button>
      ))}
    </nav>
  );
}

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function IconTasks() {
  return (
    <Svg>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8 12.5l2.2 2.2L16 9" />
    </Svg>
  );
}
function IconCalendar() {
  return (
    <Svg>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3.5v3M16 3.5v3M4 10h16" />
    </Svg>
  );
}
function IconMatrix() {
  return (
    <Svg>
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" />
      <rect x="4" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </Svg>
  );
}
function IconTimeline() {
  return (
    <Svg>
      <path d="M3 7h8M7 12h11M4 17h7" strokeWidth="3" />
      <path d="M19 4v16" strokeDasharray="1 3" />
    </Svg>
  );
}
function IconFocus() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 8v4l2.5 2" />
    </Svg>
  );
}
function IconHabit() {
  return (
    <Svg>
      <circle cx="7" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="17" cy="12" r="2" />
    </Svg>
  );
}
function IconClock() {
  return (
    <Svg>
      <circle cx="12" cy="13" r="7" />
      <path d="M12 10v3.5L14.5 15M9 4h6" />
    </Svg>
  );
}
function IconSearch() {
  return (
    <Svg>
      <circle cx="11" cy="11" r="6" />
      <path d="M16 16l3.5 3.5" />
    </Svg>
  );
}

function IconPerson() {
  return (
    <Svg>
      <circle cx="12" cy="8.4" r="3.4" />
      <path d="M5.6 19c.9-3.3 3.4-4.8 6.4-4.8s5.5 1.5 6.4 4.8" />
    </Svg>
  );
}

function IconChart() {
  return (
    <Svg>
      <path d="M5 19V9M12 19V5M19 19v-6" strokeWidth="2" />
    </Svg>
  );
}
