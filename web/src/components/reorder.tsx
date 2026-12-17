import { useState } from "react";

type Drag = { group: string; ids: string[]; active: string };

function targetIndex(group: string, active: string, clientY: number): number {
  const rows = document.querySelectorAll<HTMLElement>(`[data-group="${CSS.escape(group)}"]`);
  let index = 0;
  for (const row of rows) {
    if (row.dataset.taskId === active) continue;
    const rect = row.getBoundingClientRect();
    if (clientY > rect.top + rect.height / 2) index += 1;
  }
  return index;
}

export function useGroupDrag(onReorder: (ids: string[]) => Promise<void> | void) {
  const [lift, setLift] = useState<Drag | null>(null);

  function onPointerDown(group: string, ids: string[], active: string, event: React.PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const origin = ids.slice();
    let order = origin.slice();
    const y0 = event.clientY;
    let moved = false;
    setLift({ group, ids: order, active });

    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientY - y0) < 4) return;
      moved = true;
      const index = targetIndex(group, active, ev.clientY);
      const from = order.indexOf(active);
      if (from < 0 || from === index) return;
      const next = order.slice();
      next.splice(from, 1);
      next.splice(index, 0, active);
      order = next;
      setLift({ group, ids: next, active });
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLift(null);
      if (moved && order.join("|") !== origin.join("|")) void onReorder(order);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function orderOf<T extends { id: string }>(group: string, items: T[]): T[] {
    if (lift?.group !== group) return items;
    const map = new Map(items.map((item) => [item.id, item]));
    return lift.ids.map((id) => map.get(id)).filter((item): item is T => Boolean(item));
  }

  return { lift, onPointerDown, orderOf };
}
