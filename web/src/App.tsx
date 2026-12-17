import { ErrorBoundary } from "./components/ErrorBoundary";
import { Rail } from "./shell/Rail";
import { Sidebar } from "./shell/Sidebar";
import { DataProvider, useStore } from "./store";
import { useRoute, type Route } from "./route";
import { CalendarView } from "./views/CalendarView";
import { CountdownView } from "./views/CountdownView";
import { FocusView } from "./views/FocusView";
import { HabitView } from "./views/HabitView";
import { MatrixView } from "./views/MatrixView";
import { NotesView } from "./views/NotesView";
import { SearchView } from "./views/SearchView";
import { SummaryView } from "./views/SummaryView";
import { StatisticsView } from "./views/StatisticsView";
import { UserView } from "./views/UserView";
import { TaskBoard } from "./views/TaskBoard";
import { TimelineView } from "./views/TimelineView";
import { Reminders } from "./reminders";

function routeKey(route: Route): string {
  if (route.kind === "tasks") return `tasks:${route.id}:${route.view}`;
  if (route.kind === "filter") return `filter:${route.id}`;
  if (route.kind === "search") return `search:${route.tagId ?? ""}`;
  return route.kind;
}

function Shell() {
  const route = useRoute();
  const { loading, error, lists } = useStore();
  const noteList = route.kind === "tasks" ? lists.find((list) => list.id === route.id && list.type === "note") : undefined;
  const withSide = ["tasks", "search", "filter", "summary", "completed", "trash"].includes(route.kind);
  return (
    <div className={withSide ? "app" : "app no-side"}>
      <Reminders />
      <Rail route={route} />
      {withSide && <Sidebar route={route} />}
      <main className="main">
        <ErrorBoundary key={routeKey(route)}>
          {loading && <p className="empty">Loading…</p>}
          {error && <p className="error">{error}</p>}
          {!loading && !noteList && (route.kind === "tasks" || route.kind === "completed" || route.kind === "trash") && <TaskBoard route={route} />}
          {!loading && noteList && <NotesView listId={noteList.id} />}
          {!loading && route.kind === "timeline" && <TimelineView />}
          {!loading && route.kind === "calendar" && <CalendarView />}
          {!loading && route.kind === "matrix" && <MatrixView />}
          {!loading && route.kind === "focus" && <FocusView />}
          {!loading && route.kind === "habits" && <HabitView />}
          {!loading && route.kind === "countdown" && <CountdownView />}
          {!loading && (route.kind === "search" || route.kind === "filter") && <SearchView route={route} />}
          {!loading && route.kind === "summary" && <SummaryView />}
          {!loading && route.kind === "statistics" && <StatisticsView />}
          {!loading && route.kind === "user" && <UserView />}
        </ErrorBoundary>
      </main>
    </div>
  );
}

export function App() {
  return (
    <DataProvider>
      <ErrorBoundary>
        <Shell />
      </ErrorBoundary>
    </DataProvider>
  );
}
