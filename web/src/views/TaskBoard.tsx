import { addDays } from "date-fns";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { TaskCard } from "../components/TaskCard";
import { TaskDetail } from "../components/TaskDetail";
import { QuickAdd } from "../components/QuickAdd";
import { useGroupDrag } from "../components/reorder";
import { dayStamp } from "../format";
import type { Route } from "../route";
import { go } from "../route";
import { useStore } from "../store";
import type { Bucket, Habit, KanbanColumn, Task, TaskPage } from "../types";
import { CustomKanban } from "./CustomKanban";

const COLUMN_ORDER: Bucket[] = ["today", "tomorrow", "next7", "later", "nodate"];

export function TaskBoard({ route }: { route: Extract<Route, { kind: "tasks" }> | { kind: "completed" } | { kind: "trash" } }) {
  const { lists, tags, reload } = useStore();
  const [page, setPage] = useState<TaskPage | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [open, setOpen] = useState<{ task: Task; rect: DOMRect } | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [draftColumn, setDraftColumn] = useState<Bucket | "habit" | null>(null);
  const [columns, setColumns] = useState<KanbanColumn[]>([]);
  const [error, setError] = useState<string | null>(null);

  const viewName = route.kind === "tasks" ? (["today", "tomorrow", "next7", "all", "inbox"].includes(route.id) ? route.id : "list") : route.kind;
  const listId = viewName === "list" && route.kind === "tasks" ? route.id : undefined;
  const mode = route.kind === "tasks" ? route.view : "list";
  const inbox = lists.find((list) => list.inbox);
  const boardListId = viewName === "list" ? listId : viewName === "inbox" ? inbox?.id : undefined;
  const customBoard = mode === "kanban" && Boolean(boardListId);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ view: viewName });
    if (listId) params.set("listId", listId);
    const next = await api<TaskPage>(`/api/tasks?${params}`);
    setPage(next);
    if (viewName === "today") setHabits(await api<Habit[]>("/api/habits"));
    setOpen((current) => {
      if (!current) return current;
      const fresh = findTask(next, current.task.id);
      return fresh ? { ...current, task: fresh } : current;
    });
  }, [viewName, listId]);

  const drag = useGroupDrag(async (ids) => {
    await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) });
    await load();
  });

  useEffect(() => {
    void load().catch((err: Error) => setError(err.message));
  }, [load]);

  useEffect(() => {
    if (!customBoard || !boardListId) {
      setColumns([]);
      return;
    }
    void api<KanbanColumn[]>(`/api/lists/${boardListId}/columns`)
      .then(setColumns)
      .catch((err: Error) => setError(err.message));
  }, [customBoard, boardListId]);

  const activeList = lists.find((list) => list.id === (route.kind === "tasks" ? route.id : ""));
  const title =
    route.kind === "completed" ? "Completed" : route.kind === "trash" ? "Trash" : activeList?.name || (route.kind === "tasks" ? labelFor(route.id) : "");

  async function create(titleText: string, bucket?: Bucket, columnId?: string) {
    if (!inbox) return;
    const targetList = viewName === "list" && listId ? listId : inbox.id;
    const schedule = scheduleFor(viewName === "today" ? "today" : bucket || (viewName === "tomorrow" || viewName === "next7" ? viewName : ""));
    await api("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title: titleText, listId: targetList, ...schedule, ...(columnId ? { columnId } : {}) }),
    });
    await load();
    await reload();
  }

  async function patch(task: Task, body: Record<string, unknown>) {
    const updated = await api<Task>(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(body) });
    setOpen((current) => (current && current.task.id === task.id ? { ...current, task: updated } : current));
    await load();
    await reload();
  }

  async function toggle(task: Task) {
    const updated = stripNext(
      await api<Task & { next?: Task | null }>(`/api/tasks/${task.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ completed: !task.completedAt }),
      }),
    );
    setOpen((current) => (current && current.task.id === task.id ? { ...current, task: updated } : current));
    await load();
    await reload();
  }

  async function addSubtask(parent: Task, titleText: string) {
    await api("/api/tasks", { method: "POST", body: JSON.stringify({ title: titleText, parentId: parent.id }) });
    await load();
    await reload();
  }

  async function remove(task: Task) {
    if (task.deletedAt && !window.confirm(`Delete "${task.title}" forever? This cannot be undone.`)) return;
    await api(`/api/tasks/${task.id}`, { method: "DELETE" });
    setOpen((current) => (current && current.task.id === task.id ? null : current));
    await load();
    await reload();
  }

  async function restore(task: Task) {
    await api(`/api/tasks/${task.id}/restore`, { method: "POST" });
    await load();
    await reload();
  }

  async function refreshColumns() {
    if (!boardListId) return;
    setColumns(await api<KanbanColumn[]>(`/api/lists/${boardListId}/columns`));
  }

  async function renameColumn(column: KanbanColumn, name: string) {
    if (!boardListId) return;
    await api(`/api/lists/${boardListId}/columns/${column.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
    await refreshColumns();
  }

  async function addColumn(name: string) {
    if (!boardListId) return;
    await api(`/api/lists/${boardListId}/columns`, { method: "POST", body: JSON.stringify({ name }) });
    await refreshColumns();
  }

  async function deleteColumn(column: KanbanColumn) {
    if (!boardListId) return;
    await api(`/api/lists/${boardListId}/columns/${column.id}`, { method: "DELETE" });
    await refreshColumns();
    await load();
  }

  async function moveToColumn(taskId: string, columnId: string, index: number) {
    await api(`/api/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ columnId }) });
    const columnIds = new Set(columns.map((column) => column.id));
    const first = columns[0]?.id;
    const target = (page?.tasks ?? [])
      .filter((task) => task.id !== taskId)
      .filter((task) => (task.columnId && columnIds.has(task.columnId) ? task.columnId : first) === columnId)
      .map((task) => task.id);
    target.splice(Math.min(index, target.length), 0, taskId);
    if (target.length > 1) {
      await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids: target }) });
    }
    await load();
    await reload();
  }

  const groups = page?.groups ?? [];
  const doneTasks = viewName === "today" ? (page?.completedToday ?? []) : (page?.completed ?? []);

  return (
    <div className="board-wrap">
      <header className="view-head">
        <h1>{title}</h1>
        {route.kind === "tasks" && (
          <div className="seg">
            <button type="button" className={mode === "list" ? "on" : ""} onClick={() => go(`#/tasks/${route.id}/list`)}>
              List
            </button>
            <button type="button" className={mode === "kanban" ? "on" : ""} onClick={() => go(`#/tasks/${route.id}/kanban`)}>
              Kanban
            </button>
          </div>
        )}
        {route.kind === "trash" && (page?.tasks.length ?? 0) > 0 && (
          <button
            type="button"
            className="text-btn"
            onClick={async () => {
              const count = page?.tasks.length ?? 0;
              if (!window.confirm(`Delete ${count} task${count === 1 ? "" : "s"} in Trash forever? This cannot be undone.`)) return;
              await api("/api/trash", { method: "DELETE" });
              await load();
              await reload();
            }}
          >
            Empty trash
          </button>
        )}
      </header>
      {error && <p className="error">{error}</p>}
      {route.kind === "trash" || route.kind === "completed" ? (
        <div className="list-view">
          {(page?.tasks ?? []).map((task) => (
            <div key={task.id} className="trash-row">
              <TaskCard task={task} dense onOpen={(item, rect) => setOpen({ task: item, rect })} onToggle={(item) => void toggle(item)} />
              {route.kind === "trash" && (
                <button type="button" className="text-btn" onClick={() => void restore(task)}>
                  Restore
                </button>
              )}
            </div>
          ))}
          {page && page.tasks.length === 0 && <p className="empty">Nothing here.</p>}
        </div>
      ) : mode === "kanban" && customBoard ? (
        <CustomKanban
          columns={columns}
          tasks={page?.tasks ?? []}
          doneTasks={doneTasks}
          showDone={showDone}
          onToggleDone={() => setShowDone((value) => !value)}
          onOpen={(item, rect) => setOpen({ task: item, rect })}
          onToggle={(item) => void toggle(item)}
          onCreate={(text, columnId) => create(text, undefined, columnId)}
          onRename={renameColumn}
          onAddColumn={addColumn}
          onDeleteColumn={deleteColumn}
          onMove={moveToColumn}
          onReorder={async (ids) => {
            await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) });
            await load();
          }}
        />
      ) : mode === "kanban" ? (
        <div className="kanban">
          {(viewName === "today" ? (["today"] as Bucket[]) : COLUMN_ORDER).map((key) => {
            const group = groups.find((item) => item.key === key);
            const heading = group?.title ?? fallbackTitle(key);
            return (
              <section key={key} className="column">
                <header>
                  <span>{heading}</span>
                  <span className="count">{group?.tasks.length ?? 0}</span>
                  <button type="button" className="icon-btn" aria-label="New task" onClick={() => setDraftColumn(key)}>
                    +
                  </button>
                </header>
                {draftColumn === key && (
                  <form
                    className="column-add"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const titleText = String(new FormData(event.currentTarget).get("title") ?? "").trim();
                      setDraftColumn(null);
                      if (titleText) void create(titleText, key);
                    }}
                  >
                    <input name="title" autoFocus placeholder="Task name" aria-label="Task name" />
                  </form>
                )}
                <div className="column-body">
                  {drag.orderOf(key, group?.tasks ?? []).map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      group={key}
                      lifting={drag.lift?.active === task.id}
                      onDrag={(event) => drag.onPointerDown(key, (group?.tasks ?? []).map((item) => item.id), task.id, event)}
                      onOpen={(item, rect) => setOpen({ task: item, rect })}
                      onToggle={(item) => void toggle(item)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          <section className="column">
            <header>
              <button type="button" className="section-toggle" onClick={() => setShowDone((value) => !value)}>
                {showDone ? "▾" : "▸"} Completed {doneTasks.length}
              </button>
            </header>
            {showDone && (
              <div className="column-body">
                {doneTasks.map((task) => (
                  <TaskCard key={task.id} task={task} onOpen={(item, rect) => setOpen({ task: item, rect })} onToggle={(item) => void toggle(item)} />
                ))}
              </div>
            )}
          </section>
          {viewName === "today" && (
            <section className="column">
              <header>
                <span>Habit</span>
                <span className="count">{habits.length}</span>
              </header>
              <div className="column-body">
                {habits.map((habit) => {
                  const today = habit.days[habit.days.length - 1];
                  return (
                    <button
                      key={habit.id}
                      type="button"
                      className={`habit-mini${today?.done ? " done" : ""}`}
                      onClick={async () => {
                        await api(`/api/habits/${habit.id}/logs`, {
                          method: "POST",
                          body: JSON.stringify({ day: today.day, done: !today.done }),
                        });
                        setHabits(await api<Habit[]>("/api/habits"));
                      }}
                    >
                      <span className="habit-check">{today?.done ? "✓" : ""}</span>
                      <span>
                        <strong>{habit.name}</strong>
                        <small>Today</small>
                      </span>
                    </button>
                  );
                })}
                {habits.length === 0 && <p className="empty">No habits yet.</p>}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="list-view">
          <QuickAdd placeholder={viewName === "list" ? "Add a task" : 'Add a task to "Inbox"'} onAdd={(text) => create(text)} />
          {groups.map((group) => (
            <section key={group.key}>
              <h2>
                {group.title} <span>{group.tasks.length}</span>
              </h2>
              {drag.orderOf(group.key, group.tasks).map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  dense
                  group={group.key}
                  lifting={drag.lift?.active === task.id}
                  onDrag={(event) => drag.onPointerDown(group.key, group.tasks.map((item) => item.id), task.id, event)}
                  onOpen={(item, rect) => setOpen({ task: item, rect })}
                  onToggle={(item) => void toggle(item)}
                />
              ))}
            </section>
          ))}
          {doneTasks.length > 0 && (
            <section>
              <h2>
                <button type="button" className="section-toggle" onClick={() => setShowDone((value) => !value)}>
                  {showDone ? "▾" : "▸"} Completed {doneTasks.length}
                </button>
              </h2>
              {showDone &&
                doneTasks.map((task) => (
                  <TaskCard key={task.id} task={task} dense onOpen={(item, rect) => setOpen({ task: item, rect })} onToggle={(item) => void toggle(item)} />
                ))}
            </section>
          )}
          {page && groups.every((group) => group.tasks.length === 0) && doneTasks.length === 0 && <p className="empty">No tasks.</p>}
        </div>
      )}
      {open && (
        <TaskDetail
          task={open.task}
          anchor={open.rect}
          lists={lists}
          tags={tags}
          onClose={() => setOpen(null)}
          onPatch={(body) => patch(open.task, body)}
          onToggle={() => toggle(open.task)}
          onDelete={() => remove(open.task)}
          onAddSubtask={(titleText) => addSubtask(open.task, titleText)}
          onToggleSubtask={(sub) => toggle(sub)}
          onDeleteSubtask={(sub) => remove(sub)}
          onReorderSubtasks={async (ids) => {
            await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) });
            await load();
          }}
          onAddReminder={async (spec) => {
            await api(`/api/tasks/${open.task.id}/reminders`, { method: "POST", body: JSON.stringify(spec) });
            await load();
            await reload();
          }}
          onDeleteReminder={async (reminderId) => {
            await api(`/api/tasks/${open.task.id}/reminders/${reminderId}`, { method: "DELETE" });
            await load();
            await reload();
          }}
        />
      )}
    </div>
  );
}

function stripNext(task: Task & { next?: Task | null }): Task {
  const { next: _next, ...rest } = task;
  return rest;
}

function findTask(page: TaskPage, id: string): Task | undefined {
  for (const task of [...page.tasks, ...page.completed, ...page.completedToday]) {
    if (task.id === id) return task;
    const sub = (task.subtasks ?? []).find((item) => item.id === id);
    if (sub) return sub;
  }
  return undefined;
}

function labelFor(id: string): string {
  if (id === "all") return "All";
  if (id === "today") return "Today";
  if (id === "tomorrow") return "Tomorrow";
  if (id === "next7") return "Next 7 Days";
  if (id === "inbox") return "Inbox";
  return "List";
}

function fallbackTitle(key: Bucket): string {
  if (key === "today") return "Today";
  if (key === "tomorrow") return "Tomorrow";
  if (key === "next7") return "Next 7 Days";
  if (key === "later") return "Later";
  return "No Date";
}

function scheduleFor(view: string): { startAt: string | null; endAt: string | null; allDay: boolean } {
  const today = new Date();
  const day = (n: number) => dayStamp(addDays(today, n));
  if (view === "today") return { startAt: day(0), endAt: day(0), allDay: true };
  if (view === "tomorrow") return { startAt: day(1), endAt: day(1), allDay: true };
  if (view === "next7") return { startAt: day(2), endAt: day(2), allDay: true };
  if (view === "later") return { startAt: day(8), endAt: day(8), allDay: true };
  return { startAt: null, endAt: null, allDay: false };
}
