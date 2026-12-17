import { useRef, useState } from "react";
import { TaskCard } from "../components/TaskCard";
import { useBoardDrag } from "../components/boardDrag";
import type { KanbanColumn, Task } from "../types";

export function CustomKanban({
  columns,
  tasks,
  doneTasks,
  showDone,
  onToggleDone,
  onOpen,
  onToggle,
  onCreate,
  onRename,
  onAddColumn,
  onDeleteColumn,
  onMove,
  onReorder,
}: {
  columns: KanbanColumn[];
  tasks: Task[];
  doneTasks: Task[];
  showDone: boolean;
  onToggleDone: () => void;
  onOpen: (task: Task, rect: DOMRect) => void;
  onToggle: (task: Task) => void;
  onCreate: (title: string, columnId: string) => Promise<void>;
  onRename: (column: KanbanColumn, name: string) => Promise<void>;
  onAddColumn: (name: string) => Promise<void>;
  onDeleteColumn: (column: KanbanColumn) => Promise<void>;
  onMove: (taskId: string, columnId: string, index: number) => Promise<void>;
  onReorder: (ids: string[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const cancelEdit = useRef(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [draftColumn, setDraftColumn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const drag = useBoardDrag({
    onReorder: (ids) => run(() => onReorder(ids)),
    onMove: (taskId, columnId, index) => run(() => onMove(taskId, columnId, index)),
  });

  async function run(action: () => Promise<void>) {
    try {
      setError(null);
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  const valid = new Set(columns.map((column) => column.id));
  const first = columns[0]?.id;
  const columnOf = (task: Task) => (task.columnId && valid.has(task.columnId) ? task.columnId : first);
  const tasksIn = (columnId: string) => tasks.filter((task) => columnOf(task) === columnId);

  function startEdit(column: KanbanColumn) {
    cancelEdit.current = false;
    setDraft(column.name);
    setEditing(column.id);
  }

  async function commit(column: KanbanColumn) {
    const name = draft.trim();
    setEditing(null);
    if (!name || name === column.name) return;
    await onRename(column, name);
  }

  async function remove(column: KanbanColumn) {
    if (!window.confirm(`Delete "${column.name}"? Its tasks move to the first column.`)) return;
    await run(() => onDeleteColumn(column));
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      <div className="kanban">
        {columns.map((column) => {
          const items = tasksIn(column.id);
          const ordered = drag.orderOf(column.id, items);
          return (
            <section
              key={column.id}
              className={`column${drag.drag?.over === column.id && drag.drag.from !== column.id ? " drop" : ""}`}
              data-column-id={column.id}
            >
              <header className="column-head">
                {editing === column.id ? (
                  <input
                    className="column-name-input"
                    value={draft}
                    autoFocus
                    aria-label={`Rename ${column.name}`}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={() => {
                      if (cancelEdit.current) {
                        cancelEdit.current = false;
                        return;
                      }
                      void run(() => commit(column));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                      if (event.key === "Escape") {
                        cancelEdit.current = true;
                        setEditing(null);
                      }
                    }}
                  />
                ) : (
                  <>
                    <button type="button" className="column-title" onClick={() => startEdit(column)}>
                      {column.name}
                    </button>
                    <span className="count">{items.length}</span>
                    <div className="column-actions">
                      <button type="button" aria-label={`Rename ${column.name}`} onClick={() => startEdit(column)}>
                        ✎
                      </button>
                      {columns.length > 1 && (
                        <button type="button" aria-label={`Delete ${column.name}`} onClick={() => void remove(column)}>
                          ×
                        </button>
                      )}
                      <button type="button" aria-label={`New task in ${column.name}`} onClick={() => setDraftColumn(column.id)}>
                        +
                      </button>
                    </div>
                  </>
                )}
              </header>
              {draftColumn === column.id && (
                <form
                  className="column-add"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = String(new FormData(event.currentTarget).get("title") ?? "").trim();
                    setDraftColumn(null);
                    if (value) void run(() => onCreate(value, column.id));
                  }}
                >
                  <input name="title" autoFocus placeholder="Task name" aria-label="Task name" />
                </form>
              )}
              <div className="column-body">
                {ordered.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    group={column.id}
                    lifting={drag.drag?.id === task.id}
                    onDrag={(event) => drag.begin(task.id, column.id, items.map((item) => item.id), event)}
                    onOpen={onOpen}
                    onToggle={onToggle}
                  />
                ))}
              </div>
            </section>
          );
        })}
        <section className="column column-new">
          {adding ? (
            <form
              className="column-add"
              onSubmit={(event) => {
                event.preventDefault();
                const name = newName.trim();
                setAdding(false);
                setNewName("");
                if (name) void run(() => onAddColumn(name));
              }}
            >
              <input
                value={newName}
                autoFocus
                placeholder="Column name"
                aria-label="Column name"
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setAdding(false);
                }}
              />
            </form>
          ) : (
            <button type="button" className="add-column" onClick={() => setAdding(true)}>
              + Add column
            </button>
          )}
        </section>
        <section className="column">
          <header>
            <button type="button" className="section-toggle" onClick={onToggleDone}>
              {showDone ? "▾" : "▸"} Completed {doneTasks.length}
            </button>
          </header>
          {showDone && (
            <div className="column-body">
              {doneTasks.map((task) => (
                <TaskCard key={task.id} task={task} onOpen={onOpen} onToggle={onToggle} />
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
