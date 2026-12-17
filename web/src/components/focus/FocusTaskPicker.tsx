import { useEffect, useState } from "react";
import { api } from "../../api";
import type { Task, TaskPage } from "../../types";

export function FocusTaskPicker({
  taskId,
  onPick,
  onClose,
}: {
  taskId: string | null;
  onPick: (task: Task | null) => void;
  onClose: () => void;
}) {
  const [tasks, setTasks] = useState<Task[] | null>(null);

  useEffect(() => {
    let alive = true;
    void api<TaskPage>("/api/tasks?view=today")
      .then((page) => {
        if (alive) setTasks(page.tasks.filter((task) => !task.completedAt));
      })
      .catch(() => {
        if (alive) setTasks([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <div className="backdrop light" onMouseDown={onClose} />
      <div className="focus-task-pop">
        <header>Focus on a task</header>
        <button type="button" className={`focus-task-row ${taskId === null ? "on" : ""}`} onClick={() => onPick(null)}>
          <span className="emoji">·</span>
          <span className="grow">No task</span>
          {taskId === null && <span className="tick">✓</span>}
        </button>
        {tasks === null && <p className="hint">Loading…</p>}
        {tasks?.length === 0 && <p className="hint">Nothing due today.</p>}
        {tasks?.map((task) => (
          <button
            key={task.id}
            type="button"
            className={`focus-task-row ${taskId === task.id ? "on" : ""}`}
            onClick={() => onPick(task)}
          >
            <span className="emoji">{task.listEmoji || "•"}</span>
            <span className="grow">{task.title}</span>
            {taskId === task.id ? <span className="tick">✓</span> : <small>{task.listName}</small>}
          </button>
        ))}
      </div>
    </>
  );
}
