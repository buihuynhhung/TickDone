import { formatWhen } from "../format";
import { repeatShort } from "../repeat";
import type { Task } from "../types";
import { Check } from "./Check";

export function TaskCard({
  task,
  dense,
  group,
  lifting,
  onDrag,
  onOpen,
  onToggle,
}: {
  task: Task;
  dense?: boolean;
  group?: string;
  lifting?: boolean;
  onDrag?: (event: React.PointerEvent) => void;
  onOpen: (task: Task, rect: DOMRect) => void;
  onToggle: (task: Task) => void;
}) {
  const when = formatWhen(task);
  const subs = task.subtasks ?? [];
  const done = subs.filter((item) => item.completedAt).length;
  return (
    <article
      className={`task-card${dense ? " dense" : ""}${task.completedAt ? " is-done" : ""}${lifting ? " lifting" : ""}`}
      data-task-id={task.id}
      data-group={group ?? ""}
      onClick={(event) => onOpen(task, event.currentTarget.getBoundingClientRect())}
    >
      {onDrag && (
        <button type="button" className="drag-handle" aria-label="Drag to reorder" onPointerDown={onDrag} onClick={(event) => event.stopPropagation()}>
          ⋮⋮
        </button>
      )}
      <Check
        priority={task.priority}
        done={Boolean(task.completedAt)}
        onClick={(event) => {
          event.stopPropagation();
          onToggle(task);
        }}
      />
      <div className="task-copy">
        <div className="task-title">{task.title}</div>
        <div className="task-meta">
          {when && <span className="when">{when}</span>}
          {task.repeat && <span className="repeat-chip">{repeatShort(task.repeat)}</span>}
          {task.remindAt && (
            <span className="bell" title={`Reminder ${task.remindAt.replace("T", " ")}`} aria-label="Has a reminder">
              🔔
            </span>
          )}
          <span className="list-chip">
            <i style={{ background: task.listColor }} />
            {task.listEmoji} {task.listName}
          </span>
          {task.tags.map((tag) => (
            <span key={tag.id} className="tag-chip" style={{ color: tag.color }}>
              #{tag.name}
            </span>
          ))}
          {subs.length > 0 && (
            <span className="sub-progress">
              {done}/{subs.length}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
