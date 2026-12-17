import { useState } from "react";

export type BoardDragState = { id: string; from: string; over: string; index: number };

function columnAt(x: number, y: number): string | null {
  const element = document.elementFromPoint(x, y) as HTMLElement | null;
  const column = element?.closest<HTMLElement>("[data-column-id]");
  return column?.dataset.columnId ?? null;
}

function indexAt(columnId: string, activeId: string, clientY: number): number {
  const rows = document.querySelectorAll<HTMLElement>(
    `[data-column-id="${CSS.escape(columnId)}"] [data-task-id]`,
  );
  let index = 0;
  for (const row of rows) {
    if (row.dataset.taskId === activeId) continue;
    const rect = row.getBoundingClientRect();
    if (clientY > rect.top + rect.height / 2) index += 1;
  }
  return index;
}

/** Pointer drag across custom columns: reorders inside one, moves between two. */
export function useBoardDrag({
  onReorder,
  onMove,
}: {
  onReorder: (ids: string[]) => Promise<void> | void;
  onMove: (taskId: string, columnId: string, index: number) => Promise<void> | void;
}) {
  const [drag, setDrag] = useState<BoardDragState | null>(null);

  function begin(taskId: string, from: string, ids: string[], event: React.PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const origin = ids.slice();
    const x0 = event.clientX;
    const y0 = event.clientY;
    let over = from;
    let index = origin.indexOf(taskId);
    let moved = false;
    setDrag({ id: taskId, from, over, index });

    const move = (event: PointerEvent) => {
      if (!moved && Math.abs(event.clientX - x0) + Math.abs(event.clientY - y0) < 5) return;
      moved = true;
      const target = columnAt(event.clientX, event.clientY);
      if (target && target !== over) {
        over = target;
        index = indexAt(target, taskId, event.clientY);
        setDrag({ id: taskId, from, over, index });
        return;
      }
      if (over === from) {
        const next = indexAt(from, taskId, event.clientY);
        if (next === index) return;
        index = next;
        setDrag({ id: taskId, from, over, index });
      }
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag(null);
      if (!moved) return;
      if (over !== from) {
        void onMove(taskId, over, index);
        return;
      }
      const next = origin.filter((id) => id !== taskId);
      next.splice(Math.min(index, next.length), 0, taskId);
      if (next.join("|") !== origin.join("|")) void onReorder(next);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function orderOf<T extends { id: string }>(columnId: string, items: T[]): T[] {
    if (!drag || drag.from !== columnId || drag.over !== columnId) return items;
    const active = items.find((item) => item.id === drag.id);
    if (!active) return items;
    const next = items.filter((item) => item.id !== drag.id);
    next.splice(Math.min(drag.index, next.length), 0, active);
    return next;
  }

  return { drag, begin, orderOf };
}
