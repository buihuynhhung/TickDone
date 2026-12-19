import { useEffect, useState } from "react";
import { api } from "../api";
import { Check } from "../components/Check";
import { TaskDetail } from "../components/TaskDetail";
import { detailActions } from "../taskActions";
import { formatWhen } from "../format";
import { useStore } from "../store";
import type { Priority, Task, TaskPage } from "../types";

const QUADS: { priority: Priority; title: string; tone: string }[] = [
  { priority: "high", title: "Urgent & Important", tone: "high" },
  { priority: "medium", title: "Not Urgent & Important", tone: "medium" },
  { priority: "low", title: "Urgent & Unimportant", tone: "low" },
  { priority: "none", title: "Not Urgent & Unimportant", tone: "none" },
];

export function MatrixView() {
  const { lists, tags, reload } = useStore();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState<{ task: Task; rect: DOMRect } | null>(null);

  async function load() {
    const page = await api<TaskPage>("/api/tasks?view=all");
    setTasks(page.tasks);
    setOpen((current) => {
      if (!current) return null;
      const fresh = page.tasks.find((t) => t.id === current.task.id);
      return fresh ? { ...current, task: fresh } : null;
    });
  }

  useEffect(() => {
    void load();
  }, []);

  async function toggle(task: Task) {
    await api(`/api/tasks/${task.id}/complete`, {
      method: "POST",
      body: JSON.stringify({ completed: !task.completedAt }),
    });
    await load();
    await reload();
  }

  async function drop(priority: Priority, event: React.DragEvent) {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    if (!id) return;
    await api(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ priority }) });
    await load();
    await reload();
  }

  return (
    <div className="matrix-page">
      <header className="view-head">
        <h1>Eisenhower Matrix</h1>
      </header>
      <div className="matrix">
        {QUADS.map((quad) => {
          const items = tasks.filter((task) => task.priority === quad.priority);
          const byList = new Map<string, Task[]>();
          for (const task of items) {
            const list = byList.get(task.listName) ?? [];
            list.push(task);
            byList.set(task.listName, list);
          }
          return (
            <section
              key={quad.priority}
              className={`quad ${quad.tone}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => void drop(quad.priority, event)}
            >
              <h2>{quad.title}</h2>
              {[...byList.entries()].map(([name, list]) => (
                <div key={name}>
                  <h3>
                    {name} <span>{list.length}</span>
                  </h3>
                  {list.map((task) => (
                    <article
                      key={task.id}
                      className="matrix-task"
                      draggable
                      onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)}
                      onClick={(event) => setOpen({ task, rect: event.currentTarget.getBoundingClientRect() })}
                      style={{ cursor: "pointer" }}
                    >
                      <Check
                        priority={task.priority}
                        done={Boolean(task.completedAt)}
                        onClick={(event) => {
                          event.stopPropagation();
                          void toggle(task);
                        }}
                      />
                      <span className="grow">{task.title}</span>
                      <small>{formatWhen(task) || task.listName}</small>
                    </article>
                  ))}
                </div>
              ))}
              {items.length === 0 && <p className="empty">No tasks</p>}
            </section>
          );
        })}
      </div>
      {open && (
        <TaskDetail
          task={open.task}
          anchor={open.rect}
          lists={lists}
          tags={tags}
          onClose={() => setOpen(null)}
          {...detailActions(open.task, {
            after: async () => {
              await load();
              await reload();
            },
            onDeleted: () => setOpen(null),
          })}
        />
      )}
    </div>
  );
}
