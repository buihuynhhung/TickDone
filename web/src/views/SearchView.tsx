import { useEffect, useState } from "react";
import { api } from "../api";
import { TaskCard } from "../components/TaskCard";
import { TaskDetail } from "../components/TaskDetail";
import type { Route } from "../route";
import { useStore } from "../store";
import type { SavedFilter, Task, TaskPage } from "../types";

type Query = SavedFilter["query"];

const empty: Query = { status: "open" };

export function SearchView({ route }: { route: Extract<Route, { kind: "search" | "filter" }> }) {
  const { lists, tags, filters, reload } = useStore();
  const saved = route.kind === "filter" ? filters.find((filter) => filter.id === route.id) : undefined;
  const [query, setQuery] = useState<Query>(saved?.query ?? { ...empty, tagId: route.kind === "search" ? route.tagId : undefined });
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState<{ task: Task; rect: DOMRect } | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    if (route.kind === "filter" && saved) setQuery(saved.query);
    if (route.kind === "search") setQuery({ ...empty, tagId: route.tagId });
  }, [route, saved]);

  async function refresh(focusId?: string) {
    const params = new URLSearchParams({ view: "search" });
    for (const [key, value] of Object.entries(query)) {
      if (value) params.set(key, value);
    }
    const page = await api<TaskPage>(`/api/tasks?${params}`);
    setTasks(page.tasks);
    if (!focusId) return;
    const fresh = page.tasks.find((task) => task.id === focusId) ?? page.tasks.flatMap((task) => task.subtasks ?? []).find((task) => task.id === focusId);
    setOpen((current) => (fresh && current ? { ...current, task: fresh } : fresh ? current : null));
  }

  useEffect(() => {
    void refresh();
  }, [query]);

  return (
    <div className="search-page">
      <header className="view-head">
        <h1>{saved?.name ?? "Search"}</h1>
      </header>
      <div className="filters">
        <input
          placeholder="Search for"
          value={query.q ?? ""}
          aria-label="Search for"
          onChange={(event) => setQuery({ ...query, q: event.target.value })}
        />
        <select value={query.listId ?? ""} aria-label="Lists" onChange={(event) => setQuery({ ...query, listId: event.target.value || undefined })}>
          <option value="">Lists</option>
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>
        <select value={query.tagId ?? ""} aria-label="Tag" onChange={(event) => setQuery({ ...query, tagId: event.target.value || undefined })}>
          <option value="">Tag</option>
          {tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>
        <select value={query.priority ?? ""} aria-label="Priority" onChange={(event) => setQuery({ ...query, priority: event.target.value || undefined })}>
          <option value="">Priority</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="none">None</option>
        </select>
        <select
          value={query.status ?? "open"}
          aria-label="Status"
          onChange={(event) => setQuery({ ...query, status: event.target.value as Query["status"] })}
        >
          <option value="open">Open</option>
          <option value="completed">Completed</option>
          <option value="all">All</option>
        </select>
        <input type="date" aria-label="From" value={query.from ?? ""} onChange={(event) => setQuery({ ...query, from: event.target.value || undefined })} />
        <input type="date" aria-label="To" value={query.to ?? ""} onChange={(event) => setQuery({ ...query, to: event.target.value || undefined })} />
      </div>
      <form
        className="save-filter"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!name.trim()) return;
          await api("/api/filters", { method: "POST", body: JSON.stringify({ name: name.trim(), query }) });
          setName("");
          await reload();
        }}
      >
        <input value={name} placeholder="Save as filter" aria-label="Filter name" onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="text-btn">
          Save
        </button>
      </form>
      <div className="list-view">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            dense
            onOpen={(item, rect) => setOpen({ task: item, rect })}
            onToggle={async (item) => {
              await api(`/api/tasks/${item.id}/complete`, { method: "POST", body: JSON.stringify({ completed: !item.completedAt }) });
              await refresh();
              await reload();
            }}
          />
        ))}
        {tasks.length === 0 && <p className="empty">No matching tasks.</p>}
      </div>
      {open && (
        <TaskDetail
          task={open.task}
          anchor={open.rect}
          lists={lists}
          tags={tags}
          onClose={() => setOpen(null)}
          onPatch={async (body) => {
            await api(`/api/tasks/${open.task.id}`, { method: "PATCH", body: JSON.stringify(body) });
            await refresh(open.task.id);
            await reload();
          }}
          onToggle={async () => {
            await api(`/api/tasks/${open.task.id}/complete`, {
              method: "POST",
              body: JSON.stringify({ completed: !open.task.completedAt }),
            });
            await refresh(open.task.id);
            await reload();
          }}
          onDelete={async () => {
            await api(`/api/tasks/${open.task.id}`, { method: "DELETE" });
            setOpen(null);
            await refresh();
            await reload();
          }}
          onAddSubtask={async (titleText) => {
            await api("/api/tasks", { method: "POST", body: JSON.stringify({ title: titleText, parentId: open.task.id }) });
            await refresh(open.task.id);
            await reload();
          }}
          onToggleSubtask={async (sub) => {
            await api(`/api/tasks/${sub.id}/complete`, { method: "POST", body: JSON.stringify({ completed: !sub.completedAt }) });
            await refresh(open.task.id);
            await reload();
          }}
          onDeleteSubtask={async (sub) => {
            await api(`/api/tasks/${sub.id}`, { method: "DELETE" });
            await refresh(open.task.id);
            await reload();
          }}
          onReorderSubtasks={async (ids) => {
            await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) });
            await refresh(open.task.id);
          }}
          onAddReminder={async (spec) => {
            await api(`/api/tasks/${open.task.id}/reminders`, { method: "POST", body: JSON.stringify(spec) });
            await refresh(open.task.id);
            await reload();
          }}
          onDeleteReminder={async (reminderId) => {
            await api(`/api/tasks/${open.task.id}/reminders/${reminderId}`, { method: "DELETE" });
            await refresh(open.task.id);
            await reload();
          }}
        />
      )}
    </div>
  );
}
